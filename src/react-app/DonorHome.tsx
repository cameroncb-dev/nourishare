import { useState } from "react";
import { MessageCircle, Trophy } from "lucide-react";
import type { Organization } from "./api";
import { DonorImpact } from "./DonorImpact";
import { DonorTonight } from "./DonorTonight";

type View = "tonight" | "impact";

/** Both views stay mounted so the kitchen chat keeps its messages when switching. */
export function DonorHome({ organization }: { organization: Organization }) {
	const [view, setView] = useState<View>("tonight");

	function show(next: View) {
		setView(next);
		window.scrollTo(0, 0);
	}

	return (
		<>
			<nav className="donor-tabs" aria-label="Kitchen pages">
				<button
					type="button"
					className={view === "tonight" ? "tab is-current" : "tab"}
					aria-current={view === "tonight" ? "page" : undefined}
					onClick={() => show("tonight")}
				>
					<MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" />
					Tonight
				</button>
				<button
					type="button"
					className={view === "impact" ? "tab is-current" : "tab"}
					aria-current={view === "impact" ? "page" : undefined}
					onClick={() => show("impact")}
				>
					<Trophy size={18} strokeWidth={1.9} aria-hidden="true" />
					Impact and rewards
				</button>
			</nav>
			<div hidden={view !== "tonight"}>
				<DonorTonight organization={organization} onShowImpact={() => show("impact")} />
			</div>
			<div hidden={view !== "impact"}>
				<DonorImpact organization={organization} />
			</div>
		</>
	);
}
