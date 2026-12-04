import type { DonationStatus, Listing, Organization, OrganizationKind } from "./types";

const ACCOUNT_ORDER = [
	"marlows-kitchen",
	"little-loaf",
	"saffron-house",
	"greenway-market",
	"hope-house",
	"eastside-pantry",
	"elm-street-fridge",
];

const ORGANIZATION_COLUMNS = `id, name, kind, type, address, lat, lng, pickup_spot, hours, accepts`;

function asKind(value: unknown): OrganizationKind {
	if (value === "donor" || value === "recipient") return value;
	throw new Error("Unknown organization kind");
}

function asOrganization(row: Record<string, unknown>): Organization {
	return {
		id: String(row.id),
		name: String(row.name),
		kind: asKind(row.kind),
		type: String(row.type),
		address: String(row.address),
		lat: Number(row.lat),
		lng: Number(row.lng),
		pickup_spot: row.pickup_spot == null ? null : String(row.pickup_spot),
		hours: row.hours == null ? null : String(row.hours),
		accepts: row.accepts == null ? null : String(row.accepts),
	};
}

export async function listOrganizations(db: D1Database): Promise<Organization[]> {
	const { results } = await db
		.prepare(`SELECT ${ORGANIZATION_COLUMNS} FROM organizations`)
		.all<Record<string, unknown>>();
	return results
		.map(asOrganization)
		.sort((a, b) => ACCOUNT_ORDER.indexOf(a.id) - ACCOUNT_ORDER.indexOf(b.id));
}

export async function findOrganization(
	db: D1Database,
	id: string,
): Promise<Organization | null> {
	const row = await db
		.prepare(`SELECT ${ORGANIZATION_COLUMNS} FROM organizations WHERE id = ?`)
		.bind(id)
		.first<Record<string, unknown>>();
	return row ? asOrganization(row) : null;
}

export async function resetDemoData(
	db: D1Database,
	resetSql: string,
	seedSql: string,
	tonightSql: string,
): Promise<void> {
	await db.exec(resetSql);
	await db.exec(seedSql);
	await db.exec(tonightSql);
}

const LISTING_SELECT = `
SELECT d.id, d.dish, d.servings, d.allergens, d.allergens_confirmed, d.hot, d.pick_up_by,
  d.status, d.pickup_at, d.created_at,
  o.id AS donor_id, o.name AS donor_name, o.type AS donor_type, o.address AS donor_address,
  o.lat AS donor_lat, o.lng AS donor_lng, o.pickup_spot AS donor_pickup_spot,
  c.id AS claimer_id, c.name AS claimer_name
FROM donations d
JOIN organizations o ON o.id = d.donor_id
LEFT JOIN organizations c ON c.id = d.claimed_by`;

function asStatus(value: unknown): DonationStatus {
	if (value === "open" || value === "claimed" || value === "picked_up") return value;
	throw new Error("Unknown donation status");
}

