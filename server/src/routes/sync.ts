// Optional cloud sync and shared workbooks. Only workbooks the person switches sync on for are
// uploaded, without photos. Free-tier guard rails keep D1 well inside its limits.
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../auth'
import * as s from '../schema'
import { flagsFor } from './public'
import { type AppEnv, type C, requireUser } from '../util'

export const syncRoutes = new Hono<AppEnv>()
syncRoutes.use('*', requireUser)

export const SYNC_LIMITS = { maxWorkbookBytes: 900_000, maxWorkbooksPerUser: 30, maxBytesPerUser: 15_000_000, maxMembers: 10 }

syncRoutes.use('*', async (c, next) => {
  const flags = await flagsFor(c, c.get('user')!.role === 'admin' ? 'admin' : 'user')
  if (!flags.sync.allowed) return c.json({ error: flags.sync.message ?? 'Sync is switched off right now.' }, 403)
  await next()
})

async function access(c: C, id: string) {
  const u = c.get('user')!
  const d = db(c.env)
  const [wb] = await d.select().from(s.syncedWorkbook).where(eq(s.syncedWorkbook.id, id))
  if (!wb) return { wb: null, role: null as null | 'owner' | 'editor' | 'viewer' }
  if (wb.ownerId === u.id) return { wb, role: 'owner' as const }
  const [m] = await d.select().from(s.workbookMember).where(and(eq(s.workbookMember.workbookId, id), or(eq(s.workbookMember.userId, u.id), eq(s.workbookMember.email, u.email.toLowerCase()))))
  return { wb, role: (m?.role as 'editor' | 'viewer' | undefined) ?? null }
}

syncRoutes.get('/', async (c) => {
  const u = c.get('user')!
  const d = db(c.env)
  // Link invitations sent to this email before the person had an account.
  await d.update(s.workbookMember).set({ userId: u.id }).where(and(eq(s.workbookMember.email, u.email.toLowerCase()), sql`${s.workbookMember.userId} is null`))
  const own = await d.select({ id: s.syncedWorkbook.id, name: s.syncedWorkbook.name, version: s.syncedWorkbook.version, bytes: s.syncedWorkbook.bytes, updatedAt: s.syncedWorkbook.updatedAt, updatedBy: s.syncedWorkbook.updatedBy }).from(s.syncedWorkbook).where(eq(s.syncedWorkbook.ownerId, u.id)).orderBy(desc(s.syncedWorkbook.updatedAt))
  const memberships = await d.select().from(s.workbookMember).where(eq(s.workbookMember.userId, u.id))
  const shared = memberships.length
    ? await d.select({ id: s.syncedWorkbook.id, name: s.syncedWorkbook.name, version: s.syncedWorkbook.version, bytes: s.syncedWorkbook.bytes, updatedAt: s.syncedWorkbook.updatedAt, updatedBy: s.syncedWorkbook.updatedBy, owner: s.user.name }).from(s.syncedWorkbook).innerJoin(s.user, eq(s.user.id, s.syncedWorkbook.ownerId)).where(inArray(s.syncedWorkbook.id, memberships.map((m) => m.workbookId)))
    : []
  const used = own.reduce((t, w) => t + w.bytes, 0)
  return c.json({
    owned: own.map((w) => ({ ...w, role: 'owner' })),
    shared: shared.map((w) => ({ ...w, role: memberships.find((m) => m.workbookId === w.id)?.role ?? 'viewer' })),
    usage: { bytes: used, workbooks: own.length, limits: SYNC_LIMITS },
  })
})

syncRoutes.get('/:id', async (c) => {
  const { wb, role } = await access(c, c.req.param('id'))
  if (!wb || !role) return c.json({ error: 'Not found' }, 404)
  const members = await db(c.env).select({ email: s.workbookMember.email, role: s.workbookMember.role, joined: sql<boolean>`${s.workbookMember.userId} is not null` }).from(s.workbookMember).where(eq(s.workbookMember.workbookId, wb.id))
  return c.json({ id: wb.id, name: wb.name, version: wb.version, updatedAt: wb.updatedAt, updatedBy: wb.updatedBy, role, data: JSON.parse(wb.data), members })
})

/** Cheap check used for polling: only the version number. */
syncRoutes.get('/:id/version', async (c) => {
  const { wb, role } = await access(c, c.req.param('id'))
  if (!wb || !role) return c.json({ error: 'Not found' }, 404)
  return c.json({ version: wb.version, updatedAt: wb.updatedAt, updatedBy: wb.updatedBy })
})

const Put = z.object({ name: z.string().trim().min(1).max(120), data: z.record(z.string(), z.unknown()), baseVersion: z.number().int().min(0) })

