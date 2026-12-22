import { getTableColumns, and, desc, eq, gte, like, or, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../auth'
import { expiredLockoutsBefore } from '../lockout'
import { aiAdmin } from './ai'
import * as s from '../schema'
import { type AppEnv, audit, costState, daysAgo, FEATURE_FLAGS, requireAdmin, requireFresh, uid } from '../util'

export const adminRoutes = new Hono<AppEnv>()
adminRoutes.use('*', requireAdmin)
adminRoutes.route('/ai', aiAdmin)

const n = (v: unknown) => Number(v ?? 0)

/** Distinct installations active in the last `days` days. */
const activeSince = (days: number) => sql<number>`(select count(distinct installation_id) from usage_daily where event = 'open' and day >= ${daysAgo(days - 1)})`

adminRoutes.get('/overview', async (c) => {
  const d = db(c.env)
  const weekAgo = new Date(Date.now() - 7 * 86400000)
  const monthStart = daysAgo(29)
  const [counts] = await d.select({
    users: sql<number>`(select count(*) from user)`,
    newUsers7d: sql<number>`(select count(*) from user where created_at >= ${weekAgo.getTime()})`,
    suspended: sql<number>`(select count(*) from user where banned = 1)`,
    admins: sql<number>`(select count(*) from user where role = 'admin')`,
    installations: sql<number>`(select count(*) from installation)`,
    installed: sql<number>`(select count(*) from installation where standalone = 1)`,
    guestInstallations: sql<number>`(select count(*) from installation where user_id is null)`,
    projects: sql<number>`(select coalesce(sum(project_count), 0) from installation)`,
    dau: activeSince(1),
    wau: activeSince(7),
    mau: activeSince(30),
    registeredMau: sql<number>`(select count(distinct i.user_id) from usage_daily u join installation i on i.id = u.installation_id where u.event = 'open' and u.day >= ${monthStart} and i.user_id is not null)`,
    syncedWorkbooks: sql<number>`(select count(*) from synced_workbook)`,
    openFeedback: sql<number>`(select count(*) from feedback where status in ('new', 'triaged', 'in-progress'))`,
    pendingTemplates: sql<number>`(select count(*) from community_template where status = 'pending')`,
    pendingIdeas: sql<number>`(select count(*) from feature_request where status = 'pending')`,
  }).from(sql`(select 1)`)
  const usage = await d.select({ event: s.usageDaily.event, total: sql<number>`sum(${s.usageDaily.count})` }).from(s.usageDaily).where(gte(s.usageDaily.day, monthStart)).groupBy(s.usageDaily.event).orderBy(desc(sql`sum(${s.usageDaily.count})`))
  const platforms = await d.select({ platform: s.installation.platform, total: sql<number>`count(*)` }).from(s.installation).groupBy(s.installation.platform).orderBy(desc(sql`count(*)`)).limit(10)
  return c.json({ counts: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, n(v)])), usage30d: usage.map((u) => ({ event: u.event, total: n(u.total) })), platforms: platforms.map((p) => ({ platform: p.platform ?? 'unknown', total: n(p.total) })) })
})

adminRoutes.get('/timeseries', async (c) => {
  const days = Math.min(180, Math.max(7, Number(c.req.query('days') ?? 30)))
  const d = db(c.env)
  const from = daysAgo(days - 1)
  const active = await d.select({ day: s.usageDaily.day, n: sql<number>`count(distinct ${s.usageDaily.installationId})` }).from(s.usageDaily).where(and(eq(s.usageDaily.event, 'open'), gte(s.usageDaily.day, from))).groupBy(s.usageDaily.day)
  const exportsPerDay = await d.select({ day: s.usageDaily.day, n: sql<number>`sum(${s.usageDaily.count})` }).from(s.usageDaily).where(and(sql`${s.usageDaily.event} like 'export_%'`, gte(s.usageDaily.day, from))).groupBy(s.usageDaily.day)
  const installs = await d.select({ day: sql<string>`date(${s.installation.firstSeenAt} / 1000, 'unixepoch')`, n: sql<number>`count(*)` }).from(s.installation).where(gte(s.installation.firstSeenAt, new Date(Date.now() - days * 86400000))).groupBy(sql`1`)
  const signups = await d.select({ day: sql<string>`date(${s.user.createdAt} / 1000, 'unixepoch')`, n: sql<number>`count(*)` }).from(s.user).where(gte(s.user.createdAt, new Date(Date.now() - days * 86400000))).groupBy(sql`1`)
  const series = Array.from({ length: days }, (_, i) => {
    const day = daysAgo(days - 1 - i)
    const pick = (arr: { day: string; n: number }[]) => n(arr.find((r) => r.day === day)?.n)
    return { day, active: pick(active), exports: pick(exportsPerDay), newInstallations: pick(installs), signups: pick(signups) }
  })
  return c.json({ series })
})

