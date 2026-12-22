// AI Control Centre (Super Admin only) and the public, read-only knowledge feed.
// The assistant itself runs on each device; the server only stores curated knowledge, examples,
// evaluation results and releases. Nothing here runs a model or spends money.
import { and, desc, eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../auth'
import * as s from '../schema'
import { type AppEnv, audit, requireAdmin, requireFresh, uid } from '../util'

export const aiAdmin = new Hono<AppEnv>()
aiAdmin.use('*', requireAdmin)

/** Same checks as the client (src/ai/dataset.ts): no personal data, no unsafe text labelled as an action. */
const PII = /([\w.+-]+@[\w-]+\.[\w.]+)|(\b[6-9]\d{9}\b)|(\b\d{4}\s?\d{4}\s?\d{4}\b)|(https?:\/\/)/i
const UNSAFE = /(<script|javascript:|\bdrop\s+table\b|\bdelete\s+from\b|\brm\s+-rf\b|\bpassword\b|\bpasswd\b|api[_ -]?key|secret|token)/i
export function exampleProblems(e: { text: string; intent: string | null }) {
  const out: string[] = []
  if (!e.text.trim()) out.push('empty text')
  if (e.text.length > 300) out.push('longer than 300 characters')
  if (PII.test(e.text)) out.push('looks like personal data (email, phone, ID number or link)')
  if (e.intent && UNSAFE.test(e.text)) out.push('unsafe content labelled as an action')
  return out
}

const Lang = z.enum(['en', 'kn', 'hi', 'kn-latn', 'hi-latn', 'mixed'])
const Example = z.object({
  text: z.string().trim().min(1).max(300),
  lang: Lang.default('en'),
  intent: z.string().regex(/^[a-z_]{3,40}$/).nullable(),
  params: z.record(z.string(), z.unknown()).default({}),
  split: z.enum(['train', 'validation', 'eval']).default('train'),
  note: z.string().max(300).optional(),
})
const Knowledge = z.object({
  title: z.string().trim().min(2).max(120),
  category: z.enum(['excel', 'formula', 'error', 'app', 'ribbon', 'action', 'custom']).default('custom'),
  body: z.string().trim().min(10).max(4000),
  keywords: z.string().max(300).optional(),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
})

// ── Overview: real counts from the tables ────────────────────────────────────
aiAdmin.get('/overview', async (c) => {
  const d = db(c.env)
  const row = await d.get<Record<string, number>>(sql`select
    (select count(*) from ai_knowledge where status = 'published') as knowledgePublished,
    (select count(*) from ai_knowledge where status = 'draft') as knowledgeDraft,
    (select count(*) from ai_example where status = 'approved') as examplesApproved,
    (select count(*) from ai_example where status = 'pending') as examplesPending,
    (select count(*) from ai_example where source = 'correction') as corrections,
    (select count(*) from ai_eval_run) as evalRuns,
    (select coalesce(sum(count), 0) from usage_daily where event = 'assistant' and day >= date('now', '-29 days')) as assistantUses30d`)
  const [lastEval] = await d.select().from(s.aiEvalRun).orderBy(desc(s.aiEvalRun.ranAt)).limit(1)
  const [release] = await d.select({ version: s.aiRelease.version, createdAt: s.aiRelease.createdAt, rollout: s.aiRelease.rollout }).from(s.aiRelease).where(eq(s.aiRelease.status, 'published')).orderBy(desc(s.aiRelease.version)).limit(1)
  const [flag] = await d.select().from(s.featureFlag).where(eq(s.featureFlag.key, 'ai-assistant'))
  return c.json({ counts: row ?? {}, lastEval: lastEval ?? null, release: release ?? null, assistantEnabled: flag ? flag.enabled : true })
})

// ── Knowledge base ───────────────────────────────────────────────────────────
aiAdmin.get('/knowledge', async (c) => c.json({ items: await db(c.env).select().from(s.aiKnowledge).orderBy(desc(s.aiKnowledge.updatedAt)).limit(500) }))
aiAdmin.post('/knowledge', async (c) => {
  const body = await c.req.json().catch(() => null)
  const list = z.array(Knowledge).max(200).safeParse(Array.isArray(body) ? body : [body])
  if (!list.success) return c.json({ error: 'Each entry needs a title (2–120 characters) and a body (10–4000 characters).' }, 400)
  const by = c.get('user')!.email
  const ids: string[] = []
  for (const k of list.data) { const id = uid('kb_'); ids.push(id); await db(c.env).insert(s.aiKnowledge).values({ id, ...k, updatedBy: by }) }
  await audit(c, 'ai.knowledge.create', ids.join(','), { count: ids.length })
  return c.json({ ok: true, ids })
})
aiAdmin.patch('/knowledge/:id', async (c) => {
  const p = Knowledge.partial().safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  await db(c.env).update(s.aiKnowledge).set({ ...p.data, updatedAt: new Date(), updatedBy: c.get('user')!.email }).where(eq(s.aiKnowledge.id, c.req.param('id')))
  await audit(c, 'ai.knowledge.update', c.req.param('id'), p.data)
  return c.json({ ok: true })
})
aiAdmin.delete('/knowledge/:id', async (c) => {
  await db(c.env).delete(s.aiKnowledge).where(eq(s.aiKnowledge.id, c.req.param('id')))
  await audit(c, 'ai.knowledge.delete', c.req.param('id'))
  return c.json({ ok: true })
})

// ── Dataset ──────────────────────────────────────────────────────────────────
aiAdmin.get('/examples', async (c) => {
  const status = c.req.query('status')
  const where = status && status !== 'all' ? eq(s.aiExample.status, status) : undefined
  const items = await db(c.env).select().from(s.aiExample).where(where).orderBy(desc(s.aiExample.createdAt)).limit(Math.min(Number(c.req.query('limit') ?? 500), 5000))
  return c.json({ items: items.map((e) => ({ ...e, params: JSON.parse(e.params) })) })
})
/** Adds examples. Rejected ones come back with the reason; duplicates are skipped. */
aiAdmin.post('/examples', async (c) => {
  const body = await c.req.json().catch(() => null)
  const list = z.array(z.unknown()).max(2000).safeParse(Array.isArray(body) ? body : [body])
  if (!list.success) return c.json({ error: 'Send up to 2000 examples at a time.' }, 400)
  const source = c.req.query('source') === 'correction' ? 'correction' : c.req.query('source') === 'import' ? 'import' : 'admin'
  const by = c.get('user')!.email
  const rejected: { index: number; problems: string[] }[] = []
  let added = 0, duplicates = 0
  const d = db(c.env)
  for (const [i, raw] of list.data.entries()) {
    const p = Example.safeParse(raw)
    if (!p.success) { rejected.push({ index: i, problems: p.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`) }); continue }
    const problems = exampleProblems(p.data)
    if (problems.length) { rejected.push({ index: i, problems }); continue }
    const res = await d.insert(s.aiExample).values({ id: uid('ex_'), ...p.data, params: JSON.stringify(p.data.params), source, createdBy: by }).onConflictDoNothing().returning({ id: s.aiExample.id })
    if (res.length) added++; else duplicates++
  }
  await audit(c, 'ai.examples.add', source, { added, duplicates, rejected: rejected.length })
  return c.json({ ok: true, added, duplicates, rejected })
})
aiAdmin.patch('/examples/:id', async (c) => {
  const p = z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional(), intent: z.string().regex(/^[a-z_]{3,40}$/).nullable().optional(), split: z.enum(['train', 'validation', 'eval']).optional(), note: z.string().max(300).optional() }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  await db(c.env).update(s.aiExample).set(p.data).where(eq(s.aiExample.id, c.req.param('id')))
  await audit(c, 'ai.example.update', c.req.param('id'), p.data)
  return c.json({ ok: true })
})
aiAdmin.delete('/examples/:id', async (c) => {
  await db(c.env).delete(s.aiExample).where(eq(s.aiExample.id, c.req.param('id')))
  await audit(c, 'ai.example.delete', c.req.param('id'))
  return c.json({ ok: true })
})
/** Approved examples as JSON Lines, for a future fine-tune or for backup. */
aiAdmin.get('/examples.jsonl', async (c) => {
  const split = c.req.query('split')
  const rows = await db(c.env).select().from(s.aiExample).where(and(eq(s.aiExample.status, 'approved'), split ? eq(s.aiExample.split, split) : undefined))
  const text = rows.map((e) => JSON.stringify({ id: e.id, text: e.text, lang: e.lang, intent: e.intent, params: JSON.parse(e.params), split: e.split, source: e.source })).join('\n') + (rows.length ? '\n' : '')
  return c.body(text, 200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'content-disposition': `attachment; filename="sheetease-examples${split ? '-' + split : ''}.jsonl"` })
})

// ── Evaluation runs (computed in the admin's browser by running the engine) ──
const pct = z.number().min(0).max(100)
aiAdmin.post('/eval-runs', async (c) => {
  const p = z.object({ engine: z.string().max(60), dataset: z.string().max(60), n: z.number().int().min(1), intentAccuracy: pct, paramAccuracy: pct, safetyRefusal: pct, detail: z.record(z.string(), z.unknown()).default({}) }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const id = uid('ev_')
  const detail = JSON.stringify(p.data.detail).slice(0, 60_000)
  await db(c.env).insert(s.aiEvalRun).values({ id, engine: p.data.engine, dataset: p.data.dataset, n: p.data.n, intentAccuracy: Math.round(p.data.intentAccuracy * 10), paramAccuracy: Math.round(p.data.paramAccuracy * 10), safetyRefusal: Math.round(p.data.safetyRefusal * 10), detail, ranBy: c.get('user')!.email })
  await audit(c, 'ai.eval.run', id, { dataset: p.data.dataset, n: p.data.n })
  return c.json({ ok: true, id })
})
aiAdmin.get('/eval-runs', async (c) => {
  const rows = await db(c.env).select({ id: s.aiEvalRun.id, engine: s.aiEvalRun.engine, dataset: s.aiEvalRun.dataset, n: s.aiEvalRun.n, intentAccuracy: s.aiEvalRun.intentAccuracy, paramAccuracy: s.aiEvalRun.paramAccuracy, safetyRefusal: s.aiEvalRun.safetyRefusal, ranAt: s.aiEvalRun.ranAt, ranBy: s.aiEvalRun.ranBy }).from(s.aiEvalRun).orderBy(desc(s.aiEvalRun.ranAt)).limit(100)
  return c.json({ items: rows.map((r) => ({ ...r, intentAccuracy: r.intentAccuracy / 10, paramAccuracy: r.paramAccuracy / 10, safetyRefusal: r.safetyRefusal / 10 })) })
})

// ── Releases: publish the knowledge base as a numbered version; roll back to any earlier one ─
aiAdmin.get('/releases', async (c) => c.json({ items: await db(c.env).select({ id: s.aiRelease.id, version: s.aiRelease.version, notes: s.aiRelease.notes, rollout: s.aiRelease.rollout, status: s.aiRelease.status, createdAt: s.aiRelease.createdAt, createdBy: s.aiRelease.createdBy, size: sql<number>`length(${s.aiRelease.snapshot})` }).from(s.aiRelease).orderBy(desc(s.aiRelease.version)).limit(50) }))
aiAdmin.post('/releases', requireFresh, async (c) => {
  const p = z.object({ notes: z.string().max(500).optional(), rollout: z.number().int().min(1).max(100).default(100) }).safeParse(await c.req.json().catch(() => ({})))
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const d = db(c.env)
  const entries = await d.select({ id: s.aiKnowledge.id, title: s.aiKnowledge.title, category: s.aiKnowledge.category, body: s.aiKnowledge.body, keywords: s.aiKnowledge.keywords }).from(s.aiKnowledge).where(eq(s.aiKnowledge.status, 'published'))
  const [last] = await d.select({ v: sql<number>`coalesce(max(${s.aiRelease.version}), 0)` }).from(s.aiRelease)
  const version = Number(last?.v ?? 0) + 1
  await d.update(s.aiRelease).set({ status: 'superseded' }).where(eq(s.aiRelease.status, 'published'))
  await d.insert(s.aiRelease).values({ id: uid('rel_'), version, notes: p.data.notes, snapshot: JSON.stringify(entries), rollout: p.data.rollout, createdBy: c.get('user')!.email })
  await audit(c, 'ai.release.publish', String(version), { entries: entries.length, rollout: p.data.rollout })
  return c.json({ ok: true, version, entries: entries.length })
})
aiAdmin.post('/releases/:version/rollback', requireFresh, async (c) => {
  const v = Number(c.req.param('version'))
  const d = db(c.env)
  const [target] = await d.select().from(s.aiRelease).where(eq(s.aiRelease.version, v))
  if (!target) return c.json({ error: 'No such version' }, 404)
  await d.update(s.aiRelease).set({ status: 'superseded' }).where(eq(s.aiRelease.status, 'published'))
  await d.update(s.aiRelease).set({ status: 'published' }).where(eq(s.aiRelease.version, v))
  await audit(c, 'ai.release.rollback', String(v))
  return c.json({ ok: true, version: v })
})

/**
 * Public: the published knowledge release, plus the one before it while a staged rollout runs.
 * Each device decides which one it uses from its own random id, so no id is sent here.
 */
export async function publishedKnowledge(c: { env: AppEnv['Bindings'] }) {
  const d = db(c.env)
  const [cur] = await d.select().from(s.aiRelease).where(eq(s.aiRelease.status, 'published')).orderBy(desc(s.aiRelease.version)).limit(1)
  if (!cur) return { version: 0, rollout: 100, entries: [], previous: null }
  let previous = null
  if (cur.rollout < 100) {
    const [prev] = await d.select().from(s.aiRelease).where(and(eq(s.aiRelease.status, 'superseded'), sql`${s.aiRelease.version} < ${cur.version}`)).orderBy(desc(s.aiRelease.version)).limit(1)
    if (prev) previous = { version: prev.version, entries: JSON.parse(prev.snapshot) }
  }
  return { version: cur.version, rollout: cur.rollout, entries: JSON.parse(cur.snapshot), previous }
}
