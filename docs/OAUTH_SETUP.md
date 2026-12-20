# Sign-in setup: Google, GitHub and Turnstile

All three are free. In the examples, replace `https://YOUR-APP` with the value of `BETTER_AUTH_URL` (for example `https://sheetease.example.workers.dev`). For local testing use `http://localhost:8787` (or `http://127.0.0.1:8787`) as well.

The callback paths are fixed by Better Auth:

| Provider | Callback (redirect) URL |
|---|---|
| Google | `https://YOUR-APP/api/auth/callback/google` |
| GitHub | `https://YOUR-APP/api/auth/callback/github` |

## Continue with Google

1. Open <https://console.cloud.google.com/>, create a project (or pick one).
2. **APIs & Services → OAuth consent screen**: choose *External*, app name *SheetEase*, your support email, and add the scopes `openid`, `email` and `profile` only. Add your domain under *Authorised domains*. While the app is in *Testing*, add test users; choose *Publish app* when ready (basic scopes need no Google review).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → *Web application*.
   - Authorised JavaScript origins: `https://YOUR-APP` (and `http://localhost:8787` for local).
   - Authorised redirect URIs: `https://YOUR-APP/api/auth/callback/google` (and the localhost one).
4. Copy the client ID and secret:
   ```bash
   cd server
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

## Continue with GitHub

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App** (<https://github.com/settings/developers>).
2. Homepage URL: `https://YOUR-APP`. Authorization callback URL: `https://YOUR-APP/api/auth/callback/github`.
   GitHub allows one callback per app, so create a second OAuth app for local testing with `http://localhost:8787/api/auth/callback/github`.
3. Generate a client secret and save both values:
   ```bash
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```
SheetEase asks GitHub only for `read:user` and `user:email`.

## Cloudflare Turnstile (bot protection)

Turnstile protects email registration, email sign-in, password reset and guest feedback.

1. Cloudflare dashboard → **Turnstile → Add widget**. Name *SheetEase*, hostname = your domain (add `localhost` for testing), mode *Managed*.
2. Save the keys:
   ```bash
   npx wrangler secret put TURNSTILE_SITE_KEY
   npx wrangler secret put TURNSTILE_SECRET_KEY
   ```
For local development `.dev.vars.example` contains Cloudflare's public **test** keys (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`), which always pass. Never use them in production.

## Super Admin

Put your email in `SUPER_ADMIN_EMAILS` (comma-separated for more than one). The account becomes Super Admin the first time it signs in **with Google or GitHub**, because those providers confirm the email address. An email-and-password account with the same address is not promoted until the address is verified. Super Admins can promote or demote others from the Users tab; the emails in `SUPER_ADMIN_EMAILS` cannot be suspended, deleted or demoted from the dashboard.

## Password-reset and verification emails (optional)

Without an email service, email-and-password accounts still work, but “Forgot password?” is hidden and addresses are not verified. To turn email on, create a free Resend account, verify your domain, and set:

```bash
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM     # SheetEase <noreply@your-domain.com>
```

## Checking it works

1. Deploy, open the app, go to **Account**. The Google and GitHub buttons are enabled only when their keys are set.
2. Choose *Continue with Google*: you should come back to SheetEase signed in, with your projects still there.
3. If Google shows `redirect_uri_mismatch`, the callback URL in the console does not exactly match `BETTER_AUTH_URL` + `/api/auth/callback/google` (check `http` vs `https` and trailing slashes).
4. If sign-in returns “Invalid origin”, add the address you are using to `TRUSTED_ORIGINS` or fix `BETTER_AUTH_URL`.
