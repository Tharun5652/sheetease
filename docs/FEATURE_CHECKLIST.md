# Feature completion checklist (SheetEase 2.0)

Status key: **Done** = built, working and passed an automated test in a real browser (Chrome) or a unit/API test, as named. **Partial** = works, with a limitation stated. **Built, not verified** = the code is in the app but could not be run end to end in the build environment (named reason); it is not claimed as working until someone runs it. **Not built** = not in this release.

Test names refer to [TESTING.md](TESTING.md): *API* = `server/test/api.mjs` (70 checks), *P2* = `e2e/phase2.mjs` (20 browser steps), *F* = `e2e/features.mjs` (8 browser steps), *Smoke* = `e2e/smoke.mjs` (Phase 1, 20 steps), *Unit* = `npm test` (40 tests).

## Phase 2: accounts and backend (Cloudflare Workers, D1, Better Auth, Drizzle, Hono)

| Requirement | Status | Evidence / notes |
|---|---|---|
| Backend on Cloudflare Workers + Hono, D1 + Drizzle ORM, Wrangler config and migrations | Done | `server/`; API 70/70 against `wrangler dev` with local D1. Not yet deployed to a real Cloudflare account (needs your login) |
| 1. Continue with Google | Built, not verified | Wiring tested: the API returns a correct Google consent URL and refuses a forged callback (API). A real round trip needs your Google OAuth keys and a public URL |
| 2. Continue with GitHub | Built, not verified | Same as Google (API: consent URL with `read:user user:email`, forged callback refused) |
| 3. Secure registration and login | Done | Email + password (min 10 chars, hashed by Better Auth), Turnstile on sign-up/sign-in/reset, rate limits (6th wrong password → 429), HttpOnly SameSite cookies, cross-site write block (API; P2 “email registration from the app”). Turnstile widget itself not verified here (Cloudflare host blocked); the server-side check is wired and skipped when no keys are set |
| 4. Logout and account deletion | Done | Sign out, sign out other devices, delete account with password + slide-to-confirm; deletion removes sessions, synced copies and memberships, anonymises community templates (API) |
| 5. User profiles and account settings | Done | Name, business/school, preferred language, sign-in methods, link Google/GitHub, change password, download my data (JSON) (API; P2 “profile can be updated”) |
| 6. Guest mode, max two active projects | Done | Third project blocked with an upgrade prompt; Recently Deleted doesn’t count (P2). No limit when the app runs without the online service |
| 7. Free registration unlocks all standard features | Done | Registered users: unlimited projects, sync, sharing, phone remote, community publishing (P2 “registered user is no longer limited”) |
| 8. Guest projects kept after registration | Done | Projects never leave the device on sign-up or sign-out (P2) |
| 9. Secure Super Admin dashboard | Done | Every `/api/admin/*` call checks the admin role on the server; normal users get 403 and see nothing (API; P2 both directions) |
| 10. Central registered-user management | Done | Search, filter (suspended/admins), sign-in method, projects, synced count, joined, last seen; sign out everywhere, make/remove admin, delete (API; P2) |
| 11. Consented guest and registered-user activity tracking | Done | Off until the person says yes (quiet card, Account switch); random installation id, fixed list of event counts; withdrawing deletes the installation’s counts. Never file names, records, photos, AI conversations or typed text (API; P2 “only with consent”) |
| 12. Project counts, exports and feature usage | Done | Overview tab: projects, exports (xlsx/pdf/csv), feature usage chart from consented counts (API) |
| 13. Daily, weekly and monthly active users and installations | Done | DAU/WAU/MAU, registered MAU, installations and installed-as-app counts, 30/90-day charts (API) |
| 14. Account suspension and reactivation | Done | Reason + duration, signs the person out everywhere, blocks sign-in; reactivate; owners can’t be suspended (API; P2) |
| 15. Feature controls and announcements | Done | 12 switches with audience (everyone / signed-in / admins) and a message; announcements with tone, audience and dates shown as a bar in the app (API; F: a switched-off feature shows the admin’s message) |
| 16. Feedback and bug management | Done | Bug/idea/praise/other form (Turnstile for guests), admin status, priority and notes (API; P2) |
| 17. Community templates and feature voting | Done | Share structure only (never records), admin review before publishing, gallery, install, vote; ideas board with votes (API; P2 “share a template… appears after approval”) |
| 18. Admin audit logs and resource monitoring | Done | Every admin action logged with actor and details; Resources tab with row counts, DB size estimate and free-tier limits; maintenance clean-up (API; P2 “audit log records the actions”) |
| IndexedDB + Dexie for private projects | Done | Unchanged; sync is per workbook and opt-in |
| No secret collection of private files, AI conversations or confidential information | Done | By design and by test: telemetry rejects unknown events (API); sync uploads only workbooks switched on, without photos; on-device AI runs locally |

