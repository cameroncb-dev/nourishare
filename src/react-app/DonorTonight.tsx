import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Plus, Star } from "lucide-react";
import { getDonorTonight, postTestListing, type LiveEvent, type Listing, type Organization } from "./api";
import { LiveBadge } from "./Feed";
import { formatTime } from "./format";
import { useLiveRoom } from "./live";

type Notice = { id: number; text: string };

export function DonorTonight({ organization }: { organization: Organization }) {
	const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
	const [error, setError] = useState("");
	const [listings, setListings] = useState<Listing[]>([]);
	const [points, setPoints] = useState(0);
	const [notices, setNotices] = useState<Notice[]>([]);
	const [posting, setPosting] = useState(false);
	const [postError, setPostError] = useState("");

	const load = useCallback(async (signal?: AbortSignal) => {
		try {
			const data = await getDonorTonight(signal);
			if (signal?.aborted) return;
			setListings(data.listings);
			setPoints(data.points);
			setPhase("ready");
		} catch (loadError) {
			if (signal?.aborted) return;
			setError(loadError instanceof Error ? loadError.message : "Tonight's posts didn't load. Please try again.");
			setPhase("error");
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	const onEvent = useCallback(
		(event: LiveEvent) => {
			const { listing } = event;
			if (listing.donor.id !== organization.id) return;
			setPoints(event.donorPoints);
			setListings((current) => [listing, ...current.filter((item) => item.id !== listing.id)]);
			if (event.type === "claimed" && listing.claimer) {
				const text = `${listing.claimer.name} claimed ${listing.dish}. Pickup at ${formatTime(listing.pickup_at ?? listing.pick_up_by)}.`;
				setNotices((current) => [{ id: Date.now(), text }, ...current].slice(0, 4));
			} else if (event.type === "released") {
				const text = `${listing.dish} is back on the feed for other places nearby.`;
				setNotices((current) => [{ id: Date.now(), text }, ...current].slice(0, 4));
			}
		},
		[organization.id],
	);

	const status = useLiveRoom(onEvent, () => void load());

	async function post() {
		setPosting(true);
		setPostError("");
		try {
			const listing = await postTestListing();
			setListings((current) => [listing, ...current.filter((item) => item.id !== listing.id)]);
		} catch (postFailure) {
			setPostError(postFailure instanceof Error ? postFailure.message : "That didn't post. Please try again.");
		} finally {
			setPosting(false);
		}
	}

	return (
		<section className="donor" aria-labelledby="donor-heading">
			<div className="feed-head">
				<div>
					<h1 id="donor-heading">Tonight at {organization.name}</h1>
					<p className="lede-small">When a shelter or pantry claims your food, you'll see it here.</p>
				</div>
				<LiveBadge status={status} />
			</div>

			<div className="donor-grid">
				<div className="donor-main">
					<div aria-live="polite">
						{notices.map((notice) => (
							<p key={notice.id} className="notice">
								<Check size={20} strokeWidth={2.25} aria-hidden="true" />
								{notice.text}
							</p>
						))}
					</div>

					<div className="card">
						<h2>Tonight's posts</h2>
						{phase === "loading" ? <p className="note">Getting tonight's posts...</p> : null}
						{phase === "error" ? (
							<p className="note" role="alert">
								{error}
							</p>
						) : null}
						{phase === "ready" && listings.length === 0 ? (
							<p className="note">Nothing posted tonight yet.</p>
						) : null}
						<ul className="donor-posts">
							{listings.map((listing) => (
								<li key={listing.id} className="donor-post">
									<p className="tape listing-dish">{listing.dish}</p>
									<p className="donor-post-meta">
										{listing.servings} servings · {listing.hot ? "Hot" : "Cold"}
									</p>
									{listing.status === "open" ? (
										<p className="donor-post-status">
											<Clock size={18} strokeWidth={1.9} aria-hidden="true" />
											Waiting for a claim, pick up by {formatTime(listing.pick_up_by)}
										</p>
									) : (
										<p className="donor-post-status claimed-text">
											<Check size={20} strokeWidth={2.25} aria-hidden="true" />
											{listing.status === "claimed" ? "Claimed" : "Picked up"} by {listing.claimer?.name ?? "a neighbor"}
											{listing.pickup_at ? `, pickup at ${formatTime(listing.pickup_at)}` : ""}
										</p>
									)}
								</li>
							))}
						</ul>
					</div>
				</div>

				<aside className="donor-side">
					<div className="card points">
						<p className="points-label">
							<Star size={20} strokeWidth={1.9} aria-hidden="true" />
							Your points
						</p>
						<p className="points-total">{points}</p>
						<p>+10 for each complete listing.</p>
						<p className="points-note">Includes Sample data</p>
					</div>
					<div className="card">
						<h2>Try the feed</h2>
						<p>Post a sample dish to see it show up for shelters nearby. For testing only.</p>
						<div className="actions note">
							<button type="button" className="button" disabled={posting} aria-busy={posting} onClick={() => void post()}>
								<Plus size={18} strokeWidth={2} aria-hidden="true" />
								Post a test listing
							</button>
						</div>
						{postError ? (
							<p className="status" role="alert">
								{postError}
							</p>
						) : null}
					</div>
				</aside>
			</div>
		</section>
	);
}
