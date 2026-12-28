# Known limitations (SheetEase 4.0 beta)

SheetEase is honest about what it does not do yet. These are also listed in the in-app Help centre.

## Built, not verified in the build environment
- **On-device AI models** (Whisper voice, NLLB translation, Qwen2.5-0.5B assistant, CLIP photo understanding). The code downloads them from the Hugging Face Hub after consent and runs them on the device, but that host was blocked where SheetEase was built and tested, so no model has been run yet. Expect first downloads of 80–620 MB per model; old phones may be slow or run out of memory with the assistant and translator models. Without them, the built-in rules, glossary and photo signature still work.
- **Google and GitHub sign-in** need your OAuth keys and a public URL; tested only up to the provider’s consent page.
- **Turnstile** widget (Cloudflare host blocked here); the server-side check is in place.

## Not built
- Native Tauri/Capacitor wrappers (the PWA installs everywhere instead).
- Keystroke-level real-time co-editing. Sync merges changes every 30 seconds while a workbook is open, or when you press Sync now.
- A TURN relay for the phone remote (would cost money). Phone and computer on very strict networks (some corporate or mobile carriers) may not connect; same Wi-Fi almost always works.

## Partial
- **Bills:** no e-invoice (IRN), e-way bill, cess, export invoice or reverse charge. Bill numbers count on this device only, so two devices can use the same number. In the PDF, scripts such as Hindi and Kannada are drawn as pictures. The UPI QR follows the published link format but no payment has been made with it.
- **Due-date alerts** look at column names, so a date column with an unusual name is not watched. They show on Home, not as phone notifications.
- **Languages:** Hindi and Kannada cover navigation, home, common buttons, the phone remote page, template headings and choices (through a built-in glossary of about 250 terms), the Excel Translator and OCR. Most other screens are still English.
- **Excel Translator** without the AI model translates only words and short phrases in the glossary; other text is left unchanged and counted.
- **Voice input:** the browser’s speech service (Chrome sends audio to Google; not in Firefox) or on-device Whisper (built, not verified).
- **OCR:** handwriting and low-light photos read poorly; low-confidence lines are flagged. Tables are detected from word positions and work best on printed lists with clear column gaps.
- **Photo matching** without the AI model compares shape, layout and colour: it finds the same item or document photographed again, not “a similar-looking different product”.

## Ask SheetEase (4.0)
- It is a rules-and-search engine running on the device, not a large language model. It handles the 33 actions listed in `docs/AI.md` and answers help questions from a built-in knowledge base of 396 entries. Anything else gets a clarifying question or a polite refusal.
- Honest accuracy on 41 unseen, hand-written requests (the frozen challenge set): 68% chose the right action, 67% also got the details right, 80% of the requests that should be refused were refused. Expect it to misunderstand roughly one request in three that is phrased unusually. Every change is previewed and can be cancelled or undone.
- The sheet maker follows rules and a dictionary of common columns. A column it does not know becomes a text column with the name you typed.
- PDF tools: files with a password can't be opened, at most 300 pages at once. PDF to Excel needs real text; a scan goes to Smart Capture. Tables with merged or wrapped cells may need tidying.
- YouTube videos can't be read directly: the admin pastes the transcript. Web pages are read one at a time.
- No model weights were trained. The optional on-device language models are not used by Ask SheetEase.
- Kannada and Hindi in their own scripts work for common requests; rarer words fall back to a question.
- Most screens outside navigation, home and Ask SheetEase are still English.

## Accounts, sync and the online service
- Projects stay on each device. Sync is per workbook, opt-in, and does **not** upload photos or attachments; shared people see blanks where photos are.
- Free sync limits: 900 KB per workbook (without photos), 30 workbooks and 15 MB per person, 10 people per shared workbook.
- When two people change the same cell between syncs, the more recent change wins and the app says how many cells that affected. Version History keeps the earlier state.
- Viewers can type locally, but their changes are replaced by the shared copy on the next sync.
- Without the Resend key, there are no password-reset or verification emails, and email-and-password accounts can’t become Super Admin (use Google or GitHub for that).
- If the Cloudflare free daily limits are reached, accounts, sync and the remote stop until the next day; everything on the device keeps working.

