import { and, desc, eq, gt, inArray, isNull, like, or, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../auth'
import * as s from '../schema'
import { publishedKnowledge } from './ai'
import { type AppEnv, costState, EVENTS, FEATURE_FLAGS, GUEST_PROJECT_LIMIT, requireUser, today, turnstileOk, uid } from '../util'

export const publicRoutes = new Hono<AppEnv>()

/** Effective feature switches for this viewer. */
export async function flagsFor(c: { env: AppEnv['Bindings'] }, role: 'guest' | 'user' | 'admin') {
  const rows = await db(c.env).select().from(s.featureFlag)
  const out: Record<string, { enabled: boolean; audience: string; message: string | null; allowed: boolean }> = {}
  for (const [key, def] of Object.entries(FEATURE_FLAGS)) {
    const r = rows.find((x) => x.key === key)
    const enabled = r ? r.enabled : true
    const audience = r?.audience ?? def.audience
    const allowed = enabled && (audience === 'everyone' || (audience === 'registered' && role !== 'guest') || (audience === 'admins' && role === 'admin') || role === 'admin')
    out[key] = { enabled, audience, message: r?.message ?? null, allowed }
  }
  return out
}

/** The published AI knowledge release. Read-only, no personal data; cached for 5 minutes. */
publicRoutes.get('/ai/knowledge', async (c) => {
  const k = await publishedKnowledge(c)
  return c.json(k, 200, { 'cache-control': 'public, max-age=300' })
})

publicRoutes.get('/health', (c) => c.json({ ok: true, time: new Date().toISOString() }))

publicRoutes.get('/config', async (c) => {
  const u = c.get('user')
  const role = !u ? 'guest' : u.role === 'admin' ? 'admin' : 'user'
  const now = new Date()
  const ann = await db(c.env).select().from(s.announcement)
    .where(and(eq(s.announcement.active, true), sql`${s.announcement.startsAt} <= ${now.getTime()}`, or(isNull(s.announcement.endsAt), gt(s.announcement.endsAt, now))))
    .orderBy(desc(s.announcement.createdAt)).limit(5)
  return c.json({
    auth: {
      google: !!(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET),
      github: !!(c.env.GITHUB_CLIENT_ID && c.env.GITHUB_CLIENT_SECRET),
      email: true,
      emailDelivery: !!c.env.RESEND_API_KEY,
      turnstileSiteKey: c.env.TURNSTILE_SITE_KEY ?? null,
    },
    role,
    costShield: await costState(c.env).then((x) => ({ paused: x.paused, reason: x.reason })),
    guestProjectLimit: GUEST_PROJECT_LIMIT,
    flags: await flagsFor(c, role),
    announcements: ann.filter((a) => a.audience === 'everyone' || (a.audience === 'registered' && role !== 'guest') || role === 'admin')
      .map((a) => ({ id: a.id, title: a.title, body: a.body, tone: a.tone })),
  })
})

// ── Owner set-up: the first Super Admin ─────────────────────────────────────
// Until a Super Admin exists, a signed-in user can ask for a one-time set-up code. The code does
// nothing by itself: the person who runs the server confirms it (npm run admin:claim -- CODE in
// server/), which promotes exactly that account. So the role is tied to an account the owner
// controls, never to an unverified email address. Once a Super Admin exists this closes for good,
// and further admins are made from the admin panel.
const CLAIM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const CLAIM_TTL_MS = 30 * 60_000
async function adminExists(env: AppEnv['Bindings']) {
  const r = await env.DB.prepare("select 1 as x from user where role = 'admin' limit 1").first<{ x: number }>()
  return !!r
}
const ownerEmails = (env: AppEnv['Bindings']) => (env.SUPER_ADMIN_EMAILS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
publicRoutes.get('/admin-setup', async (c) => {
  const u = c.get('user')
  const owners = ownerEmails(c.env)
  // `eligible` tells a signed-in person whether this account may ask for a code; the owner address itself is never sent.
  return c.json({ open: !(await adminExists(c.env)), eligible: !!u && (owners.length === 0 || owners.includes(u.email.toLowerCase())) })
})
publicRoutes.post('/admin-setup/code', requireUser, async (c) => {
  const u = c.get('user')!
  if (u.role === 'admin') return c.json({ error: 'You are already a Super Admin.' }, 400)
  if (await adminExists(c.env)) return c.json({ error: 'A Super Admin already exists. Ask them to make you an admin from the admin panel.' }, 403)
  const owners = ownerEmails(c.env)
  if (owners.length && !owners.includes(u.email.toLowerCase())) return c.json({ error: 'Only the configured owner account can set up the Super Admin.' }, 403)
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  const raw = Array.from(bytes, (b) => CLAIM_ALPHABET[b % CLAIM_ALPHABET.length]).join('')
  const code = `${raw.slice(0, 5)}-${raw.slice(5)}`
  const identifier = `admin-claim:${u.id}`
  const expiresAt = new Date(Date.now() + CLAIM_TTL_MS)
  await db(c.env).delete(s.verification).where(eq(s.verification.identifier, identifier))
  await db(c.env).insert(s.verification).values({ id: uid('vc_'), identifier, value: code, expiresAt })
  return c.json({ code, expiresAt: expiresAt.toISOString() })
})

// ── Opt-in usage statistics ──────────────────────────────────────────────────
const Ping = z.object({
  installationId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
  platform: z.string().max(40).optional(),
  standalone: z.boolean().optional(),
  appVersion: z.string().max(20).optional(),
  projectCount: z.number().int().min(0).max(100000).optional(),
  events: z.record(z.string(), z.number().int().min(0).max(10000)).default({}),
})

publicRoutes.post('/telemetry', async (c) => {
  const p = Ping.safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const { installationId, platform, standalone, appVersion, projectCount, events } = p.data
  const d = db(c.env)
  const u = c.get('user')
  const now = new Date()
  await d.insert(s.installation).values({ id: installationId, userId: u?.id ?? null, platform, standalone: !!standalone, appVersion, projectCount: projectCount ?? 0, lastSeenAt: now })
    .onConflictDoUpdate({ target: s.installation.id, set: { lastSeenAt: now, ...(u ? { userId: u.id } : {}), ...(platform ? { platform } : {}), ...(standalone !== undefined ? { standalone } : {}), ...(appVersion ? { appVersion } : {}), ...(projectCount !== undefined ? { projectCount } : {}) } })
  const day = today()
  const allowed = new Set<string>(EVENTS)
  const rows = Object.entries({ open: 0, ...events }).filter(([k]) => allowed.has(k)).map(([event, count]) => ({ installationId, day, event, count: event === 'open' ? Math.max(1, count) : count }))
  if (rows.length) {
    await d.batch(rows.map((r) => d.insert(s.usageDaily).values(r).onConflictDoUpdate({ target: [s.usageDaily.installationId, s.usageDaily.day, s.usageDaily.event], set: { count: sql`${s.usageDaily.count} + ${r.count}` } })) as never)
  }
  if (u) await d.update(s.user).set({ lastSeenAt: now }).where(eq(s.user.id, u.id))
  return c.json({ ok: true })
})

/** Forget an installation's statistics (when the person turns sharing off). */
publicRoutes.delete('/telemetry/:id', async (c) => {
  const id = c.req.param('id')
  const d = db(c.env)
  await d.delete(s.usageDaily).where(eq(s.usageDaily.installationId, id))
  await d.delete(s.installation).where(eq(s.installation.id, id))
  return c.json({ ok: true })
})

// ── Feedback and bug reports ─────────────────────────────────────────────────
const Feedback = z.object({
  kind: z.enum(['bug', 'idea', 'praise', 'other', 'rating']),
  title: z.string().trim().max(160).optional(),
  message: z.string().trim().min(5).max(4000),
  steps: z.string().trim().max(4000).optional(),
  expected: z.string().trim().max(2000).optional(),
  actual: z.string().trim().max(2000).optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  // Sent only when the tester ticks "include device details".
  device: z.string().max(600).optional(),
  // A compressed picture the tester chose to attach (JPEG/PNG data URL, at most ~300 KB).
  screenshot: z.string().max(420_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).optional(),
  contactEmail: z.string().email().max(200).optional().or(z.literal('')),
  page: z.string().max(200).optional(),
  installationId: z.string().max(64).optional(),
  appVersion: z.string().max(20).optional(),
  platform: z.string().max(40).optional(),
  turnstileToken: z.string().max(4096).optional(),
})

publicRoutes.post('/feedback', async (c) => {
  const p = Feedback.safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Please write at least a few words.' }, 400)
  const u = c.get('user')
  if (!u && !(await turnstileOk(c.env, p.data.turnstileToken, c.req.header('cf-connecting-ip')))) return c.json({ error: 'Please complete the check and try again.' }, 400)
  const { turnstileToken: _t, contactEmail, ...rest } = p.data
  await db(c.env).insert(s.feedback).values({ id: uid('fb_'), ...rest, contactEmail: contactEmail || u?.email || null, userId: u?.id ?? null })
  return c.json({ ok: true })
})

/** The signed-in tester's own reports and their status. */
publicRoutes.get('/feedback/mine', requireUser, async (c) => {
  const items = await db(c.env).select({ id: s.feedback.id, kind: s.feedback.kind, title: s.feedback.title, message: s.feedback.message, severity: s.feedback.severity, status: s.feedback.status, createdAt: s.feedback.createdAt, updatedAt: s.feedback.updatedAt })
    .from(s.feedback).where(eq(s.feedback.userId, c.get('user')!.id)).orderBy(desc(s.feedback.createdAt)).limit(50)
  return c.json({ items })
})

/** Public beta notes: changelog, known issues and roadmap. */
publicRoutes.get('/beta', async (c) => {
  const items = await db(c.env).select({ id: s.betaNote.id, kind: s.betaNote.kind, title: s.betaNote.title, body: s.betaNote.body, version: s.betaNote.version, status: s.betaNote.status, createdAt: s.betaNote.createdAt })
    .from(s.betaNote).where(eq(s.betaNote.published, true)).orderBy(desc(s.betaNote.createdAt)).limit(200)
  return c.json({ items })
})

// ── Feature voting ───────────────────────────────────────────────────────────
publicRoutes.get('/feature-requests', async (c) => {
  const u = c.get('user')
  const d = db(c.env)
  const list = await d.select().from(s.featureRequest).where(sql`${s.featureRequest.status} != 'pending'`).orderBy(desc(s.featureRequest.votes)).limit(100)
  const mine = u ? (await d.select().from(s.featureVote).where(eq(s.featureVote.userId, u.id))).map((v) => v.requestId) : []
  return c.json({ items: list.map((r) => ({ id: r.id, title: r.title, description: r.description, status: r.status, votes: r.votes, voted: mine.includes(r.id) })) })
})

publicRoutes.post('/feature-requests', requireUser, async (c) => {
  const p = z.object({ title: z.string().trim().min(5).max(120), description: z.string().trim().max(2000).optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Give the idea a short title (5–120 characters).' }, 400)
  const u = c.get('user')!
  const id = uid('fr_')
  // New ideas wait for a quick review before they are listed.
  await db(c.env).insert(s.featureRequest).values({ id, title: p.data.title, description: p.data.description ?? null, authorId: u.id, status: 'pending' })
  return c.json({ ok: true, id, pending: true })
})

publicRoutes.post('/feature-requests/:id/vote', requireUser, async (c) => {
  const u = c.get('user')!
  const id = c.req.param('id')
  const d = db(c.env)
  const [req] = await d.select().from(s.featureRequest).where(eq(s.featureRequest.id, id))
  if (!req || req.status === 'pending') return c.json({ error: 'Not found' }, 404)
  const [has] = await d.select().from(s.featureVote).where(and(eq(s.featureVote.requestId, id), eq(s.featureVote.userId, u.id)))
  if (has) await d.delete(s.featureVote).where(and(eq(s.featureVote.requestId, id), eq(s.featureVote.userId, u.id)))
  else await d.insert(s.featureVote).values({ requestId: id, userId: u.id })
  const [{ n }] = await d.select({ n: sql<number>`count(*)` }).from(s.featureVote).where(eq(s.featureVote.requestId, id))
  await d.update(s.featureRequest).set({ votes: n }).where(eq(s.featureRequest.id, id))
  return c.json({ voted: !has, votes: n })
})

// ── Community templates ──────────────────────────────────────────────────────
const FIELD_TYPES = ['text', 'longtext', 'number', 'currency', 'date', 'select', 'checkbox', 'photo', 'barcode', 'email', 'phone', 'formula'] as const
const TemplateColumn = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(FIELD_TYPES),
  options: z.array(z.string().max(60)).max(50).optional(),
  required: z.boolean().optional(),
  unique: z.boolean().optional(),
  formula: z.string().max(500).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  total: z.boolean().optional(),
  hint: z.string().max(120).optional(),
  defaultValue: z.union([z.string().max(60), z.number(), z.boolean()]).optional(),
  showIf: z.object({ column: z.string().max(60), equals: z.string().max(60) }).optional(),
}).strict()
export const TemplateDefinition = z.object({
  sheets: z.array(z.object({ name: z.string().trim().min(1).max(60), showTotals: z.boolean().optional(), columns: z.array(TemplateColumn).min(1).max(60) }).strict()).min(1).max(10),
}).strict()
const TemplateInput = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(400).default(''),
  category: z.enum(['Retail', 'Business', 'Education', 'Personal', 'Field work', 'Health', 'Events', 'Other']).default('Other'),
  language: z.enum(['en', 'hi', 'kn']).default('en'),
  emoji: z.string().max(8).optional(),
  definition: TemplateDefinition,
})

