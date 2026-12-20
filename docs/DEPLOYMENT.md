# Deploying SheetEase for free

SheetEase builds to a static folder (`dist/`). Any static host with HTTPS works. All options below have free tiers that cover a personal or small-business deployment; none need a server or database.

Build settings for every host:

- Build command: `npm run build`
- Output folder: `dist`
- Node version: 22

## Cloudflare Pages (recommended)
1. Push the repository to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick the repository.
3. Framework preset *None*; build command and output folder as above. Deploy.

`public/_headers` (security headers) and `public/_redirects` (send every path to `index.html`) are picked up automatically.

## Netlify
New site from Git → same build settings. `_headers` and `_redirects` work as-is.

## GitHub Pages
The workflow in `.github/workflows/deploy-pages.yml` builds and publishes on every push to `main`. In the repository: Settings → Pages → Source: *GitHub Actions*. For a project site (`https://<user>.github.io/<repo>/`) the workflow sets `SHEETEASE_BASE=/<repo>/` so asset paths are correct, and copies `index.html` to `404.html` so deep links work. GitHub Pages ignores `_headers`; the Content Security Policy still applies through the `<meta>` tag in `index.html`, but frame protection headers do not.

## Vercel
Import the repository, framework *Vite*. Add a `vercel.json` with a rewrite of `/(.*)` to `/index.html` if deep links return 404.

## After deploying
- Open the site once online so the service worker caches it; after that it works offline.
- Camera, barcode scanning, voice and installation only work over HTTPS (all hosts above provide it).

## Hosted preview build
`SHEETEASE_ARTIFACT=1 npx vite build` writes `dist-artifact/`: relative asset paths, in-memory routing, no service worker or CSP meta tag, and downloads routed through the host page's download capability (backups are offered as `.sheetease.zip`). It exists only for previewing inside a sandboxed frame; deploy `dist/` for real use.
