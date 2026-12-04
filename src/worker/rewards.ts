import type { RewardNews } from "./types";

/** Demo kitchens are in Providence, so nights, weeks, and months follow its clock. */
const TIME_ZONE = "America/New_York";
const DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
	timeZone: TIME_ZONE,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

/** Sample data estimate: about a pound of food per serving. Meals use the common 1.2 lb per meal. */
export const POUNDS_PER_SERVING = 1;
export const POUNDS_PER_MEAL = 1.2;
export const POINTS_PER_LEVEL = 150;
export const MISSION_POINTS = 50;

export type DonationFacts = {
	id: string;
	dish: string;
	servings: number;
	allergens_confirmed: boolean;
	status: string;
	pick_up_by: string;
	pickup_at: string | null;
	created_at: string;
	created: number;
	day: string;
};

export const BADGES = [
	{ id: "first_share", name: "First share", description: "Posted your first leftover dish.", goal: 1 },
	{ id: "three_night_streak", name: "3-night streak", description: "Shared food three nights in a row.", goal: 3 },
	{ id: "allergen_pro", name: "Allergen pro", description: "Confirmed allergens on 10 posts.", goal: 10 },
	{
		id: "zero_waste_partner",
		name: "Zero-waste partner",
		description: "Shared food 20 times. Comes with a window sticker.",
		goal: 20,
	},
] as const;

export type BadgeId = (typeof BADGES)[number]["id"];

export const MISSIONS = [
	{ id: "different_nights", title: "Share on 3 different nights", detail: "Post on three nights this week." },
	{
		id: "allergens_every_post",
		title: "Allergens on every post",
		detail: "Confirm allergens on every post, at least three this week.",
	},
	{ id: "on_time_pickups", title: "5 on-time pickups", detail: "Five handoffs on or before the pick-up-by time." },
] as const;

export type MissionId = (typeof MISSIONS)[number]["id"];

export function localDay(iso: string | number): string {
	return DAY_FORMAT.format(new Date(iso));
}

function addDays(day: string, count: number): string {
	const [year, month, date] = day.split("-").map(Number);
	const utc = new Date(Date.UTC(year, month - 1, date + count));
	return utc.toISOString().slice(0, 10);
}

/** Monday of the local week, as YYYY-MM-DD. */
export function weekOf(day: string): string {
	const [year, month, date] = day.split("-").map(Number);
	const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
	return addDays(day, weekday === 0 ? -6 : 1 - weekday);
}

export function isOnTime(donation: Pick<DonationFacts, "status" | "pickup_at" | "pick_up_by">): boolean {
	return (
		donation.status === "picked_up" &&
		donation.pickup_at !== null &&
		Date.parse(donation.pickup_at) <= Date.parse(donation.pick_up_by)
	);
}

export async function loadDonations(db: D1Database, donorId: string): Promise<DonationFacts[]> {
	const { results } = await db
		.prepare(
			`SELECT id, dish, servings, allergens_confirmed, status, pick_up_by, pickup_at, created_at FROM donations WHERE donor_id = ?`,
		)
		.bind(donorId)
		.all<Record<string, unknown>>();
	return results
		.map((row) => {
			const createdAt = String(row.created_at);
			return {
				id: String(row.id),
				dish: String(row.dish),
				servings: Number(row.servings),
				allergens_confirmed: Number(row.allergens_confirmed) === 1,
				status: String(row.status),
				pick_up_by: String(row.pick_up_by),
				pickup_at: row.pickup_at == null ? null : String(row.pickup_at),
				created_at: createdAt,
				created: Date.parse(createdAt),
				day: localDay(createdAt),
			};
		})
		.sort((a, b) => a.created - b.created);
}

type BadgeState = { id: BadgeId; progress: number; earnedAt: string | null };

export function badgeStates(donations: DonationFacts[]): BadgeState[] {
	const confirmed = donations.filter((donation) => donation.allergens_confirmed);
	let streak = 0;
	let best = 0;
	let streakEarned: string | null = null;
	let previousDay: string | null = null;
	for (const donation of donations) {
		if (donation.day === previousDay) continue;
		streak = previousDay && addDays(previousDay, 1) === donation.day ? streak + 1 : 1;
		previousDay = donation.day;
		best = Math.max(best, streak);
		if (streak >= 3 && !streakEarned) streakEarned = donation.created_at;
	}
	return [
		{ id: "first_share", progress: Math.min(donations.length, 1), earnedAt: donations[0]?.created_at ?? null },
		{ id: "three_night_streak", progress: Math.min(best, 3), earnedAt: streakEarned },
		{ id: "allergen_pro", progress: Math.min(confirmed.length, 10), earnedAt: confirmed[9]?.created_at ?? null },
		{
			id: "zero_waste_partner",
			progress: Math.min(donations.length, 20),
			earnedAt: donations[19]?.created_at ?? null,
		},
	];
}