## Phase 2: app features

| Requirement | Status | Evidence / notes |
|---|---|---|
| On-device AI models (Transformers.js) | Built, not verified | Settings → On-device AI downloads Whisper base, NLLB-200 (distilled 600M), Qwen2.5-0.5B-Instruct and CLIP ViT-B/32 with consent and runs them in a Web Worker (WebGPU when available). The Hugging Face Hub is blocked in the build environment, so no model was actually downloaded or run. Tested: the screen lists the models and a failed download shows a clear message without breaking anything (F) |
| AI Assistant uses the local model when the rules don’t understand | Built, not verified | “Ask the on-device AI model” button with the sheet’s columns and first 40 rows as private context. Same reason as above |
| Local voice recognition | Built, not verified | On-device Whisper: records on the device, stops on silence, transcribes in English/Hindi/Kannada; chosen in Settings, automatic in browsers without speech recognition (Firefox). Needs the model download and a microphone |
| Phone as Excel Remote (WebRTC) | Done | Pair by QR or 6-character code (10 min, one phone), direct encrypted data channel, phone form with all field types, photos, undo; signalling only through D1. Tested with two browser pages (P2 “pair… send a record”, “undo”). Across different networks it relies on Cloudflare’s free STUN; very strict networks that need a TURN relay are not supported |
| Intelligent visual photo matching | Done | Shape (dHash), layout and colour signature on the device, cached per photo; optional CLIP embedding (built, not verified). Unit tests + browser test picks the right record with ≥85% (F) |
| Excel Translator | Done (built-in) / Built, not verified (AI) | Headings, choices and text cells to Hindi/Kannada/English, as a translated copy or side-by-side columns; numbers, dates, formulas, phones, photos untouched; formulas follow renamed columns. Built-in glossary of about 250 terms (Unit, F). Sentence translation with the NLLB model needs the download |
| Improved Kannada and Hindi | Partial | New: templates open with Hindi/Kannada headings and choices (Unit, F), phone remote page fully in Hindi/Kannada, Excel Translator, OCR for Hindi+English and Kannada+English, nav for new screens. Most other screens are still English |
| Improved OCR | Done | Engine and English/Hindi/Kannada data served by SheetEase itself (no CDN, works offline after first use), photo clean-up (upscale, contrast, Otsu), table columns from word positions. Browser test reads a printed 3-column table correctly and checks no CDN was used (F); unit tests for the layout and clean-up |
| Community template sharing | Done | See 17 above |
| Optional collaboration and synchronisation (free limits) | Done | Per-workbook sync, three-way merge (cell-level; the newer edit wins a true conflict and the app says how many), share by email as editor or viewer, “Shared with you” list, 30 s refresh while open. Two people editing and merging tested in the browser (P2), merge rules unit-tested. Not real-time keystroke collaboration |
| Improved Excel compatibility | Done | 29 more functions (SUMPRODUCT, AVERAGEIFS, MAXIFS, MINIFS, IFS, SWITCH, IFNA, IS*, VALUE, TEXT, DATE, EDATE, EOMONTH, WEEKDAY, NETWORKDAYS, DATEDIF, SUBSTITUTE, FIND, SEARCH, REPT, MEDIAN, LARGE, SMALL, CEILING, FLOOR, HLOOKUP…; 76 in total) with `_xlfn.` export; import keeps column widths, money formats, drop-down lists and frozen columns (Unit). Cross-sheet references are still imported as values |
| Brand colours, real Liquid Glass components, Apple-inspired design | Done | Same vendored components; dialog confirm buttons now use burgundy instead of the library’s default blue |
| Everything free, no paid APIs, subscriptions, hosting or billing | Done | Cloudflare Workers Free + D1 free, free OAuth, free Turnstile, optional Resend free tier; AI models are open and run on the device |

# Phase 1 features

The table below is the 1.0 checklist, updated where Phase 2 changed a status.

## Design and experience

| Feature | Status | Notes |
|---|---|---|
| Liquid Glass components (Button, Action Button, Tabs, Badge, Slide to Confirm, Card, Slider, Switch, Checkbox, Select, Button Group, Dropdown Menu, Popover, Menu, Search, Input, Dialog, Accordion, Toast, Date Reel, Sweep) | Done | Vendored verbatim at a pinned commit, MIT licence kept, themed via props/className |
| Brand palette, light and dark themes | Done | Theme switch uses the Sweep wave in burgundy; automatic mode follows the system |
| Motion system, page transitions, reveal on scroll | Done | |
| Reduced motion, Lightweight mode, Accessibility mode | Done | Respects `prefers-reduced-motion` too |
| Landing website with all requested sections and CTAs | Done | Hero, interactive demo using the real engine, flow, features, use cases, comparison, privacy, free commitment, FAQ, footer. No invented statistics or testimonials |
| Desktop sidebar, top bar (search, command palette, quick create, notifications, theme, storage/backup status) | Done | |
| Mobile bottom navigation Home · Files · Create · AI · More | Done | |
| Guided Beginner Mode / onboarding | Done | |
| Hindi and Kannada | Partial | Navigation, home, common buttons, phone remote and template headings; most screens are still English |

