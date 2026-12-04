import type { Listing } from "./types";

const DAY = 24 * 60 * 60 * 1000;

export type LabelLang = "en" | "es";

/** Everything on the label that a person reads, in English. Spanish is translated from this. */
export function englishLabel(listing: Listing): Record<string, string> {
	let allergensText = "The kitchen hasn't confirmed allergens. Ask before serving.";
	if (listing.allergens_confirmed) {
		allergensText =
			listing.allergens.length > 0 ? `Contains ${listing.allergens.join(", ")}.` : "No top allergens.";
	}
	return {
		dish: listing.dish,
		from_label: "From",
		made_label: "Made",
		allergens_label: "Allergens",
		allergens_text: allergensText,
		storage_label: "Storage",
		keep_cold: "Keep cold, below 40°F (4°C).",
		eat_by_label: "Eat by",
		reheat: listing.hot ? "Reheat until steaming hot." : "Ready to eat. No reheating needed.",
	};
}

/** Cooked food keeps three days in the fridge; cold food two. */
export function eatBy(listing: Listing): string {
	const days = listing.hot ? 3 : 2;
	return new Date(Date.parse(listing.created_at) + days * DAY).toISOString();
}

export function parseLabelContent(value: string): Record<string, string> | null {
	try {
		const parsed = JSON.parse(value) as unknown;
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
		const entries = Object.entries(parsed as Record<string, unknown>);
		if (entries.some(([, text]) => typeof text !== "string" || text.length === 0)) return null;
		return Object.fromEntries(entries) as Record<string, string>;
	} catch {
		return null;
	}
}
