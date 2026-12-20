# Feature completion checklist

Status key: **Done** = built, working and tested in a browser or by unit tests. **Partial** = works, with a limitation stated. **Not built** = not in this release; nothing in the app pretends otherwise (where it is mentioned, the screen says it is not available yet).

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
| Hindi and Kannada | Partial | Navigation, home and common buttons are translated; most screens are still English |

## Excel engine

| Feature | Status | Notes |
|---|---|---|
| Typed columns (text, long text, number, currency, date, choice, checkbox, photo, barcode, email, phone, calculation) | Done | |
| Column rules: required, unique, min/max, choices, show-if, default value, remember values, confidential, totals | Done | |
| Formula engine with exact decimal maths | Done | 47 functions, `[Column]` and A1 references, cycle detection |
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
| Text from photos (OCR, Tesseract.js) and from PDFs (PDF.js) into rows | Partial | OCR downloads its engine from jsDelivr once, after consent. Accuracy depends on the photo; low-confidence lines are flagged. Not tested end-to-end in this environment (CDN blocked) |
| Voice input per field | Partial | Uses the browser's Web Speech API, asks first; not available in Firefox; Chrome sends audio to its vendor |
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
| On-device language model (WebLLM / Transformers.js) | Not built | Too large for the ₹0, works-on-old-phones goal in this release |
| On-device Whisper speech recognition | Not built | |
| Visual product photo matching | Not built | |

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
| Phone as Excel Remote (live pairing) | Not built | Needs WebRTC signalling without a paid server; the Devices screen says so |
| Real-time collaboration / cloud sync | Not built | Out of scope for a local-first, server-free release |
| Community template sharing | Not built | |
| Excel Translator (translate a workbook's text) | Not built | |
| Native wrappers (Tauri desktop, Capacitor mobile) | Not built | The PWA installs on all platforms instead |
