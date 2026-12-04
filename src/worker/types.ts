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
	closing_time: string | null;
	fridge_space: string | null;
};

export type DonationStatus = "open" | "claimed" | "picked_up";

export type Listing = {
	id: string;
	dish: string;
	servings: number;
	allergens: string[];
	allergens_confirmed: boolean;
	hot: boolean;
	pick_up_by: string;
	status: DonationStatus;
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