## Excel engine

| Feature | Status | Notes |
|---|---|---|
| Typed columns (text, long text, number, currency, date, choice, checkbox, photo, barcode, email, phone, calculation) | Done | |
| Column rules: required, unique, min/max, choices, show-if, default value, remember values, confidential, totals | Done | |
| Formula engine with exact decimal maths | Done | 76 functions, `[Column]` and A1 references, cycle detection |
| Formula builder in plain language | Done | |
| Virtualised grid, keyboard navigation, copy/paste, sort, filter, search, bulk actions | Done | |
| Card view, presentation mode | Done | |
| Multiple sheets per workbook | Done | |
| Undo/redo, autosave | Done | |
| Real .xlsx export (formulas, totals, formats, drop-downs, frozen header, autofilter, embedded photos) | Done | Verified by unit test round-trip and in the browser |
| .xlsx import with header detection, type guessing, formulas, embedded pictures and warnings | Done | Charts, pivots, macros, conditional formatting, comments and named ranges are not imported (warned) |
| CSV import/export with formula-injection protection | Done | |
| PDF report with photos | Done | |
| Print | Done | |
| Export profiles | Done | |

## Forms, photos and capture

| Feature | Status | Notes |
|---|---|---|
| Large-field forms generated from columns | Done | |
| Focus mode, Rapid Entry, drafts, duplicate warning | Done | |
| Validation with clear messages (Zod) | Done | |
| Camera capture, gallery, compression, crop/rotate | Done | |
| Barcode / QR scanning (ZXing) with auto-fill from earlier records | Done | Needs camera permission and HTTPS |
| Photo queue (capture now, sort later) | Done | |
| Barcode stock count | Done | |
| Text from photos (OCR, Tesseract.js) and from PDFs (PDF.js) into rows | Done | Engine and language data self-hosted (F). Accuracy still depends on the photo; low-confidence lines are flagged |
| Voice input per field | Partial | Browser speech service (asks first; Chrome sends audio to its vendor) or on-device Whisper (built, not verified) |
| Universal Inbox | Done | |

## Intelligence (offline, no paid AI)

| Feature | Status | Notes |
|---|---|---|
| Zero Excel Mode — sentence to record with preview and confidence | Done | English plus Hindi/Kannada digits and number words |
| Ask your data (totals, averages, counts, top values, date filters) | Done | Rule-based; it says when it does not understand |
| Create a sheet from a description | Done | Keyword rules |
| Formula help | Done | |
| Excel Doctor with repair preview, undo and Smart Merge | Done | |
| Smart insights in Analytics | Done | |
| Field memory / suggestions | Done | Stored only on the device; can be turned off |
| On-device language model (Transformers.js) | Built, not verified | See Phase 2 |
| On-device Whisper speech recognition | Built, not verified | See Phase 2 |
| Visual product photo matching | Done | See Phase 2 |

## Automation, analytics, safety

| Feature | Status | Notes |
|---|---|---|
| Recipes with drag-to-reorder steps, recipe library, One-Tap Daily Closing | Done | |
| Teach Once (record actions into a recipe) | Done | |
| Analytics charts with table view and insights | Done | |
| Version History (Excel Time Machine) | Done | 60 versions per workbook |
| Recently deleted / restore | Done | |
| Backups: ZIP with optional AES-256 encryption, merge or replace restore | Done | |
| Privacy Shield | Done | |
| Activity log | Done | Latest activity shows in the bell (notifications) menu; 500 entries kept |
| Storage estimate and persistent storage request | Done | |

## Ecosystem

| Feature | Status | Notes |
|---|---|---|
| Installable PWA, works offline | Done | |
| Share files to WhatsApp/email/Drive (Web Share) | Done | Where the browser supports file sharing |
| Move work between devices with backup files, QR to open on phone | Done | |
| Phone as Excel Remote (live pairing) | Done | See Phase 2 |
| Cloud sync and sharing | Done | Opt-in per workbook, merge-based, not keystroke-level real time |
| Community template sharing | Done | See Phase 2 |
| Excel Translator (translate a workbook's text) | Done | Built-in glossary; AI sentences built, not verified |
| Native wrappers (Tauri desktop, Capacitor mobile) | Not built | The PWA installs on all platforms instead |
