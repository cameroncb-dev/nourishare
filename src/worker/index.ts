import { Hono, type Context } from "hono";
import {
	clearSession,
	hasResetGrant,
	makeInviteToken,
	readInviteToken,
	readSessionId,
	secretMatches,
	writeResetGrant,
	writeSessionId,
} from "./cookies";
import {
	claimDonation,
	confirmPickup,
	createListing,
	createOrganization,
	type NewOrganization,
	donorPoints,
	findListing,
	findOrganization,
	listDonorTonight,
	listFeed,
	listOrganizations,
	readCachedDraft,
	readImpactSummary,
	readLabelTranslation,
	releaseDonation,
	resetDemoData,
	saveCachedDraft,
	saveImpactSummary,
	saveLabelTranslation,
} from "./db";
import { activeModel, draftFromPhoto, isMockAi, MOCK_MODEL, SUMMARY_MODEL, summarizeMonth, TOP_ALLERGENS, translateStrings, validateDraft } from "./ai";
import { impactDashboard, lastActivity, monthDonations, monthLabel, monthStats } from "./impact";
import { localDay, syncRewards } from "./rewards";
import { eatBy, englishLabel, parseLabelContent, type LabelLang } from "./label";
import resetSql from "./reset.sql?raw";
import seedSql from "./seed.sql?raw";
import tonightSql from "./tonight.sql?raw";
import type { AppEnv, AppBindings, LiveEvent, Organization, RewardNews } from "./types";

export { LiveRoom } from "./live-room";

const app = new Hono<AppEnv>();

const LIVE_ROOM_NAME = "tonight";
const MINUTE = 60 * 1000;

app.use("/api/*", async (c, next) => {
	await next();
	// A 101 response carries the WebSocket; rebuilding it to add headers would drop it.
	if (c.res.status === 101 || c.res.headers.has("Cache-Control")) return;
	c.header("Cache-Control", "no-store");
});

async function currentOrganization(c: Context<AppEnv>): Promise<Organization | null> {
	const organizationId = await readSessionId(c);
	return organizationId ? findOrganization(c.env.DB, organizationId) : null;
}

async function broadcast(
	env: AppBindings,
	type: LiveEvent["type"],
	donationId: string,
	pointsAwarded?: number,
	rewards?: RewardNews,
) {
	try {
		const listing = await findListing(env.DB, donationId);
		if (!listing) return;
		const points = await donorPoints(env.DB, listing.donor.id);
		await env.LIVE_ROOM.getByName(LIVE_ROOM_NAME).broadcast({ type, listing, donorPoints: points, pointsAwarded, rewards });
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
	await syncRewards(c.env.DB, organization.id);
	const [listings, points] = await Promise.all([
		listDonorTonight(c.env.DB, organization.id),
		donorPoints(c.env.DB, organization.id),
	]);
	return c.json({ listings, points });
});

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_KEY = /^[0-9a-f]{64}$/;

async function sha256Hex(data: ArrayBuffer | string): Promise<string> {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

app.post("/api/photos", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "Only kitchens and shops can add photos." }, 403);
	const form = await c.req.formData().catch(() => null);
	const photo = form?.get("photo");
	if (!photo || typeof photo === "string") return c.json({ error: "Add a photo to continue." }, 400);
	if (!photo.type.startsWith("image/")) return c.json({ error: "That file isn't a photo." }, 400);
	if (photo.size > MAX_PHOTO_BYTES) return c.json({ error: "That photo is too big. Try one under 10 MB." }, 413);
	const bytes = await photo.arrayBuffer();
	const photoKey = await sha256Hex(bytes);
	const objectKey = `photos/${photoKey}`;
	if (!(await c.env.PHOTOS.head(objectKey))) {
		await c.env.PHOTOS.put(objectKey, bytes, { httpMetadata: { contentType: photo.type } });
	}
	return c.json({ photoKey });
});

app.get("/api/photos/:key", async (c) => {
	const key = c.req.param("key");
	if (!PHOTO_KEY.test(key)) return c.json({ error: "Not found." }, 404);
	const object = await c.env.PHOTOS.get(`photos/${key}`);
	if (!object) return c.json({ error: "Not found." }, 404);
	return new Response(object.body, {
		headers: {
			"content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
			"cache-control": "private, max-age=86400, immutable",
		},
	});
});