const publicTemplate = (t: typeof s.communityTemplate.$inferSelect, voted = false) => ({
  id: t.id, name: t.name, description: t.description, category: t.category, language: t.language, emoji: t.emoji,
  authorName: t.authorName, votes: t.votes, installs: t.installs, status: t.status, rejectReason: t.rejectReason, createdAt: t.createdAt, voted,
  definition: JSON.parse(t.definition),
})

publicRoutes.get('/templates', async (c) => {
  const q = (c.req.query('q') ?? '').trim()
  const sort = c.req.query('sort') === 'new' ? desc(s.communityTemplate.createdAt) : desc(s.communityTemplate.votes)
  const d = db(c.env)
  const where = q ? and(eq(s.communityTemplate.status, 'approved'), or(like(s.communityTemplate.name, `%${q}%`), like(s.communityTemplate.description, `%${q}%`))) : eq(s.communityTemplate.status, 'approved')
  const list = await d.select().from(s.communityTemplate).where(where).orderBy(sort).limit(60)
  const u = c.get('user')
  const mine = u && list.length ? (await d.select().from(s.templateVote).where(and(eq(s.templateVote.userId, u.id), inArray(s.templateVote.templateId, list.map((t) => t.id))))).map((v) => v.templateId) : []
  return c.json({ items: list.map((t) => publicTemplate(t, mine.includes(t.id))) })
})

