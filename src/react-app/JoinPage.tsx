import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { acceptInvite, getInvite, type Organization } from "./api";
import { InviteStaff } from "./Illustrations";

export function JoinPage({ token }: { token: string }) {
	const [organization, setOrganization] = useState<Pick<Organization, "id" | "name" | "type"> | null>(null);
	const [error, setError] = useState("");
	const [joining, setJoining] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		getInvite(token, controller.signal).then(
			(found) => setOrganization(found),
			(caught: unknown) => {
				if (controller.signal.aborted) return;
				setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
			},
		);
		return () => controller.abort();
	}, [token]);

	async function join() {
		setJoining(true);
		setError("");
		try {
			await acceptInvite(token);
			window.location.assign("/");
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
			setJoining(false);
		}
	}

	return (
		<main className="page">
			<header>
				<p className="brand">Nourishare</p>
			</header>
			<section className="card onboarding" aria-labelledby="join-heading" aria-busy={!organization && !error}>
				<div className="onboarding-art">
					<InviteStaff />
				</div>
				{organization ? (
					<>
						<h2 id="join-heading">Join {organization.name}</h2>
						<p>
							Your manager invited you to post tonight's leftover food for {organization.name}. This device
							will be signed in as {organization.name}.
						</p>
						<div className="actions note">
							<button type="button" className="button" disabled={joining} onClick={() => void join()}>
								{joining ? "Joining..." : `Join ${organization.name}`}
								{joining ? null : <ArrowRight size={18} aria-hidden="true" />}
							</button>
						</div>
					</>
				) : (
					<h2 id="join-heading">{error ? "This invite link doesn't work" : "Opening your invite..."}</h2>
				)}
				{error ? (
					<p className="status warning-text" role="alert">
						{error}
					</p>
				) : null}
			</section>
		</main>
	);
}
