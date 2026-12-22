# DokoFlow — Netlify export

DokoFlow (social-commerce SaaS for sellers in Nepal) packaged to deploy on
**Netlify**: the React app is a static site, the backend runs as Netlify
Functions, data lives in a **Turso** (SQLite) database, and product pictures
are stored in **Netlify Blobs**. Seller accounts, storefronts, orders, the
unified inbox, AI replies, product pictures and the Facebook/Instagram
connection all work the same as in the original app.

## What you need

1. A **Netlify** account (netlify.com).
2. A free **Turso** database (turso.tech) — this holds sellers, products,
   orders and conversations. Netlify's own hosting has no built-in SQL
   database, so Turso provides it; the free tier is plenty to launch.

## Step 1 — Create the Turso database

1. Sign up at https://turso.tech (GitHub/Google login works).
2. Create a database named e.g. `dokoflow` (pick a region close to Nepal,
   e.g. Mumbai `bom` if offered).
3. Open the database and copy:
   - the **Database URL** — looks like `libsql://dokoflow-yourname.turso.io`
   - an **auth token** (Create token / "Generate token").

Tables are created automatically on the first request — no SQL to run.

## Step 2 — Deploy to Netlify

**Option A: Git (recommended for updates)**

1. Push this folder to a GitHub repository.
2. In Netlify: **Add new site → Import an existing project → GitHub**, pick
   the repo. Build settings are read from `netlify.toml`
   (build `npm run build`, publish `dist`) — just confirm.
3. Before/at first deploy, add environment variables
   (**Site configuration → Environment variables**):
   - `TURSO_DATABASE_URL` = your Turso database URL
   - `TURSO_AUTH_TOKEN` = your Turso auth token
4. Deploy. Your site is live at `https://<your-site>.netlify.app`.

**Option B: Netlify CLI (no Git)**

```bash
npm install
npx netlify deploy --build --prod
```

The CLI will ask you to log in and create/link a site. Then set the two
environment variables in the Netlify dashboard (or `npx netlify env:set
TURSO_DATABASE_URL ...`) and deploy once more so the functions pick them up.

> Drag-and-drop deploy of the `dist` folder alone will **not** work — the
> backend functions must be deployed too, which Git/CLI deploys handle.

## Step 3 — First run

- Open your site, click **Explore demo dashboard** to see the Himalayan
  Threads demo store (seeded automatically), or **Create free seller
  account** to start your own store.
- Connect Facebook/Instagram in **Integrations** with a Meta Page Access
  Token, exactly as before.
- Add a custom domain in **Netlify → Domain management** when ready.

## Local development

```bash
npm install
cp .env.example .env   # fill in your Turso URL + token
npx netlify dev        # runs the site + functions together
```

(`npm run dev` alone serves only the frontend; API calls need `netlify dev`.)

## Notes & limits (same as the original MVP)

- WhatsApp/TikTok connections, eSewa/Khalti/QR live payment processing and
  subscription billing charges are still demo/setup states — they need the
  providers' merchant/API approvals.
- Facebook/Instagram sync is manual; instant AI auto-replies need Meta app
  review + webhooks.
- Email password reset is not implemented yet.
- The Meta Page Access Token is kept in the seller's browser and is never
  stored in the database (only a SHA-256 fingerprint).

## Project layout

- `src/` — React app (landing, dashboard, storefront)
- `server/actions.ts` — all backend actions (auth, products, orders, inbox,
  Meta connection, AI replies)
- `server/db.ts` — Turso connection + automatic table creation
- `server/blobs.ts` — product pictures in Netlify Blobs
- `netlify/functions/` — `actions` endpoint + `blob` image server
- `netlify.toml` — build/publish/functions config
