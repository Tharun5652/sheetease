# Changelog

## 5.0.0 (in progress)
- **Fixed: menus with invisible options.** When a browser gives no WebGL2, drop-down options were dark text on a dark panel. Menus now use the theme's own colours, and a test measures the contrast of open menus in light and dark.
- **Make a sheet by describing it**, in three steps (say it, check it, use it), from Home or the assistant. It keeps the columns you name, numbers rows by itself, and changes the design when asked ("add price after product", "remove photo", "status choices are new, sent, done").
- **PDF tools**: join, choose, move, turn and remove pages, make a PDF from photos, add page numbers, and take a table from a PDF into a sheet. Files stay on the device.
- **Teach the AI** (Super Admin): give it a web page, GitHub project, YouTube transcript, file or your own answer, check it, try a question, and make it live.
- **The assistant** answers about 60 more Excel questions, makes a summary by any column, ranks records, and explains instead of changing the sheet when asked how something works.
- **How GST works**: an explainer with your own numbers on the bill screen.
- The usage-statistics question now appears only on Home, where it does not cover buttons.
- **Bills and GST invoices.** Tick records and choose *Make a bill*: CGST and SGST or IGST, a running bill number, amount in words, a UPI QR code for the amount due, and a PDF to download or share. GST is added only with a valid GSTIN.
- **Spreadsheet tools on phones.** Grid view has a formula bar, undo and redo, range selection, bold, colours, ₹, %, sum, insert and delete rows, copy and paste. *All tools* opens the full ribbon.
- **Add records from a file** to a sheet that already exists, with column matching and duplicates left out.
- **Home alerts** for stock at its reorder level and for overdue and coming due dates.
- **Analytics** by period, by day, week, month or year, and as total, average, smallest, largest or count.
- **Four templates**: GST bill items, khata (credit book), staff salary, monthly budget. New templates offer the GST rates in force since 22 September 2025 (0, 5, 18, 40).
- **Fixed: wrong or lost data.** Typed sentences could save part of a price ("at 40" became 4), or a phone number as the amount. Copies of a workbook could swap photos between records. In Automations, sorting or repairing after "only today's records" deleted the other records. A workbook open in the editor could overwrite changes made elsewhere (rename, sync, another tab, automations); both sides are now merged. Bulk edit could store "not a number".
- **Fixed: formulas.** Dates can be added, subtracted and compared; totals no longer hide a cell with an error; NOW() uses local time; ₹ shows on totals built from other totals; formulas that read another sheet no longer show false errors in cards, Analytics, Doctor and forms.
- **Fixed: screens.** A search result or link now opens its record. Analytics totals include every record, not only the 12 largest groups, and "Number of records" works. Protected sheets are protected everywhere. File names use the local date.
- **Usability audit fixes.** Sidebar groups fold and are remembered (Safety, Community, and Account & help start folded; the current page always stays visible). Search shows Actions, Files and Records as labelled chips instead of icon-only droplets. The New button is burgundy like every other primary action. One corner scale (10, 14, 20, 28 px and round). Section headings are 12 px. The workbook filter bar lines up, and Records and Edited sit closer to the name. Run history sits below the recipes. Template cards show three fields and "+N more".
- **Mobile fixes found on a real iPhone.** The page could drift sideways: each Liquid Glass control draws its refraction on a canvas a little larger than itself, and near the screen edge that widened the page. That halo is now trimmed at the screen edge. Text fields and dropdowns could be wider than their container (fixed 18 rem and 16 rem defaults); they now shrink with it. Tab bars that don't fit wrap into a grid of two or three per row instead of running off the screen. The admin user list becomes cards on phones. The editor header and toolbar fit at 320 px.
- **New bottom navigation**: clear glass with a gliding selected bead, safe-area aware, content always padded above it. The Create button opens a menu with seven options (new spreadsheet, import Excel, scan document, create form, generate using AI, create report, use template).
- **Glass quality** setting (Automatic, Full refraction, Simple glass). Automatic uses simple glass when WebGL2 is missing, after a lost graphics context, in Lite mode, with reduced transparency, and on iPhone/iPad until refraction is verified on real devices.
- Signing in no longer appears to drop after many quick page loads (the session check was rate limited).
- **Switches, checkboxes and sliders are always visible.** The Liquid Glass versions draw everything on a WebGL2 canvas, so with Simple glass they were blank. They now fall back to plain, accessible controls.
- **AI Training Studio**: the AI Control Centre is now nine modules in rows of three. New **Import** (files of 17 types, public GitHub repositories pinned to a commit, web pages through a guarded server fetch, typed notes and taught steps), with secret, personal-data and prompt-injection checks on the device and on the server; every piece is a draft traced to its source. New **Training** (real models and licences, honest training state, chat-format export, LoRA scripts in `training/lora/` that are never run automatically) and **Safety** (flags, rules, AI audit log). The Knowledge library gains folders, tags, filters, flags and duplicate-title warnings.
- New strict mobile test (`npm run test:e2e:mobile`): every screen including every Super Admin and AI Control Centre section at 7 widths; fails on sideways overflow, controls past the screen edge, and controls hidden under the bottom bar.

## 4.0.0 (in progress)
- **Ask SheetEase**: an on-device assistant that understands English, Kannada, Hindi, Kannada and Hindi typed in English letters, mixed language and typos. It picks from 31 checked actions, previews every change, applies only on Apply, saves a version first and offers Undo. No paid AI service.
- **AI Control Centre** in Super Admin: overview, playground with corrections, knowledge base, curated dataset (JSONL import/export, personal-data checks), evaluation runs, knowledge releases with staged rollout and rollback, emergency stop.
- **Dataset and evaluation**: 4,260 labelled examples (train, validation and eval splits) and three hand-written challenge sets; the frozen one is the honest score (see `docs/AI.md`).
- **Security**: two-step sign-in with an authenticator app; sensitive admin actions need a recent sign-in; Super Admin set-up limited to the configured owner; secret scanning of the whole history in CI.
- **Fixes**: lookup functions default to exact match where Excel does; landing page header fits at 320 px; the deploy workflow now fails instead of silently skipping when Cloudflare settings are missing.

## 3.0.0-beta.1 (20 December 2026)
Excel-style editor with ribbon, 202 functions, charts, pivot tables, Beta Programme, Guardian, Cost Shield, Platform Health Centre.

## 2.0.0
Optional accounts, sync, sharing, Phone as Excel Remote, community templates, Super Admin dashboard, OCR and photo matching, Hindi/Kannada templates.

## 1.0.0
Local-first PWA: forms, photos, barcodes and sentences to Excel.
