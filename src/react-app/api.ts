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
