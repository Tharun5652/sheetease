import type { Context } from 'hono'
import type { AppEnv } from './util'

// Per-account sign-in lockout. Better Auth already limits attempts per IP address, but an attacker
// with many addresses could still guess one account's password slowly. This counts failed password
// sign-ins per account (keyed by a hash of the email, so no address is stored) in 15-minute buckets.
export const LOCKOUT_MAX_FAILURES = 10
export const LOCKOUT_WINDOW_MS = 15 * 60_000
const PREFIX = 'signin-fail:'

async function accountKey(email: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email)))
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
}

const bucket = (now: number) => Math.floor(now / LOCKOUT_WINDOW_MS)

export async function signInWithLockout(c: Context<AppEnv>) {
  let email = ''
  try {
    const body = (await c.req.raw.clone().json()) as { email?: unknown }
    email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  } catch { /* malformed body: Better Auth rejects it */ }
  const auth = c.get('auth')
  if (!email) return auth.handler(c.req.raw)

  const db = c.env.DB
  const key = await accountKey(email)
  const now = bucket(Date.now())
  // The current and previous bucket together approximate a rolling window.
  const row = await db
    .prepare('select coalesce(sum(n), 0) as n from platform_counter where key = ? and day in (?, ?)')
    .bind(key, PREFIX + now, PREFIX + (now - 1))
    .first<{ n: number }>()
    .catch(() => null)
  if ((row?.n ?? 0) >= LOCKOUT_MAX_FAILURES) {
    const retry = Math.ceil(((now + 1) * LOCKOUT_WINDOW_MS - Date.now()) / 1000) + LOCKOUT_WINDOW_MS / 1000
    return c.json({ message: 'Too many failed sign-in attempts for this account. Please wait 15–30 minutes, or reset your password.' }, 429, { 'X-Retry-After': String(retry) })
  }

  const res = await auth.handler(c.req.raw)
  if (res.status === 401) {
    await db
      .prepare('insert into platform_counter (day, key, n) values (?, ?, 1) on conflict(day, key) do update set n = n + 1')
      .bind(PREFIX + now, key)
      .run()
      .catch(() => {})
  } else if (res.ok) {
    await db.prepare('delete from platform_counter where key = ? and day like ?').bind(key, PREFIX + '%').run().catch(() => {})
  }
  return res
}

/** Old lockout buckets, for the daily cleanup. */
export function expiredLockoutsBefore(now = Date.now()) {
  return PREFIX + (bucket(now) - 1)
}