// ── Users ────────────────────────────────────────────────────────────────────
adminRoutes.get('/users', async (c) => {
  const q = (c.req.query('q') ?? '').trim()
  const page = Math.max(0, Number(c.req.query('page') ?? 0))
  const status = c.req.query('status')
  const d = db(c.env)
  const conds = []
  if (q) conds.push(or(like(s.user.email, `%${q}%`), like(s.user.name, `%${q}%`)))
  if (status === 'suspended') conds.push(eq(s.user.banned, true))
  if (status === 'admins') conds.push(eq(s.user.role, 'admin'))
  const where = conds.length ? and(...conds) : undefined
  const rows = await d.select({
    id: s.user.id, name: s.user.name, email: s.user.email, emailVerified: s.user.emailVerified, image: s.user.image, role: s.user.role,
    banned: s.user.banned, banReason: s.user.banReason, banExpires: s.user.banExpires, createdAt: s.user.createdAt, lastSeenAt: s.user.lastSeenAt,
    providers: sql<string>`(select group_concat(provider_id) from account a where a.user_id = "user"."id")`,
    projects: sql<number>`(select coalesce(max(project_count), 0) from installation i where i.user_id = "user"."id")`,
    synced: sql<number>`(select count(*) from synced_workbook w where w.owner_id = "user"."id")`,
  }).from(s.user).where(where).orderBy(desc(s.user.createdAt)).limit(50).offset(page * 50)
  const [{ total }] = await d.select({ total: sql<number>`count(*)` }).from(s.user).where(where)
  return c.json({ total: n(total), page, items: rows.map((r) => ({ ...r, providers: r.providers ? r.providers.split(',') : [], projects: n(r.projects), synced: n(r.synced) })) })
})

const protectedEmails = (env: AppEnv['Bindings']) => (env.SUPER_ADMIN_EMAILS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)

