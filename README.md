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

`npm run db:setup` applies the local D1 migration and loads the sample month. `npm run db:reset` clears those rows and loads the sample again. The Reset demo data button on the landing page does the same thing when `RESET_SECRET` is set. The secret stays on the server.

## Remote Cloudflare resources

Wrangler on this machine is not logged in, so the D1 database and the R2 photo bucket exist only locally. `database_id` in `wrangler.jsonc` is a placeholder.

1. Run `npx wrangler login` and approve the browser prompt.
2. If Cloudflare asks for a payment method, add one in the dashboard before creating resources.
3. Run `npx wrangler d1 create nourishare` and replace `database_id` in `wrangler.jsonc` with the id it prints.
4. Run `npx wrangler r2 bucket create nourishare-photos`.

Do not deploy yet.
