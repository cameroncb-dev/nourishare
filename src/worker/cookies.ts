import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { Context } from "hono";
import type { AppEnv } from "./types";

export const SESSION_COOKIE = "nourishare_org";
export const RESET_COOKIE = "nourishare_reset";

const SESSION_MAX_AGE = 60 * 60 * 24 * 14;
const RESET_MAX_AGE = 60 * 60 * 12;

function cookieOptions(c: Context<AppEnv>, maxAge?: number) {
	return {
		path: "/",
		httpOnly: true,
		sameSite: "Lax" as const,
		secure: new URL(c.req.url).protocol === "https:",
		...(maxAge === undefined ? {} : { maxAge }),
	};
}

export async function readSessionId(c: Context<AppEnv>): Promise<string | null> {
	const secret = c.env.COOKIE_SECRET;
	if (!secret) return null;
	const value = await getSignedCookie(c, secret, SESSION_COOKIE);
	return typeof value === "string" && value.length > 0 ? value : null;
}

export async function writeSessionId(c: Context<AppEnv>, organizationId: string) {
	const secret = c.env.COOKIE_SECRET;
	if (!secret) throw new Error("COOKIE_SECRET is not set");
	await setSignedCookie(
		c,
		SESSION_COOKIE,
		organizationId,
		secret,
		cookieOptions(c, SESSION_MAX_AGE),
	);
}

export function clearSession(c: Context<AppEnv>) {
	deleteCookie(c, SESSION_COOKIE, cookieOptions(c));
}

export async function writeResetGrant(c: Context<AppEnv>) {
	const secret = c.env.RESET_SECRET;
	if (!secret) return;
	await setSignedCookie(c, RESET_COOKIE, "ok", secret, cookieOptions(c, RESET_MAX_AGE));
}

export async function hasResetGrant(c: Context<AppEnv>): Promise<boolean> {
	const secret = c.env.RESET_SECRET;
	if (!secret) return false;
	const value = await getSignedCookie(c, secret, RESET_COOKIE);
	return value === "ok";
}

export async function secretMatches(provided: string, expected: string): Promise<boolean> {
	const encoder = new TextEncoder();
	const [left, right] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(provided)),
		crypto.subtle.digest("SHA-256", encoder.encode(expected)),
	]);
	const a = new Uint8Array(left);
	const b = new Uint8Array(right);
	let mismatch = 0;
	for (let index = 0; index < a.length; index += 1) {
		mismatch |= a[index] ^ b[index];
	}
	return mismatch === 0;
}
