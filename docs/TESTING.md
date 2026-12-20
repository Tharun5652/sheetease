# Testing results

Run on 20 December 2026 in the build environment: Linux, Node 22, Google Chrome (headless, via Playwright), `wrangler dev` 4.176 with a local D1 database. The app was built with `npm run build` and served by the Worker, so the browser tests exercise the same app + API that `wrangler deploy` ships.

## Summary

| Check | Command | Result |
|---|---|---|
| TypeScript, strict (app) | `npm run typecheck` / `tsc -b` | Pass, 0 errors |
| TypeScript (API) | `npm --prefix server run typecheck` | Pass, 0 errors |
| Lint | `npm run lint` | 0 errors (37 React-compiler style warnings) |
| Unit tests | `npm test` | **40 / 40 pass** (6 files) |
| API end to end | `npm --prefix server test` (needs `wrangler dev`) | **70 / 70 pass** |
| Phase 2 browser flows | `npm run test:e2e:phase2` (needs `wrangler dev`) | **20 / 20 pass**, no page errors |
| On-device feature browser tests | `node e2e/features.mjs` | **8 / 8 pass**, no page errors |
| Phase 1 smoke test (regression) | `BASE_URL=http://127.0.0.1:8787 npm run test:e2e` | **20 / 20 pass**, no page errors |
| Production build + PWA | `npm run build` | Pass; 161 files precached (6.3 MB); OCR engine cached on first use |
| Cloudflare bundle check | `cd server && npx wrangler deploy --dry-run` | Pass; 489 KB gzipped Worker, 177 assets |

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

## Not tested here (and why)

- **Real Google and GitHub sign-in** — needs your OAuth keys and a public URL. Tested up to the provider’s consent URL and callback protection.
- **Turnstile widget** — Cloudflare’s challenge host is blocked in this environment; the server check is tested to be skipped without keys and enforced by Better Auth’s captcha plugin with keys.
- **On-device AI models (Whisper, NLLB, Qwen, CLIP)** — the Hugging Face Hub is blocked here, so no model was downloaded or run. Marked “Built, not verified”.
- **Phone remote across two real devices/networks** — tested between two browser pages on one machine. Different Wi-Fi/mobile networks depend on STUN; networks that need a TURN relay won’t connect.
- **Password-reset emails** — need a Resend key.
- **Deployment to a real Cloudflare account** — needs your login. `npx wrangler deploy --dry-run` passes: Worker bundle 2.8 MB (489 KB gzipped, under the free plan’s 3 MB limit), 177 asset files, D1 and assets bindings found.
- Safari, Firefox, real phones, camera, microphone.
