# Security

SheetEase is local-first: workbooks, photos, documents and AI conversations stay in the browser (IndexedDB) unless a person turns on sync for a specific workbook. The online service (Cloudflare Worker + D1) holds accounts, settings, opt-in usage counts, feedback and the workbooks people chose to sync (without photos).

## Reporting a problem
Use **Beta Programme → Report a bug** in the app and choose severity **Critical**, or contact the repository owner privately. Please do not open a public issue for security problems.

## Security review (3.0 public beta, 20 December 2026)

| Area | What is in place | How it was checked |
|---|---|---|
| Secrets | No secrets in the repository or the app bundle. Worker secrets are set with `wrangler secret put`; local ones live in `server/.dev.vars` (git-ignored, as are `.env*`, keys and `.wrangler`). The admin shows only whether a setting exists, never its value. | Secret scan of every commit before each push (patterns for API keys, tokens, private keys, OAuth secrets, `.env`/`.dev.vars` files) |
| Sign-in | Better Auth: hashed passwords (min 10 characters), HttpOnly SameSite cookies, Secure on HTTPS, rate limits (sign-in 8/min, sign-up 5/5 min, reset 3/5 min), optional Turnstile, OAuth state checked | API tests: weak password refused, brute force gets 429, forged OAuth callback refused |
| Super Admin | Role checked on the server for every `/api/admin/*` call. Promotion only for an address in `SUPER_ADMIN_EMAILS` that signed in with Google or GitHub and had no password sign-in before that link (prevents pre-registration takeover). No admin registration path; no admin credentials in code. First-admin bootstrap without OAuth: a signed-in account gets a one-time code (30 min) that only the server operator can confirm (`npm run admin:claim`); closed once any Super Admin exists | API tests: users 403, guests 401, verified email + password alone not promoted; browser test `e2e/admin.mjs` (desktop + mobile): guest and user see the gate and get 401/403, self-promotion and flag changes refused, unconfirmed and wrong codes grant nothing, set-up closes after the first admin |
| Cross-site requests | Writes from other origins refused (403) except Better Auth's own checked routes | API test |
| Headers | API: secure headers (nosniff, frame denial, CORP same-origin), `no-store`. App: CSP (scripts only from self, Turnstile and — after consent for on-device AI — jsDelivr), `frame-ancestors 'none'`, X-Frame-Options DENY, HSTS, Referrer-Policy, Permissions-Policy (camera/microphone self only, no geolocation), COOP | `public/_headers`, `index.html`, `render.yaml` |
| Spreadsheet imports | .xlsx signature check; 40 MB file limit; zip central directory measured before unpacking and files expanding past 400 MB refused (zip bombs); 50,000 rows × 200 columns; macros never run (ExcelJS does not execute VBA); links limited to https/mailto; CSV 30 MB | Unit tests (zip bomb, non-xlsx) |
| Exports | CSV formula injection neutralised (cells starting with = + - @ tab CR become text); safe file names | Unit test; Guardian Export Shield checks it at run time |
| Bug reports | Screenshots must be base64 JPEG/PNG/WebP data URLs ≤ ~300 KB; shown only to admins, one at a time; device details only with a ticked box | API tests; browser test |
| Request size | 1 MB body limit on the API; sync 900 KB per workbook | API tests |
| Cost | Cost Shield pauses the app's own cloud writes at a daily cap well under the free plan; nothing upgrades or bills automatically | API test |
| Privacy | Usage counts only with consent, fixed event list, deletable; no workbook content, file names, photos or typed text are ever sent for statistics | API test: unknown events refused |

## Additions in 4.0 (22 December 2026)

| Area | What is in place | How it was checked |
|---|---|---|
| Two-step sign-in | Optional authenticator-app codes (TOTP) for password accounts, with 8 one-time backup codes. Turned on and off with the password. | API tests: password alone no longer signs in, wrong code refused, right code signs in |
| Fresh sign-in for sensitive admin actions | Role changes, suspensions, forced sign-outs, account deletion, feature switches, maintenance mode and AI knowledge releases need a sign-in from the last 30 minutes (`403 REAUTH` otherwise; the dashboard asks for the password and code again). Reading admin data does not. | API test with an aged session |
| Super Admin set-up | Limited to an address listed in the `SUPER_ADMIN_EMAILS` Worker secret (never in the code). | API tests |
| Ask SheetEase (AI) | The assistant can only pick from a fixed list of 31 actions with checked parameters. It never runs code, formulas from the request, SQL or shell, never reaches the server's admin routes, and cannot send anything out. Changes are previewed, applied only on Apply, saved as a restorable version first, and destructive ones need a second confirmation. Requests about passwords, other people's data, admin or system access are refused. | Unit tests, 4,260-example dataset including refusals, browser test `e2e/ai.mjs` |
| AI training data | Examples added in the AI Control Centre are checked for personal data (emails, phone numbers, card and Aadhaar-like numbers) and unsafe content before they are stored. | API tests |
| Secret scanning | gitleaks over every commit of every branch in CI (`.gitleaks.toml`; only the throwaway passwords of test accounts are allow-listed). | Run locally before each push: no leaks in 27 commits |

## Known gaps
- Content Security Policy allows `'unsafe-inline'` styles (React style attributes and the Liquid Glass library need them).
- Exported Excel sheet protection has no password; it prevents accidental edits only.
- Account deletion keeps anonymous feedback text.
