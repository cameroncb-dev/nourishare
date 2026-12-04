import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import { getLabel, labelPath, type LabelData } from "./api";

function formatDay(iso: string) {
	return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
}

function formatTime(iso: string) {
	return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function LabelPrint({ id }: { id: string }) {
	const [data, setData] = useState<LabelData | null>(null);
	const [error, setError] = useState("");
	const [qr, setQr] = useState("");
	const labelUrl = `${window.location.origin}${labelPath(id)}`;

	useEffect(() => {
		const controller = new AbortController();
		getLabel(id, "en", controller.signal).then(setData, (loadError: unknown) => {
			if (controller.signal.aborted) return;
			setError(loadError instanceof Error ? loadError.message : "This sticker didn't load. Please try again.");
		});
		return () => controller.abort();
	}, [id]);

	useEffect(() => {
		let active = true;
		QRCode.toDataURL(labelUrl, { margin: 1, width: 320, color: { dark: "#343B35", light: "#FFFFFF" } }).then(
			(url) => {
				if (active) setQr(url);
			},
			() => {
				if (active) setError("The QR code didn't render. Please try again.");
			},
		);
		return () => {
			active = false;
		};
	}, [labelUrl]);

	const content = data?.content;
	const label = data?.label;

	return (
		<main className="print-page">
			<div className="print-actions">
				<p>Print on a 4 by 3 inch sticker, or on plain paper and tape it to the lid.</p>
				<div className="actions">
					<button type="button" className="button" disabled={!data || !qr} onClick={() => window.print()}>
						<Printer size={18} strokeWidth={1.9} aria-hidden="true" />
						Print sticker
					</button>
					<a className="button-secondary link-button" href={labelPath(id)}>
						Open label page
					</a>
				</div>
			</div>
			{error ? <p role="alert">{error}</p> : null}
			{content && label ? (
				<article className="sticker" aria-label="Sticker preview">
					<div className="sticker-text">
						<h1 className="tape sticker-dish">{content.dish}</h1>
						<p className="sticker-from">From {label.donor.name}</p>
						<p>
							<strong>Made</strong> {formatDay(label.made_at)}, {formatTime(label.made_at)}
						</p>
						<p>
							<strong>Allergens</strong> {content.allergens_text}
						</p>
						<p>
							<strong>Eat by</strong> {formatDay(label.eat_by)}. {content.keep_cold} {content.reheat}
						</p>
					</div>
					<figure className="sticker-qr">
						{qr ? <img src={qr} alt={`QR code that opens ${labelUrl}`} /> : null}
						<figcaption>
							Scan for the full label
							<span lang="es">Escanee para ver en español</span>
						</figcaption>
					</figure>
				</article>
			) : null}
		</main>
	);
}
