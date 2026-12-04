import { Hono, type Context } from "hono";
import {
	clearSession,
	hasResetGrant,
	readSessionId,
	secretMatches,
	writeResetGrant,
	writeSessionId,
} from "./cookies";
import {
	claimDonation,
	createTestDonation,
	donorPoints,
	findListing,
	findOrganization,
	listDonorTonight,
	listFeed,
	listOrganizations,
	releaseDonation,
	resetDemoData,
} from "./db";
import resetSql from "./reset.sql?raw";
import seedSql from "./seed.sql?raw";
import tonightSql from "./tonight.sql?raw";
import type { AppEnv, AppBindings, LiveEvent, Organization } from "./types";

export { LiveRoom } from "./live-room";

const app = new Hono<AppEnv>();

const LIVE_ROOM_NAME = "tonight";
const MINUTE = 60 * 1000;

app.use("/api/*", async (c, next) => {
	await next();
	// A 101 response carries the WebSocket; rebuilding it to add headers would drop it.
	if (c.res.status === 101) return;
	c.header("Cache-Control", "no-store");
});

async function currentOrganization(c: Context<AppEnv>): Promise<Organization | null> {
	const organizationId = await readSessionId(c);
	return organizationId ? findOrganization(c.env.DB, organizationId) : null;
}

async function broadcast(env: AppBindings, type: LiveEvent["type"], donationId: string) {
	try {
		const listing = await findListing(env.DB, donationId);
		if (!listing) return;
		const points = await donorPoints(env.DB, listing.donor.id);
		await env.LIVE_ROOM.getByName(LIVE_ROOM_NAME).broadcast({ type, listing, donorPoints: points });
	} catch (error) {
		// The change is saved either way; screens catch up when they reconnect.
		console.error("Live room broadcast failed", error);
	}
}

app.get("/api/live", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "Connect with a WebSocket." }, 426);
	}
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	const headers = new Headers(c.req.raw.headers);
	headers.set("x-organization-id", organization.id);
	headers.set("x-organization-kind", organization.kind);
	return c.env.LIVE_ROOM.getByName(LIVE_ROOM_NAME).fetch(new Request(c.req.raw.url, { headers }));
});

app.get("/api/feed", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "recipient") {
		return c.json({ error: "The food feed is for shelters, pantries, and fridges." }, 403);
	}
	const listings = await listFeed(c.env.DB, organization.id);
	return c.json({ listings });
});

app.post("/api/donations/:id/claim", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "recipient") {
		return c.json({ error: "Only shelters, pantries, and fridges can claim food." }, 403);
	}
	const id = c.req.param("id");
	const listing = await findListing(c.env.DB, id);
	if (!listing) return c.json({ error: "That listing isn't here anymore." }, 404);

	const now = Date.now();
	const deadline = Date.parse(listing.pick_up_by);
	if (listing.status === "open" && deadline <= now) {
		return c.json({ error: "The pick-up window for this one has closed." }, 409);
	}
	const body = await c.req.json().catch(() => null);
	const requested =
		body && typeof body === "object" && "pickupAt" in body && typeof body.pickupAt === "string"
			? Date.parse(body.pickupAt)
			: Number.NaN;
	let pickupAt = Number.isFinite(requested) ? requested : Math.min(now + 20 * MINUTE, deadline);
	if (pickupAt > deadline) {
		return c.json({ error: "Pick a time before the pick-up-by time." }, 400);
	}
	pickupAt = Math.max(pickupAt, now);

	const claimed = await claimDonation(c.env.DB, id, organization.id, new Date(pickupAt).toISOString());
	if (!claimed) {
		const latest = await findListing(c.env.DB, id);
		const mine = latest?.status === "claimed" && latest.claimer?.id === organization.id;
		return c.json(
			{
				error: mine ? "You already claimed this one." : "Another place just claimed this one.",
				listing: latest,
			},
			409,
		);
	}
	await broadcast(c.env, "claimed", id);
	return c.json({ listing: await findListing(c.env.DB, id) });
});

