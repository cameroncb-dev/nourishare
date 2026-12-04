import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Flame, MapPin, Snowflake, Tag, Users } from "lucide-react";
import {
	ClaimConflict,
	claimListing,
	getFeed,
	labelPath,
	releaseListing,
	type LiveEvent,
	type Listing,
	type Organization,
} from "./api";
import { FeedMap } from "./FeedMap";
import {
	allergenText,
	formatMiles,
	formatTime,
	isJustPosted,
	isSoon,
	milesBetween,
	pickupSlots,
} from "./format";
import { useLiveRoom, type LiveStatus } from "./live";

type FilterId = "all" | "ready" | "soon" | "hot" | "bakery";

const FILTERS: { id: FilterId; label: string }[] = [
	{ id: "all", label: "All" },
	{ id: "ready", label: "Ready now" },
	{ id: "soon", label: "Pick up soon" },
	{ id: "hot", label: "Hot meals" },
	{ id: "bakery", label: "Bakery" },
];

function matches(filter: FilterId, listing: Listing, now: number): boolean {
	switch (filter) {
		case "ready":
			return listing.status === "open";
		case "soon":
			return isSoon(listing, now);
		case "hot":
			return listing.hot;
		case "bakery":
			return listing.donor.type === "Bakery";
		default:
			return true;
	}
}

