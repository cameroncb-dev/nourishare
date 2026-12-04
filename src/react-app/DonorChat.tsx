import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Camera, Check, ImagePlus, Send, Sparkles, X } from "lucide-react";
import {
	TOP_ALLERGENS,
	getDraft,
	labelPath,
	postListing,
	uploadPhoto,
	type Listing,
	type Organization,
} from "./api";
import { formatTime, fromTimeInput, toTimeInput } from "./format";
import { chatMessage, rewardMessages, type ChatMessage } from "./chat";
import { preparePhoto } from "./photo";

const DRAFT_TIMEOUT_MS = 9000;

type Photo = { file: File; previewUrl: string };

type DraftFields = {
	dish: string;
	servings: string;
	hot: boolean;
	allergens: string[];
	allergensConfirmed: boolean;
	pickUpTime: string;
	pickupSpot: string;
};

type DraftState = {
	fields: DraftFields;
	fromAi: boolean;
	photoKey: string | null;
	photoPreview: string | null;
};

function isComplete(fields: DraftFields): boolean {
	return (
		fields.dish.trim().length >= 2 &&
		Number(fields.servings) >= 1 &&
		fields.pickUpTime.length > 0 &&
		fields.pickupSpot.trim().length > 0 &&
		fields.allergensConfirmed
	);
}

function DraftForm({
	draft,
	posting,
	error,
	onChange,
	onPost,
	onCancel,
}: {
	draft: DraftState;
	posting: boolean;
	error: string;
	onChange: (fields: DraftFields) => void;
	onPost: () => void;
	onCancel: () => void;
}) {
	const id = useId();
	const { fields } = draft;
	const set = <K extends keyof DraftFields>(key: K, value: DraftFields[K]) => onChange({ ...fields, [key]: value });
	const complete = isComplete(fields);

	function submit(event: FormEvent) {
		event.preventDefault();
		onPost();
	}

	return (
		<form className="draft" onSubmit={submit} aria-labelledby={`${id}-title`}>
			<div className="draft-head">
				<h3 id={`${id}-title`}>{draft.fromAi ? "Here's a draft" : "Fill in the details"}</h3>
				<button type="button" className="icon-button" onClick={onCancel} aria-label="Start over">
					<X size={20} strokeWidth={1.9} aria-hidden="true" />
				</button>
			</div>
			{!draft.fromAi ? (
				<p className="draft-note">
					We couldn't read this one in time. Add the details below and it's ready to post.
				</p>
			) : null}

			<div className="draft-grid">
				{draft.photoPreview ? (
					<img className="draft-photo" src={draft.photoPreview} alt="Your photo of the food" />
				) : null}
				<div className="draft-fields">
					<label className="field">
						<span>Dish name</span>
						<input
							type="text"
							value={fields.dish}
							maxLength={80}
							required
							onChange={(event) => set("dish", event.target.value)}
						/>
					</label>
					<div className="field-row">
						<label className="field">
							<span>Servings</span>
							<input
								type="number"
								inputMode="numeric"
								min={1}
								max={500}
								value={fields.servings}
								required
								onChange={(event) => set("servings", event.target.value)}
							/>
						</label>
						<label className="field">
							<span>Pick up by</span>
							<input
								type="time"
								value={fields.pickUpTime}
								required
								onChange={(event) => set("pickUpTime", event.target.value)}
							/>
						</label>
					</div>
					<fieldset className="choice-set">
						<legend>Served</legend>
						<div className="choices">
							{[
								{ value: true, label: "Hot" },
								{ value: false, label: "Cold" },
							].map((option) => (
								<label key={option.label} className="choice">
									<input
										type="radio"
										name={`${id}-hot`}
										checked={fields.hot === option.value}
										onChange={() => set("hot", option.value)}
									/>
									<span>{option.label}</span>
								</label>
							))}
						</div>
					</fieldset>
				</div>
			</div>

			<fieldset className="choice-set allergens">
				<legend>Allergens</legend>
				<p className="field-hint" id={`${id}-allergen-hint`}>
					{draft.fromAi
						? "Our best guess from the photo. Please confirm."
						: "Check each one that's in this food."}
				</p>
				<div className="choices" aria-describedby={`${id}-allergen-hint`}>
					{TOP_ALLERGENS.map((allergen) => (
						<label key={allergen} className="choice">
							<input
								type="checkbox"
								checked={fields.allergens.includes(allergen)}
								onChange={(event) =>
									set(
										"allergens",
										event.target.checked
											? [...fields.allergens, allergen]
											: fields.allergens.filter((item) => item !== allergen),
									)
								}
							/>
							<span>{allergen}</span>
						</label>
					))}
				</div>
				<label className="confirm">
					<input
						type="checkbox"
						checked={fields.allergensConfirmed}
						onChange={(event) => set("allergensConfirmed", event.target.checked)}
					/>
					<span>I checked the allergens</span>
				</label>
			</fieldset>

			<label className="field">
				<span>Pickup spot</span>
				<input
					type="text"
					value={fields.pickupSpot}
					maxLength={120}
					onChange={(event) => set("pickupSpot", event.target.value)}
				/>
			</label>

			<p className="draft-points" aria-live="polite">
				{complete
					? "Complete listing. This one earns +10 points."
					: "Fill in every field and confirm allergens to earn +10 points."}
			</p>
			{error ? (
				<p className="status" role="alert">
					{error}
				</p>
			) : null}
			<div className="actions">
				<button type="submit" className="button" disabled={posting} aria-busy={posting}>
					Post it
				</button>
				<button type="button" className="button-secondary" disabled={posting} onClick={onCancel}>
					Start over
				</button>
			</div>
		</form>
	);
}

