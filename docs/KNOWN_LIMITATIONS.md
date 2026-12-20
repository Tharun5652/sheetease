# Known limitations (SheetEase 2.0)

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
- **Languages:** Hindi and Kannada cover navigation, home, common buttons, the phone remote page, template headings and choices (through a built-in glossary of about 250 terms), the Excel Translator and OCR. Most other screens are still English.
- **Excel Translator** without the AI model translates only words and short phrases in the glossary; other text is left unchanged and counted.
- **Voice input:** the browser’s speech service (Chrome sends audio to Google; not in Firefox) or on-device Whisper (built, not verified).
- **OCR:** handwriting and low-light photos read poorly; low-confidence lines are flagged. Tables are detected from word positions and work best on printed lists with clear column gaps.
- **Photo matching** without the AI model compares shape, layout and colour: it finds the same item or document photographed again, not “a similar-looking different product”.

## Accounts, sync and the online service
- Projects stay on each device. Sync is per workbook, opt-in, and does **not** upload photos or attachments; shared people see blanks where photos are.
- Free sync limits: 900 KB per workbook (without photos), 30 workbooks and 15 MB per person, 10 people per shared workbook.
- When two people change the same cell between syncs, the more recent change wins and the app says how many cells that affected. Version History keeps the earlier state.
- Viewers can type locally, but their changes are replaced by the shared copy on the next sync.
- Without the Resend key, there are no password-reset or verification emails, and email-and-password accounts can’t become Super Admin (use Google or GitHub for that).
- If the Cloudflare free daily limits are reached, accounts, sync and the remote stop until the next day; everything on the device keeps working.

## Excel compatibility
- 76 formula functions (listed in the user guide). VLOOKUP and MATCH are exact-match only. Formulas that reference other sheets, external workbooks, structured table references, array formulas or unsupported functions are imported as their last calculated values (the import notes say how many).
- Import keeps column widths, money formats, drop-down lists and frozen columns. Charts, pivot tables, macros, conditional formatting, comments, named ranges and cell styles are not imported. Merged cells are unmerged. The original file is kept unchanged.
- Imports are limited to 40 MB, 50,000 rows and 200 columns per sheet.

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