publicRoutes.get('/templates/mine', requireUser, async (c) => {
  const list = await db(c.env).select().from(s.communityTemplate).where(eq(s.communityTemplate.authorId, c.get('user')!.id)).orderBy(desc(s.communityTemplate.createdAt))
  return c.json({ items: list.map((t) => publicTemplate(t)) })
})

publicRoutes.post('/templates', requireUser, async (c) => {
  const p = TemplateInput.safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'This template could not be shared: ' + p.error.issues.slice(0, 2).map((i) => `${i.path.join('.')} ${i.message}`).join('; ') }, 400)
  const u = c.get('user')!
  const id = uid('ct_')
  await db(c.env).insert(s.communityTemplate).values({ id, authorId: u.id, authorName: u.name, ...p.data, emoji: p.data.emoji ?? null, definition: JSON.stringify(p.data.definition) })
  return c.json({ ok: true, id, status: 'pending' })
})

publicRoutes.delete('/templates/:id', requireUser, async (c) => {
  const r = await db(c.env).delete(s.communityTemplate).where(and(eq(s.communityTemplate.id, c.req.param('id')), eq(s.communityTemplate.authorId, c.get('user')!.id))).returning()
  return r.length ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404)
})

publicRoutes.post('/templates/:id/install', async (c) => {
  await db(c.env).update(s.communityTemplate).set({ installs: sql`${s.communityTemplate.installs} + 1` }).where(and(eq(s.communityTemplate.id, c.req.param('id')), eq(s.communityTemplate.status, 'approved')))
  return c.json({ ok: true })
})

