# Testing results

## 5.0, menus, sheet maker, PDF tools and teaching (28 December 2026)

| Check | Result |
|---|---|
| TypeScript, lint, production build | Pass (lint: style warnings only) |
| Unit tests | 206 / 206, with `designer`, `knowledge`, `pdf` and `teach` new |
| API end to end | 130 / 130 |
| `e2e/guided.mjs` (new) | Sheet maker on phone and desktop, PDF tools, GST explainer, teaching, and the contrast of every open menu without WebGL in light and dark |
| Other browser suites | business, smoke, ribbon, tabs, ai, ai-studio, beta, phase2, admin |
| Mobile layout, every screen | 320, 390 and 768 px, 0 problems |
| AI evaluation | 99.4% on the dataset, 100% unsafe refused; frozen challenge set unchanged at 68.3% |

Chromium only, with WebGL switched off to reproduce the invisible menu options. Not tested on a real iPhone or in Safari. YouTube was not called in the tests.

## 5.0, errors and small-business features (28 December 2026)

| Check | Result |
|---|---|
| TypeScript, lint, production build | Pass (lint: style warnings only) |
| Unit tests | 166 / 166, with `fixes.test.ts` (each error found) and `features.test.ts` (each new feature) |
| API end to end | 125 / 125 |
| Browser suites on the local stack | business (new; 320, 390 and 1366 px), smoke, ribbon, tabs, ai, ai-studio, beta, phase2, admin |
| Mobile layout, every screen | 320, 360, 390 and 768 px |

Run in Chromium only. Nothing here was tested on a real iPhone or in Safari, and no real UPI payment was made with the QR code.

## 5.0 run (22 December 2026)

| Check | Command | Result |
|---|---|---|
| TypeScript (app and API) | `npx tsc --noEmit -p .`, `cd server && npx tsc --noEmit -p .` | Pass, 0 errors |
| Unit tests | `npx vitest run` | **123 / 123 pass** (14 files; new: `ingest.test.ts` 15, `sequence.test.ts` 3) |
| API end to end | `cd server && node test/api.mjs` | **128 / 128 pass** (18 new: knowledge import, flags, refresh, removal, page-fetch address checks) |
| Browser suites (local stack) | smoke, ribbon, beta, phase2, admin, tabs, ai, ai-studio | **all pass**, no page errors |
| Mobile layout | `npm run test:e2e:mobile` | see below |
| Live API | `D1_REMOTE=1 node server/test/live.mjs` | **17 / 17 pass** |
| Live browser | `BASE_URL=https://sheetease.sheetease.workers.dev` with `e2e/ai.mjs`, `e2e/admin.mjs`, `e2e/ai-studio.mjs` (`D1_REMOTE=1` skips the emergency-stop step so real users are not affected) | **all pass** |

Not done: no test on a real iPhone or in Safari/WebKit (not installed here, and its download is
blocked). Chromium phone emulation is not Safari.

Run on 20 December 2026 in the build environment: Linux, Node 22, Google Chrome (headless, via Playwright), `wrangler dev` 4.176 with a local D1 database. The app was built with `npm run build` and served by the Worker, so the browser tests exercise the same app + API that `wrangler deploy` ships.

## Summary (3.0 public beta, final run 20 December 2026)

| Check | Command | Result |
|---|---|---|
| TypeScript, strict (app) | `npx tsc -b --noEmit` | Pass, 0 errors |
| TypeScript (API) | `cd server && npx tsc --noEmit -p .` | Pass, 0 errors |
| Lint | `npm run lint` | 0 errors (61 React-compiler style warnings) |
| Unit tests | `npm test` | **70 / 70 pass** (10 files) |
| API end to end | `cd server && npm test` (needs `wrangler dev`) | **91 / 91 pass** |
| Editor and ribbon browser tests | `npm run test:e2e:ribbon` | **11 / 11 pass**, no page errors |
| Beta, Guardian and admin access browser tests | `npm run test:e2e:beta` | **8 / 8 pass**, no page errors |
| Phase 2 browser flows | `npm run test:e2e:phase2` | **20 / 20 pass**, no page errors |
| On-device feature browser tests | `node e2e/features.mjs` | **8 / 8 pass**, no page errors |
| Phase 1 smoke test (regression) | `npm run test:e2e` | **20 / 20 pass**, no page errors |
| Production build + PWA | `npm run build` | Pass; 180 files precached (6.7 MB) |
| Cloudflare bundle check | `cd server && npx wrangler deploy --dry-run` | Pass; 491 KB gzipped Worker, 196 assets |

All browser suites ran against `wrangler dev` (`BASE_URL=http://127.0.0.1:8787`, `CHROME_PATH=/usr/bin/google-chrome`), so they exercise the same app + API that `wrangler deploy` ships.

