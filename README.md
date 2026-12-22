# DokoFlow — Netlify + Supabase export

DokoFlow (social-commerce SaaS for sellers in Nepal) packaged to deploy on
**Netlify** with **Supabase** as the database: the React app is a static
site, the backend runs as Netlify Functions, data lives in Supabase
(Postgres), and product pictures are stored in **Netlify Blobs**. Seller
accounts, storefronts, orders, the unified inbox, AI replies, product
pictures and the Facebook/Instagram connection all work the same as in the
original app.

## What you need

1. A **Netlify** account (netlify.com).
2. A free **Supabase** project (supabase.com) — this holds sellers,
   products, orders and conversations. The free tier is plenty to launch.

## Step 1 — Create the Supabase project

1. Sign up at https://supabase.com (GitHub login works).
2. **New project**: name it e.g. `dokoflow`, set a strong **database
   password** (save it — you need it below), and pick a region close to
   Nepal (e.g. Mumbai `ap-south-1` if offered).
3. Wait for the project to finish provisioning, then click **Connect**
   (top of the dashboard) and copy the **Transaction pooler** connection
   string. It looks like:

   ```
   postgresql://postgres.yourprojectref:[YOUR-PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
   ```

4. Replace `[YOUR-PASSWORD]` with the database password from step 2.
   (If your password contains special characters like `@` or `#`, either
   URL-encode them or reset the password to letters/numbers in
   **Project Settings → Database**.)

Tables are created automatically on the first request — no SQL to run.
If you prefer, `supabase-schema.sql` in this repo can be pasted into the
Supabase **SQL Editor** to create them yourself.

> The connection string is a server-only secret. Put it only in Netlify
> environment variables — never in frontend code and never commit it to Git.

## Step 2 — Deploy to Netlify

**Option A: Git (recommended for updates)**

1. Push this folder to a GitHub repository.
2. In Netlify: **Add new site → Import an existing project → GitHub**, pick
   the repo. Build settings are read from `netlify.toml`
   (build `npm run build`, publish `dist`) — just confirm.
3. Before/at first deploy, add the environment variable
   (**Site configuration → Environment variables**):
   - `SUPABASE_DATABASE_URL` = your Supabase pooler connection string
4. Deploy. Your site is live at `https://<your-site>.netlify.app`.

**Option B: Netlify CLI (no Git)**

```bash
npm install
npx netlify deploy --build --prod
```

The CLI will ask you to log in and create/link a site. Then set the
environment variable in the Netlify dashboard (or
`npx netlify env:set SUPABASE_DATABASE_URL "..."`) and deploy once more so
the functions pick it up.

> Drag-and-drop deploy of the `dist` folder alone will **not** work — the
> backend functions must be deployed too, which Git/CLI deploys handle.

## Step 3 — First run

- Open your site, click **Explore demo dashboard** to see the Himalayan
  Threads demo store (seeded automatically), or **Create free seller
  account** to start your own store.
- Connect Facebook/Instagram in **Integrations** with a Meta Page Access
  Token, exactly as before.
- Add a custom domain in **Netlify → Domain management** when ready.
- You can browse your data anytime in Supabase → **Table Editor**
  (`sellers`, `products`, `orders`, `conversations`, …).

## Local development

```bash
npm install
cp .env.example .env   # fill in your Supabase connection string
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
- Supabase free projects pause after a week of inactivity; opening the
  Supabase dashboard (or any database activity) wakes them. Upgrade when
  you have real sellers.

## Project layout

- `src/` — React app (landing, dashboard, storefront)
- `server/actions.ts` — all backend actions (auth, products, orders, inbox,
  Meta connection, AI replies)
- `server/db.ts` — Supabase Postgres connection + automatic table creation
- `server/schema.ts` — database schema (Drizzle)
- `server/blobs.ts` — product pictures in Netlify Blobs
- `netlify/functions/` — `actions` endpoint + `blob` image server
- `supabase-schema.sql` — optional manual table setup for Supabase
- `netlify.toml` — build/publish/functions config
