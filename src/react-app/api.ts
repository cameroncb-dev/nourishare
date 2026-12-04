export type OrganizationKind = "donor" | "recipient";

export type Organization = {
	id: string;
	name: string;
	kind: OrganizationKind;
	type: string;
	address: string;
	lat: number;
	lng: number;
	pickup_spot: string | null;
	hours: string | null;
	accepts: string | null;
	closing_time: string | null;
	fridge_space: string | null;
};

async function readJson<T>(response: Response): Promise<T> {
	const text = await response.text();
	let data: unknown = null;
	if (text) {
		try {
			data = JSON.parse(text) as unknown;
		} catch {
			data = null;
		}
	}
	if (!response.ok) {
		const message =
			data &&
			typeof data === "object" &&
			"error" in data &&
			typeof data.error === "string"
				? data.error
				: "Something went wrong. Please try again.";
		throw new Error(message);
	}
	return data as T;
}

export async function getOrganizations(signal?: AbortSignal): Promise<Organization[]> {
	const response = await fetch("/api/organizations", { signal, credentials: "include" });
	const data = await readJson<{ organizations: Organization[] }>(response);
	return data.organizations;
}

export async function getSession(signal?: AbortSignal): Promise<Organization | null> {
	const response = await fetch("/api/session", { signal, credentials: "include" });
	const data = await readJson<{ organization: Organization | null }>(response);
	return data.organization;
}

export async function continueAs(organizationId: string): Promise<Organization> {
	const response = await fetch("/api/session", {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ organizationId }),
	});
	const data = await readJson<{ organization: Organization }>(response);
	return data.organization;
}

export async function signOut(): Promise<void> {
	const response = await fetch("/api/session", { method: "DELETE", credentials: "include" });
	await readJson(response);
}

export async function getDemo(signal?: AbortSignal): Promise<boolean> {
	const response = await fetch("/api/demo", { signal, credentials: "include" });
	const data = await readJson<{ resetEnabled: boolean }>(response);
	return data.resetEnabled;
}

export async function resetDemo(): Promise<void> {
	const response = await fetch("/api/demo/reset", { method: "POST", credentials: "include" });
	await readJson(response);
}

export type Listing = {
	id: string;
	dish: string;
	servings: number;
	allergens: string[];
	allergens_confirmed: boolean;
	hot: boolean;
	pick_up_by: string;
	status: "open" | "claimed" | "picked_up";
	pickup_at: string | null;
	created_at: string;
	photo_key: string | null;
	donor: Pick<Organization, "id" | "name" | "type" | "address" | "lat" | "lng" | "pickup_spot">;
	claimer: Pick<Organization, "id" | "name"> | null;
};

export type RewardNews = {
	badges: { id: string; name: string }[];
	missions: { id: string; title: string; points: number }[];
};

export type LiveEvent = {
	type: "posted" | "claimed" | "released" | "picked_up";
	listing: Listing;
	donorPoints: number;
	pointsAwarded?: number;
	rewards?: RewardNews;
};

export class ClaimConflict extends Error {
	listing: Listing | null;
	constructor(message: string, listing: Listing | null) {
		super(message);
		this.listing = listing;
	}
}

export async function getFeed(signal?: AbortSignal): Promise<Listing[]> {
	const response = await fetch("/api/feed", { signal, credentials: "include" });
	const data = await readJson<{ listings: Listing[] }>(response);
	return data.listings;
}

export async function claimListing(id: string, pickupAt: string): Promise<Listing> {
	const response = await fetch(`/api/donations/${encodeURIComponent(id)}/claim`, {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ pickupAt }),
	});
	if (response.status === 409) {
		const data = (await response.json().catch(() => null)) as { error?: string; listing?: Listing } | null;
		throw new ClaimConflict(data?.error ?? "Another place just claimed this one.", data?.listing ?? null);
	}
	const data = await readJson<{ listing: Listing }>(response);
	return data.listing;
}

export async function releaseListing(id: string): Promise<Listing> {
	const response = await fetch(`/api/donations/${encodeURIComponent(id)}/release`, {
		method: "POST",
		credentials: "include",
	});
	const data = await readJson<{ listing: Listing }>(response);
	return data.listing;
}

export async function getDonorTonight(signal?: AbortSignal): Promise<{ listings: Listing[]; points: number }> {
	const response = await fetch("/api/donor/tonight", { signal, credentials: "include" });
	return readJson<{ listings: Listing[]; points: number }>(response);
}

export const TOP_ALLERGENS = [
	"milk",
	"eggs",
	"fish",
	"shellfish",
	"tree nuts",
	"peanuts",
	"wheat",
	"soybeans",
	"sesame",
] as const;

export type Draft = {
	dish: string;
	servings: number;
	allergens: string[];
	hot: boolean;
	pickUpBy: string;
};

export type DraftResult = {
	draft: Draft | null;
	cached: boolean;
	pickupSpot: string;
	photoKey: string | null;
};

export type NewListing = {
	dish: string;
	servings: number;
	allergens: string[];
	allergensConfirmed: boolean;
	hot: boolean;
	pickUpBy: string;
	pickupSpot: string;
	photoKey: string | null;
};

export type LabelLang = "en" | "es";

export type LabelData = {
	label: {
		id: string;
		status: Listing["status"];
		hot: boolean;
		made_at: string;
		pick_up_by: string;
		eat_by: string;
		pickup_at: string | null;
		donor: { name: string; address: string; pickup_spot: string | null };
		claimer: { name: string } | null;
	};
	lang: LabelLang;
	fallback: boolean;
	content: Record<string, string>;
	canConfirm: boolean;
};

