import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Star } from "lucide-react";
import { getDonorTonight, labelPath, type LiveEvent, type Listing, type Organization } from "./api";
import { chatMessage, rewardMessages, type ChatMessage } from "./chat";
import { DonorChat } from "./DonorChat";
import { LiveBadge } from "./Feed";
import { formatTime } from "./format";
import { useLiveRoom } from "./live";

export function DonorTonight({
	organization,
	onShowImpact,
}: {
	organization: Organization;
	onShowImpact: () => void;
}) {
	const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
	const [error, setError] = useState("");
	const [listings, setListings] = useState<Listing[]>([]);
	const [points, setPoints] = useState(0);
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const addMessage = useCallback((message: ChatMessage) => setMessages((current) => [...current, message]), []);

	const load = useCallback((signal?: AbortSignal) => {
		return getDonorTonight(signal).then(
			(data) => {
				if (signal?.aborted) return;
				setListings(data.listings);
				setPoints(data.points);
				setPhase("ready");
			},
			(loadError: unknown) => {
				if (signal?.aborted) return;
				setError(loadError instanceof Error ? loadError.message : "Tonight's posts didn't load. Please try again.");
				setPhase("error");
			},
		);
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	const upsert = useCallback((listing: Listing) => {
		setListings((current) => [listing, ...current.filter((item) => item.id !== listing.id)]);
	}, []);

	const onEvent = useCallback(
		(event: LiveEvent) => {
			const { listing } = event;
			if (listing.donor.id !== organization.id) return;
			setPoints(event.donorPoints);
			upsert(listing);
			if (event.type === "claimed" && listing.claimer) {
				addMessage(
					chatMessage(
						"nourishare",
						`${listing.claimer.name} claimed ${listing.dish}. Pickup at ${formatTime(listing.pickup_at ?? listing.pick_up_by)}. You have ${event.donorPoints} points.`,
						{ tone: "claim" },
					),
				);
			} else if (event.type === "picked_up") {
				const by = listing.claimer?.name ?? "The shelter";
				addMessage(
					chatMessage(
						"nourishare",
						event.pointsAwarded
							? `${by} picked up ${listing.dish}. +${event.pointsAwarded} points for an on-time handoff. You have ${event.donorPoints} points.`
							: `${by} picked up ${listing.dish}. Thanks for sharing tonight.`,
						{ tone: "claim" },
					),
				);
				for (const message of rewardMessages(event.rewards, organization.id)) addMessage(message);
			} else if (event.type === "released") {
				addMessage(chatMessage("nourishare", `${listing.dish} is back on the feed for other places nearby.`));
			}
		},
		[organization.id, addMessage, upsert],
	);

	const status = useLiveRoom(onEvent, () => void load());

	return (
		<section className="donor" aria-labelledby="donor-heading">
			<div className="feed-head">
				<div>
					<h1 id="donor-heading">Tonight at {organization.name}</h1>
					<p className="lede-small">Post what's left. When a shelter or pantry claims it, you'll see it here.</p>
				</div>
				<LiveBadge status={status} />
			</div>

			<div className="donor-grid">
				<div className="donor-main">
					<DonorChat
						organization={organization}
						messages={messages}
						onMessage={addMessage}
						onPosted={(listing, total) => {
							setPoints(total);
							upsert(listing);
						}}
					/>
				</div>

				<aside className="donor-side">
					<div className="card points">
						<p className="points-label">
							<Star size={20} strokeWidth={1.9} aria-hidden="true" />
							Your points
						</p>
						<p className="points-total">{points}</p>
						<p>+10 complete listing, +5 on-time handoff, +50 finished mission.</p>
						<p className="points-note">Includes Sample data</p>
						<div className="actions note">
							<button type="button" className="button-secondary" onClick={onShowImpact}>
								See impact and rewards
							</button>
						</div>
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
									<p className="post-links">
										<a href={labelPath(listing.id)} target="_blank" rel="noopener">
											Label
										</a>
										<a href={`${labelPath(listing.id)}/print`} target="_blank" rel="noopener">
											Print sticker
										</a>
									</p>
									{listing.status === "open" ? (
										<p className="donor-post-status">
											<Clock size={18} strokeWidth={1.9} aria-hidden="true" />
											Waiting for a claim, pick up by {formatTime(listing.pick_up_by)}
										</p>
									) : (
										<p className="donor-post-status claimed-text">
											<Check size={20} strokeWidth={2.25} aria-hidden="true" />
											{listing.status === "claimed" ? "Claimed" : "Picked up"} by{" "}
											{listing.claimer?.name ?? "a neighbor"}
											{listing.pickup_at ? `, pickup at ${formatTime(listing.pickup_at)}` : ""}
										</p>
									)}
								</li>
							))}
						</ul>
					</div>
				</aside>
			</div>
		</section>
	);
}