adminRoutes.post('/users/:id/suspend', requireFresh, async (c) => {
  const p = z.object({ reason: z.string().trim().min(3).max(300), days: z.number().int().min(1).max(3650).optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Give a reason (at least 3 characters).' }, 400)
  const id = c.req.param('id')
  const d = db(c.env)
  const [u] = await d.select().from(s.user).where(eq(s.user.id, id))
  if (!u) return c.json({ error: 'User not found' }, 404)
  if (u.id === c.get('user')!.id || protectedEmails(c.env).includes(u.email.toLowerCase())) return c.json({ error: 'This account cannot be suspended.' }, 400)
  await d.update(s.user).set({ banned: true, banReason: p.data.reason, banExpires: p.data.days ? new Date(Date.now() + p.data.days * 86400000) : null }).where(eq(s.user.id, id))
  await d.delete(s.session).where(eq(s.session.userId, id))
  await audit(c, 'user.suspend', u.email, p.data)
  return c.json({ ok: true })
})

adminRoutes.post('/users/:id/reactivate', requireFresh, async (c) => {
  const id = c.req.param('id')
  const d = db(c.env)
  const [u] = await d.update(s.user).set({ banned: false, banReason: null, banExpires: null }).where(eq(s.user.id, id)).returning()
  if (!u) return c.json({ error: 'User not found' }, 404)
  await audit(c, 'user.reactivate', u.email)
  return c.json({ ok: true })
})

adminRoutes.post('/users/:id/role', requireFresh, async (c) => {
  const p = z.object({ role: z.enum(['user', 'admin']) }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad role' }, 400)
  const id = c.req.param('id')
  const d = db(c.env)
  const [u] = await d.select().from(s.user).where(eq(s.user.id, id))
  if (!u) return c.json({ error: 'User not found' }, 404)
  if (p.data.role === 'user' && protectedEmails(c.env).includes(u.email.toLowerCase())) return c.json({ error: 'Owners listed in SUPER_ADMIN_EMAILS stay Super Admins.' }, 400)
  if (p.data.role === 'admin' && !u.emailVerified) return c.json({ error: 'Only accounts with a verified email can become Super Admins.' }, 400)
  await d.update(s.user).set({ role: p.data.role }).where(eq(s.user.id, id))
  await audit(c, 'user.role', u.email, p.data)
  return c.json({ ok: true })
})

adminRoutes.post('/users/:id/sign-out', requireFresh, async (c) => {
  const id = c.req.param('id')
  const d = db(c.env)
  await d.delete(s.session).where(eq(s.session.userId, id))
  await audit(c, 'user.sign-out-everywhere', id)
  return c.json({ ok: true })
})

adminRoutes.delete('/users/:id', requireFresh, async (c) => {
  const id = c.req.param('id')
  const d = db(c.env)
  const [u] = await d.select().from(s.user).where(eq(s.user.id, id))
  if (!u) return c.json({ error: 'User not found' }, 404)
  if (u.id === c.get('user')!.id || protectedEmails(c.env).includes(u.email.toLowerCase())) return c.json({ error: 'This account cannot be deleted here.' }, 400)
  await d.update(s.communityTemplate).set({ authorName: null }).where(eq(s.communityTemplate.authorId, id))
  await d.delete(s.user).where(eq(s.user.id, id))
  await audit(c, 'user.delete', u.email)
  return c.json({ ok: true })
})

// ── Feature controls ─────────────────────────────────────────────────────────
adminRoutes.get('/flags', async (c) => {
  const rows = await db(c.env).select().from(s.featureFlag)
  return c.json({ items: Object.entries(FEATURE_FLAGS).map(([key, def]) => {
    const r = rows.find((x) => x.key === key)
    return { key, label: def.label, enabled: r ? r.enabled : true, audience: r?.audience ?? def.audience, message: r?.message ?? null, updatedAt: r?.updatedAt ?? null }
  }) })
})

adminRoutes.put('/flags/:key', requireFresh, async (c) => {
  const key = c.req.param('key')
  if (!FEATURE_FLAGS[key]) return c.json({ error: 'Unknown feature' }, 404)
  const p = z.object({ enabled: z.boolean(), audience: z.enum(['everyone', 'registered', 'admins']), message: z.string().max(300).nullable().optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const u = c.get('user')!
  const v = { enabled: p.data.enabled, audience: p.data.audience, message: p.data.message ?? null, updatedAt: new Date(), updatedBy: u.email }
  await db(c.env).insert(s.featureFlag).values({ key, ...v }).onConflictDoUpdate({ target: s.featureFlag.key, set: v })
  await audit(c, 'flag.update', key, p.data)
  return c.json({ ok: true })
})

// ── Announcements ────────────────────────────────────────────────────────────
const Ann = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(1000),
  tone: z.enum(['info', 'success', 'warning']).default('info'),
  audience: z.enum(['everyone', 'registered', 'admins']).default('everyone'),
  endsAt: z.string().datetime().nullable().optional(),
  active: z.boolean().default(true),
})

adminRoutes.get('/announcements', async (c) => c.json({ items: await db(c.env).select().from(s.announcement).orderBy(desc(s.announcement.createdAt)).limit(100) }))

adminRoutes.post('/announcements', async (c) => {
  const p = Ann.safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Title and message are required.' }, 400)
  const id = uid('an_')
  await db(c.env).insert(s.announcement).values({ id, ...p.data, endsAt: p.data.endsAt ? new Date(p.data.endsAt) : null, createdBy: c.get('user')!.email })
  await audit(c, 'announcement.create', id, { title: p.data.title })
  return c.json({ ok: true, id })
})

adminRoutes.patch('/announcements/:id', async (c) => {
  const p = Ann.partial().safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const { endsAt, ...rest } = p.data
  await db(c.env).update(s.announcement).set({ ...rest, ...(endsAt !== undefined ? { endsAt: endsAt ? new Date(endsAt) : null } : {}) }).where(eq(s.announcement.id, c.req.param('id')))
  await audit(c, 'announcement.update', c.req.param('id'), p.data)
  return c.json({ ok: true })
})

adminRoutes.delete('/announcements/:id', async (c) => {
  await db(c.env).delete(s.announcement).where(eq(s.announcement.id, c.req.param('id')))
  await audit(c, 'announcement.delete', c.req.param('id'))
  return c.json({ ok: true })
})

// ── Feedback and bugs ────────────────────────────────────────────────────────
adminRoutes.get('/feedback', async (c) => {
  const status = c.req.query('status')
  const kind = c.req.query('kind')
  const conds = []
  if (status && status !== 'all') conds.push(status === 'open' ? sql`${s.feedback.status} in ('new','investigating','in-progress','retest')` : eq(s.feedback.status, status))
  if (kind && kind !== 'all') conds.push(eq(s.feedback.kind, kind))
  // Screenshots are left out of the list (they can be large) and fetched one at a time.
  const { screenshot: _shot, ...cols } = getTableColumns(s.feedback)
  const items = await db(c.env).select({ ...cols, hasScreenshot: sql<number>`${s.feedback.screenshot} is not null` }).from(s.feedback).where(conds.length ? and(...conds) : undefined).orderBy(desc(s.feedback.createdAt)).limit(200)
  return c.json({ items: items.map((i) => ({ ...i, hasScreenshot: !!i.hasScreenshot })) })
})

adminRoutes.get('/feedback/:id/screenshot', async (c) => {
  const [r] = await db(c.env).select({ screenshot: s.feedback.screenshot }).from(s.feedback).where(eq(s.feedback.id, c.req.param('id')))
  if (!r?.screenshot) return c.json({ error: 'No screenshot' }, 404)
  return c.json({ screenshot: r.screenshot })
})

adminRoutes.patch('/feedback/:id', async (c) => {
  const p = z.object({ status: z.enum(['new', 'investigating', 'in-progress', 'fixed', 'retest', 'closed']).optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(), adminNote: z.string().max(2000).nullable().optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  await db(c.env).update(s.feedback).set({ ...p.data, updatedAt: new Date() }).where(eq(s.feedback.id, c.req.param('id')))
  await audit(c, 'feedback.update', c.req.param('id'), p.data)
  return c.json({ ok: true })
})

adminRoutes.delete('/feedback/:id', async (c) => {
  await db(c.env).delete(s.feedback).where(eq(s.feedback.id, c.req.param('id')))
  await audit(c, 'feedback.delete', c.req.param('id'))
  return c.json({ ok: true })
})

// ── Beta notes: changelog, known issues, roadmap ─────────────────────────────
const BetaNote = z.object({
  kind: z.enum(['changelog', 'known-issue', 'roadmap']),
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().max(4000).nullable().optional(),
  version: z.string().trim().max(20).nullable().optional(),
  status: z.enum(['planned', 'building', 'shipped', 'open', 'fixed']).nullable().optional(),
  published: z.boolean().optional(),
})
adminRoutes.get('/beta-notes', async (c) => c.json({ items: await db(c.env).select().from(s.betaNote).orderBy(desc(s.betaNote.createdAt)).limit(500) }))
adminRoutes.post('/beta-notes', async (c) => {
  const p = BetaNote.safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Give the note a title.' }, 400)
  const id = uid('bn_')
  await db(c.env).insert(s.betaNote).values({ id, ...p.data })
  await audit(c, 'beta-note.create', id, { kind: p.data.kind, title: p.data.title })
  return c.json({ ok: true, id })
})
adminRoutes.patch('/beta-notes/:id', async (c) => {
  const p = BetaNote.partial().safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  await db(c.env).update(s.betaNote).set({ ...p.data, updatedAt: new Date() }).where(eq(s.betaNote.id, c.req.param('id')))
  await audit(c, 'beta-note.update', c.req.param('id'), p.data)
  return c.json({ ok: true })
})
adminRoutes.delete('/beta-notes/:id', async (c) => {
  await db(c.env).delete(s.betaNote).where(eq(s.betaNote.id, c.req.param('id')))
  await audit(c, 'beta-note.delete', c.req.param('id'))
  return c.json({ ok: true })
})

// ── Community templates and feature ideas ────────────────────────────────────
adminRoutes.get('/templates', async (c) => {
  const status = c.req.query('status') ?? 'pending'
  const rows = await db(c.env).select().from(s.communityTemplate).where(status === 'all' ? undefined : eq(s.communityTemplate.status, status)).orderBy(desc(s.communityTemplate.createdAt)).limit(200)
  return c.json({ items: rows.map((t) => ({ ...t, definition: JSON.parse(t.definition) })) })
})

adminRoutes.post('/templates/:id/review', async (c) => {
  const p = z.object({ status: z.enum(['approved', 'rejected', 'pending']), reason: z.string().max(300).optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  await db(c.env).update(s.communityTemplate).set({ status: p.data.status, rejectReason: p.data.status === 'rejected' ? (p.data.reason ?? null) : null, updatedAt: new Date() }).where(eq(s.communityTemplate.id, c.req.param('id')))
  await audit(c, 'template.review', c.req.param('id'), p.data)
  return c.json({ ok: true })
})

adminRoutes.delete('/templates/:id', async (c) => {
  await db(c.env).delete(s.communityTemplate).where(eq(s.communityTemplate.id, c.req.param('id')))
  await audit(c, 'template.delete', c.req.param('id'))
  return c.json({ ok: true })
})

adminRoutes.get('/feature-requests', async (c) => c.json({ items: await db(c.env).select().from(s.featureRequest).orderBy(desc(s.featureRequest.createdAt)).limit(300) }))

adminRoutes.post('/feature-requests', async (c) => {
  const p = z.object({ title: z.string().trim().min(5).max(120), description: z.string().max(2000).optional(), status: z.enum(['open', 'planned', 'building', 'done', 'declined']).default('open') }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const id = uid('fr_')
  await db(c.env).insert(s.featureRequest).values({ id, ...p.data, description: p.data.description ?? null, authorId: c.get('user')!.id })
  await audit(c, 'idea.create', id, { title: p.data.title })
  return c.json({ ok: true, id })
})

adminRoutes.patch('/feature-requests/:id', async (c) => {
  const p = z.object({ status: z.enum(['pending', 'open', 'planned', 'building', 'done', 'declined']).optional(), title: z.string().min(5).max(120).optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  await db(c.env).update(s.featureRequest).set(p.data).where(eq(s.featureRequest.id, c.req.param('id')))
  await audit(c, 'idea.update', c.req.param('id'), p.data)
  return c.json({ ok: true })
})

adminRoutes.delete('/feature-requests/:id', async (c) => {
  await db(c.env).delete(s.featureRequest).where(eq(s.featureRequest.id, c.req.param('id')))
  await audit(c, 'idea.delete', c.req.param('id'))
  return c.json({ ok: true })
})

// ── Audit log and resources ──────────────────────────────────────────────────
adminRoutes.get('/audit', async (c) => {
  const page = Math.max(0, Number(c.req.query('page') ?? 0))
  return c.json({ items: await db(c.env).select().from(s.auditLog).orderBy(desc(s.auditLog.at)).limit(100).offset(page * 100) })
})

const TABLES = ['user', 'session', 'account', 'verification', 'rate_limit', 'installation', 'usage_daily', 'feature_flag', 'announcement', 'audit_log', 'feedback', 'feature_request', 'feature_vote', 'community_template', 'template_vote', 'synced_workbook', 'workbook_member', 'remote_room', 'beta_note', 'platform_counter', 'two_factor', 'ai_knowledge', 'ai_example', 'ai_eval_run', 'ai_release', 'ai_source'] as const

adminRoutes.get('/resources', async (c) => {
  const rows = await c.env.DB.batch(TABLES.map((t) => c.env.DB.prepare(`select count(*) as n from "${t}"`)))
  const tables = TABLES.map((t, i) => ({ table: t, rows: n((rows[i].results[0] as { n: number }).n) }))
  let sizeBytes: number | null = null
  try {
    const r = await c.env.DB.prepare('select page_count * page_size as size from pragma_page_count(), pragma_page_size()').first<{ size: number }>()
    sizeBytes = r?.size ?? null
  } catch { /* not available */ }
  const [sync] = await db(c.env).select({ bytes: sql<number>`coalesce(sum(${s.syncedWorkbook.bytes}), 0)` }).from(s.syncedWorkbook)
  const [writesToday] = await db(c.env).select({ n: sql<number>`count(*)` }).from(s.usageDaily).where(eq(s.usageDaily.day, new Date().toISOString().slice(0, 10)))
  return c.json({
    database: { sizeBytes, tables, syncedBytes: n(sync.bytes), usageRowsToday: n(writesToday.n) },
    freeTier: {
      d1StorageBytes: 5 * 1024 ** 3,
      d1RowsReadPerDay: 5_000_000,
      d1RowsWrittenPerDay: 100_000,
      workerRequestsPerDay: 100_000,
      note: 'Cloudflare free-plan limits. Exact request and read counts are in the Cloudflare dashboard (Workers & Pages → Metrics, D1 → Metrics).',
    },
  })
})

/** Platform Health Centre: only what the Worker can measure itself; the rest is reported as unavailable. */
adminRoutes.get('/health', async (c) => {
  const t0 = Date.now()
  let dbOk = true
  try { await c.env.DB.prepare('select 1').first() } catch { dbOk = false }
  const dbMs = Date.now() - t0
  const cost = await costState(c.env)
  const cron = await c.env.DB.prepare("select n from platform_counter where day = 'last' and key = 'cron'").first<{ n: number }>().catch(() => null)
  const recent = await c.env.DB.prepare('select day, n from platform_counter where key = ? and day >= ? order by day').bind('writes', daysAgo(13)).all<{ day: string; n: number }>().catch(() => ({ results: [] as { day: string; n: number }[] }))
  const env = c.env
  return c.json({
    checkedAt: new Date().toISOString(),
    database: { ok: dbOk, latencyMs: dbMs },
    costShield: { ...cost, history: recent.results },
    lastCronRun: cron?.n ? new Date(cron.n).toISOString() : null,
    configuration: {
      googleSignIn: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      githubSignIn: !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
      emailDelivery: !!env.RESEND_API_KEY,
      botCheck: !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
      superAdminListSet: !!env.SUPER_ADMIN_EMAILS,
      httpsOrigin: env.BETTER_AUTH_URL?.startsWith('https://') ?? false,
    },
    unavailable: ['Worker request count and CPU time (Cloudflare dashboard → Workers & Pages → Metrics)', 'D1 rows read per day (Cloudflare dashboard → D1 → Metrics)', 'Error rate across all visitors'],
  })
})

/** Housekeeping: drop expired rooms, verification tokens and old usage rows. Also runs daily by cron. */
adminRoutes.post('/maintenance', requireFresh, async (c) => {
  const r = await cleanup(c.env)
  await audit(c, 'maintenance.run', undefined, r)
  return c.json(r)
})

export async function cleanup(env: AppEnv['Bindings']) {
  const now = Date.now()
  const a = await env.DB.prepare('delete from remote_room where expires_at < ?').bind(now).run()
  const b = await env.DB.prepare('delete from verification where expires_at < ?').bind(now).run()
  const c2 = await env.DB.prepare('delete from session where expires_at < ?').bind(now).run()
  const d = await env.DB.prepare('delete from usage_daily where day < ?').bind(daysAgo(400)).run()
  const e = await env.DB.prepare('delete from audit_log where at < ?').bind(now - 730 * 86400000).run()
  const f = await env.DB.prepare("delete from platform_counter where day <> 'last' and day not like 'signin-fail:%' and day < ?").bind(daysAgo(90)).run()
  const g = await env.DB.prepare("delete from platform_counter where day like 'signin-fail:%' and day < ?").bind(expiredLockoutsBefore(now)).run()
  return { rooms: a.meta.changes, verifications: b.meta.changes, sessions: c2.meta.changes, usageRows: d.meta.changes, auditRows: e.meta.changes, counters: f.meta.changes + g.meta.changes }
}
