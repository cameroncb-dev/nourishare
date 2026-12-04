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

`npm run db:setup` applies the local D1 migration, loads the sample month, and adds tonight's sample listings. `npm run db:reset` clears those rows and loads the sample again. The Reset demo data button on the landing page does the same thing when `RESET_SECRET` is set. The secret stays on the server.

Tonight's listings are timed from the moment you load them. If they've passed their pick-up time, run `npm run db:tonight` to refresh them.

## Live feed and claims

Shelters, pantries, and fridges see "Food nearby tonight": a list, a sketch map, and filters. Kitchens see tonight's posts, claims, and points. Every signed-in screen keeps one WebSocket open to a single Durable Object live room (`LiveRoom`, SQLite-backed, WebSocket hibernation). A claim is a conditional D1 update (`WHERE status = 'open'`), so only one place gets it. The live room then tells every screen.

To try it, open two browser windows (or one normal and one private, since each window keeps its own sign-in cookie). Continue as Hope House in one and Marlow's Kitchen in the other. Click Post a test listing on the kitchen side, then claim it on the shelter side.

## Remote Cloudflare resources

Wrangler on this machine is not logged in, so the D1 database and the R2 photo bucket exist only locally. `database_id` in `wrangler.jsonc` is a placeholder.

1. Run `npx wrangler login` and approve the browser prompt.
2. If Cloudflare asks for a payment method, add one in the dashboard before creating resources.
3. Run `npx wrangler d1 create nourishare` and replace `database_id` in `wrangler.jsonc` with the id it prints.
4. Run `npx wrangler r2 bucket create nourishare-photos`.

Do not deploy yet.
