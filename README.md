# Nourishare

Restaurants post leftover food with one photo. AI turns it into a safe, labeled listing, a nearby shelter claims it live, and the kitchen earns points for doing it well.

Nourishare helps two groups:

- **Kitchens** (restaurants, bakeries, grocers) with good food left at closing. They post it in a short chat, print a label for the container, and see their impact.
- **Shelters, pantries, and community fridges** nearby. They see tonight's food on a live list and map, claim what they can use, and confirm the pickup.

It is a demo. There are no passwords, phone numbers, or payments, and every impact number is sample data, labeled "Sample data" in the app.

## Architecture

One Cloudflare Worker does everything. Nothing loads from outside Cloudflare at runtime: fonts (`@fontsource`), icons (`lucide-react`), and QR codes (`qrcode`) are bundled, and the map is drawn as SVG.

```
 Browser (React app, phone or laptop)
    |  HTTPS + one WebSocket
    v
 Cloudflare Worker "nourishare"
    |-- Static assets: the React app (Workers static assets)
    |-- Hono API under /api/*
    |
    |-- D1 "nourishare" (binding DB)           organizations, donations, points, badges,
    |                                          missions, label translations, AI caches
    |-- R2 "nourishare-photos" (binding PHOTOS) food photos, keyed by SHA-256
    |-- Durable Object LiveRoom (LIVE_ROOM)     one SQLite-backed live room, WebSocket
    |                                          hibernation, pushes posts/claims/pickups
    '-- Workers AI (binding AI), Cloudflare-hosted models only:
          vision       @cf/google/gemma-4-26b-a4b-it        photo -> draft listing (strict JSON)
          translation  @cf/meta/m2m100-1.2b                 English label -> Spanish
          text         @cf/ibm-granite/granite-4.0-h-micro  one-sentence monthly impact summary
```

Every AI result is cached in D1: drafts by photo hash (`ai_drafts`), Spanish labels (`label_translations`), and monthly summaries (`impact_summaries`). If a model fails or takes more than 8 seconds, the app carries on without it: an empty listing form with the photo, the English label, or no summary.

### AI modes

`MOCK_AI` picks between the real models and saved samples:

- The deployed Worker uses `MOCK_AI=false` from `wrangler.jsonc`, so it calls Workers AI.
- Local dev reads `MOCK_AI=true` from `.dev.vars`, so it uses saved samples (`src/worker/ai-samples.json`, `ai-sample-es.json`, `ai-sample-summary.json`). `fail` and `slow` show the fallbacks.
- Local dev never calls Workers AI unless you start it with `REAL_AI=1` and also set `MOCK_AI=false` in `.dev.vars` (PowerShell: `$env:REAL_AI="1"; npm run dev`). That needs `wrangler login` and may incur charges.

## Set up from scratch

These commands run in PowerShell on Windows, and work the same on macOS and Linux. You need Node.js 20 or newer and a Cloudflare account.

1. Install:

   ```powershell
   npm install
   ```

2. Log in to Cloudflare. Approve the browser prompt.

   ```powershell
   npx wrangler login
   ```

3. Create the database. Put the `database_id` it prints into `wrangler.jsonc`, under `d1_databases`.

   ```powershell
   npx wrangler d1 create nourishare
   ```

4. Create the photo bucket. If Cloudflare asks, enable R2 in the dashboard first.

   ```powershell
   npx wrangler r2 bucket create nourishare-photos
   ```

5. Set the two secrets. Each command asks for a value: paste a long random string, and use a different one for each.

   ```powershell
   npx wrangler secret put COOKIE_SECRET
   npx wrangler secret put RESET_SECRET
   ```

   `COOKIE_SECRET` signs the "Continue as" cookie and staff invite links. `RESET_SECRET` protects the Reset demo data button.

6. Run it locally:

   ```powershell
   Copy-Item .dev.vars.example .dev.vars
   npm run db:setup
   npm run dev
   ```

   Edit `.dev.vars` and put your own long random values in it, then open http://localhost:5173. `npm run db:setup` applies the local migrations, loads the sample month, and adds tonight's listings. `npm run db:reset` starts the local data over.

7. Deploy. This builds the app and runs `wrangler deploy`:

   ```powershell
   npm run deploy
   ```

8. Set up the live database. This applies the migrations to the remote D1, then clears it and loads the sample month and tonight's listings:

   ```powershell
   npm run remote:setup
   ```

   Open the `workers.dev` URL that `npm run deploy` printed.

Other scripts:

- `npm run remote:migrate` applies only pending migrations.
- `npm run remote:reset` reloads the sample data.
- `npm run remote:tonight` refreshes only tonight's listings.

The Reset demo data button on the landing page does the same as `remote:reset`.

The sample month for Marlow's Kitchen is the 30 nights before the day it is loaded, so it always ends last night. Tonight's listings are timed from the moment they load. Before a demo, run `npm run remote:reset` or press Reset demo data.

