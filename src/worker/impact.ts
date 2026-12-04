import {
	BADGES,
	MISSIONS,
	POINTS_PER_LEVEL,
	POUNDS_PER_MEAL,
	POUNDS_PER_SERVING,
	badgeStates,
	isOnTime,
	localDay,
	loadDonations,
	missionPointsId,
	missionStates,
	weekOf,
	type DonationFacts,
} from "./rewards";

export type MonthStats = {
	donations: number;
	pickedUp: number;
	pounds: number;
	meals: number;
	onTimeRate: number | null;
};

export function monthStats(donations: DonationFacts[]): MonthStats {
	const pickedUp = donations.filter((donation) => donation.status === "picked_up");
	const pounds = Math.round(pickedUp.reduce((sum, donation) => sum + donation.servings, 0) * POUNDS_PER_SERVING);
	return {
		donations: donations.length,
		pickedUp: pickedUp.length,
		pounds,
		meals: Math.round(pounds / POUNDS_PER_MEAL),
		onTimeRate: pickedUp.length ? Math.round((pickedUp.filter(isOnTime).length / pickedUp.length) * 100) : null,
	};
}

export function monthLabel(month: string): string {
	const [year, monthNumber] = month.split("-").map(Number);
	return new Date(Date.UTC(year, monthNumber - 1, 15)).toLocaleDateString("en-US", {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
}

function shiftMonth(month: string, count: number): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(Date.UTC(year, monthNumber - 1 + count, 1));
	return date.toISOString().slice(0, 7);
}

/** The latest moment anything in this month changed, so a cached summary older than it is stale. */
export function lastActivity(donations: DonationFacts[]): number {
	let latest = 0;
	for (const donation of donations) {
		latest = Math.max(latest, donation.created, donation.pickup_at ? Date.parse(donation.pickup_at) : 0);
	}
	return latest;
}

export async function monthDonations(db: D1Database, donorId: string, month: string) {
	const all = await loadDonations(db, donorId);
	return { all, inMonth: all.filter((donation) => donation.day.startsWith(month)) };
}

export async function impactDashboard(db: D1Database, donorId: string, requestedMonth: string | null, now = Date.now()) {
	const today = localDay(now);
	const currentMonth = today.slice(0, 7);
	const { all } = await monthDonations(db, donorId, currentMonth);
	const firstMonth = all[0]?.day.slice(0, 7) ?? currentMonth;
	const month =
		requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth >= firstMonth && requestedMonth <= currentMonth
			? requestedMonth
			: currentMonth;
	const inMonth = all.filter((donation) => donation.day.startsWith(month));

	const nights = new Map<string, { day: string; dishes: string[] }>();
	for (const donation of inMonth) {
		const night = nights.get(donation.day) ?? { day: donation.day, dishes: [] };
		night.dishes.push(donation.dish);
		nights.set(donation.day, night);
	}

	const [pointsRow, badgeRows, pointRows] = await Promise.all([
		db
			.prepare(`SELECT COALESCE(SUM(points), 0) AS total FROM points_events WHERE donor_id = ?`)
			.bind(donorId)
			.first<{ total: number }>(),
		db
			.prepare(`SELECT badge, earned_at FROM badges WHERE donor_id = ?`)
			.bind(donorId)
			.all<{ badge: string; earned_at: string }>(),
		db
			.prepare(`SELECT id FROM points_events WHERE donor_id = ? AND id LIKE 'pts-mission-%'`)
			.bind(donorId)
			.all<{ id: string }>(),
	]);
	const points = Number(pointsRow?.total ?? 0);
	const earned = new Map(badgeRows.results.map((row) => [row.badge, row.earned_at]));
	const missionPoints = new Set(pointRows.results.map((row) => row.id));

	const week = weekOf(today);
	const weekMissions = missionStates(all.filter((donation) => weekOf(donation.day) === week));
	const progress = new Map(badgeStates(all).map((badge) => [badge.id, badge.progress]));

	return {
		month,
		monthLabel: monthLabel(month),
		inProgress: month === currentMonth,
		previousMonth: month > firstMonth ? shiftMonth(month, -1) : null,
		nextMonth: month < currentMonth ? shiftMonth(month, 1) : null,
		today,
		stats: monthStats(inMonth),
		nights: [...nights.values()],
		points,
		level: {
			level: Math.floor(points / POINTS_PER_LEVEL) + 1,
			intoLevel: points % POINTS_PER_LEVEL,
			perLevel: POINTS_PER_LEVEL,
		},
		badges: BADGES.map((badge) => ({
			id: badge.id,
			name: badge.name,
			description: badge.description,
			goal: badge.goal,
			progress: progress.get(badge.id) ?? 0,
			earnedAt: earned.get(badge.id) ?? null,
		})),
		week,
		missions: MISSIONS.map((mission) => {
			const state = weekMissions.find((item) => item.id === mission.id);
			return {
				id: mission.id,
				title: mission.title,
				detail: mission.detail,
				progress: state?.progress ?? 0,
				goal: state?.goal ?? 0,
				done: missionPoints.has(missionPointsId(donorId, week, mission.id)),
				points: 50,
			};
		}),
	};
}
