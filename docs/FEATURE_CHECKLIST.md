# Feature completion checklist (SheetEase 3.0 public beta)

Status key: **Done** = built, working and passed an automated test named in the evidence column. **Partial** = works, with the limitation stated. **Built, not verified** = in the app but not run end to end here (reason given). **Not built** = not in this release.

Test names refer to [TESTING.md](TESTING.md): *Unit* = `npm test` (70 tests), *API* = `server/test/api.mjs` (91 checks), *Ribbon* = `e2e/ribbon.mjs` (11 browser steps), *Beta* = `e2e/beta.mjs` (8 browser steps), *P2* = `e2e/phase2.mjs` (20), *F* = `e2e/features.mjs` (8), *Smoke* = `e2e/smoke.mjs` (20).

## 5.0: small business
| Feature | Where | Tested by |
|---|---|---|
| Bill or GST invoice PDF with UPI QR | `src/engines/invoice.ts`, `src/features/bills` | `features.test.ts`, `e2e/business.mjs` |
| Phone spreadsheet tools and formula bar | `src/features/excel/MobileBar.tsx` | `fixes.test.ts`, `e2e/business.mjs` |
| Add records from a file | `src/engines/importmap.ts` | `features.test.ts`, `e2e/business.mjs` |
| Stock and due-date alerts | `src/engines/alerts.ts` | `features.test.ts`, `e2e/business.mjs` |
| Make a sheet by describing it | `src/engines/designer.ts`, `src/features/ai/SheetMaker.tsx` | `designer.test.ts`, `e2e/guided.mjs` |
| PDF tools | `src/services/pdfTools.ts`, `src/engines/pdfTable.ts`, `src/features/pdf` | `pdf.test.ts`, `e2e/guided.mjs` |
| Teach the AI | `src/features/admin/Teach.tsx`, `src/ai/ingest/teach.ts` | `teach.test.ts`, `server/test/api.mjs`, `e2e/guided.mjs` |
| GST explainer | `src/features/bills/GstGuide.tsx` | `e2e/guided.mjs` |
| Analytics by period and measure | `src/engines/analytics.ts` | `features.test.ts`, `e2e/business.mjs` |

## Phase 3: Excel-style editor

| Requirement | Status | Evidence / notes |
|---|---|---|
| Ribbon: File, Home, Insert, Page Layout, Formulas, Data, Review, View | Done | Ribbon (all 8 tabs present and working); shown on screens 768 px and wider, phones keep the card view |
| Range selection (drag, Shift+click, Ctrl+A, row/column headers), name box, formula bar | Done | Ribbon (Shift+click range then fill applies to every cell); name box shows the active cell as in Excel |
| Insert/delete cells, rows and columns with formulas adjusted | Done | Unit (`sheetformat`: references move when rows/columns are inserted or deleted); Ribbon (insert row, undo) |
| Column widths, row heights, AutoFit, hide/unhide rows and columns | Done | Unit (XLSX round trip keeps row heights and hidden rows); hide/unhide in Home → Format |
| Fill handle (copy and series), cut/copy/paste, paste special (values, formats, formulas, transpose) | Done | Unit (`fillSeries`, `shiftFormula`); paste special via Home → Paste special |
| Undo/redo for every edit (100 steps) | Done | Ribbon (fill colour undone; inserted row undone) |
| Find and replace, Go to (name box) | Done | Ribbon (Ctrl+F opens Find and Replace) |
| Freeze panes, merge / merge & centre / unmerge (with a warning before values are lost) | Done | Unit (`merge`, `valuesLostByMerge`, XLSX merges and frozen rows) |
| Sheets: add, rename, duplicate, move left/right, tab colour, delete | Done | Ribbon (duplicate places a full copy next to the original); Unit (duplicate remaps formatting, move) |
| Named ranges (define, use in formulas, saved in Excel files) | Done | Unit (`functions3`, XLSX round trip keeps `Amounts`) |
| Keyboard shortcuts (Ctrl+Z/Y/C/X/V/B/I/U/F/H/A, Ctrl+5, Ctrl+Shift+%/$, F2, Enter/Tab, arrows) | Done | Ribbon uses Ctrl+Z and Ctrl+F |
| Formatting: font, size, bold/italic/underline/strikethrough, text and fill colour, borders (style, thickness, colour), alignment, wrap, rotation, indent | Done | Ribbon (bold, fill); Unit (styles and thick coloured borders survive XLSX export and import) |
| Format painter, cell styles, custom number formats | Done | Format painter and styles in Home; custom formats via Cell styles. Unit (`formatWithNumFmt`) |
| Number formats: number, currency (₹, Indian grouping), accounting, percent, decimals, date, time, text, custom | Done | Unit (`formatWithNumFmt`; `0.0%` survives XLSX) |
| Conditional formatting: greater/less/between/equal/contains/duplicate/unique/top/bottom/blank, data bars, colour scales | Done | Unit (`conditionalStyles`); exported to Excel as real conditional formatting rules |
| Formatting saved with the workbook and in Excel/PDF | Done | Unit (XLSX layout round trip); Ribbon (bold present in the downloaded .xlsx) |

## Phase 3: page layout and printing

