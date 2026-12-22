# SheetEase

**You do the work. We handle the Excel.**

SheetEase is a free, local-first productivity app that turns simple forms, photos, barcodes and plain sentences into real, professional Excel workbooks. It runs in the browser as an installable PWA on phones, tablets and computers. Projects stay on the device (IndexedDB). There is no subscription and no paid AI service.

Version 3.0 (public beta) adds an Excel-style editor with a full ribbon (File, Home, Insert, Page Layout, Formulas, Data, Review, View), cell formatting, merges, conditional formatting, page layout that reaches both the Excel file and the PDF, 202 formula functions with dynamic arrays and other-sheet references, charts, pivot tables, Goal Seek, a Beta Programme (bug reports, ratings, changelog, known issues, roadmap), Guardian health checks with Ultra/Balanced/Lite/Offline modes, a Cost Shield that keeps the online service on free plans, and a Platform Health Centre for the Super Admin.

Version 2.0 added a free online service on Cloudflare Workers + D1: optional accounts (Google, GitHub, email), guest mode with two active projects, opt-in sync and sharing, Phone as Excel Remote (WebRTC), community templates and voting, feedback, consented usage statistics and a Super Admin dashboard. It also adds self-hosted OCR, visual photo matching, an Excel Translator, Hindi/Kannada templates, optional on-device AI models and 29 more Excel functions.

- Landing website: `/`
- The app: `/app`
- In-app documentation: `/docs`

## Quick start

Requirements: Node.js 22 and npm 10+.

```bash
npm install && npm --prefix server install
cp server/.dev.vars.example server/.dev.vars          # local secrets (test Turnstile keys included)
npm --prefix server run db:migrate:local               # create the local D1 tables
npm run build && (cd server && npm run dev)            # app + API on http://127.0.0.1:8787
# for hot reload of the app while the API runs:  npm run dev   (http://localhost:5173, /api proxied)
```

The app also runs on its own (`npm run dev` without the API, or any static host): everything on the device works, and the account features say they need the online service.

Production build and local preview:

```bash
npm run build        # type-checks, then builds to dist/ (with the PWA service worker)
npm run preview      # http://localhost:4173
```

Checks:

```bash
npm test             # unit tests for the engines (Vitest)
npm run typecheck    # TypeScript, strict mode
npm run lint         # oxlint (vendored Liquid Glass files are skipped)
npm run test:e2e     # Phase 1 smoke test (BASE_URL=http://127.0.0.1:8787 to use the Worker)
npm run test:e2e:ribbon   # Excel editor and ribbon
npm run test:e2e:beta     # Beta Programme, Guardian, admin access
npm run test:e2e:phase2   # accounts, guest limit, sync, phone remote, admin, community (needs the API)
node e2e/features.mjs     # OCR, photo matching, translator, Hindi/Kannada, AI settings
npm --prefix server test  # 70 API checks against wrangler dev
                     # set CHROME_PATH=/path/to/chrome or run `npx playwright install chromium`
```

## Deploying for free

One Cloudflare Worker serves the app and the API, with a D1 database, on the free plan: `npm run build`, then in `server/` create the D1 database, apply `migrations/`, set secrets with `wrangler secret put`, and `npm run deploy`. Step by step: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Google, GitHub and Turnstile keys: [docs/OAUTH_SETUP.md](docs/OAUTH_SETUP.md). Variables: [.env.example](.env.example) and `server/.dev.vars.example`.

## Documentation

| Document | What it covers |
|---|---|
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | How to use every part of the app |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code is organised, data model, engines, security |
| [docs/FEATURE_CHECKLIST.md](docs/FEATURE_CHECKLIST.md) | Every feature from the brief, with its honest status |
| [docs/TESTING.md](docs/TESTING.md) | What was tested and the results |
| [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) | What does not work yet, and why |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Cloudflare Workers + D1 deployment, free-tier limits, other static hosts |
| [docs/OAUTH_SETUP.md](docs/OAUTH_SETUP.md) | Google and GitHub OAuth, Turnstile, Super Admin, optional email |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Licences of the open-source parts |

## Tech stack

Online service (`server/`): Cloudflare Workers, Hono, Cloudflare D1, Drizzle ORM, Better Auth (Google, GitHub, email; admin and captcha plugins), Cloudflare Turnstile, Zod, Wrangler.

App: Transformers.js (optional on-device models), WebRTC, React 19, TypeScript (strict), Vite, Tailwind CSS v4, Liquid Glass UI (vendored, MIT), Motion, Lucide, Zustand, React Router, Zod, TanStack Virtual, dnd-kit, Recharts, i18next, ExcelJS, decimal.js, jsPDF + AutoTable, PDF.js, Papa Parse, fflate, FileSaver, Dexie (IndexedDB), Web Crypto, Tesseract.js, Fuse.js, ZXing, QRCode, vite-plugin-pwa, Vitest and Playwright.

## Licence

The Liquid Glass components in `src/components/liquid-glass/` are © 2026 Bilal Abdullah Gürşen under the MIT licence (see the `LICENSE` file in that folder). Other third-party licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). SheetEase's own code is released under the MIT licence (see [LICENSE](LICENSE)). The optional on-device translation model (NLLB) is licensed CC BY-NC 4.0 by its authors: it is not part of this repository, is downloaded only after the person agrees, and may be used for non-commercial purposes only.

Microsoft Excel is a trademark of Microsoft Corporation. SheetEase is not affiliated with Microsoft.

## 3.0 documents

- [docs/FEATURE_CHECKLIST.md](docs/FEATURE_CHECKLIST.md) — what is done, partial or not built, with the test that proves it
- [docs/TESTING.md](docs/TESTING.md) — test results
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Cloudflare (GitHub Actions or by hand) and the optional Render static site
- [SECURITY.md](SECURITY.md) — security review
- [docs/BETA_TESTER_GUIDE.md](docs/BETA_TESTER_GUIDE.md)
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
