# Changelog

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