app.post("/api/donor/draft", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "Only kitchens and shops can post food." }, 403);
	const body = (await c.req.json().catch(() => null)) as { photoKey?: unknown; description?: unknown } | null;
	const photoKey = typeof body?.photoKey === "string" && PHOTO_KEY.test(body.photoKey) ? body.photoKey : null;
	const description = typeof body?.description === "string" ? body.description.trim().slice(0, 500) : "";
	if (!photoKey && !description) return c.json({ error: "Add a photo or tell us what's left." }, 400);

	const hash = photoKey ?? (await sha256Hex(`note:${description.toLowerCase()}`));
	const model = activeModel(c.env);
	let draft = validateDraft(await readCachedDraft(c.env.DB, hash, model));
	const cached = draft !== null;
	if (!draft) {
		let photo: { bytes: ArrayBuffer; type: string } | null = null;
		if (photoKey) {
			const object = await c.env.PHOTOS.get(`photos/${photoKey}`);
			if (!object) return c.json({ error: "That photo didn't upload. Please add it again." }, 400);
			photo = { bytes: await object.arrayBuffer(), type: object.httpMetadata?.contentType ?? "image/jpeg" };
		}
		draft = await draftFromPhoto(c.env, { hash, description, photo });
		if (draft) await saveCachedDraft(c.env.DB, hash, model, draft);
	}

	return c.json({
		draft: draft
			? {
					dish: draft.dish,
					servings: draft.servings,
					allergens: draft.allergens,
					hot: draft.hot,
					pickUpBy: new Date(Date.now() + draft.pick_up_within_minutes * MINUTE).toISOString(),
				}
			: null,
		cached,
		pickupSpot: organization.pickup_spot ?? "",
		photoKey,
	});
});

app.post("/api/donor/listings", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "Only kitchens and shops can post food." }, 403);
	const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return c.json({ error: "Something went wrong. Please try again." }, 400);

	const dish = typeof body.dish === "string" ? body.dish.trim().replace(/\s+/g, " ") : "";
	const servings = typeof body.servings === "number" ? body.servings : Number.NaN;
	const pickUpBy = typeof body.pickUpBy === "string" ? Date.parse(body.pickUpBy) : Number.NaN;
	const pickupSpot = typeof body.pickupSpot === "string" ? body.pickupSpot.trim().slice(0, 120) : "";
	const allergens = Array.isArray(body.allergens) ? body.allergens : null;
	const photoKey = typeof body.photoKey === "string" && PHOTO_KEY.test(body.photoKey) ? body.photoKey : null;

	if (dish.length < 2 || dish.length > 80) return c.json({ error: "Add a dish name." }, 400);
	if (!Number.isInteger(servings) || servings < 1 || servings > 500) {
		return c.json({ error: "Add how many servings, from 1 to 500." }, 400);
	}
	const now = Date.now();
	if (!Number.isFinite(pickUpBy) || pickUpBy <= now + 5 * MINUTE || pickUpBy > now + 12 * 60 * MINUTE) {
		return c.json({ error: "Pick a pick-up-by time within the next 12 hours." }, 400);
	}
	if (!allergens || allergens.some((item) => typeof item !== "string" || !(TOP_ALLERGENS as readonly string[]).includes(item))) {
		return c.json({ error: "Choose allergens from the list." }, 400);
	}

	const { id, pointsAwarded } = await createListing(c.env.DB, organization.id, {
		dish,
		servings,
		allergens: [...new Set(allergens as string[])],
		allergensConfirmed: body.allergensConfirmed === true,
		hot: body.hot === true,
		pickUpBy: new Date(pickUpBy).toISOString(),
		pickupSpot,
		photoKey,
	});
	const rewards = await syncRewards(c.env.DB, organization.id);
	await broadcast(c.env, "posted", id, pointsAwarded, rewards);
	const [listing, points] = await Promise.all([findListing(c.env.DB, id), donorPoints(c.env.DB, organization.id)]);
	return c.json({ listing, pointsAwarded, points, rewards });
});

