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
- `false`: calls Workers AI. Every model call goes through one guard in `src/worker/ai.ts` that refuses unless `MOCK_AI` is `false`, so the other modes make no AI calls at all. Local dev keeps Cloudflare bindings local unless you start it with `REAL_AI=1` (PowerShell: `$env:REAL_AI="1"; npm run dev`), which needs `wrangler login` and may incur charges.

## Labels and pickup

Every listing has a public, phone-sized label at `/label/<id>`: the dish on a tape strip, the kitchen, when it was made, the allergens the kitchen confirmed, and storage (keep cold, eat by, reheat until steaming hot). An English/Español toggle switches the label text. Spanish comes from `@cf/meta/m2m100-1.2b`, Cloudflare's hosted translation model, and is cached in `label_translations`. If translation fails, the label stays in English. With `MOCK_AI` on, a saved Spanish sample (`src/worker/ai-sample-es.json`) is used.

`/label/<id>/print` is a 4 by 3 inch sticker with the same tape look and a QR code, made by the bundled `qrcode` package, that opens the label page.

The shelter that claimed a listing, or the kitchen, can tap Confirm pickup on the label when signed in. That marks it picked up, awards +5 on-time points when it's on or before the pick-up-by time, and updates the kitchen chat live. The kitchen chat and Tonight's posts link to each label and sticker; the shelter's claimed card has View label.

## Impact and rewards

Kitchens have two tabs: Tonight (the chat) and Impact and rewards. Every number on the dashboard is labeled Sample data.

- Month view with previous and next: pounds rescued (estimated at about 1 lb per serving picked up), meals (pounds / 1.2), donations, and the on-time pickup rate, plus a calendar marking donation nights.
- A one-sentence monthly summary from `@cf/ibm-granite/granite-4.0-h-micro`. It's Cloudflare-hosted and small, with no reasoning step, so one sentence comes back fast, and it's the lowest-priced text model in the catalog. It's cached in `impact_summaries` and only written again when something in that month changes after it was saved. With `MOCK_AI` on, a saved sample sentence (`src/worker/ai-sample-summary.json`) is filled in with the numbers.
- Points and level (a level every 150 points). Badges: First share, 3-night streak, Allergen pro (10 confirmed), and Zero-waste partner (20 donations), which unlocks a printable window sticker at `/sticker/<kitchen id>`.
- Weekly missions (Monday to Sunday, Providence time) with progress bars: 3 different nights, allergens on every post (at least three), and 5 on-time pickups. Each finished mission is +50, once.

Badges, missions, and mission points are worked out from the donations by `src/worker/rewards.ts`. That runs after every post and pickup, and again when a kitchen screen loads. It is safe to repeat, because the rows have fixed keys. New badges and finished missions show up in the kitchen chat, and the dashboard refreshes from the live room.

The sample month for Marlow's Kitchen is the 30 nights before the day you run `db:setup` or `db:reset`, so it always ends last night. It has 19 donations, so tonight's first post earns Zero-waste partner.

## Onboarding

The landing page keeps the demo accounts and adds "New to Nourishare?" with Set up a kitchen and Set up a shelter or fridge. Each creates a new row in `organizations` (migration `0003_onboarding.sql` adds `closing_time` and `fridge_space`) and signs you in as it. The demo accounts are never edited, and Reset demo data removes places added through setup.

- Kitchen manager: welcome; business details (name, kind of place, address, pickup spot, closing time); invite staff by link or QR code. The invite link is `/join/<token>`, where the token is the organization id signed with `COOKIE_SECRET`. Opening it and tapping Join signs that device in as the kitchen.
- Shelter, pantry, or fridge: welcome; organization details (name, type, address, food it accepts, fridge space, hours).

There is no geocoding service, so new places get a fixed spot near the demo neighborhood on the map.

## Remote Cloudflare resources

Wrangler on this machine is not logged in, so the D1 database and the R2 photo bucket exist only locally. `database_id` in `wrangler.jsonc` is a placeholder.

1. Run `npx wrangler login` and approve the browser prompt.
2. If Cloudflare asks for a payment method, add one in the dashboard before creating resources.
3. Run `npx wrangler d1 create nourishare` and replace `database_id` in `wrangler.jsonc` with the id it prints.
4. Run `npx wrangler r2 bucket create nourishare-photos`.

Do not deploy yet.
