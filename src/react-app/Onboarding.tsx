import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Copy } from "lucide-react";
import QRCode from "qrcode";
import {
	ACCEPTS,
	DONOR_TYPES,
	FRIDGE_SPACE,
	RECIPIENT_TYPES,
	createOrganization,
	getInvitePath,
	type Organization,
} from "./api";
import { InviteStaff, KitchenDetails, KitchenWelcome, ShelterDetails, ShelterWelcome } from "./Illustrations";

type Props = {
	kind: Organization["kind"];
	onCancel: () => void;
	onDone: (organization: Organization) => void;
};

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function Screen({
	step,
	total,
	title,
	illustration,
	children,
}: {
	step: number;
	total: number;
	title: string;
	illustration: ReactNode;
	children: ReactNode;
}) {
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		heading.current?.focus();
	}, [step]);
	return (
		<section className="card onboarding" aria-labelledby="onboarding-heading">
			<div className="onboarding-art">{illustration}</div>
			<p className="onboarding-step">
				Step {step} of {total}
			</p>
			<ol className="onboarding-dots" aria-hidden="true">
				{Array.from({ length: total }, (_, index) => (
					<li key={index} className={index < step ? "is-done" : undefined} />
				))}
			</ol>
			<h2 id="onboarding-heading" ref={heading} tabIndex={-1}>
				{title}
			</h2>
			{children}
		</section>
	);
}

function Choices({
	legend,
	name,
	options,
	value,
	onChange,
}: {
	legend: string;
	name: string;
	options: readonly string[];
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<fieldset className="choice-set">
			<legend>{legend}</legend>
			<div className="choices">
				{options.map((option) => (
					<label key={option} className="choice">
						<input
							type="radio"
							name={name}
							required
							checked={value === option}
							onChange={() => onChange(option)}
						/>
						<span>{option}</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}

export function Onboarding({ kind, onCancel, onDone }: Props) {
	return kind === "donor" ? (
		<KitchenOnboarding onCancel={onCancel} onDone={onDone} />
	) : (
		<ShelterOnboarding onCancel={onCancel} onDone={onDone} />
	);
}

function KitchenOnboarding({ onCancel, onDone }: Omit<Props, "kind">) {
	const [step, setStep] = useState(1);
	const [name, setName] = useState("");
	const [address, setAddress] = useState("");
	const [type, setType] = useState("");
	const [pickupSpot, setPickupSpot] = useState("");
	const [closingTime, setClosingTime] = useState("21:00");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [organization, setOrganization] = useState<Organization | null>(null);

	async function save(event: FormEvent) {
		event.preventDefault();
		if (!type) {
			setError("Choose what kind of place it is.");
			return;
		}
		setSaving(true);
		setError("");
		try {
			const created = await createOrganization({
				kind: "donor",
				name,
				address,
				type,
				pickup_spot: pickupSpot,
				closing_time: closingTime,
			});
			setOrganization(created);
			setStep(3);
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setSaving(false);
		}
	}

	if (step === 1) {
		return (
			<Screen step={1} total={3} title="Welcome, kitchen manager" illustration={<KitchenWelcome />}>
				<p>
					When food is left at closing, you post it in a quick chat. A nearby shelter, pantry, or fridge
					claims it and picks it up. Your kitchen earns points for complete listings and on-time pickups.
				</p>
				<p>Setup takes three short steps: this one, your business details, and inviting your staff.</p>
				<div className="actions note">
					<button type="button" className="button" onClick={() => setStep(2)}>
						Get started
						<ArrowRight size={18} aria-hidden="true" />
					</button>
					<button type="button" className="button-secondary" onClick={onCancel}>
						Back to accounts
					</button>
				</div>
			</Screen>
		);
	}

	if (step === 2 || !organization) {
		return (
			<Screen step={2} total={3} title="Tell us about your place" illustration={<KitchenDetails />}>
				<form className="onboarding-form" onSubmit={(event) => void save(event)}>
					<label className="field">
						Business name
						<input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} autoComplete="organization" />
					</label>
					<Choices legend="Kind of place" name="donor-type" options={DONOR_TYPES} value={type} onChange={setType} />
					<label className="field">
						Street address
						<input
							value={address}
							onChange={(event) => setAddress(event.target.value)}
							required
							minLength={5}
							maxLength={160}
							autoComplete="street-address"
						/>
					</label>
					<label className="field">
						Pickup spot
						<input
							value={pickupSpot}
							onChange={(event) => setPickupSpot(event.target.value)}
							required
							minLength={2}
							maxLength={120}
							placeholder="Back door on Elm Street, ring the bell"
						/>
					</label>
					<label className="field field-short">
						Closing time
						<input type="time" value={closingTime} onChange={(event) => setClosingTime(event.target.value)} required />
					</label>
					{error ? (
						<p className="status warning-text" role="alert">
							{error}
						</p>
					) : null}
					<div className="actions">
						<button type="submit" className="button" disabled={saving}>
							{saving ? "Saving..." : "Save and continue"}
							{saving ? null : <ArrowRight size={18} aria-hidden="true" />}
						</button>
						<button type="button" className="button-secondary" disabled={saving} onClick={() => setStep(1)}>
							<ArrowLeft size={18} aria-hidden="true" />
							Back
						</button>
					</div>
				</form>
			</Screen>
		);
	}

	return <InviteScreen organization={organization} onDone={onDone} />;
}

function InviteScreen({ organization, onDone }: { organization: Organization; onDone: (organization: Organization) => void }) {
	const [link, setLink] = useState("");
	const [qr, setQr] = useState("");
	const [error, setError] = useState("");
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		getInvitePath(controller.signal)
			.then((path) => {
				const url = new URL(path, window.location.origin).toString();
				setLink(url);
				return QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: "#343B35", light: "#FFFFFF" } });
			})
			.then(
				(dataUrl) => {
					if (!controller.signal.aborted) setQr(dataUrl);
				},
				(caught: unknown) => {
					if (!controller.signal.aborted) setError(errorText(caught));
				},
			);
		return () => controller.abort();
	}, []);

	async function copy() {
		try {
			await navigator.clipboard.writeText(link);
			setCopied(true);
		} catch {
			setError("Copying didn't work here. Select the link and copy it yourself.");
		}
	}

	return (
		<Screen step={3} total={3} title="Invite your staff" illustration={<InviteStaff />}>
			<p>
				{organization.name} is saved. Anyone on your team who opens this link, or scans the code, can post
				tonight's food for {organization.name}.
			</p>
			<div className="invite">
				{qr ? (
					<img className="invite-qr" src={qr} width={160} height={160} alt={`QR code for the ${organization.name} staff invite link`} />
				) : (
					<div className="invite-qr" aria-hidden="true" />
				)}
				<div className="invite-link">
					<label className="field">
						Staff invite link
						<input value={link} readOnly onFocus={(event) => event.target.select()} />
					</label>
					<div className="actions">
						<button type="button" className="button-secondary" disabled={!link} onClick={() => void copy()}>
							{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
							{copied ? "Link copied" : "Copy link"}
						</button>
					</div>
					<p className="field-hint-plain" role="status">
						{copied ? "Paste it into your staff group chat." : ""}
					</p>
				</div>
			</div>
			{error ? (
				<p className="status warning-text" role="alert">
					{error}
				</p>
			) : null}
			<div className="actions note">
				<button type="button" className="button" onClick={() => onDone(organization)}>
					Go to tonight's kitchen
					<ArrowRight size={18} aria-hidden="true" />
				</button>
			</div>
		</Screen>
	);
}

