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

// A month of Marlow's leftovers, as nights before the day the seed runs (-1 is last night),
// so the sample history always ends the night before the demo. Dates are Providence local time.
const donations = [
	row(-30, "20:40", "21:30", "21:05", "Roasted chicken and root vegetables", 14, [], 1, 1, "hope-house"),
	row(-28, "20:50", "21:40", "21:15", "Vegetable lasagna", 10, ["milk", "wheat"], 1, 1, "hope-house"),
	row(-27, "20:35", "21:30", "21:00", "Tomato basil soup", 18, [], 1, 1, "hope-house"),
	row(-26, "20:55", "21:45", "21:20", "Herb roasted salmon", 8, ["fish"], 1, 1, "hope-house"),
	row(-23, "21:05", "21:50", "21:28", "Mushroom risotto", 12, ["milk"], 1, 1, "hope-house"),
	row(-22, "20:45", "21:40", "21:10", "Turkey chili", 16, [], 1, 1, "hope-house"),
	row(-20, "20:30", "21:20", "21:05", "Lemon herb chicken", 11, [], 1, 1, "eastside-pantry"),
	row(-19, "20:25", "21:15", "20:55", "Butternut squash soup", 20, [], 1, 1, "hope-house"),
	row(-16, "21:00", "21:45", "21:22", "Baked ziti", 15, ["milk", "wheat"], 1, 1, "hope-house"),
	row(-15, "20:40", "21:30", "21:00", "Ginger carrot soup", 12, [], 1, 1, "hope-house"),
	row(-13, "20:50", "21:30", "21:55", "Beef stew", 9, [], 1, 1, "hope-house"),
	row(-12, "20:40", "21:30", "21:10", "Chickpea and spinach curry", 13, [], 1, 1, "elm-street-fridge"),
	row(-10, "20:30", "21:20", "21:00", "Roasted vegetable soup", 14, [], 1, 1, "hope-house"),
	row(-9, "20:20", "21:00", "21:25", "Harvest grain bowl", 10, ["wheat", "sesame"], 1, 0, "eastside-pantry"),
	row(-7, "19:30", "21:00", "20:10", "Roasted vegetable sides", 22, ["milk", "wheat"], 1, 1, "hope-house"),
	row(-6, "20:15", "21:00", "20:40", "Apple crisp", 8, ["wheat", "milk"], 1, 0, "elm-street-fridge"),
	row(-3, "20:45", "21:40", "21:10", "Chicken pot pie", 12, ["wheat", "milk"], 1, 1, "hope-house"),
	row(-2, "20:35", "21:30", "21:00", "Lentil soup", 16, [], 1, 1, "eastside-pantry"),
	row(-1, "20:50", "21:40", "21:15", "Herb pasta primavera", 9, ["wheat"], 0, 1, "hope-house"),
];

/** SQL for "that many days ago at this local time", worked out when the seed runs. */
function at(offset, time) {
	return { sql: `strftime('%Y-%m-%d', 'now', '-5 hours', '${offset} days') || 'T${time}:00-05:00'` };
}

function row(offset, created, by, pickup, dish, servings, allergens, confirmed, hot, claimedBy) {
	return {
		id: `don-hist-${-offset}`,
		offset,
		dish,
		servings,
		allergens,
		confirmed,
		hot,
		created: at(offset, created),
		by: at(offset, by),
		pickup: at(offset, pickup),
		onTime: pickup <= by,
		claimedBy,
	};
}

function sql(value) {
	if (value === null || value === undefined) return "NULL";
	if (typeof value === "object" && "sql" in value) return value.sql;
	if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
	return `'${String(value).replaceAll("'", "''")}'`;
}

const allowed = new Set(["milk", "eggs", "fish", "shellfish", "tree nuts", "peanuts", "wheat", "soybeans", "sesame"]);
for (const donation of donations) {
	for (const allergen of donation.allergens) {
		if (!allowed.has(allergen)) throw new Error(`Unexpected allergen ${allergen}`);
	}
}

// Points for complete listings and on-time handoffs. Badges, missions, and mission points are
// worked out from these donations by the Worker (src/worker/rewards.ts), the same way as live posts.
const points = [];
for (const donation of donations) {
	if (donation.confirmed === 1) {
		points.push({ id: `pts-listing-${donation.id}`, reason: "complete_listing", points: 10, created_at: donation.created });
	}
	if (donation.onTime) {
		points.push({ id: `pts-ontime-${donation.id}`, reason: "on_time_handoff", points: 5, created_at: donation.pickup });
	}
}

const confirmedDonations = donations.filter((item) => item.confirmed === 1);
if (confirmedDonations.length < 10) throw new Error("Need 10 confirmed allergen listings for Allergen pro");
if (donations.length !== 19) throw new Error("Tonight's first post should be the 20th, for Zero-waste partner");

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
const totalPoints = points.reduce((sum, event) => sum + event.points, 0);
console.log(
	JSON.stringify(
		{
			organizations: organizations.length,
			donations: donations.length,
			onTime: donations.filter((item) => item.onTime).length,
			confirmed: confirmedDonations.length,
			points: totalPoints,
		},
		null,
		2,
	),
);

writeFileSync(new URL("../src/worker/seed.sql", import.meta.url), `${lines.join("\n")}\n`);
