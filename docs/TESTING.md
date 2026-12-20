# Testing results

Run on 20 December 2026 in the build environment (Linux, Node 22, Google Chrome via Playwright).

## Summary

| Check | Command | Result |
|---|---|---|
| TypeScript, strict | `npm run typecheck` / `tsc -b` | Pass, 0 errors |
| Unit tests (engines) | `npm test` | **14 / 14 pass** |
| Lint | `npm run lint` | 0 errors; React-compiler style warnings only |
| Production build + PWA | `npm run build` | Pass; service worker precaches 135 files (5.6 MB) |
| Browser smoke test | `npm run test:e2e` | **20 / 20 pass**, no page errors |

## Unit tests (`src/tests/engines.test.ts`)

- Formula arithmetic, precedence and exact decimal maths (0.1 + 0.2 = 0.3)
- Functions on a sheet: SUM/COUNTIF/SUMIF, column references, circular reference detection
- Lookup and date functions: VLOOKUP, XLOOKUP (with fallback), MATCH, INDEX, SUMIFS, COUNTIFS, YEAR/MONTH/DAY, DAYS
- `_xlfn.` prefix for newer functions in exported formulas
- Sentence parser: the damaged-stock sentence, Hindi digits
- Excel Doctor: finds problems and applies fixes
- CSV: formula-injection neutralised on export; formula-looking text stays literal on import
- XLSX round trip: export → re-import keeps rows, real formulas (`ROUND(E2*F2*(1-G2/100),2)` = 405), totals row with SUBTOTAL
- Rejects files that are not real .xlsx
- Encrypted backup: decrypts with the right passphrase, fails with the wrong one

## Browser smoke test (`e2e/smoke.mjs`)

Desktop 1440×900:
1. Landing page renders
2. Create a workbook from the Damaged stock template
3. Fill and save a record through the form (product, quantity, price, choice)
4. Record and calculated total (₹2,495.00) appear in the grid
5. Export downloads a real `.xlsx` (checked separately with openpyxl: values, `=D2*E2` formula, SUBTOTAL totals row)
6–18. Every app screen loads with its heading: Files, Forms, Inbox, AI Assistant, Scan & Capture, Automations, Excel Doctor, Analytics, Devices, Version History, Backups, Settings, Help
19. Backup downloads a `.sheetease` file
20. Mobile 390×844: bottom navigation renders

## Visual review

Screenshots of every screen were reviewed in light and dark themes at desktop and phone sizes. Issues found and fixed during testing: the Liquid Glass badge defaulting to blue, the mobile logo not rendering (duplicate SVG gradient id), dark text on the burgundy home tiles, the toolbar staying white in dark mode, "Total Total loss" in Analytics, unit prices being summed in totals rows, calculated money columns showing without ₹, and the form's save bar floating over fields.

## Not tested here

Safari, Firefox and real phones; camera, barcode scanning, voice input and OCR (need a real device and network access to the OCR download); installation prompts. See KNOWN_LIMITATIONS.md.
