import type { Organization, OrganizationKind } from "./types";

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
): Promise<void> {
	await db.exec(resetSql);
	await db.exec(seedSql);
}