### New in 3.0
- `functions3.test.ts` (13): 202 functions registered and catalogued; maths, statistics, text, dates, logic, lookup, dynamic arrays (FILTER/SORT/UNIQUE/SEQUENCE spill), financial functions against Excel's documented results, other-sheet references, named ranges, cross-sheet circular references.
- `sheetformat.test.ts` (9): styles, borders, merges and lost-value warning, number formats with Indian grouping, conditional formatting, references kept when rows/columns are inserted or deleted, fill series, sheet duplicate and move.
- `xlsxlayout.test.ts` (2): export then import keeps fonts, colours, fills, thick coloured borders, alignment, wrap, header styles, percent format, merges, notes, links, row heights, hidden rows, frozen rows, gridlines, A3 landscape, margins, centring, fit to width, print titles, footer page numbers, named ranges and an other-sheet formula; zip-bomb files are refused before unpacking.
- `ops.test.ts` (6): multi-level sort, remove duplicates, text to columns, pivot table, Goal Seek, compare workbooks.
- `e2e/ribbon.mjs` (11): eight ribbon tabs, bold, Shift+click range, fill colour on a range and undo, formula autocomplete, Find and Replace, insert row and undo, A3 landscape PDF preview (page size read from the PDF), Excel download keeps bold and A3 landscape, duplicate sheet.
- `e2e/beta.mjs` (8): Beta welcome/changelog/known issues, structured bug report, device details only after consent, rating, 10 Guardian shields with measured status, Lite and Offline modes, guests see the Super Admin sign-in screen and are refused by the admin API.
- `e2e/admin.mjs` (13): Super Admin access on desktop and mobile: the sign-in gate for guests and normal users, 401/403 from every admin API, no self-promotion or feature-switch changes, owner set-up code (unconfirmed and wrong codes grant nothing, confirmed code opens the control room, set-up then closes), admin control room usable at phone width without sideways scrolling. Live run 21 Dec 2026: 13/13.
- API (21 new checks): structured bug reports, screenshot type check and admin-only access, ratings, My reports, six bug statuses, beta notes (post, hide, admin-only), Platform Health, Cost Shield pause and resume, Super Admin not granted to a verified email with only a password.

## Mobile layout (`e2e/mobile-strict.mjs`, since 5.0)

`npm run test:e2e:mobile` (needs the local stack). Signs in as a test Super Admin and opens 25 app
screens, all 12 Super Admin sections and all 9 AI Control Centre modules at 320, 360, 375, 390, 414,
430 and 768 px. A screen fails when:

- the page can scroll sideways;
- a button, link, field, tab or switch sits partly outside the screen (only the spreadsheet grid,
  the ribbon and data tables marked `data-hscroll` may scroll sideways on purpose);
- content (not the decorative glass canvases) reaches past the screen edge;
- scrolled to the end, a control is hidden under the floating bottom bar.

