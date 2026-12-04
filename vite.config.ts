import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
	plugins: [
		react(),
		// Workers AI only runs on Cloudflare, so dev stays fully local (MOCK_AI) unless REAL_AI=1.
		cloudflare({ remoteBindings: process.env.REAL_AI === "1" }),
	],
});