type MissionState = { id: MissionId; progress: number; goal: number; finishedAt: string | null };

export function missionStates(weekDonations: DonationFacts[]): MissionState[] {
	const nights: DonationFacts[] = [];
	for (const donation of weekDonations) {
		if (!nights.some((night) => night.day === donation.day)) nights.push(donation);
	}
	const confirmed = weekDonations.filter((donation) => donation.allergens_confirmed).length;
	const allergenGoal = Math.max(3, weekDonations.length);
	const onTime = weekDonations
		.filter(isOnTime)
		.map((donation) => donation.pickup_at as string)
		.sort((a, b) => Date.parse(a) - Date.parse(b));
	return [
		{
			id: "different_nights",
			progress: Math.min(nights.length, 3),
			goal: 3,
			finishedAt: nights[2]?.created_at ?? null,
		},
		{
			id: "allergens_every_post",
			progress: confirmed,
			goal: allergenGoal,
			finishedAt: confirmed >= allergenGoal ? (weekDonations.at(-1)?.created_at ?? null) : null,
		},
		{ id: "on_time_pickups", progress: Math.min(onTime.length, 5), goal: 5, finishedAt: onTime[4] ?? null },
	];
}

export function missionPointsId(donorId: string, week: string, mission: MissionId): string {
	return `pts-mission-${mission}-${donorId}-${week}`;
}

/**
 * Brings badges, weekly missions, and mission points in line with the donor's donations.
 * Safe to run any number of times: rows use fixed keys, so a badge or +50 is only ever added once.
 * Returns only what this call newly added, so the chat can announce it.
 */
export async function syncRewards(db: D1Database, donorId: string, now = Date.now()): Promise<RewardNews> {
	const donations = await loadDonations(db, donorId);
	const statements: D1PreparedStatement[] = [];
	const kinds: ({ kind: "badge"; id: BadgeId } | { kind: "mission"; id: MissionId } | null)[] = [];

	for (const badge of badgeStates(donations)) {
		if (!badge.earnedAt) continue;
		statements.push(
			db
				.prepare(`INSERT OR IGNORE INTO badges (donor_id, badge, earned_at) VALUES (?, ?, ?)`)
				.bind(donorId, badge.id, badge.earnedAt),
		);
		kinds.push({ kind: "badge", id: badge.id });
	}

	const weeks = new Map<string, DonationFacts[]>();
	weeks.set(weekOf(localDay(now)), []);
	for (const donation of donations) {
		const week = weekOf(donation.day);
		weeks.set(week, [...(weeks.get(week) ?? []), donation]);
	}
	for (const [week, items] of weeks) {
		for (const mission of missionStates(items)) {
			statements.push(
				db
					.prepare(
						`INSERT INTO missions (donor_id, week, mission, progress, goal) VALUES (?, ?, ?, ?, ?)
ON CONFLICT (donor_id, week, mission) DO UPDATE SET progress = excluded.progress, goal = excluded.goal`,
					)
					.bind(donorId, week, mission.id, mission.progress, mission.goal),
			);
			kinds.push(null);
			if (!mission.finishedAt) continue;
			statements.push(
				db
					.prepare(
						`INSERT OR IGNORE INTO points_events (id, donor_id, reason, points, created_at) VALUES (?, ?, ?, ?, ?)`,
					)
					.bind(missionPointsId(donorId, week, mission.id), donorId, `mission_${mission.id}`, MISSION_POINTS, mission.finishedAt),
			);
			kinds.push({ kind: "mission", id: mission.id });
		}
	}

	const news: RewardNews = { badges: [], missions: [] };
	if (statements.length === 0) return news;
	const results = await db.batch(statements);
	results.forEach((result, index) => {
		const kind = kinds[index];
		if (!kind || result.meta.changes !== 1) return;
		if (kind.kind === "badge") {
			const badge = BADGES.find((item) => item.id === kind.id);
			if (badge) news.badges.push({ id: badge.id, name: badge.name });
		} else {
			const mission = MISSIONS.find((item) => item.id === kind.id);
			if (mission) news.missions.push({ id: mission.id, title: mission.title, points: MISSION_POINTS });
		}
	});
	return news;
}
