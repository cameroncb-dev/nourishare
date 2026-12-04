import { useEffect, useState } from "react";
import {
	CookingPot,
	Croissant,
	House,
	Refrigerator,
	ShoppingBasket,
	UtensilsCrossed,
	Warehouse,
} from "lucide-react";
import {
	continueAs,
	getDemo,
	getOrganizations,
	getSession,
	resetDemo,
	signOut,
	type Organization,
} from "./api";
import { DonorTonight } from "./DonorTonight";
import { Feed } from "./Feed";
import { Onboarding } from "./Onboarding";

const MAIN_ACCOUNTS = new Set(["marlows-kitchen", "hope-house"]);

const ICONS: Record<string, typeof UtensilsCrossed> = {
	"marlows-kitchen": UtensilsCrossed,
	"little-loaf": Croissant,
	"saffron-house": CookingPot,
	"greenway-market": ShoppingBasket,
	"hope-house": House,
	"eastside-pantry": Warehouse,
	"elm-street-fridge": Refrigerator,
};

function AccountButton({
	organization,
	pending,
	onChoose,
}: {
	organization: Organization;
	pending: boolean;
	onChoose: (id: string) => void;
}) {
	const Icon = ICONS[organization.id] ?? (organization.kind === "recipient" ? House : UtensilsCrossed);
	return (
		<button
			type="button"
			className="account"
			disabled={pending}
			aria-busy={pending}
			onClick={() => onChoose(organization.id)}
		>
			<span className="account-icon" aria-hidden="true">
				<Icon size={22} strokeWidth={1.75} />
			</span>
			<span className="account-text">
				<span className="account-kicker">Continue as</span>
				<span className="account-name">{organization.name}</span>
				<span className="account-type">{organization.type}</span>
			</span>
			{MAIN_ACCOUNTS.has(organization.id) ? <span className="chip">Main demo</span> : null}
		</button>
	);
}

function AccountGroup({
	title,
	headingId,
	intro,
	organizations,
	pending,
	onChoose,
}: {
	title: string;
	headingId: string;
	intro: string;
	organizations: Organization[];
	pending: boolean;
	onChoose: (id: string) => void;
}) {
	return (
		<section className="card" aria-labelledby={headingId}>
			<h2 id={headingId}>{title}</h2>
			<p>{intro}</p>
			<ul className="accounts">
				{organizations.map((organization) => (
					<li key={organization.id}>
						<AccountButton organization={organization} pending={pending} onChoose={onChoose} />
					</li>
				))}
			</ul>
		</section>
	);
}

function SignedInBar({
	organization,
	pending,
	onSignOut,
}: {
	organization: Organization;
	pending: boolean;
	onSignOut: () => void;
}) {
	return (
		<div className="topbar">
			<p className="brand">Nourishare</p>
			<div className="topbar-account">
				<p>
					<span className="visually-hidden">Signed in as </span>
					<strong>{organization.name}</strong> · {organization.type}
				</p>
				<button type="button" className="button-secondary" disabled={pending} onClick={onSignOut}>
					Switch account
				</button>
			</div>
		</div>
	);
}

