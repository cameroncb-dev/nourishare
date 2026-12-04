import { writeFileSync } from "node:fs";

const donorId = "marlows-kitchen";

const organizations = [
	["marlows-kitchen", "Marlow's Kitchen", "donor", "Restaurant", "184 Hope Street, Providence, RI", 41.8302, -71.4005, "Side door on Hope Street", "Tuesday to Sunday, 4pm to 9pm", null],
	["little-loaf", "Little Loaf Bakery", "donor", "Bakery", "42 Wickenden Street, Providence, RI", 41.8188, -71.4062, "Bakery counter after close", "Wednesday to Sunday, 7am to 4pm", null],
	["saffron-house", "Saffron House", "donor", "Restaurant", "91 Thayer Street, Providence, RI", 41.8268, -71.4001, "Kitchen alley off Thayer Street", "Tuesday to Sunday, 5pm to 10pm", null],
	["greenway-market", "Greenway Market", "donor", "Grocer", "210 Brook Street, Providence, RI", 41.8275, -71.3978, "Loading dock on Brook Street", "Every day, 8am to 8pm", null],
	["hope-house", "Hope House", "recipient", "Shelter", "15 Benefit Street, Providence, RI", 41.8246, -71.408, "Front desk, then the kitchen", "Every day, 7am to 9pm", "Hot meals, prepared food, and bakery"],
	["eastside-pantry", "Eastside Pantry", "recipient", "Pantry", "77 Ives Street, Providence, RI", 41.829, -71.399, "Side entrance on Ives Street", "Monday to Saturday, 10am to 6pm", "Packaged groceries, bread, and produce"],
	["elm-street-fridge", "Elm Street Community Fridge", "recipient", "Community fridge", "8 Elm Street, Providence, RI", 41.822, -71.4045, "The fridge on the Elm Street porch", "Open all day", "Sealed meals and labeled bakery"],
];

// A month of Marlow's leftovers, closed Mondays, ending the night before the demo.
const donations = [
	row("2026-11-04", "20:40", "21:30", "21:05", "Roasted chicken and root vegetables", 14, [], 1, 1, "hope-house"),
	row("2026-11-06", "20:50", "21:40", "21:15", "Vegetable lasagna", 10, ["milk", "wheat"], 1, 1, "hope-house"),
	row("2026-11-07", "20:35", "21:30", "21:00", "Tomato basil soup", 18, [], 1, 1, "hope-house"),
	row("2026-11-08", "20:55", "21:45", "21:20", "Herb roasted salmon", 8, ["fish"], 1, 1, "hope-house"),
	row("2026-11-11", "21:05", "21:50", "21:28", "Mushroom risotto", 12, ["milk"], 1, 1, "hope-house"),
	row("2026-11-12", "20:45", "21:40", "21:10", "Turkey chili", 16, [], 1, 1, "hope-house"),
	row("2026-11-14", "20:30", "21:20", "21:05", "Lemon herb chicken", 11, [], 1, 1, "eastside-pantry"),
	row("2026-11-15", "20:25", "21:15", "20:55", "Butternut squash soup", 20, [], 1, 1, "hope-house"),
	row("2026-11-18", "21:00", "21:45", "21:22", "Baked ziti", 15, ["milk", "wheat"], 1, 1, "hope-house"),
	row("2026-11-19", "20:40", "21:30", "21:00", "Ginger carrot soup", 12, [], 1, 1, "hope-house"),
	row("2026-11-21", "20:50", "21:30", "21:55", "Beef stew", 9, [], 1, 1, "hope-house"),
	row("2026-11-25", "20:20", "21:00", "21:25", "Harvest grain bowl", 10, ["wheat", "sesame"], 1, 0, "eastside-pantry"),
	row("2026-11-27", "19:30", "21:00", "20:10", "Thanksgiving vegetable sides", 22, ["milk", "wheat"], 1, 1, "hope-house"),
	row("2026-11-28", "20:15", "21:00", "20:40", "Apple crisp", 8, ["wheat", "milk"], 1, 0, "elm-street-fridge"),
	row("2026-12-01", "20:45", "21:40", "21:10", "Chicken pot pie", 12, ["wheat", "milk"], 1, 1, "hope-house"),
	row("2026-12-02", "20:35", "21:30", "21:00", "Lentil soup", 16, [], 1, 1, "eastside-pantry"),
	row("2026-12-03", "20:50", "21:40", "21:15", "Herb pasta primavera", 9, ["wheat"], 0, 1, "hope-house"),
];

function row(day, created, by, pickup, dish, servings, allergens, confirmed, hot, claimedBy) {
	return {
		id: `don-${day.replaceAll("-", "")}`,
		day,
		dish,
		servings,
		allergens,
		confirmed,
		hot,
		created: `${day}T${created}:00-05:00`,
		by: `${day}T${by}:00-05:00`,
		pickup: `${day}T${pickup}:00-05:00`,
		claimedBy,
	};
}

function sql(value) {
	if (value === null || value === undefined) return "NULL";
	if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
	return `'${String(value).replaceAll("'", "''")}'`;
}

function weekday(day) {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}

function weekMonday(day) {
	const [year, month, date] = day.split("-").map(Number);
	const utc = new Date(Date.UTC(year, month - 1, date));
	const dayOfWeek = utc.getUTCDay();
	const delta = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
	utc.setUTCDate(utc.getUTCDate() + delta);
	return utc.toISOString().slice(0, 10);
}

function addDays(day, count) {
	const [year, month, date] = day.split("-").map(Number);
	const utc = new Date(Date.UTC(year, month - 1, date));
	utc.setUTCDate(utc.getUTCDate() + count);
	return utc.toISOString().slice(0, 10);
}