## Demo script

Present on a laptop with the kitchen and the shelter side by side. Each window keeps its own sign-in, so use one normal and one private window.

1. **Start fresh.** On the landing page, press Reset demo data. In the left window, Continue as Marlow's Kitchen. In the right window, Continue as Hope House.
2. **Post with one photo.** In the kitchen chat ("What's left tonight?"), add a food photo or drag one in. The vision model drafts the dish, servings, likely allergens, hot or cold, and a pick-up-by time: "Our best guess from the photo. Please confirm." Check the allergens, then press Post it. The kitchen gets +10 points for a complete listing. This is Marlow's 20th donation, so the chat also shows the Zero-waste partner badge and its window sticker.
3. **It appears live.** Within a second, Hope House's "Food nearby tonight" list and map show it, marked "Just posted". Try the filters: Ready now, Pick up soon, Hot meals, Bakery.
4. **Claim it, exactly once.** Hope House picks a pickup time and presses Claim. The card shows the claimed time with a Release button, and the kitchen chat shows the claim and points.
5. **The label.** From the kitchen chat, open Print sticker to see the 4 by 3 inch sticker with a QR code. Scan it, or press View label on Hope House's card: a phone-sized label with the dish, kitchen, time made, allergens, and storage. Switch to Español.
6. **Pickup.** On the label, Hope House presses Confirm pickup. The kitchen gets +5 for an on-time handoff, live.
7. **Impact.** In the kitchen window, open Impact and rewards:
   - this month's pounds rescued, meals, donations, and on-time rate, all labeled Sample data
   - the AI's one-sentence summary
   - the calendar of donation nights
   - points and level
   - the badges, including Zero-waste partner with Print window sticker
   - this week's missions with progress bars, +50 each when finished
8. **Onboarding (optional).** Back on the landing page, Set up a kitchen walks through welcome, business details, and inviting staff by link or QR code. Set up a shelter or fridge asks for the type, food it accepts, fridge space, and hours.

## How it works

### Accounts

The landing page offers the demo accounts:

- Kitchens: Marlow's Kitchen (main), Little Loaf Bakery, Saffron House, and Greenway Market.
- Recipients: Hope House (main), Eastside Pantry, and Elm Street Community Fridge.

"Continue as" sets a signed cookie. New places can join through onboarding, which saves them to `organizations` and never edits the demo accounts. Reset demo data restores the sample data and removes places added through setup.

### Kitchen chat and listings

- The photo goes to R2. The vision model returns strict JSON, and the Worker validates it before use.
- The kitchen edits and confirms the draft, then posts it.
- A listing earns +10 points only when every field is filled in and the allergens are confirmed.

### Live feed and claims

- Every signed-in screen keeps one WebSocket open to the `LiveRoom` Durable Object.
- A claim is a conditional D1 update (`WHERE status = 'open'`), so only one place gets it. The live room then tells every screen.

### Labels

- Each listing has a public label at `/label/<id>` and a printable sticker at `/label/<id>/print`. The sticker's QR code links to the label.
- Spanish is translated once and cached. If translation fails, the label stays in English.
- The claiming shelter or the kitchen can confirm pickup from the label. An on-time handoff, on or before the pick-up-by time, earns +5.

### Impact and rewards

- **Month view:** pounds rescued (about 1 lb per serving picked up), meals (pounds / 1.2), donations, and on-time pickup rate. There is a calendar of donation nights, and a one-sentence AI summary per month that is rewritten only when that month changes.
- **Points:** +10 for a complete listing, +5 for an on-time handoff, and +50 for a finished mission. There is a level every 150 points.
- **Badges:** First share, 3-night streak, Allergen pro (10 confirmed), and Zero-waste partner (20 donations). Zero-waste partner comes with a printable window sticker at `/sticker/<kitchen id>`.
- **Weekly missions:** 3 different nights, allergens on every post (at least three), and 5 on-time pickups. Weeks run Monday to Sunday, Providence time.
- **Live updates:** `src/worker/rewards.ts` works badges and missions out from the donations after every post and pickup. It is safe to run again, so nothing is awarded twice.

### Onboarding

- **Kitchen manager:** welcome; business details (name, kind of place, address, pickup spot, closing time); invite staff by link or QR code. The link `/join/<token>` is signed with `COOKIE_SECRET`.
- **Shelter, pantry, or fridge:** welcome; details (name, type, address, food it accepts, fridge space, hours).
- **Map position:** there is no geocoding service, so new places get a fixed spot near the demo neighborhood.

### Data

D1 tables:

- `organizations`, `donations`
- `label_translations`, `points_events`, `badges`, `missions`, `impact_summaries`
- `ai_drafts`, a cache of photo drafts

Migrations are in `migrations/`. The seed is generated by `scripts/generate-seed.mjs` into `src/worker/seed.sql`.
