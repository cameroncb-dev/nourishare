import { Hono } from "hono";
import {
	clearSession,
	hasResetGrant,
	readSessionId,
	secretMatches,
	writeResetGrant,
	writeSessionId,
} from "./cookies";
import { findOrganization, listOrganizations, resetDemoData } from "./db";
import resetSql from "./reset.sql?raw";
import seedSql from "./seed.sql?raw";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("/api/*", async (c, next) => {
	await next();
	c.header("Cache-Control", "no-store");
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
		await resetDemoData(c.env.DB, resetSql, seedSql);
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
