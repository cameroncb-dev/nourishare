import App from "./App.tsx";
import { LabelPage } from "./LabelPage.tsx";
import { LabelPrint } from "./LabelPrint.tsx";

export function Root() {
	const match = /^\/label\/([^/]+)(\/print)?\/?$/.exec(window.location.pathname);
	if (match) {
		const id = decodeURIComponent(match[1]);
		return match[2] ? <LabelPrint id={id} /> : <LabelPage id={id} />;
	}
	return <App />;
}
