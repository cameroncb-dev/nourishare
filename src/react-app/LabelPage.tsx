import { useEffect, useState } from "react";
import { CalendarClock, Check, Clock, Flame, Snowflake, Utensils } from "lucide-react";
import { confirmPickup, getLabel, type LabelData, type LabelLang } from "./api";

const CHROME: Record<LabelLang, Record<string, string>> = {
	en: {
		language: "Language",
		loading: "Getting the label...",
		claimed_by: "Claimed by",
		pickup_at: "pickup at",
		picked_up: "Picked up",
		pick_up_by: "Pick up by",
		confirm: "Confirm pickup",
		confirmed: "Pickup confirmed. Thank you.",
		on_time: "+5 on-time points for the kitchen.",
		fallback: "",
		machine: "",
	},
	es: {
		language: "Idioma",
		loading: "Cargando la etiqueta...",
		claimed_by: "Reservado por",
		pickup_at: "recogida a las",
		picked_up: "Recogido",
		pick_up_by: "Recoger antes de las",
		confirm: "Confirmar recogida",
		confirmed: "Recogida confirmada. Gracias.",
		on_time: "+5 puntos por puntualidad para la cocina.",
		fallback: "La traducción no está disponible ahora. Se muestra en inglés.",
		machine: "Traducción automática.",
	},
};

function locale(lang: LabelLang) {
	return lang === "es" ? "es-US" : "en-US";
}

function formatTime(iso: string, lang: LabelLang) {
	return new Intl.DateTimeFormat(locale(lang), { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

function formatDay(iso: string, lang: LabelLang) {
	return new Intl.DateTimeFormat(locale(lang), { weekday: "short", month: "short", day: "numeric" }).format(
		new Date(iso),
	);
}

function initialLang(): LabelLang {
	return new URLSearchParams(window.location.search).get("lang") === "es" ? "es" : "en";
}

export function LabelPage({ id }: { id: string }) {
	const [lang, setLang] = useState<LabelLang>(initialLang);
	const [data, setData] = useState<LabelData | null>(null);
	const [error, setError] = useState("");
	const [pending, setPending] = useState(false);
	const [confirmed, setConfirmed] = useState<{ pointsAwarded: number } | null>(null);
	const [actionError, setActionError] = useState("");
	const [reloadKey, setReloadKey] = useState(0);
	const chrome = CHROME[lang];

	useEffect(() => {
		const controller = new AbortController();
		getLabel(id, lang, controller.signal).then(
			(next) => {
				setData(next);
				setError("");
			},
			(loadError: unknown) => {
				if (controller.signal.aborted) return;
				setError(loadError instanceof Error ? loadError.message : "This label didn't load. Please try again.");
			},
		);
		return () => controller.abort();
	}, [id, lang, reloadKey]);

	function choose(next: LabelLang) {
		setLang(next);
		const url = new URL(window.location.href);
		if (next === "es") url.searchParams.set("lang", "es");
		else url.searchParams.delete("lang");
		window.history.replaceState(null, "", url);
	}

	async function confirm() {
		setPending(true);
		setActionError("");
		try {
			const result = await confirmPickup(id);
			setConfirmed({ pointsAwarded: result.pointsAwarded });
			setData((current) =>
				current
					? {
							...current,
							canConfirm: false,
							label: { ...current.label, status: "picked_up", pickup_at: result.listing.pickup_at },
						}
					: current,
			);
			setReloadKey((value) => value + 1);
		} catch (confirmError) {
			setActionError(confirmError instanceof Error ? confirmError.message : "That didn't go through. Please try again.");
		} finally {
			setPending(false);
		}
	}

	const content = data?.content;
	const label = data?.label;

	return (
		<main className="label-page">
			<div className="label-top">
				<p className="brand">Nourishare</p>
				<div className="lang-toggle" role="group" aria-label={chrome.language}>
					<button type="button" aria-pressed={lang === "en"} onClick={() => choose("en")} lang="en">
						English
					</button>
					<button type="button" aria-pressed={lang === "es"} onClick={() => choose("es")} lang="es">
						Español
					</button>
				</div>
			</div>

			{error ? (
				<p className="card label-card" role="alert">
					{error}
				</p>
			) : null}
			{!data && !error ? <p className="note">{chrome.loading}</p> : null}

			{content && label ? (
				<article className="card label-card" lang={data.lang} aria-labelledby="label-dish">
					{data.fallback ? (
						<p className="label-note" lang="es">
							{chrome.fallback}
						</p>
					) : null}
					<h1 id="label-dish" className="tape label-dish">
						{content.dish}
					</h1>
					<p className="label-from">
						{content.from_label} <strong>{label.donor.name}</strong>
					</p>

					<dl className="label-facts">
						<div>
							<dt>{content.made_label}</dt>
							<dd>
								{formatDay(label.made_at, data.lang)}, {formatTime(label.made_at, data.lang)}
							</dd>
						</div>
						<div>
							<dt>{content.allergens_label}</dt>
							<dd>{content.allergens_text}</dd>
						</div>
					</dl>

					<h2 className="label-heading">{content.storage_label}</h2>
					<ul className="label-storage">
						<li>
							<Snowflake size={22} strokeWidth={1.75} aria-hidden="true" />
							<span>{content.keep_cold}</span>
						</li>
						<li>
							<CalendarClock size={22} strokeWidth={1.75} aria-hidden="true" />
							<span>
								{content.eat_by_label} <strong>{formatDay(label.eat_by, data.lang)}</strong>
							</span>
						</li>
						<li>
							{label.hot ? (
								<Flame size={22} strokeWidth={1.75} aria-hidden="true" />
							) : (
								<Utensils size={22} strokeWidth={1.75} aria-hidden="true" />
							)}
							<span>{content.reheat}</span>
						</li>
					</ul>

					<div className="label-status" lang={lang}>
						{label.status === "picked_up" ? (
							<p className="claimed-text">
								<Check size={20} strokeWidth={2.25} aria-hidden="true" />
								{chrome.picked_up}
								{label.claimer ? ` · ${label.claimer.name}` : ""}
							</p>
						) : label.status === "claimed" ? (
							<p className="claimed-text">
								<Check size={20} strokeWidth={2.25} aria-hidden="true" />
								{chrome.claimed_by} {label.claimer?.name}
								{label.pickup_at ? `, ${chrome.pickup_at} ${formatTime(label.pickup_at, lang)}` : ""}
							</p>
						) : (
							<p className="listing-by">
								<Clock size={18} strokeWidth={1.9} aria-hidden="true" />
								{chrome.pick_up_by} {formatTime(label.pick_up_by, lang)}
							</p>
						)}
						{confirmed ? (
							<p className="status" role="status">
								{chrome.confirmed} {confirmed.pointsAwarded > 0 ? chrome.on_time : ""}
							</p>
						) : null}
						{data.canConfirm ? (
							<button type="button" className="button label-confirm" disabled={pending} aria-busy={pending} onClick={() => void confirm()}>
								<Check size={20} strokeWidth={2.25} aria-hidden="true" />
								{chrome.confirm}
							</button>
						) : null}
						{actionError ? (
							<p className="status" role="alert">
								{actionError}
							</p>
						) : null}
					</div>

					{data.lang === "es" ? (
						<p className="label-machine" lang="es">
							{chrome.machine}
						</p>
					) : null}
				</article>
			) : null}
		</main>
	);
}