## Excel compatibility
- **202 formula functions** (Formulas → Insert function lists them all with syntax). Since 4.0, VLOOKUP/HLOOKUP default to Excel's sorted (approximate) match and MATCH to match type 1, as in Excel; pass FALSE or 0 for exact match. External workbook links, structured table references (`Table1[Col]`) and functions outside the list are imported as their last saved values, and the import notes say how many.
- **Charts** are live in the app but reach Excel as pictures on a “Charts” sheet; they don't update in Excel. Native Excel charts are on the roadmap.
- **Pivot tables** are snapshots on a new sheet; build again to refresh. Pivot tables in imported files are not brought in.
- **Import keeps** cell formatting (fonts, colours, fills, borders, alignment, number formats), merges in the data area, column widths, row heights, hidden rows and columns, frozen panes, notes, https/mailto links, page setup, headers/footers, named ranges (single-area), other-sheet formulas, drop-down lists and embedded pictures. **Import does not keep** macros, slicers, native charts, conditional formatting rules from other programs, multi-area names, or merges in title rows above the column names. The original file is kept unchanged.
- **Page templates:** the title block, logo and signature lines are printed in the PDF only; the Excel file gets paper size, margins, headers and footers.
- **Sheet protection** in exported files has no password (Excel sheet passwords are not real protection); it prevents accidental edits only.
- **Not built:** shapes and free-floating text boxes, threaded comments (notes only), what-if data tables and scenarios (Goal Seek is available).
- The ribbon and grid editing tools are for screens 768 px and wider; phones use the card view and forms.
- Imports are limited to 40 MB, files that expand past 400 MB, 50,000 rows and 200 columns per sheet.

## Beta programme and Guardian
- Screenshots attached to bug reports are stored in the database (compressed to about 300 KB). Testers are asked not to attach private data; the admin sees them one at a time.
- Guardian's Formula and Duplicate shields check up to 50,000 rows per scan. Performance-mode recommendation uses what the browser reports (memory and network are not reported by Safari or Firefox, so they fall back to Balanced unless other signs point to Lite).
- Cost Shield counts SheetEase's own cloud writes (default cap 40,000 a day, well under Cloudflare's 100,000). Worker request counts, CPU time and D1 reads are not visible to the app; Platform Health lists them as unavailable and points to the Cloudflare dashboard.
- On-device AI still loads the ONNX runtime from cdn.jsdelivr.net (its 28 MB file is above Cloudflare's 25 MB static file limit); this happens only after you agree to download a model.

## Storage and devices
- Data lives in the browser’s storage for this site. Clearing site data, uninstalling the browser, or (rarely) the browser evicting storage when the device is very low on space will remove it. SheetEase asks for persistent storage and reminds you to back up.
- Data is per browser: Chrome and Safari on the same device do not share it (turn on sync for workbooks you need in both).
- Encrypted backups cannot be opened without the passphrase.

## Browser support
- Recommended: current Chrome, Edge, Safari (iOS 16.4+) and Firefox. Camera, barcode scanning, microphone, phone remote and installation need HTTPS.
- Liquid Glass effects need WebGL2; without it, components fall back to frosted CSS glass.
- Automated tests ran in desktop Chrome (and Chrome’s phone emulation). Safari, Firefox and real devices were not tested in this build environment.

## Hosted preview (claude.ai link)
The preview runs in a sandboxed frame with no online service: no accounts, sync, phone remote, community or admin; it cannot install, use the camera or microphone, or work offline. Deploy with Cloudflare (see DEPLOYMENT.md) for the full app.
