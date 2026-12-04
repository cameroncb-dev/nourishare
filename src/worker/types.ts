export type AppBindings = Env & {
	COOKIE_SECRET?: string;
	RESET_SECRET?: string;
};

export type AppEnv = {
	Bindings: AppBindings;
};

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