export function DonorChat({
	organization,
	messages,
	onMessage,
	onPosted,
}: {
	organization: Organization;
	messages: ChatMessage[];
	onMessage: (message: ChatMessage) => void;
	onPosted: (listing: Listing, points: number) => void;
}) {
	const id = useId();
	const [photo, setPhoto] = useState<Photo | null>(null);
	const [description, setDescription] = useState("");
	const [phase, setPhase] = useState<"compose" | "reading" | "draft">("compose");
	const [draft, setDraft] = useState<DraftState | null>(null);
	const [error, setError] = useState("");
	const [posting, setPosting] = useState(false);
	const [dragging, setDragging] = useState(false);
	const fileInput = useRef<HTMLInputElement>(null);
	const endRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
	}, [messages.length, phase]);

	function choose(file: File | undefined) {
		if (!file) return;
		if (!file.type.startsWith("image/")) {
			setError("That file isn't a photo. Try a JPG or PNG.");
			return;
		}
		setError("");
		setPhoto({ file, previewUrl: URL.createObjectURL(file) });
	}

	function onDrop(event: DragEvent) {
		event.preventDefault();
		setDragging(false);
		if (phase !== "compose") return;
		choose(event.dataTransfer.files[0]);
	}

	async function send(event: FormEvent) {
		event.preventDefault();
		const note = description.trim();
		if (!photo && !note) {
			setError("Add a photo or tell us what's left.");
			return;
		}
		setError("");
		setPhase("reading");
		const sentPhoto = photo;
		onMessage(chatMessage("kitchen", note, sentPhoto ? { photo: sentPhoto.previewUrl } : {}));
		setPhoto(null);
		setDescription("");

		let photoKey: string | null = null;
		if (sentPhoto) {
			try {
				const prepared = await preparePhoto(sentPhoto.file);
				photoKey = await uploadPhoto(prepared.blob, prepared.name);
			} catch (uploadError) {
				onMessage(
					chatMessage(
						"nourishare",
						uploadError instanceof Error ? uploadError.message : "That photo didn't upload. Please try again.",
					),
				);
				setPhoto(sentPhoto);
				setDescription(note);
				setPhase("compose");
				return;
			}
		}

		const controller = new AbortController();
		const timer = window.setTimeout(() => controller.abort(), DRAFT_TIMEOUT_MS);
		let result: Awaited<ReturnType<typeof getDraft>> | null = null;
		try {
			result = await getDraft({ photoKey, description: note }, controller.signal);
		} catch {
			result = null;
		} finally {
			window.clearTimeout(timer);
		}

		const ai = result?.draft ?? null;
		setDraft({
			fromAi: ai !== null,
			photoKey,
			photoPreview: sentPhoto?.previewUrl ?? null,
			fields: {
				dish: ai?.dish ?? "",
				servings: ai ? String(ai.servings) : "",
				hot: ai?.hot ?? true,
				allergens: ai?.allergens ?? [],
				allergensConfirmed: false,
				pickUpTime: ai ? toTimeInput(ai.pickUpBy) : "",
				pickupSpot: result?.pickupSpot ?? organization.pickup_spot ?? "",
			},
		});
		setPhase("draft");
	}

	async function post() {
		if (!draft) return;
		const { fields } = draft;
		const servings = Number(fields.servings);
		const pickUpBy = fromTimeInput(fields.pickUpTime, Date.now());
		if (fields.dish.trim().length < 2) return setError("Add a dish name.");
		if (!Number.isInteger(servings) || servings < 1) return setError("Add how many servings.");
		if (!pickUpBy) return setError("Add a pick-up-by time.");
		setError("");
		setPosting(true);
		try {
			const result = await postListing({
				dish: fields.dish.trim(),
				servings,
				allergens: fields.allergens,
				allergensConfirmed: fields.allergensConfirmed,
				hot: fields.hot,
				pickUpBy,
				pickupSpot: fields.pickupSpot.trim(),
				photoKey: draft.photoKey,
			});
			onPosted(result.listing, result.points);
			onMessage(
				chatMessage(
					"nourishare",
					`Posted. Shelters nearby can see ${result.listing.dish} now, until ${formatTime(result.listing.pick_up_by)}.`,
					{
						links: [
							{ href: labelPath(result.listing.id), label: "Open label" },
							{ href: `${labelPath(result.listing.id)}/print`, label: "Print sticker" },
						],
					},
				),
			);
			onMessage(
				chatMessage(
					"nourishare",
					result.pointsAwarded > 0
						? `+${result.pointsAwarded} points for a complete listing. You're at ${result.points}.`
						: "Listings with every field filled in and allergens confirmed earn +10 points.",
					result.pointsAwarded > 0 ? { tone: "points" } : {},
				),
			);
			for (const message of rewardMessages(result.rewards, organization.id)) onMessage(message);
			setDraft(null);
			setPhase("compose");
		} catch (postError) {
			setError(postError instanceof Error ? postError.message : "That didn't post. Please try again.");
		} finally {
			setPosting(false);
		}
	}

	function startOver() {
		setDraft(null);
		setError("");
		setPhase("compose");
	}

	return (
		<section
			className={`card chat${dragging ? " is-dragging" : ""}`}
			aria-labelledby={`${id}-heading`}
			onDragOver={(event) => {
				if (phase !== "compose") return;
				event.preventDefault();
				setDragging(true);
			}}
			onDragLeave={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
			}}
			onDrop={onDrop}
		>
			<h2 id={`${id}-heading`}>What's left tonight?</h2>
			<ol className="chat-log" aria-live="polite">
				<li className="bubble from-nourishare">
					Snap a photo of what's left, or tell us about it. We'll draft the listing for you to check.
				</li>
				{messages.map((message) => (
					<li
						key={message.id}
						className={`bubble from-${message.from}${message.tone ? ` tone-${message.tone}` : ""}`}
					>
						{message.photo ? <img className="bubble-photo" src={message.photo} alt="Photo you sent" /> : null}
						{message.tone === "claim" ? <Check size={20} strokeWidth={2.25} aria-hidden="true" /> : null}
						{message.tone === "points" ? <Sparkles size={18} strokeWidth={1.9} aria-hidden="true" /> : null}
						{message.text || message.links ? (
							<span className="bubble-text">
								{message.text}
								{message.links ? (
									<span className="bubble-links">
										{message.links.map((link) => (
											<a key={link.href} href={link.href} target="_blank" rel="noopener">
												{link.label}
											</a>
										))}
									</span>
								) : null}
							</span>
						) : null}
					</li>
				))}
				{phase === "reading" ? (
					<li className="bubble from-nourishare is-thinking" role="status">
						Taking a look...
					</li>
				) : null}
			</ol>

			{phase === "draft" && draft ? (
				<DraftForm
					draft={draft}
					posting={posting}
					error={error}
					onChange={(fields) => setDraft({ ...draft, fields })}
					onPost={() => void post()}
					onCancel={startOver}
				/>
			) : null}

			{phase === "compose" ? (
				<form className="composer" onSubmit={(event) => void send(event)}>
					{photo ? (
						<div className="composer-photo">
							<img src={photo.previewUrl} alt="Photo ready to send" />
							<button
								type="button"
								className="icon-button"
								aria-label="Remove photo"
								onClick={() => setPhoto(null)}
							>
								<X size={18} strokeWidth={1.9} aria-hidden="true" />
							</button>
						</div>
					) : (
						<div className="dropzone">
							<ImagePlus size={22} strokeWidth={1.75} aria-hidden="true" />
							<span>Drop a photo here</span>
						</div>
					)}
					<label className="field">
						<span>What's left? (optional with a photo)</span>
						<textarea
							rows={2}
							value={description}
							maxLength={500}
							placeholder="For example: half a hotel pan of tomato soup"
							onChange={(event) => setDescription(event.target.value)}
						/>
					</label>
					<div className="actions">
						<input
							ref={fileInput}
							id={`${id}-photo`}
							className="visually-hidden"
							type="file"
							accept="image/*"
							capture="environment"
							onChange={(event) => {
								choose(event.target.files?.[0]);
								event.target.value = "";
							}}
						/>
						<button type="button" className="button-secondary" onClick={() => fileInput.current?.click()}>
							<Camera size={18} strokeWidth={1.9} aria-hidden="true" />
							Add photo
						</button>
						<button type="submit" className="button">
							<Send size={18} strokeWidth={1.9} aria-hidden="true" />
							Make a draft
						</button>
					</div>
					{error ? (
						<p className="status" role="alert">
							{error}
						</p>
					) : null}
				</form>
			) : null}
			<div ref={endRef} />
		</section>
	);
}