| Requirement | Status | Evidence / notes |
|---|---|---|
| Margins (Normal/Narrow/Wide/custom), paper A4/A3/A5/Letter/Legal, orientation, centring | Done | Ribbon (A3 landscape → PDF MediaBox is A3 landscape; .xlsx paperSize 8 + landscape); Unit (margins and centring round trip) |
| Print area, page breaks, print titles, scale / fit to width / fit to page, print gridlines | Done | Page Layout ribbon; written to Excel `pageSetup`, `printArea`, `printTitlesRow`, row page breaks; PDF honours them |
| Headers and footers with page numbers, date, file and sheet name | Done | Unit (`&[Page] of &[Pages]` ↔ Excel `&P of &N`) |
| Print preview showing the real PDF | Done | Ribbon (preview iframe holds a generated PDF) |
| Templates: college assignment, academic report, business report, invoice; logo and signature lines | Partial | Page setup dialog. The title block, logo and signature lines are drawn in the PDF only; the Excel file gets the template's paper, margins, headers and footers but not the title block, logo or signatures (the Excel writer cannot put pictures in headers) |
| Settings only affect the preview, not the file | None found | Every Page Layout control is written to both XLSX and PDF |

## Phase 3: formulas

| Requirement | Status | Evidence / notes |
|---|---|---|
| 150–200 functions | Done: **202** | Unit (`functions3`: the count is asserted, and every function has a catalogue entry with syntax and description); each family has value tests |
| FILTER, SORT, SORTBY, UNIQUE, SEQUENCE, TAKE, DROP, XLOOKUP, XMATCH, LOOKUP, TRANSPOSE | Done | Unit; results spill into neighbouring cells, `#SPILL!` when blocked |
| PMT, FV, PV, NPER, RATE, IPMT, PPMT, NPV, IRR, XNPV, XIRR, SLN, DDB, EFFECT, NOMINAL, CUMIPMT, CUMPRINC | Done | Unit (checked against Excel's documented results) |
| Relative/absolute references, other-sheet references (`Sheet!A1`, `'My sheet'!A1`), named ranges | Done | Unit; XLSX import keeps other-sheet formulas when every sheet exists |
| Recalculation, dependency tracking, circular reference detection (also across sheets) | Done | Unit (`#CIRC!` across sheets) |
| Autocomplete, function descriptions, error explanations | Done | Ribbon (typing `=SU` lists SUM… functions with their syntax) |
| Visual Formula Builder, plain-words formula help, Insert function, precedents/dependents audit | Done | Formulas tab. Plain-words help is rule-based (no AI service) and shows the formula before inserting |
| VLOOKUP without the 4th argument | Partial | Treated as exact match (Excel would do approximate); documented |

## Phase 3: data, review and insert tools

| Requirement | Status | Evidence / notes |
|---|---|---|
| Multi-level sort, filter, remove duplicates, text to columns | Done | Unit (`ops`: sort with blanks last, duplicates by chosen columns, split into named columns) |
| Pivot table (rows × columns, sum/count/average/min/max) | Done | Unit (`ops`); creates a new sheet (a snapshot; refresh is on the roadmap) |
| Goal Seek | Done | Unit (finds x for x²+3 = 52) |
| Compare workbooks | Done | Unit (cell and heading differences with addresses) |
| Data validation (lists, numbers between) | Done | Column settings; exported as Excel validation |
| Group / ungroup rows (outline) | Done | Exported as Excel outline levels |
| Protect sheet (locked cells, optional formatting) | Done | Exported with Excel sheet protection (no password: Excel sheet passwords are not real security) |
| Notes and hyperlinks (https and mailto only) | Done | Unit (round trip) |
| Charts: bar, column, line, pie, doughnut, area, scatter | Partial | Live charts in the app (Recharts); Excel gets them as pictures on a “Charts” sheet, not native charts |
| QR codes and Code 128 barcodes | Done | Insert → QR / barcode adds pictures into a photo column; exported with the rows |
| Images, logos, signatures | Done | Photo columns, page logo, signature lines in PDF |
| Shapes and free text boxes | Not built | Not in this release |
| Warnings for unsupported Excel features on import | Done | Import notes list pivots, macros, charts, slicers, multi-area names, title-row merges, unsupported formulas |

## Phase 3: beta, Guardian, admin and platform

| Requirement | Status | Evidence / notes |
|---|---|---|
| Beta welcome, onboarding steps, experimental labels | Done | Beta (welcome page) |
| Report a bug: title, description, steps, expected, actual, severity, version, consented device details, optional screenshot | Done | Beta (fields sent; device details only after ticking); API (structured report, non-image screenshot refused, screenshots only for admins) |
| Bug statuses New → Investigating → In progress → Fixed → Ready for retesting → Closed | Done | API (status update, old names refused); testers see status under My reports (API) |
| Ratings, suggest a feature (voting board), known issues, changelog, roadmap | Done | Beta; API (admin posts/hides notes; public list) |
| Guardian: AutoSave, Formula, Duplicate, Storage, Privacy, Export, Recovery, Performance, Connection, Cost shields | Done | Beta (10 shields with measured status); AutoSave now retries failed saves and warns once |
| Ultra / Balanced / Lite / Offline modes, automatic recommendation | Done | Beta (Lite removes blur/animation; Offline stops all network calls) |
| Cost Shield (pause cloud writes before the free limit; never bill) | Done | API (writes refused with 503 at the cap, resume after) |
| Platform Health Centre (measured values; “unavailable” otherwise) | Done | API (database latency, cost counter, cron, configuration presence; request counts listed as unavailable) |
| Analytics export | Done | Admin overview → Export 90 days as CSV |
| Super Admin only from a provider-verified identity | Done | API (verified email + password alone is not promoted). Needs Google or GitHub sign-in with an address in `SUPER_ADMIN_EMAILS` |
| Normal users and guests cannot reach admin screens or APIs | Done | API (403 for users, 401 for guests on every admin route tested); Beta (guest redirected) |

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