app.post("/api/donations/:id/release", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	const id = c.req.param("id");
	const released = await releaseDonation(c.env.DB, id, organization.id);
	if (!released) return c.json({ error: "This one isn't claimed by you right now." }, 409);
	await broadcast(c.env, "released", id);
	return c.json({ listing: await findListing(c.env.DB, id) });
});

app.get("/api/donor/tonight", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "This page is for kitchens and shops." }, 403);
	const [listings, points] = await Promise.all([
		listDonorTonight(c.env.DB, organization.id),
		donorPoints(c.env.DB, organization.id),
	]);
	return c.json({ listings, points });
});

app.post("/api/donor/test-listing", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "Only kitchens and shops can post food." }, 403);
	const id = await createTestDonation(c.env.DB, organization);
	await broadcast(c.env, "posted", id);
	return c.json({ listing: await findListing(c.env.DB, id) });
});

app.get("/api/organizations", async (c) => {
	try {
		const organizations = await listOrganizations(c.env.DB);
		return c.json({ organizations });
	} catch (error) {
		console.error(error);
		return c.json(
			{
				error:
					"The demo data isn't loaded yet. From the project folder, run npm run db:setup, then refresh.",
			},
			503,
		);
	}
});

app.get("/api/session", async (c) => {
	try {
		const organizationId = await readSessionId(c);
		if (!organizationId) return c.json({ organization: null });
		const organization = await findOrganization(c.env.DB, organizationId);
		return c.json({ organization });
	} catch (error) {
		console.error(error);
		return c.json({ organization: null });
	}
});

app.post("/api/session", async (c) => {
	if (!c.env.COOKIE_SECRET) {
		return c.json(
			{ error: "The signing key is missing. Add COOKIE_SECRET to .dev.vars and restart." },
			500,
		);
	}
	const body = await c.req.json().catch(() => null);
	const organizationId =
		body && typeof body === "object" && "organizationId" in body
			? body.organizationId
			: null;
	if (typeof organizationId !== "string" || organizationId.length === 0) {
		return c.json({ error: "Choose an account to continue." }, 400);
	}
	try {
		const organization = await findOrganization(c.env.DB, organizationId);
		if (!organization) return c.json({ error: "That account isn't in the demo." }, 404);
		await writeSessionId(c, organization.id);
		return c.json({ organization });
	} catch (error) {
		console.error(error);
		return c.json(
			{
				error:
					"The demo data isn't loaded yet. From the project folder, run npm run db:setup, then refresh.",
			},
			503,
		);
	}
});

app.delete("/api/session", (c) => {
	clearSession(c);
	return c.json({ organization: null });
});

app.get("/api/demo", async (c) => {
	if (!c.env.RESET_SECRET) return c.json({ resetEnabled: false });
	await writeResetGrant(c);
	return c.json({ resetEnabled: true });
});

app.post("/api/demo/reset", async (c) => {
	const secret = c.env.RESET_SECRET;
	if (!secret) {
		return c.json({ error: "Reset is turned off until the demo secret is set." }, 401);
	}
	const header = c.req.header("x-reset-secret") ?? "";
	const headerOk = header.length > 0 && (await secretMatches(header, secret));
	const cookieOk = await hasResetGrant(c);
	if (!headerOk && !cookieOk) {
		return c.json({ error: "Reset is protected." }, 401);
	}
	try {
		await resetDemoData(c.env.DB, resetSql, seedSql, tonightSql);
		return c.json({ ok: true });
	} catch (error) {
		console.error(error);
		return c.json({ error: "The sample data could not be restored." }, 500);
	}
});

app.notFound((c) => {
	if (c.req.path.startsWith("/api")) return c.json({ error: "Not found." }, 404);
	return c.notFound();
});

export default app;