const allowed = new Set(["milk", "eggs", "fish", "shellfish", "tree nuts", "peanuts", "wheat", "soybeans", "sesame"]);
for (const donation of donations) {
	if (weekday(donation.day) === 1) throw new Error(`Marlow's is closed Monday (${donation.day})`);
	for (const allergen of donation.allergens) {
		if (!allowed.has(allergen)) throw new Error(`Unexpected allergen ${allergen}`);
	}
	const onTime = donation.pickup <= donation.by;
	donation.onTime = onTime;
}

const weeks = new Map();
for (const donation of donations) {
	const week = weekMonday(donation.day);
	if (!weeks.has(week)) weeks.set(week, []);
	weeks.get(week).push(donation);
}

const points = [];
const missions = [];
for (const donation of donations) {
	points.push({
		id: `pts-listing-${donation.id}`,
		reason: "complete_listing",
		points: 10,
		created_at: donation.created,
	});
	if (donation.onTime) {
		points.push({
			id: `pts-ontime-${donation.id}`,
			reason: "on_time_handoff",
			points: 5,
			created_at: donation.pickup,
		});
	}
}

for (const [week, items] of weeks) {
	const confirmed = items.filter((item) => item.confirmed === 1).length;
	const onTime = items.filter((item) => item.onTime).length;
	missions.push(
		{ week, mission: "different_nights", progress: items.length, goal: 3 },
		{ week, mission: "allergens_every_post", progress: confirmed, goal: items.length },
		{ week, mission: "on_time_pickups", progress: onTime, goal: 5 },
	);
	if (items.length >= 3) {
		points.push({
			id: `pts-mission-nights-${week}`,
			reason: "mission_different_nights",
			points: 50,
			created_at: items[2].created,
		});
	}
	if (confirmed === items.length) {
		points.push({
			id: `pts-mission-allergens-${week}`,
			reason: "mission_allergens_every_post",
			points: 50,
			created_at: items[items.length - 1].created,
		});
	}
	if (onTime >= 5) {
		throw new Error(`Week ${week} unexpectedly finished on-time pickups`);
	}
}

const confirmedDonations = donations.filter((item) => item.confirmed === 1);
if (confirmedDonations.length < 10) throw new Error("Need 10 confirmed allergen listings for Allergen pro");
if (donations.length >= 20) throw new Error("Zero-waste partner should still be ahead of them");

const days = donations.map((item) => item.day);
let streak = 1;
let streakDay = null;
for (let index = 1; index < days.length; index += 1) {
	if (days[index] === addDays(days[index - 1], 1)) {
		streak += 1;
		if (streak === 3 && streakDay === null) streakDay = days[index];
	} else {
		streak = 1;
	}
}
if (streakDay !== "2026-11-08") throw new Error(`Expected first 3-night streak on Nov 8, got ${streakDay}`);

const novemberCount = donations.filter((item) => item.day.startsWith("2026-11")).length;
const summary = `In November, Marlow's Kitchen sent ${novemberCount} leftover dishes down the street, and shelters picked them up while they were still good to eat.`;

const lines = [];
for (const org of organizations) {
	lines.push(
		`INSERT INTO organizations (id, name, kind, type, address, lat, lng, pickup_spot, hours, accepts) VALUES (${org.map(sql).join(", ")});`,
	);
}
for (const donation of donations) {
	lines.push(
		`INSERT INTO donations (id, donor_id, dish, servings, allergens, allergens_confirmed, hot, pick_up_by, photo_key, status, claimed_by, pickup_at, created_at) VALUES (${[
			donation.id,
			donorId,
			donation.dish,
			donation.servings,
			JSON.stringify(donation.allergens),
			donation.confirmed,
			donation.hot,
			donation.by,
			null,
			"picked_up",
			donation.claimedBy,
			donation.pickup,
			donation.created,
		].map(sql).join(", ")});`,
	);
}
for (const event of points) {
	lines.push(
		`INSERT INTO points_events (id, donor_id, reason, points, created_at) VALUES (${[event.id, donorId, event.reason, event.points, event.created_at].map(sql).join(", ")});`,
	);
}
const badges = [
	["first_share", donations[0].created],
	["three_night_streak", donations.find((item) => item.day === streakDay).created],
	["allergen_pro", confirmedDonations[9].created],
];
for (const [badge, earned] of badges) {
	lines.push(
		`INSERT INTO badges (donor_id, badge, earned_at) VALUES (${[donorId, badge, earned].map(sql).join(", ")});`,
	);
}
for (const mission of missions) {
	lines.push(
		`INSERT INTO missions (donor_id, week, mission, progress, goal) VALUES (${[donorId, mission.week, mission.mission, mission.progress, mission.goal].map(sql).join(", ")});`,
	);
}
lines.push(
	`INSERT INTO impact_summaries (donor_id, month, "text", created_at) VALUES (${[donorId, "2026-11", summary, "2026-12-01T09:00:00-05:00"].map(sql).join(", ")});`,
);

const totalPoints = points.reduce((sum, event) => sum + event.points, 0);
console.log(
	JSON.stringify(
		{
			organizations: organizations.length,
			donations: donations.length,
			november: novemberCount,
			onTime: donations.filter((item) => item.onTime).length,
			confirmed: confirmedDonations.length,
			points: totalPoints,
			badges: badges.map(([badge]) => badge),
			missions: missions.length,
			summary,
		},
		null,
		2,
	),
);

writeFileSync(new URL("../src/worker/seed.sql", import.meta.url), `${lines.join("\n")}\n`);