function upsert(listings: Listing[], listing: Listing): Listing[] {
	const rest = listings.filter((item) => item.id !== listing.id);
	return [listing, ...rest].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export function LiveBadge({ status }: { status: LiveStatus }) {
	const text = status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting";
	return (
		<span className={`live live-${status}`} role="status">
			<span className="live-dot" aria-hidden="true" />
			{text}
		</span>
	);
}

function ListingCard({
	listing,
	home,
	now,
	selected,
	arrived,
	busy,
	message,
	onSelect,
	onClaim,
	onRelease,
}: {
	listing: Listing;
	home: Organization;
	now: number;
	selected: boolean;
	arrived: boolean;
	busy: boolean;
	message: string;
	onSelect: () => void;
	onClaim: (pickupAt: string) => void;
	onRelease: () => void;
}) {
	const slots = pickupSlots(listing, now);
	const [pickupAt, setPickupAt] = useState(slots[0]);
	const chosen = slots.includes(pickupAt) ? pickupAt : slots[0];
	const soon = isSoon(listing, now);
	const claimed = listing.status !== "open";
	const pickedUp = listing.status === "picked_up";
	const headingId = `listing-${listing.id}-dish`;

	return (
		<article
			id={`listing-${listing.id}`}
			className={`listing card${selected ? " is-selected" : ""}${arrived ? " is-arrived" : ""}${claimed ? " is-claimed" : ""}`}
			aria-labelledby={headingId}
			onClick={onSelect}
		>
			<div className="listing-top">
				<h3 id={headingId} className="tape listing-dish">
					{listing.dish}
				</h3>
				{isJustPosted(listing, now) ? <span className="chip">Just posted</span> : null}
			</div>
			<p className="listing-donor">
				<strong>{listing.donor.name}</strong> · {listing.donor.type} · {formatMiles(milesBetween(home, listing.donor))}
			</p>
			<ul className="listing-facts">
				<li>
					<Users size={18} strokeWidth={1.75} aria-hidden="true" />
					{listing.servings} servings
				</li>
				<li>
					{listing.hot ? (
						<Flame size={18} strokeWidth={1.75} aria-hidden="true" />
					) : (
						<Snowflake size={18} strokeWidth={1.75} aria-hidden="true" />
					)}
					{listing.hot ? "Hot" : "Cold"}
				</li>
				<li>{allergenText(listing)}</li>
			</ul>
			{listing.donor.pickup_spot ? (
				<p className="listing-spot">
					<MapPin size={18} strokeWidth={1.75} aria-hidden="true" />
					{listing.donor.pickup_spot}
				</p>
			) : null}

			{claimed ? (
				<div className="listing-claimed">
					<p className="claimed-text">
						<Check size={20} strokeWidth={2.25} aria-hidden="true" />
						{pickedUp
							? "Picked up"
							: `Claimed, pickup at ${formatTime(listing.pickup_at ?? listing.pick_up_by)}`}
					</p>
					<div className="actions" onClick={(event) => event.stopPropagation()}>
						<a className="button-secondary link-button" href={labelPath(listing.id)} target="_blank" rel="noopener">
							<Tag size={18} strokeWidth={1.9} aria-hidden="true" />
							View label
						</a>
						{pickedUp ? null : (
							<button type="button" className="button-secondary" disabled={busy} onClick={onRelease}>
								Release
							</button>
						)}
					</div>
				</div>
			) : (
				<>
					<p className={`listing-by${soon ? " is-soon" : ""}`}>
						<Clock size={18} strokeWidth={1.9} aria-hidden="true" />
						{soon ? "Pick up soon, by " : "Pick up by "}
						{formatTime(listing.pick_up_by)}
					</p>
					<div className="listing-claim" onClick={(event) => event.stopPropagation()}>
						<label className="field">
							<span>Pickup around</span>
							<select value={chosen} disabled={busy} onChange={(event) => setPickupAt(event.target.value)}>
								{slots.map((slot) => (
									<option key={slot} value={slot}>
										{formatTime(slot)}
									</option>
								))}
							</select>
						</label>
						<button type="button" className="button" disabled={busy} aria-busy={busy} onClick={() => onClaim(chosen)}>
							Claim
						</button>
					</div>
				</>
			)}
			{message ? (
				<p className="status" role="alert">
					{message}
				</p>
			) : null}
		</article>
	);
}

export function Feed({ organization, organizations }: { organization: Organization; organizations: Organization[] }) {
	const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
	const [error, setError] = useState("");
	const [listings, setListings] = useState<Listing[]>([]);
	const [filter, setFilter] = useState<FilterId>("all");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [arrived, setArrived] = useState<Set<string>>(new Set());
	const [busyId, setBusyId] = useState<string | null>(null);
	const [messages, setMessages] = useState<Record<string, string>>({});
	const [announcement, setAnnouncement] = useState("");
	const [now, setNow] = useState(() => Date.now());

	const load = useCallback(async (signal?: AbortSignal) => {
		try {
			const next = await getFeed(signal);
			if (signal?.aborted) return;
			setListings(next);
			setPhase("ready");
		} catch (loadError) {
			if (signal?.aborted) return;
			setError(loadError instanceof Error ? loadError.message : "The feed didn't load. Please try again.");
			setPhase("error");
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 20_000);
		return () => window.clearInterval(timer);
	}, []);

	const onEvent = useCallback(
		(event: LiveEvent) => {
			const { listing } = event;
			setNow(Date.now());
			if (event.type === "posted" && listing.status === "open") {
				setListings((current) => upsert(current, listing));
				setArrived((current) => new Set(current).add(listing.id));
				setAnnouncement(`Just posted: ${listing.dish} from ${listing.donor.name}.`);
			} else if (event.type === "claimed") {
				if (listing.claimer?.id === organization.id) {
					setListings((current) => upsert(current, listing));
				} else {
					setListings((current) => current.filter((item) => item.id !== listing.id));
					setSelectedId((current) => (current === listing.id ? null : current));
				}
			} else if (event.type === "picked_up" && listing.claimer?.id === organization.id) {
				setListings((current) => upsert(current, listing));
			} else if (event.type === "released" && listing.status === "open") {
				setListings((current) => upsert(current, listing));
			}
		},
		[organization.id],
	);

	const status = useLiveRoom(onEvent, () => void load());

	function select(id: string) {
		setSelectedId(id);
		document.getElementById(`listing-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
	}

	async function claim(listing: Listing, pickupAt: string) {
		setBusyId(listing.id);
		setMessages((current) => ({ ...current, [listing.id]: "" }));
		try {
			const updated = await claimListing(listing.id, pickupAt);
			setListings((current) => upsert(current, updated));
		} catch (claimError) {
			const message = claimError instanceof Error ? claimError.message : "That didn't go through. Please try again.";
			setMessages((current) => ({ ...current, [listing.id]: message }));
			if (claimError instanceof ClaimConflict && claimError.listing?.claimer?.id === organization.id) {
				setListings((current) => upsert(current, claimError.listing as Listing));
			} else if (claimError instanceof ClaimConflict) {
				window.setTimeout(() => {
					setListings((current) => current.filter((item) => item.id !== listing.id));
				}, 2500);
			}
		} finally {
			setBusyId(null);
		}
	}

	async function release(listing: Listing) {
		setBusyId(listing.id);
		setMessages((current) => ({ ...current, [listing.id]: "" }));
		try {
			const updated = await releaseListing(listing.id);
			setListings((current) => upsert(current, updated));
		} catch (releaseError) {
			const message = releaseError instanceof Error ? releaseError.message : "That didn't go through. Please try again.";
			setMessages((current) => ({ ...current, [listing.id]: message }));
		} finally {
			setBusyId(null);
		}
	}

	const current = listings.filter(
		(listing) => listing.status !== "open" || Date.parse(listing.pick_up_by) > now,
	);
	const visible = current.filter((listing) => matches(filter, listing, now));

	return (
		<section className="feed" aria-labelledby="feed-heading">
			<div className="feed-head">
				<div>
					<h1 id="feed-heading">Food nearby tonight</h1>
					<p className="lede-small">Claim what {organization.name} can use. The kitchen sees it right away.</p>
				</div>
				<LiveBadge status={status} />
			</div>

			<div className="filters" role="group" aria-label="Show listings">
				{FILTERS.map((option) => {
					const count = current.filter((listing) => matches(option.id, listing, now)).length;
					return (
						<button
							key={option.id}
							type="button"
							className="filter"
							aria-pressed={filter === option.id}
							onClick={() => setFilter(option.id)}
						>
							{option.label}
							<span className="filter-count">{count}</span>
						</button>
					);
				})}
			</div>

			<p className="visually-hidden" aria-live="polite">
				{announcement}
			</p>

			{phase === "loading" ? <p className="note">Looking for food nearby...</p> : null}
			{phase === "error" ? (
				<div className="card note">
					<p role="alert">{error}</p>
					<div className="actions note">
						<button type="button" className="button" onClick={() => void load()}>
							Try again
						</button>
					</div>
				</div>
			) : null}

			{phase === "ready" ? (
				<div className="feed-body">
					<div className="feed-list">
						{visible.length === 0 ? (
							<div className="card empty">
								<h2>Nothing here right now</h2>
								<p>
									{filter === "all"
										? "New food shows up here the moment a kitchen posts it."
										: "Try another filter. New food shows up here the moment a kitchen posts it."}
								</p>
							</div>
						) : (
							<ul className="listings">
								{visible.map((listing) => (
									<li key={listing.id}>
										<ListingCard
											listing={listing}
											home={organization}
											now={now}
											selected={listing.id === selectedId}
											arrived={arrived.has(listing.id)}
											busy={busyId === listing.id}
											message={messages[listing.id] ?? ""}
											onSelect={() => setSelectedId(listing.id)}
											onClaim={(pickupAt) => void claim(listing, pickupAt)}
											onRelease={() => void release(listing)}
										/>
									</li>
								))}
							</ul>
						)}
					</div>
					<div className="feed-map">
						<FeedMap
							listings={visible}
							home={organization}
							organizations={organizations}
							selectedId={selectedId}
							now={now}
							onSelect={select}
						/>
					</div>
				</div>
			) : null}
		</section>
	);
}
