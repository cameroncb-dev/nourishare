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

function base64Url(bytes: ArrayBuffer): string {
	let binary = "";
	for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function inviteSignature(organizationId: string, secret: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`invite:${organizationId}`));
	return base64Url(signature);
}

/** A staff invite is the organization id plus an HMAC of it, signed with the cookie key. */
export async function makeInviteToken(organizationId: string, secret: string): Promise<string> {
	return `${organizationId}.${await inviteSignature(organizationId, secret)}`;
}

export async function readInviteToken(token: string, secret: string): Promise<string | null> {
	const dot = token.lastIndexOf(".");
	if (dot <= 0) return null;
	const organizationId = token.slice(0, dot);
	const expected = await inviteSignature(organizationId, secret);
	return (await secretMatches(token.slice(dot + 1), expected)) ? organizationId : null;
}
