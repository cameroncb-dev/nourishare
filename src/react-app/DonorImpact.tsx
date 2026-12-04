import { useCallback, useEffect, useState } from "react";
import {
	Check,
	ChevronLeft,
	ChevronRight,
	Flame,
	HandHeart,
	Printer,
	Recycle,
	ShieldCheck,
	Sparkles,
	Star,
	type LucideIcon,
} from "lucide-react";
import {
	getImpact,
	getImpactSummary,
	windowStickerPath,
	type Impact,
	type ImpactSummary,
	type LiveEvent,
	type Organization,
} from "./api";
import { LiveBadge } from "./Feed";
import { useLiveRoom } from "./live";

const BADGE_ICONS: Record<string, LucideIcon> = {
	first_share: HandHeart,
	three_night_streak: Flame,
	allergen_pro: ShieldCheck,
	zero_waste_partner: Recycle,
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function shortDay(day: string): string {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
}

function earnedDay(iso: string): string {
	return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function addDays(day: string, count: number): string {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

function SampleChip() {
	return <span className="chip sample-chip">Sample data</span>;
}

function Progress({ value, max, label }: { value: number; max: number; label: string }) {
	const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
	return (
		<div
			className="progress"
			role="progressbar"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={Math.min(value, max)}
		>
			<span style={{ width: `${percent}%` }} />
		</div>
	);
}

function Calendar({ impact }: { impact: Impact }) {
	const [year, month] = impact.month.split("-").map(Number);
	const first = new Date(Date.UTC(year, month - 1, 1));
	const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const lead = (first.getUTCDay() + 6) % 7;
	const nights = new Map(impact.nights.map((night) => [night.day, night.dishes]));
	const cells: (string | null)[] = [
		...Array.from({ length: lead }, () => null),
		...Array.from({ length: days }, (_, index) => `${impact.month}-${String(index + 1).padStart(2, "0")}`),
	];

	return (
		<div className="calendar-wrap">
			<table className="calendar">
				<caption className="visually-hidden">Donation nights in {impact.monthLabel}</caption>
				<thead>
					<tr>
						{WEEKDAYS.map((weekday) => (
							<th key={weekday} scope="col">
								{weekday}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{Array.from({ length: Math.ceil(cells.length / 7) }, (_, row) => (
						<tr key={row}>
							{cells.slice(row * 7, row * 7 + 7).map((day, index) => {
								if (!day) return <td key={`empty-${index}`} />;
								const dishes = nights.get(day);
								const isToday = day === impact.today;
								return (
									<td key={day}>
										<span
											className={`calendar-day${dishes ? " is-night" : ""}${isToday ? " is-today" : ""}`}
											title={dishes ? dishes.join(", ") : undefined}
										>
											<span aria-hidden="true">{Number(day.slice(8))}</span>
											<span className="visually-hidden">
												{shortDay(day)}
												{isToday ? ", today" : ""}
												{dishes ? `, shared ${dishes.join(", ")}` : ""}
											</span>
										</span>
									</td>
								);
							})}
						</tr>
					))}
				</tbody>
			</table>
			<p className="calendar-legend">
				<span className="calendar-key" aria-hidden="true" />
				Donation night
				<span className="calendar-key is-today" aria-hidden="true" />
				Today
			</p>
		</div>
	);
}

export function DonorImpact({ organization }: { organization: Organization }) {
	const [month, setMonth] = useState<string | null>(null);
	const [impact, setImpact] = useState<Impact | null>(null);
	const [summary, setSummary] = useState<ImpactSummary | null>(null);
	const [error, setError] = useState("");

	const load = useCallback(
		(signal?: AbortSignal) =>
			getImpact(month, signal)
				.then((data) => {
					if (signal?.aborted) return;
					setImpact(data);
					setError("");
					return getImpactSummary(data.month, signal).then((next) => {
						if (!signal?.aborted) setSummary(next);
					});
				})
				.catch((loadError: unknown) => {
					if (signal?.aborted) return;
					setError(loadError instanceof Error ? loadError.message : "Your impact didn't load. Please try again.");
				}),
		[month],
	);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	const onEvent = useCallback(
		(event: LiveEvent) => {
			if (event.listing.donor.id === organization.id) void load();
		},
		[organization.id, load],
	);
	const status = useLiveRoom(onEvent, () => void load());

	function changeMonth(next: string | null) {
		if (!next) return;
		setSummary(null);
		setMonth(next);
	}

	const zeroWaste = impact?.badges.find((badge) => badge.id === "zero_waste_partner");

	return (
		<section className="impact" aria-labelledby="impact-heading">
			<div className="feed-head">
				<div>
					<h1 id="impact-heading">Impact and rewards</h1>
					<p className="lede-small">What {organization.name} has shared, and the points it has earned along the way.</p>
				</div>
				<LiveBadge status={status} />
			</div>

			{error ? (
				<p className="status warning-text" role="alert">
					{error}
				</p>
			) : null}
			{!impact && !error ? <p className="note">Getting your impact...</p> : null}

			{impact ? (
				<div className="impact-grid">
					<div className="impact-main">
						<section className="card" aria-labelledby="month-heading">
							<div className="month-head">
								<button
									type="button"
									className="icon-button"
									disabled={!impact.previousMonth}
									onClick={() => changeMonth(impact.previousMonth)}
									aria-label="Previous month"
								>
									<ChevronLeft size={20} aria-hidden="true" />
								</button>
								<h2 id="month-heading">
									{impact.monthLabel}
									{impact.inProgress ? <span className="month-sofar"> so far</span> : null}
								</h2>
								<button
									type="button"
									className="icon-button"
									disabled={!impact.nextMonth}
									onClick={() => changeMonth(impact.nextMonth)}
									aria-label="Next month"
								>
									<ChevronRight size={20} aria-hidden="true" />
								</button>
								<SampleChip />
							</div>

							<figure className="summary" aria-live="polite">
								<blockquote>
									<p>{summary ? (summary.text ?? "The summary isn't ready right now.") : "Writing this month's summary..."}</p>
								</blockquote>
								<figcaption>
									<Sparkles size={16} strokeWidth={1.9} aria-hidden="true" />
									{summary?.model === "mock" ? "Sample AI summary" : "Written by Workers AI from these numbers"}
								</figcaption>
							</figure>

							<dl className="stats">
								<div>
									<dt>Pounds rescued</dt>
									<dd>{impact.stats.pounds}</dd>
								</div>
								<div>
									<dt>Meals</dt>
									<dd>{impact.stats.meals}</dd>
								</div>
								<div>
									<dt>Donations</dt>
									<dd>{impact.stats.donations}</dd>
								</div>
								<div>
									<dt>On-time pickups</dt>
									<dd>{impact.stats.onTimeRate === null ? "None yet" : `${impact.stats.onTimeRate}%`}</dd>
								</div>
							</dl>
							<p className="stats-note">
								Sample data. Pounds are estimated at about 1 lb per serving picked up. Meals are pounds divided by 1.2.
							</p>

							<h3 className="impact-subhead">Donation nights</h3>
							<Calendar impact={impact} />
						</section>
					</div>

					<aside className="impact-side">
						<section className="card" aria-labelledby="points-heading">
							<div className="section-head">
								<h2 id="points-heading">Points</h2>
								<SampleChip />
							</div>
							<p className="points-total">
								<Star size={26} strokeWidth={1.9} aria-hidden="true" />
								{impact.points}
							</p>
							<p className="level-line">
								<strong>Level {impact.level.level}</strong>
								<span>
									{impact.level.perLevel - impact.level.intoLevel} points to level {impact.level.level + 1}
								</span>
							</p>
							<Progress
								value={impact.level.intoLevel}
								max={impact.level.perLevel}
								label={`Progress to level ${impact.level.level + 1}`}
							/>
							<p className="points-ways">+10 complete listing, +5 on-time handoff, +50 finished mission.</p>
						</section>

						<section className="card" aria-labelledby="missions-heading">
							<div className="section-head">
								<h2 id="missions-heading">This week's missions</h2>
								<SampleChip />
							</div>
							<p className="note-tight">
								{shortDay(impact.week)} to {shortDay(addDays(impact.week, 6))}. Each one finished is +50 points.
							</p>
							<ul className="missions">
								{impact.missions.map((mission) => (
									<li key={mission.id} className={mission.done ? "is-done" : undefined}>
										<div className="mission-head">
											<p className="mission-title">{mission.title}</p>
											{mission.done ? (
												<p className="mission-done">
													<Check size={18} strokeWidth={2.25} aria-hidden="true" />
													Done, +{mission.points}
												</p>
											) : (
												<p className="mission-count">
													{Math.min(mission.progress, mission.goal)} of {mission.goal}
												</p>
											)}
										</div>
										<p className="mission-detail">{mission.detail}</p>
										<Progress
											value={mission.done ? mission.goal : mission.progress}
											max={mission.goal}
											label={`${mission.title} progress`}
										/>
									</li>
								))}
							</ul>
						</section>

						<section className="card" aria-labelledby="badges-heading">
							<div className="section-head">
								<h2 id="badges-heading">Badges</h2>
								<SampleChip />
							</div>
							<ul className="badges">
								{impact.badges.map((badge) => {
									const Icon = BADGE_ICONS[badge.id] ?? Star;
									return (
										<li key={badge.id} className={badge.earnedAt ? "badge is-earned" : "badge"}>
											<span className="badge-emblem" aria-hidden="true">
												<Icon size={26} strokeWidth={1.8} />
											</span>
											<div>
												<p className="badge-name">{badge.name}</p>
												<p className="badge-detail">{badge.description}</p>
												<p className="badge-status">
													{badge.earnedAt ? (
														<>
															<Check size={16} strokeWidth={2.25} aria-hidden="true" />
															Earned {earnedDay(badge.earnedAt)}
														</>
													) : (
														`${badge.progress} of ${badge.goal}`
													)}
												</p>
											</div>
										</li>
									);
								})}
							</ul>
							{zeroWaste?.earnedAt ? (
								<a className="button link-button sticker-link" href={windowStickerPath(organization.id)} target="_blank" rel="noopener">
									<Printer size={18} strokeWidth={1.9} aria-hidden="true" />
									Print window sticker
								</a>
							) : (
								<p className="note-tight">Zero-waste partner comes with a window sticker for your door.</p>
							)}
						</section>
					</aside>
				</div>
			) : null}
		</section>
	);
}
