# SheetEase architecture

SheetEase is a static single-page app. Everything happens in the browser: there is no backend, no account system and no database server. Data lives in the browser's IndexedDB on the user's device and leaves it only when the user exports, shares or backs up a file.

## Folder layout

```
src/
  main.tsx, App.tsx        entry point, lazy routes, toast/confirm/prompt hosts
  components/
    liquid-glass/          Liquid Glass UI kit, vendored verbatim (MIT, pinned commit in VENDOR.md)
    shared/                Logo, Confirm (incl. slide-to-confirm), Prompt, notify, ThemeToggle, ui.tsx
  layouts/                 AppLayout (sidebar, top bar, mobile nav), CommandCentre (⌘K), nav, quickCreate
  pages/                   Landing, Docs, helpContent; pages/app/* simple screens (Home, Files, Forms…)
  features/                bigger modules
    excel/                 Editor, virtualised Grid, ColumnEditor, FormulaBuilder, RecordCards, Present, ExportMenu
    forms/                 FormEntry (full form, focus mode, rapid entry, drafts), zod validation
    photos/                CameraSheet (camera + barcode), Capture (photo queue, barcode count, document reader), TextToRecords
    ai/                    Assistant: Zero Excel Mode, Ask your data, Create sheet, Formula help
    doctor/                Excel Doctor repair preview
    automation/            Recipes, Teach Once, recipe library, export profiles
    analytics/             Charts, table view, insights
    backups/               Backup and restore
    voice/                 Web Speech dictation wrapper
  engines/                 pure logic, no React — unit-tested
    formula.ts             tokenizer, parser, evaluator (decimal.js), 47 functions, Excel translation
    excel.ts               .xlsx export (ExcelJS) and safe import
    csv.ts                 CSV import/export with formula-injection protection
    pdf.ts                 PDF reports (jsPDF + AutoTable)
    backup.ts              ZIP backups (fflate) with optional AES-GCM encryption
    doctor.ts              diagnosis and fixes, Smart Merge spelling variants
    command.ts             sentence → record parser (English, Hindi and Kannada digits and words)
    assistant.ts           sheet-from-description and question answering
    insights.ts            plain-language insights for Analytics
    templates.ts           8 ready templates
  database/                Dexie schema (db.ts) and repository helpers (repo.ts)
  services/                files (download/share), photos (compression, crop/rotate), workflows
                           (export/import/backup/recipes), ocr, pdfText, install prompt
  store/                   Zustand: ui (persisted preferences), editor (undo/redo, autosave)
  locales/                 i18next resources (English, Hindi, Kannada)
  styles/index.css         Tailwind v4 theme tokens, utilities, motion, reduced-motion/lightweight modes
  types/                   shared TypeScript types
  tests/                   Vitest unit tests for the engines
e2e/smoke.mjs              Playwright browser smoke test
public/                    icons, theme-boot.js, _headers, _redirects
```

## Data model

A **Workbook** holds **Sheets**. A Sheet has typed **Columns** and **Rows**. Rows store `cells` keyed by column id.

Column types: text, longtext, number, currency, date, select, checkbox, photo, barcode, email, phone, formula. Columns carry rules (required, unique, min/max, options, show-if, default value, remember values, confidential, show in totals).

- Photos are stored once as **Attachments** (Blobs in IndexedDB) and referenced in cells as `att:<id>|att:<id2>`.
- A cell that starts with `=` is a formula. A leading apostrophe (`'=text`) marks literal text; it is never evaluated and is written to Excel as text.
- Formula columns use `[Column name]` references (`=[Quantity]*[Unit price]`). Cell formulas can also use A1 references; row 1 is the header row and data starts in row 2, matching the exported file.

IndexedDB tables (Dexie `sheetease` v1): workbooks, attachments, versions, inbox, recipes, recipeRuns, activity, profiles, memory, drafts, settings. UI preferences are in localStorage (`sheetease.ui`).

## Editing, autosave and history

`store/editor.ts` keeps the open workbook, an undo/redo stack, and saves to IndexedDB 400 ms after the last change (and immediately on `pagehide`/`visibilitychange`). A version snapshot is written on create, import, repair, restore and every 10 minutes of editing (60 kept per workbook). Deleted workbooks go to Recently Deleted first.

## Excel engine

- **Formulas** — `engines/formula.ts` parses to an AST and evaluates with decimal.js so money adds up exactly. Cycles return `#CIRC!`; errors match Excel (`#DIV/0!`, `#REF!`, `#NAME?`, `#VALUE!`, `#N/A`).
- **Export** — `engines/excel.ts` writes real formulas with cached results (Excel shows values immediately and recalculates), a `SUBTOTAL` totals row, number/currency/date formats, drop-down data validation for choice columns, frozen header, autofilter, column widths, and photos embedded in their rows. Newer functions are written with Excel's `_xlfn.` prefix.
- **Import** — checks size (≤ 40 MB, 50,000 rows, 200 columns) and the ZIP signature before parsing, detects the header row, keeps formulas it can calculate and turns the rest into their last values, guesses column types, extracts embedded images, and records warnings (merged cells, charts, macros, other sheets' references…). The original file is kept as an attachment and is never modified.

## Intelligence (rules first, no paid AI)

All "AI" features are deterministic and run offline: the sentence parser (`command.ts`) matches numbers, prices, dates, choices and `Column: value` pairs; the assistant (`assistant.ts`) builds sheets from descriptions using keyword → column rules and answers questions (totals, averages, counts, top values, date filters) over the data. Everything it would change is shown in a preview with confidence highlighting and needs confirmation; changes are undoable.

## Security

- **Content Security Policy** in `index.html` (`script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net`, no inline scripts — the theme boot script is a file). `_headers` adds `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, a strict referrer policy and a permissions policy that only allows camera and microphone for the site itself.
- **File validation** — size limits and magic-byte checks before parsing `.xlsx`, `.sheetease` and images.
- **CSV formula injection** — cells starting with `= + - @ \t \r` are prefixed with `'` on export; imported formula-like text stays literal.
- **Encrypted backups** — AES-GCM 256 with a PBKDF2-SHA-256 key (310,000 iterations) and random salt/IV; file header `SHEETEASE-ENC1`.
- **Consent before external transmission** — the OCR engine download and browser speech recognition (which, in Chrome, sends audio to the browser vendor) each ask first.
- **Destructive actions** need confirmation; emptying the trash and wiping data use Slide to Confirm.
- No API keys exist anywhere in the code.

## PWA

`vite-plugin-pwa` generates a Workbox service worker that precaches the app shell so it works offline after the first visit, with an auto-update strategy. The manifest uses the brand colours and maskable icons. `services/install.ts` captures `beforeinstallprompt` for the Install buttons and shows platform instructions where the prompt is not available (iOS Safari).

## Design system

Brand tokens live in `styles/index.css` as CSS variables for light and dark themes (Primary #790B13, Secondary #FFF0DC, Deep #450609, Dark background #230407, Soft accent #A83B43, Warm white #FFFAF3, Muted cream #E7D4BE, Champagne #D4B58C, Dark text #28090C). Liquid Glass components are used as-is and themed via `className`, props and `--glass-tint`. Motion respects `prefers-reduced-motion`, plus app-level Reduce motion and Lightweight modes.
