# Known limitations

SheetEase 1.0 is honest about what it does not do yet. These are also listed in the in-app Help centre.

## Not built in this release
- **Phone as Excel Remote** (live pairing between phone and computer). Needs WebRTC connection set-up without a paid relay server. Until then, move work with a backup file (Connected Devices explains how).
- **On-device language models** (WebLLM / Transformers.js) and **on-device Whisper** speech recognition. The assistant uses deterministic rules instead, which work offline on any phone.
- **Real-time collaboration and cloud sync.** Each device has its own data.
- **Community templates, visual product photo matching, Excel Translator, native Tauri/Capacitor apps.**

## Partial
- **Languages:** Hindi and Kannada cover navigation, the home screen and common buttons; most other text is English. The sentence parser understands Hindi and Kannada digits and number words.
- **Voice input** uses the browser's speech service. It is not available in Firefox, and in Chrome the audio is processed by the browser vendor (SheetEase asks before the first use).
- **Text reading (OCR)** downloads about 10 MB from the jsDelivr CDN the first time (after asking). Handwriting and low-light photos read poorly; low-confidence lines are flagged for review.

## Excel compatibility
- Supported formula functions: 47 (listed in the user guide). VLOOKUP is exact-match only. Formulas that reference other sheets, external workbooks, structured table references or unsupported functions are imported as their last calculated values (the import notes say how many).
- Charts, pivot tables, macros, conditional formatting, comments, named ranges and cell styles are not imported. Merged cells are unmerged. The original file is kept unchanged as an attachment.
- Imports are limited to 40 MB, 50,000 rows and 200 columns per sheet.
- Exported files are formatted by SheetEase's own styling, not a custom Excel template.

## Storage and devices
- Data lives in the browser's storage for this site. Clearing site data, uninstalling the browser, or (rarely) the browser evicting storage when the device is very low on space will remove it. SheetEase asks for persistent storage and reminds you to back up; keep regular backups.
- Data is per browser: Chrome and Safari on the same device do not share it.
- Encrypted backups cannot be opened without the passphrase. There is no recovery.
- Very large photo collections make backups large; lower the photo quality in Settings to save space.

## Browser support
- Recommended: current Chrome, Edge, Safari (iOS 16.4+) and Firefox. Camera, barcode scanning and installation need HTTPS.
- Liquid Glass effects need WebGL2; without it, components fall back to frosted CSS glass.
- The install prompt is not available in Safari or Firefox; use *Add to Home Screen* instead.

## Testing gaps
- Automated tests ran in desktop Chrome (and Chrome's mobile emulation). Safari, Firefox and real Android/iOS devices were not tested in this build environment. Camera, barcode, voice and OCR need a real device to verify.

## Hosted preview (claude.ai link)
The preview runs in a sandboxed frame: it cannot install, work offline, use the camera or microphone, or share files, and every download asks you to confirm. Data saved there stays in that browser only. Deploy `dist/` to a real host for the full app.
