import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { getWindowSticker, type WindowSticker as Sticker } from "./api";

function sinceLabel(iso: string) {
	return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date(iso));
}

/** Round emblem for the Zero-waste partner window sticker, drawn in the design colors only. */
function Emblem() {
	return (
		<svg className="window-emblem" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
			<circle cx="100" cy="100" r="96" fill="#315C45" />
			<circle cx="100" cy="100" r="80" fill="none" stroke="#F5F1E7" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
			<path d="M100 46c-20 22-30 38-30 54a30 30 0 0 0 60 0c0-16-10-32-30-54z" fill="#A8B99A" stroke="#343B35" strokeWidth="4" strokeLinejoin="round" />
			<path d="M100 76v66M100 104l-16-12M100 120l18-14" fill="none" stroke="#343B35" strokeWidth="4" strokeLinecap="round" />
			<rect x="52" y="144" width="96" height="26" rx="13" fill="#E7B875" stroke="#343B35" strokeWidth="3" />
			<path d="M78 157l8 7 16-14" fill="none" stroke="#343B35" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
			<circle cx="118" cy="157" r="3" fill="#343B35" />
			<circle cx="128" cy="157" r="3" fill="#343B35" />
		</svg>
	);
}

export function WindowSticker({ id }: { id: string }) {
	const [sticker, setSticker] = useState<Sticker | null>(null);
	const [error, setError] = useState("");

	useEffect(() => {
		const controller = new AbortController();
		getWindowSticker(id, controller.signal).then(setSticker, (loadError: unknown) => {
			if (controller.signal.aborted) return;
			setError(loadError instanceof Error ? loadError.message : "This sticker didn't load. Please try again.");
		});
		return () => controller.abort();
	}, [id]);

	return (
		<main className="print-page">
			<div className="print-actions">
				<p>Print on a 5 inch square sticker or plain paper, and put it in your front window.</p>
				<div className="actions">
					<button type="button" className="button" disabled={!sticker} onClick={() => window.print()}>
						<Printer size={18} strokeWidth={1.9} aria-hidden="true" />
						Print window sticker
					</button>
				</div>
			</div>
			{error ? (
				<p className="status" role="alert">
					{error}
				</p>
			) : null}
			{sticker ? (
				<article className="window-sticker" aria-label="Window sticker preview">
					<p className="window-brand">Nourishare</p>
					<Emblem />
					<h1 className="window-title">Zero-waste partner</h1>
					<p className="tape window-name">{sticker.name}</p>
					<p className="window-line">We share tonight's leftover food with neighbors nearby.</p>
					<p className="window-since">Partner since {sinceLabel(sticker.earnedAt)}</p>
				</article>
			) : null}
		</main>
	);
}
