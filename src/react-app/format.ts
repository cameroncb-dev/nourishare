import type { Listing } from "./api";

export const MINUTE = 60 * 1000;
export const SOON_MS = 60 * MINUTE;
export const JUST_POSTED_MS = 10 * MINUTE;

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function formatTime(iso: string): string {
	return timeFormat.format(new Date(iso));
}

export function isSoon(listing: Listing, now: number): boolean {
	return listing.status === "open" && Date.parse(listing.pick_up_by) - now <= SOON_MS;
}

export function isJustPosted(listing: Listing, now: number): boolean {
	return now - Date.parse(listing.created_at) < JUST_POSTED_MS;
}

export function allergenText(listing: Listing): string {
	if (listing.allergens.length === 0) {
		return listing.allergens_confirmed ? "No top allergens" : "Allergens not checked yet";
	}
	const list = listing.allergens.join(", ");
	return listing.allergens_confirmed ? `Contains ${list}` : `May contain ${list}`;
}

export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
	const dLat = toRadians(b.lat - a.lat);
	const dLng = toRadians(b.lng - a.lng);
	const h =
		Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
	return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export function formatMiles(miles: number): string {
	return miles < 0.1 ? "Next door" : `${miles.toFixed(1)} mi away`;
}

export function toTimeInput(iso: string): string {
	const date = new Date(iso);
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** "21:30" means the next 21:30 from now, so a time after midnight lands on the right day. */
export function fromTimeInput(value: string, now: number): string | null {
	const match = /^(\d{2}):(\d{2})$/.exec(value);
	if (!match) return null;
	const date = new Date(now);
	date.setHours(Number(match[1]), Number(match[2]), 0, 0);
	if (date.getTime() < now - 30 * MINUTE) date.setDate(date.getDate() + 1);
	return date.toISOString();
}

/** Pickup choices from about ten minutes out until the pick-up-by time. */
export function pickupSlots(listing: Listing, now: number): string[] {
	const deadline = Date.parse(listing.pick_up_by);
	const step = 15 * MINUTE;
	let start = Math.ceil((now + 10 * MINUTE) / (5 * MINUTE)) * 5 * MINUTE;
	if (start > deadline) start = Math.min(now + MINUTE, deadline);
	const slots: string[] = [];
	for (let time = start; time <= deadline && slots.length < 6; time += step) {
		slots.push(new Date(time).toISOString());
	}
	if (slots.length === 0) slots.push(new Date(deadline).toISOString());
	return slots;
}
