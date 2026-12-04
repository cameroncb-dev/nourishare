import App from "./App.tsx";
import { LabelPage } from "./LabelPage.tsx";
import { LabelPrint } from "./LabelPrint.tsx";
import { JoinPage } from "./JoinPage.tsx";
import { WindowSticker } from "./WindowSticker.tsx";

export function Root() {
	const match = /^\/label\/([^/]+)(\/print)?\/?$/.exec(window.location.pathname);
	if (match) {
		const id = decodeURIComponent(match[1]);
		return match[2] ? <LabelPrint id={id} /> : <LabelPage id={id} />;
	}
	const join = /^\/join\/([^/]+)\/?$/.exec(window.location.pathname);
	if (join) return <JoinPage token={decodeURIComponent(join[1])} />;
	const sticker = /^\/sticker\/([^/]+)\/?$/.exec(window.location.pathname);
	if (sticker) return <WindowSticker id={decodeURIComponent(sticker[1])} />;
	return <App />;
}
