import { Check, Croissant, House, ShoppingBasket, Soup, UtensilsCrossed } from "lucide-react";
import type { Listing, Organization } from "./api";
import { formatTime, isSoon } from "./format";

const WIDTH = 400;
const HEIGHT = 420;
const PADDING = 0.13;

type Point = { x: number; y: number };

function makeProjection(places: { lat: number; lng: number }[]) {
	const lats = places.map((place) => place.lat);
	const lngs = places.map((place) => place.lng);
	const minLat = Math.min(...lats);
	const maxLat = Math.max(...lats);
	const minLng = Math.min(...lngs);
	const maxLng = Math.max(...lngs);
	const midLat = (minLat + maxLat) / 2;
	const midLng = (minLng + maxLng) / 2;
	const squash = Math.cos((midLat * Math.PI) / 180);
	const spanX = Math.max((maxLng - minLng) * squash, 0.002);
	const spanY = Math.max(maxLat - minLat, 0.002);
	const scale = Math.min((WIDTH * (1 - 2 * PADDING)) / spanX, (HEIGHT * (1 - 2 * PADDING)) / spanY);
	return ({ lat, lng }: { lat: number; lng: number }): Point => ({
		x: WIDTH / 2 + (lng - midLng) * squash * scale,
		y: HEIGHT / 2 - (lat - midLat) * scale,
	});
}

function pinIcon(listing: Listing) {
	if (listing.status === "claimed") return Check;
	if (listing.donor.type === "Bakery") return Croissant;
	if (listing.donor.type === "Grocer") return ShoppingBasket;
	return listing.hot ? Soup : UtensilsCrossed;
}

function Streets() {
	return (
		<svg className="map-art" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
			<rect width={WIDTH} height={HEIGHT} fill="#FBF8F0" />
			<path d="M262 70 C 300 92, 330 84, 352 120 C 368 150, 336 176, 300 168 C 266 160, 240 104, 262 70 Z" fill="#A8B99A" opacity="0.45" />
			<path d="M84 330 C 116 318, 150 340, 146 372 C 142 402, 98 410, 78 388 C 60 368, 62 338, 84 330 Z" fill="#A8B99A" opacity="0.35" />
			<g stroke="#E3DCCB" strokeLinecap="round" fill="none">
				<path d="M-10 118 L 410 96" strokeWidth="10" />
				<path d="M-10 214 L 410 200" strokeWidth="14" />
				<path d="M-10 310 L 410 292" strokeWidth="10" />
				<path d="M-10 410 L 410 386" strokeWidth="10" />
				<path d="M120 -10 L 136 490" strokeWidth="10" />
				<path d="M214 -10 L 222 490" strokeWidth="14" />
				<path d="M300 -10 L 318 490" strokeWidth="10" />
				<path d="M150 150 L 280 260" strokeWidth="6" />
				<path d="M240 330 L 360 440" strokeWidth="6" />
			</g>
			<path
				d="M40 -10 C 62 80, 18 150, 44 230 C 66 300, 22 370, 48 490"
				stroke="#A8B99A"
				strokeWidth="26"
				strokeLinecap="round"
				fill="none"
			/>
		</svg>
	);
}

export function FeedMap({
	listings,
	home,
	organizations,
	selectedId,
	now,
	onSelect,
}: {
	listings: Listing[];
	home: Organization;
	organizations: Organization[];
	selectedId: string | null;
	now: number;
	onSelect: (id: string) => void;
}) {
	const project = makeProjection(organizations.length > 0 ? organizations : [home]);
	const homePoint = project(home);
	const byDonor = new Map<string, Listing[]>();
	for (const listing of listings) {
		const group = byDonor.get(listing.donor.id) ?? [];
		group.push(listing);
		byDonor.set(listing.donor.id, group);
	}

	return (
		<figure className="map" aria-labelledby="map-caption">
			<div className="map-canvas">
				<Streets />
				<span
					className="map-home"
					style={{ left: `${(homePoint.x / WIDTH) * 100}%`, top: `${(homePoint.y / HEIGHT) * 100}%` }}
					aria-hidden="true"
				>
					<House size={20} strokeWidth={1.75} />
					<span className="map-home-label">You</span>
				</span>
				{[...byDonor.values()].flatMap((group) =>
					group.map((listing, index) => {
						const point = project(listing.donor);
						const offset = (index - (group.length - 1) / 2) * 50;
						const Icon = pinIcon(listing);
						const selected = listing.id === selectedId;
						const soon = isSoon(listing, now);
						const label =
							listing.status === "claimed"
								? `${listing.dish}, ${listing.donor.name}. Claimed, pickup at ${formatTime(listing.pickup_at ?? listing.pick_up_by)}`
								: `${listing.dish}, ${listing.donor.name}. Pick up by ${formatTime(listing.pick_up_by)}`;
						return (
							<button
								key={listing.id}
								type="button"
								className={`pin${selected ? " is-selected" : ""}${soon ? " is-soon" : ""}${listing.status === "claimed" ? " is-claimed" : ""}`}
								style={{
									left: `calc(${(point.x / WIDTH) * 100}% + ${offset}px)`,
									top: `${(point.y / HEIGHT) * 100}%`,
								}}
								aria-label={label}
								aria-pressed={selected}
								onClick={() => onSelect(listing.id)}
							>
								<span className="pin-head" aria-hidden="true">
									<Icon size={20} strokeWidth={1.9} />
								</span>
								{selected ? <span className="pin-label">{listing.dish}</span> : null}
							</button>
						);
					}),
				)}
			</div>
			<figcaption id="map-caption" className="map-caption">
				A sketch of the neighborhood around {home.name}, not to scale.
			</figcaption>
		</figure>
	);
}