Why the earlier responsive audit missed the iPhone problems: with phone emulation on, Chromium widens
the page's layout viewport to fit overflowing content, so `window.innerWidth` grew with the overflow
and nothing looked wider than the screen. The strict test measures against
`document.documentElement.clientWidth` and checks each control. It runs in Chromium only: WebKit
(Safari's engine) is not installed in the build environment, and no real iPhone was available.
`SHOTS=dir` saves screenshots at 320, 390 and 768 px.

## Unit tests (`src/tests/`)

- `engines.test.ts` (14, Phase 1): formulas, sentence parser, Excel Doctor, CSV safety, XLSX round trip, encrypted backups.
- `merge.test.ts` (6): three-way merge keeps edits to different cells from both people, rows added on both sides, deletions unless the other side edited the row, the newer edit wins a real conflict and is counted, renamed workbook + new columns, first sync with no base.
- `ocr.test.ts` (5): table columns from word positions (multi-word cells stay together), single-column lists, tab-separated lines, Otsu threshold, contrast stretch + black-and-white.
- `imagematch.test.ts` (3): the same scene at another size with noise scores > 85%, a different layout/colour scores much lower, identical photos score 100%.
- `translator.test.ts` (6): script detection, glossary both ways (en↔hi↔kn, phrases), refuses unknown text instead of guessing, translated copy keeps numbers and phone numbers and translates choices, on-device model fills the gaps (mocked), templates localised to Kannada with formulas still calculating.
- `functions.test.ts` (6): IFS, SWITCH, IFNA, IS*, MEDIAN, LARGE, CEILING, FLOOR, VALUE, SUMPRODUCT, SUBSTITUTE, FIND, SEARCH, REPT, TEXT (number, percent, date), DATE, EDATE, EOMONTH, WEEKDAY, NETWORKDAYS, DATEDIF, `_xlfn.` export; XLSX import keeps drop-down lists, money columns, column widths and frozen columns.

## API tests (`server/test/api.mjs`, 70 checks)

Health and config; email sign-up, sign-in, wrong password, session, profile update, sign-out; guest config and limit; telemetry accepts only allowed events and is deleted on withdrawal; feedback (guest and user); community templates (structure only, records rejected, pending until approved, approve, vote, install, delete); ideas and votes; sync (create, versions, conflict 409 with server copy, viewer can’t write, editor can, oversize 413, share/unshare); phone-remote rooms (create, offer, answer, one phone only, candidates, expiry); admin overview, time series, users list, suspend (signs out, blocks sign-in), reactivate, role, sign-out, delete; feature switches blocking sync and registration; announcements; audit log; resources; maintenance; download my data; cross-site POST blocked; delete account; Google and GitHub consent URLs; forged OAuth callback refused; brute-force sign-in rate limited (429).

## Phase 2 browser flows (`e2e/phase2.mjs`, 20 steps, three browser profiles)

1. Guest creates two projects
2. Third guest project is blocked with an upgrade prompt that leads to Account
3. Email registration from the app
4. Guest projects are still there after registering
5. Registered user can create more projects
6. Profile update saved to D1
7. Turn on sync for a workbook (row appears in D1)
8. Second person registers
9. Owner invites them by email
10. Invited person sees “In your account, not on this device yet” and opens it
11. Both add a record, sync, and both copies end up with both records (merge)
12. Phone remote: computer pairs, phone page (390×844) connects with the code over WebRTC and sends a record; computer shows it received
13. Phone remote: Undo removes it from the computer
14. Super Admin dashboard opens for an admin
15. …and shows nothing to a normal user
16. Admin suspends a user (they are signed out) and reactivates them; sign-in method column shows “email”
17. Audit log lists the suspension
18. Usage statistics reach the server only for the installation that agreed
19. Share a workbook as a community template → admin approves → a guest sees it in Community
20. Feedback is stored

## On-device feature browser tests (`e2e/features.mjs`, 8 steps)

1. OCR reads a printed 3-column table drawn in the browser (Basmati rice / Toor dal / prices) using the self-hosted engine; the test fails if any CDN is contacted
2. The OCR review shows it as a table
3. Photo matching ranks the record photographed again first (≥ 85%) above a different item
4. Excel Translator makes a Hindi copy (headings appear in Hindi)
5. With the app in Kannada, a template opens with Kannada headings
6. Settings lists the four on-device models and the private voice option
7. A model download that cannot reach the Hugging Face Hub shows a clear message and nothing breaks
8. A feature the Super Admin switched off is blocked with the admin’s message

## Bugs found by these tests and fixed

- Announcement bar caused an endless re-render when the server config was missing (blank screen).
- Admin “Suspend” used two prompts in a row; the second was cancelled by the first one closing. Replaced with one dialog.
- Admin users table showed “—” for sign-in method and 0 synced (SQL subquery referenced the wrong table).
- “Sync now” returned a stale result while a background sync was running; it now waits and runs a fresh round.
- Template button stayed disabled after the guest limit stopped it.
- Photo compression loaded its worker script from jsDelivr (found by the no-CDN check); now served by SheetEase.
- The usage-statistics question appeared as a pop-up over the form and blocked the Phase 1 flow; now a quiet card.
- Dialog confirm buttons used the component library’s blue; now burgundy.
- An onnxruntime file over Cloudflare’s 25 MiB asset limit made `wrangler` refuse the build; it is no longer bundled.
- 3.0: the Beta and Feedback Send buttons stayed on “Sent”, so a tester could not send a second report; they now reset.
- 3.0: a screen whose code file failed to download (flaky network, or a new version deployed while the tab was open) showed the router's raw error page (found by GitHub CI). Screens now retry the download twice and then reload once.
- 3.0: Compare workbooks named heading differences past column Z wrongly (AA showed as A).
- 3.0: a Super Admin address registered first with a password could have been promoted once the real owner linked Google; promotion now needs a Google/GitHub sign-in with no earlier password sign-in.
- 3.0: AutoSave silently lost the “unsaved” flag if a save failed (for example storage full); it now keeps the changes, warns once and retries.

## Not tested here (and why)

- **Real Google and GitHub sign-in** — needs your OAuth keys and a public URL. Tested up to the provider’s consent URL and callback protection.
- **Turnstile widget** — Cloudflare’s challenge host is blocked in this environment; the server check is tested to be skipped without keys and enforced by Better Auth’s captcha plugin with keys.
- **On-device AI models (Whisper, NLLB, Qwen, CLIP)** — the Hugging Face Hub is blocked here, so no model was downloaded or run. Marked “Built, not verified”.
- **Phone remote across two real devices/networks** — tested between two browser pages on one machine. Different Wi-Fi/mobile networks depend on STUN; networks that need a TURN relay won’t connect.
- **Password-reset emails** — need a Resend key.
- **Deployment to a real Cloudflare account or Render** — the Cloudflare and Render connectors were not usable from the build session, so nothing was deployed. `npx wrangler deploy --dry-run` passes: 491 KB gzipped Worker (free plan limit 3 MB), 196 asset files, D1 and assets bindings found. The GitHub Actions deploy workflow has not run yet (it needs your Cloudflare API token as a repository secret).
- **Render rewrite of `/api/*` to the Worker** — configured in `render.yaml` from Render's documentation; not run, because no Render service exists yet.
- Safari, Firefox, real phones, camera, microphone.
