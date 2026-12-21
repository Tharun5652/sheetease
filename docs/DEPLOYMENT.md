# Deploying SheetEase (free)

SheetEase 3.0 is one Cloudflare Worker that serves both the app (static files from `dist/`) and its API (`/api/*`), with a Cloudflare D1 database. Everything below fits in Cloudflare's **Workers Free** plan. There is no card on file, no paid API and nothing that bills automatically: if a free limit is ever reached, Cloudflare returns errors for the rest of the day instead of charging.

Projects, records and photos are **not** stored in D1. They stay in each person's browser (IndexedDB, Dexie). D1 holds accounts, sessions, settings for the admin, opt-in usage counts, feedback, community templates and only the workbooks a person explicitly turns sync on for (without photos).

## What you need (all free)

- A Cloudflare account (free plan).
- Node.js 22 and npm.
- A Google Cloud project and/or a GitHub account for sign-in buttons (see [OAUTH_SETUP.md](OAUTH_SETUP.md)).
- Optional: a Resend account (free tier, 3,000 emails/month) for password-reset and verification emails.

## Fastest route: GitHub Actions (recommended)

The repository includes `.github/workflows/deploy-cloudflare.yml`. Every push to `main` (or a manual run from the Actions tab) tests, builds, finds or creates the `sheetease` D1 database, applies migrations and deploys the Worker. It needs two **repository secrets** (GitHub → Settings → Secrets and variables → Actions):

- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare dashboard → Workers & Pages → right-hand column.
- `CLOUDFLARE_API_TOKEN` — Cloudflare dashboard → My Profile → API Tokens → Create Token → “Edit Cloudflare Workers” template, then add **Account → D1 → Edit**. Limit it to your account.

After the first run, set the Worker secrets once (step 4 below; `BETTER_AUTH_SECRET` is required for sign-in) and set `BETTER_AUTH_URL` in `server/wrangler.jsonc` to the Worker address the run printed, then push again. Without the two repository secrets the workflow stops at its first step and changes nothing.

## Optional: the app on Render (free static site)

`render.yaml` is a Render Blueprint for a **free Static Site** built from `main` with `npm ci && npm run build` and published from `dist`, with single-page routing and security headers. The API stays on the Cloudflare Worker: Render rewrites `/api/*` to it, so sign-in cookies stay first-party on the Render address.

1. Deploy the Worker first (above) and note its address.
2. In `render.yaml`, replace `WORKER_HOST` with that address (for example `sheetease.<account>.workers.dev`) and push.
3. Render dashboard → New → Blueprint → pick this repository. Check that the plan shows **Free**; do not add a database (Render's free PostgreSQL expires and is not used).
4. On the Worker set `BETTER_AUTH_URL` to the Render address (`https://sheetease.onrender.com` or similar) and `TRUSTED_ORIGINS` to the same address, and use the Render address in the Google and GitHub OAuth callback URLs (`<render address>/api/auth/callback/google`).

If you would rather have one address, skip Render: the Worker already serves the app and the API together.

## 1. Install and build

```bash
npm install                 # app (root)
npm --prefix server install # API
npm run build               # writes dist/ (also copies the OCR engine into public/vendor)
```

## 2. Create the database

```bash
cd server
npx wrangler login
npx wrangler d1 create sheetease
```

Copy the printed `database_id` into `server/wrangler.jsonc` (replace `00000000-0000-0000-0000-000000000000`). Then create the tables:

```bash
npm run db:migrate:remote      # applies every file in server/migrations/ (0000 init, 0001 beta, 0002 cost shield)
```

## 3. Set the public URL

In `server/wrangler.jsonc`, set `vars.BETTER_AUTH_URL` to the address people will use, for example `https://sheetease.<your-subdomain>.workers.dev` or your own domain. It must match the OAuth callback URLs exactly.

## 4. Add secrets

Run each command and paste the value when asked (values never go in the repository):

```bash
npx wrangler secret put BETTER_AUTH_SECRET     # 32+ random characters: openssl rand -base64 32
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put TURNSTILE_SITE_KEY
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put SUPER_ADMIN_EMAILS     # your email; becomes Super Admin after Google/GitHub sign-in
# optional
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM             # e.g. SheetEase <noreply@your-domain.com>
```

A sign-in provider whose keys are missing is simply hidden in the app. Without Turnstile keys, the security check is skipped (fine for local testing, not for production).

## 5. Deploy

```bash
npm run build          # in the project root, if you changed anything
cd server && npm run deploy
```

Open the URL Wrangler prints. Sign in with Google or GitHub using an email from `SUPER_ADMIN_EMAILS`; the **Super Admin** item appears in the sidebar.

**Without Google/GitHub yet (owner set-up code).** While no Super Admin exists, a signed-in account can open
`/app/admin` and press **Get a set-up code**. The code does nothing by itself. Whoever runs the server confirms
it from `server/` with `npm run admin:claim -- ABCDE-FGHJK` (wrangler signed in to the account), which makes
exactly that account the Super Admin and writes an audit-log entry. Codes expire after 30 minutes, and the
option closes for good once a Super Admin exists; further admins are made from the admin panel.

## 6. Custom domain (optional, free)

Cloudflare dashboard → Workers & Pages → `sheetease` → Settings → Domains & Routes → Add custom domain. Then update `BETTER_AUTH_URL` and both OAuth callback URLs to the new domain and deploy again.

## Local development

```bash
cp server/.dev.vars.example server/.dev.vars    # fill in what you have; test Turnstile keys included
npm --prefix server run db:migrate:local
npm run build && (cd server && npm run dev)     # app + API on http://127.0.0.1:8787
# or, for hot reload of the app: npm run dev   (Vite on :5173 proxies /api to :8787)
```

## Free-tier limits and what SheetEase does about them

| Cloudflare Free limit | SheetEase usage |
|---|---|
| Workers: 100,000 requests/day | Only `/api/*` runs the Worker; the app's files are static assets, which are free and unmetered. Sync polls a tiny version endpoint every 30 s only while a synced workbook is open and the tab is visible. |
| Static assets: 20,000 files, 25 MiB each | About 170 files, the largest 4 MB. The 15–28 MB AI runtime files are not deployed; they load from jsDelivr only if someone downloads an AI model. |
| D1: 5 GB storage, 5 M rows read and 100,000 rows written per day | Sync is capped at 900 KB per workbook, 30 workbooks and 15 MB per person, 10 people per shared workbook. Usage counts are one row per installation per day per event. A daily cron deletes expired sessions, pairing rooms and usage rows older than 400 days. |
| Cron triggers | One daily job. |

The **Resources** tab of the Super Admin dashboard shows row counts and estimated database size so you can see how close you are.

## Other hosts (app only, without accounts)

`dist/` still works on any static host (Cloudflare Pages, Netlify, GitHub Pages, Vercel) exactly as in 1.0: everything stays on the device, there is no guest limit, and account, sync, phone remote, community and admin screens say they need the online service. For Netlify add a `_redirects` file with `/* /index.html 200`; for GitHub Pages use the workflow in `.github/workflows/deploy-pages.yml`.

## Hosted preview build

`SHEETEASE_ARTIFACT=1 npx vite build` writes `dist-artifact/` for previewing inside a sandboxed frame (relative paths, no service worker, no API). Deploy `dist/` with the Worker for real use.

## Updating

```bash
git pull && npm install && npm --prefix server install
npm run build
cd server && npm run db:migrate:remote && npm run deploy
```

Schema changes: edit `server/src/schema.ts`, run `npm run db:generate` to create a new migration, commit it, then apply it with `db:migrate:remote`.
