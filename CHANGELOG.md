# Changelog

## 5.0.0 (in progress)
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