syncRoutes.put('/:id', async (c) => {
  const id = c.req.param('id')
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) return c.json({ error: 'Bad id' }, 400)
  const raw = await c.req.text()
  if (raw.length > SYNC_LIMITS.maxWorkbookBytes + 2000) return c.json({ error: `This workbook is too large to sync (limit ${Math.round(SYNC_LIMITS.maxWorkbookBytes / 1000)} KB without photos). Use a backup file instead.` }, 413)
  let body: unknown
  try { body = JSON.parse(raw) } catch { return c.json({ error: 'Bad JSON' }, 400) }
  const p = Put.safeParse(body)
  if (!p.success) return c.json({ error: 'Bad request' }, 400)
  const u = c.get('user')!
  const d = db(c.env)
  const data = JSON.stringify(p.data.data)
  const bytes = new TextEncoder().encode(data).length
  if (bytes > SYNC_LIMITS.maxWorkbookBytes) return c.json({ error: `This workbook is too large to sync (limit ${Math.round(SYNC_LIMITS.maxWorkbookBytes / 1000)} KB without photos).` }, 413)
  const { wb, role } = await access(c, id)
  if (!wb) {
    const [{ count, total }] = await d.select({ count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${s.syncedWorkbook.bytes}), 0)` }).from(s.syncedWorkbook).where(eq(s.syncedWorkbook.ownerId, u.id))
    if (Number(count) >= SYNC_LIMITS.maxWorkbooksPerUser) return c.json({ error: `You can sync up to ${SYNC_LIMITS.maxWorkbooksPerUser} workbooks.` }, 403)
    if (Number(total) + bytes > SYNC_LIMITS.maxBytesPerUser) return c.json({ error: 'Your free sync space is full. Turn sync off for a workbook you no longer share.' }, 403)
    await d.insert(s.syncedWorkbook).values({ id, ownerId: u.id, name: p.data.name, data, bytes, version: 1, updatedBy: u.name })
    return c.json({ ok: true, version: 1 })
  }
  if (!role || role === 'viewer') return c.json({ error: 'You can view this workbook but not change it.' }, 403)
  if (p.data.baseVersion !== wb.version) return c.json({ error: 'conflict', version: wb.version, data: JSON.parse(wb.data), updatedBy: wb.updatedBy, updatedAt: wb.updatedAt }, 409)
  // Optimistic concurrency: only update if nobody else wrote in the meantime.
  const r = await d.update(s.syncedWorkbook).set({ name: p.data.name, data, bytes, version: wb.version + 1, updatedAt: new Date(), updatedBy: u.name }).where(and(eq(s.syncedWorkbook.id, id), eq(s.syncedWorkbook.version, wb.version))).returning({ version: s.syncedWorkbook.version })
  if (!r.length) {
    const [fresh] = await d.select().from(s.syncedWorkbook).where(eq(s.syncedWorkbook.id, id))
    return c.json({ error: 'conflict', version: fresh.version, data: JSON.parse(fresh.data), updatedBy: fresh.updatedBy, updatedAt: fresh.updatedAt }, 409)
  }
  return c.json({ ok: true, version: r[0].version })
})

syncRoutes.delete('/:id', async (c) => {
  const { wb, role } = await access(c, c.req.param('id'))
  if (!wb || !role) return c.json({ error: 'Not found' }, 404)
  const d = db(c.env)
  if (role === 'owner') await d.delete(s.syncedWorkbook).where(eq(s.syncedWorkbook.id, wb.id))
  else await d.delete(s.workbookMember).where(and(eq(s.workbookMember.workbookId, wb.id), eq(s.workbookMember.userId, c.get('user')!.id)))
  return c.json({ ok: true })
})

syncRoutes.post('/:id/members', async (c) => {
  const flags = await flagsFor(c, c.get('user')!.role === 'admin' ? 'admin' : 'user')
  if (!flags.collaboration.allowed) return c.json({ error: flags.collaboration.message ?? 'Sharing is switched off right now.' }, 403)
  const p = z.object({ email: z.string().trim().toLowerCase().email().max(200), role: z.enum(['editor', 'viewer']) }).safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Enter a valid email address.' }, 400)
  const { wb, role } = await access(c, c.req.param('id'))
  if (!wb || role !== 'owner') return c.json({ error: 'Only the owner can share this workbook.' }, 403)
  if (p.data.email === c.get('user')!.email.toLowerCase()) return c.json({ error: 'That is you.' }, 400)
  const d = db(c.env)
  const [{ n }] = await d.select({ n: sql<number>`count(*)` }).from(s.workbookMember).where(eq(s.workbookMember.workbookId, wb.id))
  if (Number(n) >= SYNC_LIMITS.maxMembers) return c.json({ error: `A workbook can be shared with up to ${SYNC_LIMITS.maxMembers} people.` }, 403)
  const [existing] = await d.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, p.data.email))
  await d.insert(s.workbookMember).values({ workbookId: wb.id, email: p.data.email, role: p.data.role, userId: existing?.id ?? null })
    .onConflictDoUpdate({ target: [s.workbookMember.workbookId, s.workbookMember.email], set: { role: p.data.role } })
  return c.json({ ok: true, hasAccount: !!existing })
})

syncRoutes.delete('/:id/members/:email', async (c) => {
  const { wb, role } = await access(c, c.req.param('id'))
  if (!wb || role !== 'owner') return c.json({ error: 'Only the owner can change sharing.' }, 403)
  await db(c.env).delete(s.workbookMember).where(and(eq(s.workbookMember.workbookId, wb.id), eq(s.workbookMember.email, decodeURIComponent(c.req.param('email')).toLowerCase())))
  return c.json({ ok: true })
})