publicRoutes.post('/templates/:id/vote', requireUser, async (c) => {
  const u = c.get('user')!
  const id = c.req.param('id')
  const d = db(c.env)
  const [t] = await d.select().from(s.communityTemplate).where(and(eq(s.communityTemplate.id, id), eq(s.communityTemplate.status, 'approved')))
  if (!t) return c.json({ error: 'Not found' }, 404)
  const [has] = await d.select().from(s.templateVote).where(and(eq(s.templateVote.templateId, id), eq(s.templateVote.userId, u.id)))
  if (has) await d.delete(s.templateVote).where(and(eq(s.templateVote.templateId, id), eq(s.templateVote.userId, u.id)))
  else await d.insert(s.templateVote).values({ templateId: id, userId: u.id })
  const [{ n }] = await d.select({ n: sql<number>`count(*)` }).from(s.templateVote).where(eq(s.templateVote.templateId, id))
  await d.update(s.communityTemplate).set({ votes: n }).where(eq(s.communityTemplate.id, id))
  return c.json({ voted: !has, votes: n })
})

// ── My account data ──────────────────────────────────────────────────────────
publicRoutes.get('/me', requireUser, async (c) => {
  const u = c.get('user')!
  const d = db(c.env)
  const [row] = await d.select().from(s.user).where(eq(s.user.id, u.id))
  const accounts = await d.select({ providerId: s.account.providerId, createdAt: s.account.createdAt }).from(s.account).where(eq(s.account.userId, u.id))
  const [{ synced }] = await d.select({ synced: sql<number>`count(*)` }).from(s.syncedWorkbook).where(eq(s.syncedWorkbook.ownerId, u.id))
  return c.json({
    id: row.id, name: row.name, email: row.email, emailVerified: row.emailVerified, image: row.image, role: row.role,
    businessName: row.businessName, language: row.language, twoFactorEnabled: !!row.twoFactorEnabled, createdAt: row.createdAt, providers: accounts.map((a) => a.providerId), syncedWorkbooks: synced,
  })
})

/** Everything the server holds about the signed-in person, as JSON. */
publicRoutes.get('/me/export', requireUser, async (c) => {
  const u = c.get('user')!
  const d = db(c.env)
  const [profile] = await d.select({ id: s.user.id, name: s.user.name, email: s.user.email, businessName: s.user.businessName, language: s.user.language, createdAt: s.user.createdAt }).from(s.user).where(eq(s.user.id, u.id))
  const accounts = await d.select({ providerId: s.account.providerId, createdAt: s.account.createdAt }).from(s.account).where(eq(s.account.userId, u.id))
  const workbooks = await d.select().from(s.syncedWorkbook).where(eq(s.syncedWorkbook.ownerId, u.id))
  const fb = await d.select().from(s.feedback).where(eq(s.feedback.userId, u.id))
  const templates = await d.select().from(s.communityTemplate).where(eq(s.communityTemplate.authorId, u.id))
  const installs = await d.select().from(s.installation).where(eq(s.installation.userId, u.id))
  return c.json({ exportedAt: new Date().toISOString(), profile, accounts, syncedWorkbooks: workbooks.map((w) => ({ ...w, data: JSON.parse(w.data) })), feedback: fb, communityTemplates: templates, installations: installs })
})