export default function App() {
	const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
	const [loadError, setLoadError] = useState("");
	const [reloadKey, setReloadKey] = useState(0);
	const [organizations, setOrganizations] = useState<Organization[]>([]);
	const [current, setCurrent] = useState<Organization | null>(null);
	const [resetEnabled, setResetEnabled] = useState(false);
	const [pending, setPending] = useState(false);
	const [actionError, setActionError] = useState("");
	const [confirmReset, setConfirmReset] = useState(false);
	const [resetMessage, setResetMessage] = useState("");
	const [onboarding, setOnboarding] = useState<Organization["kind"] | null>(null);

	useEffect(() => {
		const controller = new AbortController();
		setPhase("loading");
		setLoadError("");
		void (async () => {
			try {
				const [nextOrganizations, session, demoEnabled] = await Promise.all([
					getOrganizations(controller.signal),
					getSession(controller.signal),
					getDemo(controller.signal),
				]);
				if (controller.signal.aborted) return;
				setOrganizations(nextOrganizations);
				setCurrent(session);
				setResetEnabled(demoEnabled);
				setPhase("ready");
			} catch (error) {
				if (controller.signal.aborted) return;
				setLoadError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
				setPhase("error");
			}
		})();
		return () => controller.abort();
	}, [reloadKey]);

	async function choose(organizationId: string) {
		setPending(true);
		setActionError("");
		try {
			const organization = await continueAs(organizationId);
			setCurrent(organization);
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
		} finally {
			setPending(false);
		}
	}

	async function leave() {
		setPending(true);
		setActionError("");
		try {
			await signOut();
			setCurrent(null);
		} catch (error) {
			setActionError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
		} finally {
			setPending(false);
		}
	}

	async function restore() {
		setPending(true);
		setResetMessage("");
		setActionError("");
		try {
			await resetDemo();
			setConfirmReset(false);
			setResetMessage("Sample data is restored.");
		} catch (error) {
			setResetMessage(error instanceof Error ? error.message : "The sample data could not be restored.");
		} finally {
			setPending(false);
		}
	}

	function startOnboarding(kind: Organization["kind"]) {
		setActionError("");
		setResetMessage("");
		setOnboarding(kind);
		window.scrollTo(0, 0);
	}

	function finishOnboarding(organization: Organization) {
		setOrganizations((previous) => [...previous, organization]);
		setCurrent(organization);
		setOnboarding(null);
		window.scrollTo(0, 0);
	}

	const onboardingOpen = phase === "ready" && !current && onboarding !== null;
	const donors = organizations.filter((organization) => organization.kind === "donor");
	const recipients = organizations.filter((organization) => organization.kind === "recipient");

	return (
		<main className={current ? "page page-wide" : "page"}>
			<header>
				{current ? (
					<SignedInBar organization={current} pending={pending} onSignOut={() => void leave()} />
				) : (
					<p className="brand">Nourishare</p>
				)}
				{current || onboardingOpen ? null : (
					<>
						<h1 className="promise">Share what's left tonight</h1>
						<p className="lede">
							Restaurants, bakeries, and grocers post leftover food. A nearby shelter, pantry, or fridge
							can claim it, and the kitchen earns points for doing it well.
						</p>
						<figure className="sample">
							<p className="tape">Roasted chicken and root vegetables</p>
							<figcaption>Sample data</figcaption>
						</figure>
					</>
				)}
			</header>

			{phase === "loading" ? <p className="note">Getting the demo accounts...</p> : null}

			{phase === "error" ? (
				<section className="card" aria-labelledby="load-error">
					<h2 id="load-error">The demo book isn't open yet</h2>
					<p role="alert">{loadError}</p>
					<div className="actions note">
						<button type="button" className="button" onClick={() => setReloadKey((value) => value + 1)}>
							Try again
						</button>
					</div>
				</section>
			) : null}

			{phase === "ready" && current ? (
				current.kind === "recipient" ? (
					<Feed organization={current} organizations={organizations} />
				) : (
					<DonorTonight organization={current} />
				)
			) : null}

			{onboardingOpen ? (
				<Onboarding kind={onboarding} onCancel={() => setOnboarding(null)} onDone={finishOnboarding} />
			) : null}

			{phase === "ready" && !current && !onboardingOpen && organizations.length === 0 ? (
				<section className="card">
					<h2>No demo accounts yet</h2>
					<p>From the project folder, run npm run db:setup, then refresh.</p>
				</section>
			) : null}

			{phase === "ready" && !current && !onboardingOpen && organizations.length > 0 ? (
				<div className="columns">
					<AccountGroup
						title="Kitchens and shops"
						headingId="kitchens-and-shops"
						intro="Pick the kitchen or shop you are running tonight."
						organizations={donors}
						pending={pending}
						onChoose={(id) => void choose(id)}
					/>
					<AccountGroup
						title="Shelters and fridges"
						headingId="shelters-and-fridges"
						intro="Pick the shelter, pantry, or fridge you are with."
						organizations={recipients}
						pending={pending}
						onChoose={(id) => void choose(id)}
					/>
				</div>
			) : null}

			{actionError ? (
				<p className="status" role="alert">
					{actionError}
				</p>
			) : null}

			{phase === "ready" && !current && !onboardingOpen ? (
				<section className="card setup" aria-labelledby="setup-heading">
					<h2 id="setup-heading">New to Nourishare?</h2>
					<p>Set up your own kitchen or shelter in a few short steps. The demo accounts stay as they are.</p>
					<div className="actions note">
						<button type="button" className="button" onClick={() => startOnboarding("donor")}>
							<UtensilsCrossed size={18} aria-hidden="true" />
							Set up a kitchen
						</button>
						<button type="button" className="button-secondary" onClick={() => startOnboarding("recipient")}>
							<House size={18} aria-hidden="true" />
							Set up a shelter or fridge
						</button>
					</div>
				</section>
			) : null}

			{phase === "ready" && !current && !onboardingOpen ? (
				<section className="card reset" aria-labelledby="reset-heading">
					<h2 id="reset-heading">Start the demo over</h2>
					<p>
						This puts Marlow's Kitchen sample month and tonight's sample listings back the way they were, and
						removes places added through setup.
					</p>
					{resetEnabled ? (
						<div className="actions note">
							{confirmReset ? (
								<>
									<button type="button" className="button" disabled={pending} onClick={() => void restore()}>
										Yes, restore sample data
									</button>
									<button
										type="button"
										className="button-secondary"
										disabled={pending}
										onClick={() => setConfirmReset(false)}
									>
										Cancel
									</button>
								</>
							) : (
								<button type="button" className="button-secondary" onClick={() => setConfirmReset(true)}>
									Reset demo data
								</button>
							)}
						</div>
					) : (
						<p className="note">Reset is turned off until the demo secret is set.</p>
					)}
					{resetMessage ? (
						<p className="status" role={resetMessage.includes("restored") ? "status" : "alert"}>
							{resetMessage}
						</p>
					) : null}
				</section>
			) : null}
		</main>
	);
}
