import type { Context, MiddlewareHandler } from 'hono'
import { createAuth, db } from './auth'
import type { Env } from './env'
import * as schema from './schema'

export type SessionUser = { id: string; email: string; name: string; role?: string | null; emailVerified: boolean; banned?: boolean | null }
export type AppEnv = { Bindings: Env; Variables: { user: SessionUser | null; auth: ReturnType<typeof createAuth>; sessionCreatedAt?: number } }
export type C = Context<AppEnv>

export const uid = (prefix = '') => prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20)
export const today = () => new Date().toISOString().slice(0, 10)
export const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)

/** Loads the Better Auth session (if any) for every API request. */
export const withSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = createAuth(c.env)
  c.set('auth', auth)
  let user: SessionUser | null = null
  try {
    const s = await auth.api.getSession({ headers: c.req.raw.headers })
    if (s?.user && !(s.user as SessionUser).banned) { user = s.user as SessionUser; c.set('sessionCreatedAt', new Date(s.session.createdAt).getTime()) }
  } catch { /* no session */ }
  c.set('user', user)
  await next()
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user')) return c.json({ error: 'Sign in to use this feature. It is free.' }, 401)
  await next()
}

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const u = c.get('user')
  if (!u) return c.json({ error: 'Sign in first.' }, 401)
  if (u.role !== 'admin') return c.json({ error: 'Super Admin access only.' }, 403)
  await next()
}

/** Sensitive admin actions need a sign-in from the last 30 minutes; otherwise the client asks for the password again. */
export const REAUTH_MINUTES = 30
export const requireFresh: MiddlewareHandler<AppEnv> = async (c, next) => {
  const at = c.get('sessionCreatedAt') ?? 0
  if (Date.now() - at > REAUTH_MINUTES * 60_000) return c.json({ error: 'For safety, confirm your password to do this.', code: 'REAUTH' }, 403)
  await next()
}

export async function audit(c: C, action: string, target?: string, detail?: unknown) {
  const u = c.get('user')
  await db(c.env).insert(schema.auditLog).values({
    id: uid('al_'),
    actorId: u?.id ?? null,
    actorEmail: u?.email ?? null,
    action,
    target: target ?? null,
    detail: detail === undefined ? null : JSON.stringify(detail).slice(0, 4000),
    ip: c.req.header('cf-connecting-ip') ?? null,
  })
}

/** Verifies a Cloudflare Turnstile token. Passes when Turnstile is not configured (local development). */
export async function turnstileOk(env: Env, token: string | undefined | null, ip?: string | null) {
  if (!env.TURNSTILE_SECRET_KEY) return true
  if (!token) return false
  const form = new FormData()
  form.append('secret', env.TURNSTILE_SECRET_KEY)
  form.append('response', token)
  if (ip) form.append('remoteip', ip)
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
  const data = (await res.json().catch(() => ({}))) as { success?: boolean }
  return data.success === true
}

/** Feature switches the Super Admin can control. Defaults apply until an admin changes one. */
export const FEATURE_FLAGS: Record<string, { label: string; audience: 'everyone' | 'registered' | 'admins' }> = {
  registration: { label: 'New registrations', audience: 'everyone' },
  sync: { label: 'Cloud sync', audience: 'registered' },
  collaboration: { label: 'Shared workbooks', audience: 'registered' },
  remote: { label: 'Phone as Excel Remote', audience: 'registered' },
  community: { label: 'Community templates', audience: 'everyone' },
  voting: { label: 'Feature voting', audience: 'everyone' },
  feedback: { label: 'Feedback and bug reports', audience: 'everyone' },
  'ai-local': { label: 'On-device AI model', audience: 'everyone' },
  'voice-local': { label: 'On-device voice recognition', audience: 'everyone' },
  translator: { label: 'Excel Translator', audience: 'everyone' },
  'photo-match': { label: 'Visual photo matching', audience: 'everyone' },
  ocr: { label: 'Text from photos (OCR)', audience: 'everyone' },
  'ai-assistant': { label: 'Ask SheetEase assistant (switch off for an emergency stop)', audience: 'everyone' },
}

/** Usage events the app may report (counts only, never content). */
export const EVENTS = [
  'open', 'install', 'workbook_created', 'record_added', 'import', 'export_xlsx', 'export_pdf', 'export_csv', 'print',
  'backup', 'restore', 'ocr', 'voice', 'voice_local', 'ai_local', 'assistant', 'doctor', 'recipe_run', 'template_used',
  'community_template_installed', 'template_published', 'remote_session', 'translate', 'photo_match', 'sync', 'feedback',
] as const

export const GUEST_PROJECT_LIMIT = 2

// ── Cost Shield ──────────────────────────────────────────────────────────────
/** Default daily cap on the app's own cloud writes: well under the D1 free plan's 100,000 rows written per day. */
const DEFAULT_DAILY_WRITES = 40_000

export async function costState(env: Env) {
  const cap = Number(env.COST_SHIELD_DAILY_WRITES) > 0 ? Number(env.COST_SHIELD_DAILY_WRITES) : DEFAULT_DAILY_WRITES
  const row = await env.DB.prepare('select n from platform_counter where day = ? and key = ?').bind(today(), 'writes').first<{ n: number }>().catch(() => null)
  const writes = row?.n ?? 0
  const paused = writes >= cap
  return { writes, cap, paused, reason: paused ? 'SheetEase paused cloud saves for the rest of today to stay inside the free plan. Your work is safe on this device and will sync tomorrow.' : undefined }
}

export async function bump(env: Env, key: string, by = 1) {
  await env.DB.prepare('insert into platform_counter (day, key, n) values (?, ?, ?) on conflict(day, key) do update set n = n + excluded.n').bind(today(), key, by).run()
}

/** Writes that cost free-plan quota pass through here: refused when today's cap is reached, counted when they succeed. */
export const costShield: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) || c.get('user')?.role === 'admin') return next()
  const st = await costState(c.env)
  if (st.paused) return c.json({ error: st.reason, costShield: true }, 503)
  await next()
  if (c.res.status < 400) c.executionCtx.waitUntil(bump(c.env, 'writes').catch(() => {}))
}
