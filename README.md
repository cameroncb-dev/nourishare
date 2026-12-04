# Nourishare

A demo that connects kitchens with leftover food to nearby shelters, pantries, and community fridges.

This step is the local app: one Cloudflare Worker serves the React app and a Hono API, with a local D1 database, sample month for Marlow's Kitchen, a demo account picker, and self-hosted fonts.

## Run locally

```bash
npm install
cp .dev.vars.example .dev.vars
```

Put a long random value in `COOKIE_SECRET` and a different one in `RESET_SECRET`. Then:

```bash
npm run db:setup
npm run dev
```

Open http://localhost:5173

`npm run db:setup` applies the local D1 migrations, loads the sample month, and adds tonight's sample listings. `npm run db:reset` clears those rows and loads the sample again. The Reset demo data button on the landing page does the same thing when `RESET_SECRET` is set. The secret stays on the server.

Tonight's listings are timed from the moment you load them. If they've passed their pick-up time, run `npm run db:tonight` to refresh them.

## Live feed and claims

Shelters, pantries, and fridges see "Food nearby tonight": a list, a sketch map, and filters. Kitchens see tonight's posts, claims, and points. Every signed-in screen keeps one WebSocket open to a single Durable Object live room (`LiveRoom`, SQLite-backed, WebSocket hibernation). A claim is a conditional D1 update (`WHERE status = 'open'`), so only one place gets it. The live room then tells every screen.

To try it, open two browser windows (or one normal and one private, since each window keeps its own sign-in cookie). Continue as Hope House in one and Marlow's Kitchen in the other. Post something from the kitchen chat, then claim it on the shelter side.

## Kitchen chat and the vision model

"What's left tonight?" takes a photo (Add photo, or drag one onto the chat) and/or a typed note. The photo goes to R2 (`PHOTOS`), keyed by the SHA-256 of its bytes. The vision model drafts the dish, servings, likely allergens from the top 9, hot or cold, and a pick-up-by time as strict JSON, which the Worker validates before use. The kitchen edits and confirms the draft, then Post it publishes into the live feed. A listing earns +10 points only when every field is filled in and the allergens are confirmed. If the model fails or takes more than 8 seconds, the same form opens empty with the photo.

The model is `@cf/google/gemma-4-26b-a4b-it`: Cloudflare-hosted, accepts images, supports `json_schema` output, and is a 4B-active mixture of experts, so it answers quickly and costs little.

Drafts are cached in D1 (`ai_drafts`, by photo hash and model), so the same photo is never sent to the model twice.

`MOCK_AI` (in `wrangler.jsonc`, overridable in `.dev.vars`) controls the model:

- `true`: saved sample answers from `src/worker/ai-samples.json`, picked by keywords in the note. This is the default.
- `fail`: an unusable answer, to see the fallback form.
- `slow`: takes longer than 8 seconds, to see the timeout fallback.
- `false`: calls Workers AI. Local dev keeps Cloudflare bindings local unless you start it with `REAL_AI=1` (PowerShell: `$env:REAL_AI="1"; npm run dev`), which needs `wrangler login` and may incur charges.

## Remote Cloudflare resources

Wrangler on this machine is not logged in, so the D1 database and the R2 photo bucket exist only locally. `database_id` in `wrangler.jsonc` is a placeholder.

1. Run `npx wrangler login` and approve the browser prompt.
2. If Cloudflare asks for a payment method, add one in the dashboard before creating resources.
3. Run `npx wrangler d1 create nourishare` and replace `database_id` in `wrangler.jsonc` with the id it prints.
4. Run `npx wrangler r2 bucket create nourishare-photos`.

Do not deploy yet.
