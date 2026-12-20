# SheetEase

**You do the work. We handle the Excel.**

SheetEase is a free, local-first productivity app that turns simple forms, photos, barcodes and plain sentences into real, professional Excel workbooks. It runs entirely in the browser as an installable PWA on phones, tablets and computers. There is no account, no server holding your data, no subscription and no paid AI service.

- Landing website: `/`
- The app: `/app`
- In-app documentation: `/docs`

## Quick start

Requirements: Node.js 20.19+ (22 LTS recommended) and npm 10+.

```bash
npm install
npm run dev          # http://localhost:5173
```

Production build and local preview:

```bash
npm run build        # type-checks, then builds to dist/ (with the PWA service worker)
npm run preview      # http://localhost:4173
```

Checks:

```bash
npm test             # unit tests for the engines (Vitest)
npm run typecheck    # TypeScript, strict mode
npm run lint         # oxlint (vendored Liquid Glass files are skipped)
npm run test:e2e     # browser smoke test; run `npm run preview` first
                     # set CHROME_PATH=/path/to/chrome or run `npx playwright install chromium`
```

## Deploying for free

`dist/` is a static site. It ships with `_headers` (security headers, CSP frame-ancestors) and `_redirects` (SPA fallback) for **Cloudflare Pages** or **Netlify**. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Cloudflare Pages, Netlify, GitHub Pages and Vercel steps. The site must be served over HTTPS for the camera, install prompt and service worker to work.

## Documentation

| Document | What it covers |
|---|---|
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | How to use every part of the app |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code is organised, data model, engines, security |
| [docs/FEATURE_CHECKLIST.md](docs/FEATURE_CHECKLIST.md) | Every feature from the brief, with its honest status |
| [docs/TESTING.md](docs/TESTING.md) | What was tested and the results |
| [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) | What does not work yet, and why |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Free hosting options |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Licences of the open-source parts |

## Tech stack

React 19, TypeScript (strict), Vite, Tailwind CSS v4, Liquid Glass UI (vendored, MIT), Motion, Lucide, Zustand, React Router, Zod, TanStack Virtual, dnd-kit, Recharts, i18next, ExcelJS, decimal.js, jsPDF + AutoTable, PDF.js, Papa Parse, fflate, FileSaver, Dexie (IndexedDB), Web Crypto, Tesseract.js, Fuse.js, ZXing, QRCode, vite-plugin-pwa, Vitest and Playwright.

## Licence

The Liquid Glass components in `src/components/liquid-glass/` are © 2026 Bilal Abdullah Gürşen under the MIT licence (see the `LICENSE` file in that folder). Other third-party licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Choose a licence for SheetEase's own code before publishing the repository.

Microsoft Excel is a trademark of Microsoft Corporation. SheetEase is not affiliated with Microsoft.