export function labelPath(id: string): string {
	return `/label/${encodeURIComponent(id)}`;
}

export async function getLabel(id: string, lang: LabelLang, signal?: AbortSignal): Promise<LabelData> {
	const response = await fetch(`/api/labels/${encodeURIComponent(id)}?lang=${lang}`, {
		signal,
		credentials: "include",
	});
	return readJson<LabelData>(response);
}

export async function confirmPickup(id: string): Promise<{ listing: Listing; pointsAwarded: number }> {
	const response = await fetch(`/api/donations/${encodeURIComponent(id)}/pickup`, {
		method: "POST",
		credentials: "include",
	});
	return readJson<{ listing: Listing; pointsAwarded: number }>(response);
}

export async function uploadPhoto(photo: Blob, name: string): Promise<string> {
	const form = new FormData();
	form.append("photo", photo, name);
	const response = await fetch("/api/photos", { method: "POST", credentials: "include", body: form });
	const data = await readJson<{ photoKey: string }>(response);
	return data.photoKey;
}

export function photoUrl(photoKey: string): string {
	return `/api/photos/${photoKey}`;
}

export async function getDraft(
	input: { photoKey: string | null; description: string },
	signal?: AbortSignal,
): Promise<DraftResult> {
	const response = await fetch("/api/donor/draft", {
		method: "POST",
		credentials: "include",
		signal,
		headers: { "content-type": "application/json" },
		body: JSON.stringify(input),
	});
	return readJson<DraftResult>(response);
}

export async function postListing(
	listing: NewListing,
): Promise<{ listing: Listing; pointsAwarded: number; points: number; rewards: RewardNews }> {
	const response = await fetch("/api/donor/listings", {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(listing),
	});
	return readJson<{ listing: Listing; pointsAwarded: number; points: number; rewards: RewardNews }>(response);
}

export const DONOR_TYPES = ["Restaurant", "Bakery", "Grocer"] as const;
export const RECIPIENT_TYPES = ["Shelter", "Pantry", "Community fridge"] as const;
export const ACCEPTS = ["Hot meals", "Prepared food", "Bakery", "Produce", "Packaged groceries"] as const;
export const FRIDGE_SPACE = ["No fridge", "A shelf or two", "A full fridge", "Walk-in cooler"] as const;

export type DonorDetails = {
	kind: "donor";
	name: string;
	address: string;
	type: string;
	pickup_spot: string;
	closing_time: string;
};

export type RecipientDetails = {
	kind: "recipient";
	name: string;
	address: string;
	type: string;
	accepts: string[];
	fridge_space: string;
	hours: string;
};

export async function createOrganization(details: DonorDetails | RecipientDetails): Promise<Organization> {
	const response = await fetch("/api/onboarding", {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(details),
	});
	const data = await readJson<{ organization: Organization }>(response);
	return data.organization;
}

export async function getInvitePath(signal?: AbortSignal): Promise<string> {
	const response = await fetch("/api/invite", { credentials: "include", signal });
	const data = await readJson<{ path: string }>(response);
	return data.path;
}

export async function getInvite(token: string, signal?: AbortSignal): Promise<Pick<Organization, "id" | "name" | "type">> {
	const response = await fetch(`/api/join/${encodeURIComponent(token)}`, { credentials: "include", signal });
	const data = await readJson<{ organization: Pick<Organization, "id" | "name" | "type"> }>(response);
	return data.organization;
}

export async function acceptInvite(token: string): Promise<Organization> {
	const response = await fetch(`/api/join/${encodeURIComponent(token)}`, { method: "POST", credentials: "include" });
	const data = await readJson<{ organization: Organization }>(response);
	return data.organization;
}

export type Impact = {
	month: string;
	monthLabel: string;
	inProgress: boolean;
	previousMonth: string | null;
	nextMonth: string | null;
	today: string;
	stats: { donations: number; pickedUp: number; pounds: number; meals: number; onTimeRate: number | null };
	nights: { day: string; dishes: string[] }[];
	points: number;
	level: { level: number; intoLevel: number; perLevel: number };
	badges: {
		id: string;
		name: string;
		description: string;
		goal: number;
		progress: number;
		earnedAt: string | null;
	}[];
	week: string;
	missions: {
		id: string;
		title: string;
		detail: string;
		progress: number;
		goal: number;
		done: boolean;
		points: number;
	}[];
};

export type ImpactSummary = { text: string | null; cached: boolean; model: string | null };

export async function getImpact(month: string | null, signal?: AbortSignal): Promise<Impact> {
	const query = month ? `?month=${encodeURIComponent(month)}` : "";
	const response = await fetch(`/api/donor/impact${query}`, { credentials: "include", signal });
	return readJson<Impact>(response);
}

export async function getImpactSummary(month: string, signal?: AbortSignal): Promise<ImpactSummary> {
	const response = await fetch(`/api/donor/impact/summary?month=${encodeURIComponent(month)}`, {
		credentials: "include",
		signal,
	});
	return readJson<ImpactSummary>(response);
}

export type WindowSticker = { name: string; type: string; earnedAt: string };

export async function getWindowSticker(id: string, signal?: AbortSignal): Promise<WindowSticker> {
	const response = await fetch(`/api/stickers/${encodeURIComponent(id)}`, { signal });
	return readJson<WindowSticker>(response);
}

export function windowStickerPath(organizationId: string): string {
	return `/sticker/${encodeURIComponent(organizationId)}`;
}
