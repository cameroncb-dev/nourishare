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
	donor: Pick<Organization, "id" | "name" | "type" | "address" | "lat" | "lng" | "pickup_spot">;
	claimer: Pick<Organization, "id" | "name"> | null;
};

export type LiveEvent = {
	type: "posted" | "claimed" | "released";
	listing: Listing;
	donorPoints: number;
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

export async function postTestListing(): Promise<Listing> {
	const response = await fetch("/api/donor/test-listing", { method: "POST", credentials: "include" });
	const data = await readJson<{ listing: Listing }>(response);
	return data.listing;
}
