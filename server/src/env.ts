export interface Env {
  DB: D1Database
  ASSETS?: Fetcher
  /** Public origin of the app, e.g. https://sheetease.pages.dev */
  BETTER_AUTH_URL: string
  BETTER_AUTH_SECRET: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  TURNSTILE_SECRET_KEY?: string
  TURNSTILE_SITE_KEY?: string
  /** Comma-separated emails that become Super Admins after signing in with a verified Google/GitHub account. */
  SUPER_ADMIN_EMAILS?: string
  /** Optional: a free Resend API key to send password-reset and verification emails. */
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  /** Cost Shield: daily cap on cloud writes (default 40000). */
  COST_SHIELD_DAILY_WRITES?: string
  /** Extra allowed origins for local development, comma-separated. */
  TRUSTED_ORIGINS?: string
}
