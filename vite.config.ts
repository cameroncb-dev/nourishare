import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ command }) => {
	const realAiInDev = process.env.REAL_AI === "1";
	return {
		define: {
			// Built (deployed) code may call Workers AI. `npm run dev` may only with REAL_AI=1.
			__ALLOW_REAL_AI__: JSON.stringify(command === "build" || realAiInDev),
		},
		plugins: [
			react(),
			// Workers AI only runs on Cloudflare, so dev stays fully local unless REAL_AI=1.
			cloudflare({ remoteBindings: realAiInDev }),
		],
	};
});