function ShelterOnboarding({ onCancel, onDone }: Omit<Props, "kind">) {
	const [step, setStep] = useState(1);
	const [name, setName] = useState("");
	const [address, setAddress] = useState("");
	const [type, setType] = useState("");
	const [accepts, setAccepts] = useState<string[]>([]);
	const [fridgeSpace, setFridgeSpace] = useState("");
	const [hours, setHours] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	async function save(event: FormEvent) {
		event.preventDefault();
		if (!type) return setError("Choose what kind of place it is.");
		if (accepts.length === 0) return setError("Choose at least one kind of food you can take.");
		if (!fridgeSpace) return setError("Choose how much fridge space you have.");
		setSaving(true);
		setError("");
		try {
			const created = await createOrganization({
				kind: "recipient",
				name,
				address,
				type,
				accepts,
				fridge_space: fridgeSpace,
				hours,
			});
			onDone(created);
		} catch (caught) {
			setError(errorText(caught));
			setSaving(false);
		}
	}

	if (step === 1) {
		return (
			<Screen step={1} total={2} title="Welcome to Nourishare" illustration={<ShelterWelcome />}>
				<p>
					Restaurants, bakeries, and grocers nearby post good food they have left at closing. You see it on a
					live list and map, claim what you can use, and pick it up.
				</p>
				<p>Next, tell us a little about your place so kitchens know what to send.</p>
				<div className="actions note">
					<button type="button" className="button" onClick={() => setStep(2)}>
						Get started
						<ArrowRight size={18} aria-hidden="true" />
					</button>
					<button type="button" className="button-secondary" onClick={onCancel}>
						Back to accounts
					</button>
				</div>
			</Screen>
		);
	}

	return (
		<Screen step={2} total={2} title="Tell us about your organization" illustration={<ShelterDetails />}>
			<form className="onboarding-form" onSubmit={(event) => void save(event)}>
				<label className="field">
					Organization name
					<input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} autoComplete="organization" />
				</label>
				<Choices legend="Type" name="recipient-type" options={RECIPIENT_TYPES} value={type} onChange={setType} />
				<label className="field">
					Street address
					<input
						value={address}
						onChange={(event) => setAddress(event.target.value)}
						required
						minLength={5}
						maxLength={160}
						autoComplete="street-address"
					/>
				</label>
				<fieldset className="choice-set">
					<legend>Food you can accept</legend>
					<div className="choices">
						{ACCEPTS.map((option) => (
							<label key={option} className="choice">
								<input
									type="checkbox"
									checked={accepts.includes(option)}
									onChange={(event) =>
										setAccepts(event.target.checked ? [...accepts, option] : accepts.filter((item) => item !== option))
									}
								/>
								<span>{option}</span>
							</label>
						))}
					</div>
				</fieldset>
				<Choices legend="Fridge space" name="fridge-space" options={FRIDGE_SPACE} value={fridgeSpace} onChange={setFridgeSpace} />
				<label className="field">
					Hours you can receive food
					<input
						value={hours}
						onChange={(event) => setHours(event.target.value)}
						required
						minLength={2}
						maxLength={120}
						placeholder="Every day, 6 PM to 10 PM"
					/>
				</label>
				{error ? (
					<p className="status warning-text" role="alert">
						{error}
					</p>
				) : null}
				<div className="actions">
					<button type="submit" className="button" disabled={saving}>
						{saving ? "Saving..." : "Save and see tonight's food"}
						{saving ? null : <ArrowRight size={18} aria-hidden="true" />}
					</button>
					<button type="button" className="button-secondary" disabled={saving} onClick={() => setStep(1)}>
						<ArrowLeft size={18} aria-hidden="true" />
						Back
					</button>
				</div>
			</form>
		</Screen>
	);
}