app.get("/api/labels/:id", async (c) => {
	const listing = await findListing(c.env.DB, c.req.param("id"));
	if (!listing) return c.json({ error: "We couldn't find this label." }, 404);
	const english = englishLabel(listing);
	const wantsSpanish = c.req.query("lang") === "es";
	let lang: LabelLang = "en";
	let content = english;
	if (wantsSpanish) {
		const cachedText = await readLabelTranslation(c.env.DB, listing.id, "es");
		const cached = cachedText ? parseLabelContent(cachedText) : null;
		const sameKeys = (value: Record<string, string>) =>
			Object.keys(english).every((key) => typeof value[key] === "string" && value[key].length > 0);
		let spanish = cached && sameKeys(cached) ? cached : null;
		if (!spanish) {
			spanish = await translateStrings(c.env, english, "es");
			if (spanish && sameKeys(spanish)) await saveLabelTranslation(c.env.DB, listing.id, "es", spanish);
			else spanish = null;
		}
		if (spanish) {
			lang = "es";
			content = spanish;
		}
	}

	const viewer = await currentOrganization(c).catch(() => null);
	const canConfirm =
		listing.status === "claimed" &&
		viewer !== null &&
		(viewer.id === listing.claimer?.id || viewer.id === listing.donor.id);

	return c.json({
		label: {
			id: listing.id,
			status: listing.status,
			hot: listing.hot,
			made_at: listing.created_at,
			pick_up_by: listing.pick_up_by,
			eat_by: eatBy(listing),
			pickup_at: listing.pickup_at,
			donor: { name: listing.donor.name, address: listing.donor.address, pickup_spot: listing.donor.pickup_spot },
			claimer: listing.claimer ? { name: listing.claimer.name } : null,
		},
		lang,
		fallback: wantsSpanish && lang === "en",
		content,
		canConfirm,
	});
});

app.post("/api/donations/:id/pickup", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Sign in as the shelter or kitchen to confirm pickup." }, 401);
	const listing = await findListing(c.env.DB, c.req.param("id"));
	if (!listing) return c.json({ error: "We couldn't find this listing." }, 404);
	if (organization.id !== listing.claimer?.id && organization.id !== listing.donor.id) {
		return c.json({ error: "Only the shelter that claimed this or the kitchen can confirm pickup." }, 403);
	}
	const result = await confirmPickup(c.env.DB, listing);
	if (!result) {
		return c.json(
			{ error: listing.status === "picked_up" ? "This one is already picked up." : "This one isn't claimed yet." },
			409,
		);
	}
	const rewards = await syncRewards(c.env.DB, listing.donor.id);
	await broadcast(c.env, "picked_up", listing.id, result.pointsAwarded, rewards);
	return c.json({ listing: await findListing(c.env.DB, listing.id), pointsAwarded: result.pointsAwarded });
});

app.get("/api/donor/impact", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "This page is for kitchens and shops." }, 403);
	await syncRewards(c.env.DB, organization.id);
	return c.json(await impactDashboard(c.env.DB, organization.id, c.req.query("month") ?? null));
});

/**
 * One AI sentence per donor and month, cached in impact_summaries. It is written again only
 * when something in that month changed after it was saved, so a finished month is written once.
 */
app.get("/api/donor/impact/summary", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "This page is for kitchens and shops." }, 403);
	const month = c.req.query("month") ?? "";
	if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: "Choose a month." }, 400);
	const { inMonth } = await monthDonations(c.env.DB, organization.id, month);
	const model = isMockAi(c.env) ? MOCK_MODEL : SUMMARY_MODEL;
	if (inMonth.length === 0) {
		return c.json({ text: `Nothing shared in ${monthLabel(month)} yet.`, cached: false, model: null });
	}
	const cached = await readImpactSummary(c.env.DB, organization.id, month);
	if (cached && Date.parse(cached.created_at) >= lastActivity(inMonth)) {
		return c.json({ text: cached.text, cached: true, model });
	}
	const stats = monthStats(inMonth);
	const text = await summarizeMonth(c.env, {
		name: organization.name,
		month: monthLabel(month).split(" ")[0],
		inProgress: month === localDay(Date.now()).slice(0, 7),
		...stats,
	});
	if (!text) {
		return c.json({ text: cached?.text ?? null, cached: Boolean(cached), model });
	}
	await saveImpactSummary(c.env.DB, organization.id, month, text);
	return c.json({ text, cached: false, model });
});

app.get("/api/stickers/:id", async (c) => {
	const organization = await findOrganization(c.env.DB, c.req.param("id"));
	const badge = organization
		? await c.env.DB.prepare(`SELECT earned_at FROM badges WHERE donor_id = ? AND badge = 'zero_waste_partner'`)
				.bind(organization.id)
				.first<{ earned_at: string }>()
		: null;
	if (!organization || !badge) {
		return c.json({ error: "This window sticker unlocks with the Zero-waste partner badge." }, 404);
	}
	return c.json({ name: organization.name, type: organization.type, earnedAt: badge.earned_at });
});

