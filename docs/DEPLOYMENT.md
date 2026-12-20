# Deploying SheetEase (free)

SheetEase 2.0 is one Cloudflare Worker that serves both the app (static files from `dist/`) and its API (`/api/*`), with a Cloudflare D1 database. Everything below fits in Cloudflare's **Workers Free** plan. There is no card on file, no paid API and nothing that bills automatically: if a free limit is ever reached, Cloudflare returns errors for the rest of the day instead of charging.

Projects, records and photos are **not** stored in D1. They stay in each person's browser (IndexedDB, Dexie). D1 holds accounts, sessions, settings for the admin, opt-in usage counts, feedback, community templates and only the workbooks a person explicitly turns sync on for (without photos).

## What you need (all free)

- A Cloudflare account (free plan).
- Node.js 22 and npm.
- A Google Cloud project and/or a GitHub account for sign-in buttons (see [OAUTH_SETUP.md](OAUTH_SETUP.md)).
- Optional: a Resend account (free tier, 3,000 emails/month) for password-reset and verification emails.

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
npm run db:migrate:remote      # applies server/migrations/0000_init.sql to the real D1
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