function asAllergens(value: unknown): string[] {
	try {
		const parsed = JSON.parse(String(value)) as unknown;
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
}

function asListing(row: Record<string, unknown>): Listing {
	return {
		id: String(row.id),
		dish: String(row.dish),
		servings: Number(row.servings),
		allergens: asAllergens(row.allergens),
		allergens_confirmed: Number(row.allergens_confirmed) === 1,
		hot: Number(row.hot) === 1,
		pick_up_by: String(row.pick_up_by),
		status: asStatus(row.status),
		pickup_at: row.pickup_at == null ? null : String(row.pickup_at),
		created_at: String(row.created_at),
		donor: {
			id: String(row.donor_id),
			name: String(row.donor_name),
			type: String(row.donor_type),
			address: String(row.donor_address),
			lat: Number(row.donor_lat),
			lng: Number(row.donor_lng),
			pickup_spot: row.donor_pickup_spot == null ? null : String(row.donor_pickup_spot),
		},
		claimer:
			row.claimer_id == null ? null : { id: String(row.claimer_id), name: String(row.claimer_name) },
	};
}

const HOUR = 60 * 60 * 1000;

/** Open food that can still be picked up, plus what this recipient has claimed tonight. */
export async function listFeed(db: D1Database, recipientId: string, now = Date.now()): Promise<Listing[]> {
	const { results } = await db
		.prepare(
			`${LISTING_SELECT} WHERE d.status = 'open' OR (d.status = 'claimed' AND d.claimed_by = ?)`,
		)
		.bind(recipientId)
		.all<Record<string, unknown>>();
	return results
		.map(asListing)
		.filter((listing) =>
			listing.status === "open"
				? Date.parse(listing.pick_up_by) > now
				: Date.parse(listing.pickup_at ?? listing.pick_up_by) > now - 3 * HOUR,
		)
		.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export async function listDonorTonight(db: D1Database, donorId: string, now = Date.now()): Promise<Listing[]> {
	const { results } = await db
		.prepare(`${LISTING_SELECT} WHERE d.donor_id = ? ORDER BY d.created_at DESC LIMIT 20`)
		.bind(donorId)
		.all<Record<string, unknown>>();
	return results.map(asListing).filter((listing) => Date.parse(listing.created_at) > now - 18 * HOUR);
}

export async function findListing(db: D1Database, id: string): Promise<Listing | null> {
	const row = await db
		.prepare(`${LISTING_SELECT} WHERE d.id = ?`)
		.bind(id)
		.first<Record<string, unknown>>();
	return row ? asListing(row) : null;
}

export async function donorPoints(db: D1Database, donorId: string): Promise<number> {
	const row = await db
		.prepare(`SELECT COALESCE(SUM(points), 0) AS total FROM points_events WHERE donor_id = ?`)
		.bind(donorId)
		.first<{ total: number }>();
	return Number(row?.total ?? 0);
}

/** True only for the one request whose update flipped the row from open to claimed. */
export async function claimDonation(
	db: D1Database,
	id: string,
	recipientId: string,
	pickupAt: string,
): Promise<boolean> {
	const result = await db
		.prepare(
			`UPDATE donations SET status = 'claimed', claimed_by = ?, pickup_at = ? WHERE id = ? AND status = 'open'`,
		)
		.bind(recipientId, pickupAt, id)
		.run();
	return result.meta.changes === 1;
}

export async function releaseDonation(db: D1Database, id: string, recipientId: string): Promise<boolean> {
	const result = await db
		.prepare(
			`UPDATE donations SET status = 'open', claimed_by = NULL, pickup_at = NULL WHERE id = ? AND status = 'claimed' AND claimed_by = ?`,
		)
		.bind(id, recipientId)
		.run();
	return result.meta.changes === 1;
}

type TestDish = { dish: string; servings: number; allergens: string[]; hot: boolean; minutes: number };

const TEST_DISHES: Record<string, TestDish[]> = {
	Restaurant: [
		{ dish: "Tomato basil soup", servings: 12, allergens: ["milk"], hot: true, minutes: 95 },
		{ dish: "Roasted chicken and rice", servings: 10, allergens: [], hot: true, minutes: 40 },
		{ dish: "Vegetable lasagna", servings: 8, allergens: ["milk", "wheat"], hot: true, minutes: 120 },
	],
	Bakery: [
		{ dish: "Sourdough loaves", servings: 14, allergens: ["wheat"], hot: false, minutes: 150 },
		{ dish: "Morning buns and scones", servings: 18, allergens: ["wheat", "milk", "eggs"], hot: false, minutes: 45 },
	],
	Grocer: [
		{ dish: "Salad greens and ripe fruit", servings: 20, allergens: [], hot: false, minutes: 180 },
		{ dish: "Yogurt cups and cheese", servings: 16, allergens: ["milk"], hot: false, minutes: 50 },
	],
};

/** A listing for testing the feed before the donor chat exists. */
export async function createTestDonation(db: D1Database, donor: Organization, now = Date.now()) {
	const dishes = TEST_DISHES[donor.type] ?? TEST_DISHES.Restaurant;
	const count = await db
		.prepare(`SELECT COUNT(*) AS n FROM donations WHERE donor_id = ?`)
		.bind(donor.id)
		.first<{ n: number }>();
	const pick = dishes[Number(count?.n ?? 0) % dishes.length];
	const id = `don-${crypto.randomUUID()}`;
	const createdAt = new Date(now).toISOString();
	await db.batch([
		db
			.prepare(
				`INSERT INTO donations (id, donor_id, dish, servings, allergens, allergens_confirmed, hot, pick_up_by, photo_key, status, claimed_by, pickup_at, created_at)
VALUES (?, ?, ?, ?, ?, 1, ?, ?, NULL, 'open', NULL, NULL, ?)`,
			)
			.bind(
				id,
				donor.id,
				pick.dish,
				pick.servings,
				JSON.stringify(pick.allergens),
				pick.hot ? 1 : 0,
				new Date(now + pick.minutes * 60 * 1000).toISOString(),
				createdAt,
			),
		db
			.prepare(`INSERT INTO points_events (id, donor_id, reason, points, created_at) VALUES (?, ?, 'complete_listing', 10, ?)`)
			.bind(`pts-listing-${id}`, donor.id, createdAt),
	]);
	return id;
}