const DONOR_TYPES = ["Restaurant", "Bakery", "Grocer"];
const RECIPIENT_TYPES = ["Shelter", "Pantry", "Community fridge"];
const ACCEPTS = ["Hot meals", "Prepared food", "Bakery", "Produce", "Packaged groceries"];
const FRIDGE_SPACE = ["No fridge", "A shelf or two", "A full fridge", "Walk-in cooler"];

function text(value: unknown, min: number, max: number): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim().replace(/\s+/g, " ");
	return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

app.post("/api/onboarding", async (c) => {
	if (!c.env.COOKIE_SECRET) {
		return c.json({ error: "The signing key is missing. Add COOKIE_SECRET to .dev.vars and restart." }, 500);
	}
	const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return c.json({ error: "Something went wrong. Please try again." }, 400);
	const kind = body.kind === "donor" || body.kind === "recipient" ? body.kind : null;
	const name = text(body.name, 2, 80);
	const address = text(body.address, 5, 160);
	const type = typeof body.type === "string" ? body.type : "";
	if (!kind) return c.json({ error: "Choose a kitchen or a shelter to set up." }, 400);
	if (!name) return c.json({ error: "Add the name of your place." }, 400);
	if (!address) return c.json({ error: "Add the street address." }, 400);

	let details: NewOrganization;
	if (kind === "donor") {
		const pickupSpot = text(body.pickup_spot, 2, 120);
		const closingTime = typeof body.closing_time === "string" && /^\d{2}:\d{2}$/.test(body.closing_time) ? body.closing_time : null;
		if (!DONOR_TYPES.includes(type)) return c.json({ error: "Choose what kind of place it is." }, 400);
		if (!pickupSpot) return c.json({ error: "Add where shelters should pick up." }, 400);
		if (!closingTime) return c.json({ error: "Add your closing time." }, 400);
		details = { kind, name, address, type, pickup_spot: pickupSpot, closing_time: closingTime, hours: null, accepts: null, fridge_space: null };
	} else {
		const accepts = Array.isArray(body.accepts) ? body.accepts.filter((item): item is string => typeof item === "string" && ACCEPTS.includes(item)) : [];
		const fridgeSpace = typeof body.fridge_space === "string" && FRIDGE_SPACE.includes(body.fridge_space) ? body.fridge_space : null;
		const hours = text(body.hours, 2, 120);
		if (!RECIPIENT_TYPES.includes(type)) return c.json({ error: "Choose what kind of place it is." }, 400);
		if (accepts.length === 0) return c.json({ error: "Choose at least one kind of food you can take." }, 400);
		if (!fridgeSpace) return c.json({ error: "Choose how much fridge space you have." }, 400);
		if (!hours) return c.json({ error: "Add when someone can receive food." }, 400);
		details = {
			kind,
			name,
			address,
			type,
			pickup_spot: null,
			closing_time: null,
			hours,
			accepts: [...new Set(accepts)].join(", "),
			fridge_space: fridgeSpace,
		};
	}

	const organization = await createOrganization(c.env.DB, details);
	await writeSessionId(c, organization.id);
	return c.json({ organization });
});

app.get("/api/invite", async (c) => {
	const organization = await currentOrganization(c);
	if (!organization || !c.env.COOKIE_SECRET) return c.json({ error: "Choose an account first." }, 401);
	if (organization.kind !== "donor") return c.json({ error: "Staff invites are for kitchens and shops." }, 403);
	const token = await makeInviteToken(organization.id, c.env.COOKIE_SECRET);
	return c.json({ path: `/join/${encodeURIComponent(token)}` });
});

async function inviteOrganization(c: Context<AppEnv>, token: string): Promise<Organization | null> {
	if (!c.env.COOKIE_SECRET) return null;
	const organizationId = await readInviteToken(token, c.env.COOKIE_SECRET);
	return organizationId ? findOrganization(c.env.DB, organizationId) : null;
}

app.get("/api/join/:token", async (c) => {
	const organization = await inviteOrganization(c, c.req.param("token"));
	if (!organization) return c.json({ error: "This invite link doesn't work. Ask your manager for a new one." }, 404);
	return c.json({ organization: { id: organization.id, name: organization.name, type: organization.type } });
});

app.post("/api/join/:token", async (c) => {
	const organization = await inviteOrganization(c, c.req.param("token"));
	if (!organization) return c.json({ error: "This invite link doesn't work. Ask your manager for a new one." }, 404);
	await writeSessionId(c, organization.id);
	return c.json({ organization });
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
