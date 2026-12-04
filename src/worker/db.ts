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

const ORGANIZATION_COLUMNS = `id, name, kind, type, address, lat, lng, pickup_spot, hours, accepts, closing_time, fridge_space`;

/** Demo accounts first in their usual order, then places that joined through onboarding. */
function accountRank(id: string): number {
	const index = ACCOUNT_ORDER.indexOf(id);
	return index === -1 ? ACCOUNT_ORDER.length : index;
}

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
		closing_time: row.closing_time == null ? null : String(row.closing_time),
		fridge_space: row.fridge_space == null ? null : String(row.fridge_space),
	};
}

export async function listOrganizations(db: D1Database): Promise<Organization[]> {
	const { results } = await db
		.prepare(`SELECT ${ORGANIZATION_COLUMNS} FROM organizations`)
		.all<Record<string, unknown>>();
	return results
		.map(asOrganization)
		.sort((a, b) => accountRank(a.id) - accountRank(b.id));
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
  o.lat AS donor_lat, o.lng AS donor_lng, COALESCE(d.pickup_spot, o.pickup_spot) AS donor_pickup_spot,
  d.photo_key,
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
		photo_key: row.photo_key == null ? null : String(row.photo_key),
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

export async function readCachedDraft(db: D1Database, photoHash: string, model: string): Promise<unknown> {
	const row = await db
		.prepare(`SELECT content FROM ai_drafts WHERE photo_hash = ? AND model = ?`)
		.bind(photoHash, model)
		.first<{ content: string }>();
	if (!row) return null;
	try {
		return JSON.parse(row.content) as unknown;
	} catch {
		return null;
	}
}

export async function saveCachedDraft(db: D1Database, photoHash: string, model: string, draft: unknown) {
	await db
		.prepare(`INSERT OR IGNORE INTO ai_drafts (photo_hash, model, content, created_at) VALUES (?, ?, ?, ?)`)
		.bind(photoHash, model, JSON.stringify(draft), new Date().toISOString())
		.run();
}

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

/** A listing is complete when every field is filled and the kitchen confirmed the allergens. */
export function isCompleteListing(listing: NewListing): boolean {
	return (
		listing.dish.length > 0 &&
		listing.servings > 0 &&
		listing.pickUpBy.length > 0 &&
		listing.pickupSpot.length > 0 &&
		listing.allergensConfirmed
	);
}

export async function createListing(db: D1Database, donorId: string, listing: NewListing, now = Date.now()) {
	const id = `don-${crypto.randomUUID()}`;
	const createdAt = new Date(now).toISOString();
	const complete = isCompleteListing(listing);
	const statements = [
		db
			.prepare(
				`INSERT INTO donations (id, donor_id, dish, servings, allergens, allergens_confirmed, hot, pick_up_by, photo_key, pickup_spot, status, claimed_by, pickup_at, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, NULL, ?)`,
			)
			.bind(
				id,
				donorId,
				listing.dish,
				listing.servings,
				JSON.stringify(listing.allergens),
				listing.allergensConfirmed ? 1 : 0,
				listing.hot ? 1 : 0,
				listing.pickUpBy,
				listing.photoKey,
				listing.pickupSpot,
				createdAt,
			),
	];
	if (complete) {
		statements.push(
			db
				.prepare(
					`INSERT INTO points_events (id, donor_id, reason, points, created_at) VALUES (?, ?, 'complete_listing', 10, ?)`,
				)
				.bind(`pts-listing-${id}`, donorId, createdAt),
		);
	}
	await db.batch(statements);
	return { id, pointsAwarded: complete ? 10 : 0 };
}

export async function readLabelTranslation(db: D1Database, donationId: string, lang: string): Promise<string | null> {
	const row = await db
		.prepare(`SELECT content FROM label_translations WHERE donation_id = ? AND lang = ?`)
		.bind(donationId, lang)
		.first<{ content: string }>();
	return row?.content ?? null;
}

export async function saveLabelTranslation(db: D1Database, donationId: string, lang: string, content: unknown) {
	await db
		.prepare(`INSERT OR IGNORE INTO label_translations (donation_id, lang, content, created_at) VALUES (?, ?, ?, ?)`)
		.bind(donationId, lang, JSON.stringify(content), new Date().toISOString())
		.run();
}

/**
 * Marks a claimed listing picked up, once. Awards +5 when the handoff is on or before pick-up-by.
 * Returns null when the listing wasn't in the claimed state.
 */
export async function confirmPickup(
	db: D1Database,
	listing: Listing,
	now = Date.now(),
): Promise<{ pointsAwarded: number } | null> {
	const pickedUpAt = new Date(now).toISOString();
	const result = await db
		.prepare(`UPDATE donations SET status = 'picked_up', pickup_at = ? WHERE id = ? AND status = 'claimed'`)
		.bind(pickedUpAt, listing.id)
		.run();
	if (result.meta.changes !== 1) return null;
	if (now > Date.parse(listing.pick_up_by)) return { pointsAwarded: 0 };
	await db
		.prepare(
			`INSERT OR IGNORE INTO points_events (id, donor_id, reason, points, created_at) VALUES (?, ?, 'on_time_handoff', 5, ?)`,
		)
		.bind(`pts-ontime-${listing.id}`, listing.donor.id, pickedUpAt)
		.run();
	return { pointsAwarded: 5 };
}

export type NewOrganization = Omit<Organization, "id" | "lat" | "lng">;

/** No geocoding service, so new places get a stable spot near the demo neighborhood. */
function placeNearby(seed: string): { lat: number; lng: number } {
	let hash = 0;
	for (const character of seed) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
	const angle = ((hash % 360) * Math.PI) / 180;
	const distance = 0.002 + ((hash >>> 9) % 40) / 10000;
	return { lat: 41.8255 + Math.sin(angle) * distance, lng: -71.4025 + Math.cos(angle) * distance };
}

export async function createOrganization(db: D1Database, details: NewOrganization): Promise<Organization> {
	const slug = details.name
		.toLowerCase()
		.normalize("NFKD")
		.replace(/['\u2019]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 40);
	const id = `${slug || "place"}-${crypto.randomUUID().slice(0, 6)}`;
	const { lat, lng } = placeNearby(id);
	await db
		.prepare(
			`INSERT INTO organizations (id, name, kind, type, address, lat, lng, pickup_spot, hours, accepts, closing_time, fridge_space)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			id,
			details.name,
			details.kind,
			details.type,
			details.address,
			lat,
			lng,
			details.pickup_spot,
			details.hours,
			details.accepts,
			details.closing_time,
			details.fridge_space,
		)
		.run();
	const created = await findOrganization(db, id);
	if (!created) throw new Error("Organization was not saved");
	return created;
}

export async function readImpactSummary(
	db: D1Database,
	donorId: string,
	month: string,
): Promise<{ text: string; created_at: string } | null> {
	return db
		.prepare(`SELECT "text" AS text, created_at FROM impact_summaries WHERE donor_id = ? AND month = ?`)
		.bind(donorId, month)
		.first<{ text: string; created_at: string }>();
}

export async function saveImpactSummary(db: D1Database, donorId: string, month: string, text: string) {
	await db
		.prepare(
			`INSERT INTO impact_summaries (donor_id, month, "text", created_at) VALUES (?, ?, ?, ?)
ON CONFLICT (donor_id, month) DO UPDATE SET "text" = excluded."text", created_at = excluded.created_at`,
		)
		.bind(donorId, month, text, new Date().toISOString())
		.run();
}
