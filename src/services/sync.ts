// Optional cloud sync and sharing for single workbooks. Off by default for every workbook.
// What is uploaded: the workbook's sheets, columns and records as JSON. What is never uploaded:
// photos and attachments (their cells are blanked in the cloud copy), history, drafts, settings.
// The local IndexedDB copy stays the source of truth on each device; sync merges changes both ways.
import { create } from 'zustand'
import { db, getSetting, setSetting } from '@/database/db'
import { mergeOpenWorkbook, mergeWorkbookData, type SyncData } from '@/engines/merge'
import type { Workbook } from '@/types'
import { useEditor } from '@/store/editor'
import { api, ApiError } from './api'
import { featureState, useAccount } from './account'
import { track } from './telemetry'

export interface CloudItem { id: string; name: string; version: number; bytes: number; updatedAt: string; updatedBy: string; role: 'owner' | 'editor' | 'viewer'; owner?: string }
export interface CloudList { owned: CloudItem[]; shared: CloudItem[]; usage: { bytes: number; workbooks: number; limits: { maxWorkbookBytes: number; maxWorkbooksPerUser: number; maxBytesPerUser: number; maxMembers: number } } }
export interface Member { email: string; role: 'editor' | 'viewer'; joined: boolean }
interface Remote { id: string; name: string; version: number; role: 'owner' | 'editor' | 'viewer'; data: SyncData; members: Member[]; updatedBy: string }

export const useSyncStatus = create<{ busy: Record<string, boolean>; last: Record<string, string> }>(() => ({ busy: {}, last: {} }))

const baseKey = (id: string) => `syncbase:${id}`

/** The part of a workbook that travels. Photo references are blanked: photos stay on this device. */
export function toSyncData(wb: Pick<Workbook, 'name' | 'emoji' | 'description' | 'sheets'>): SyncData {
  return {
    name: wb.name,
    emoji: wb.emoji,
    description: wb.description,
    sheets: wb.sheets.map((s) => ({
      ...s,
      rows: s.rows.map((r) => {
        const cells: typeof r.cells = {}
        for (const [k, v] of Object.entries(r.cells)) if (!(typeof v === 'string' && v.startsWith('att:'))) cells[k] = v
        return { id: r.id, cells, createdAt: r.createdAt, updatedAt: r.updatedAt, source: r.source, unverified: r.unverified }
      }),
    })),
  }
}

/** Put cloud data into the local workbook without losing local photo references. */
function applyToLocal(local: Workbook, data: SyncData): Workbook {
  const photos = new Map<string, Record<string, string>>()
  for (const s of local.sheets) for (const r of s.rows) {
    const p: Record<string, string> = {}
    for (const [k, v] of Object.entries(r.cells)) if (typeof v === 'string' && v.startsWith('att:')) p[k] = v
    if (Object.keys(p).length) photos.set(r.id, p)
  }
  const sheets = data.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => (photos.has(r.id) ? { ...r, cells: { ...photos.get(r.id), ...r.cells } } : r)) }))
  return { ...local, name: data.name, emoji: data.emoji ?? local.emoji, description: data.description ?? local.description, sheets }
}

const json = (x: unknown) => JSON.stringify(x)

export function syncAvailable(): { ok: boolean; reason: string | null } {
  if (!useAccount.getState().user) return { ok: false, reason: 'Create a free account to sync and share workbooks. Your projects stay on this device.' }
  const f = featureState('sync')
  return f.allowed ? { ok: true, reason: null } : { ok: false, reason: f.reason }
}

async function put(id: string, data: SyncData, baseVersion: number) {
  return api<{ ok: true; version: number }>(`/sync/${id}`, { method: 'PUT', json: { name: data.name, data, baseVersion } })
}

/**
 * Store the result of a round. `from` is the local copy the round started with: anything saved on
 * this device since then (while the network was busy) is merged in, not overwritten, and goes up next time.
 */
async function saveLocal(from: Workbook, wb: Workbook, sync: Workbook['sync'], base: SyncData) {
  await db.transaction('rw', db.workbooks, async () => {
    const cur = await db.workbooks.get(wb.id)
    const next = cur && cur.updatedAt !== from.updatedAt ? mergeOpenWorkbook(from, cur, { ...wb, updatedAt: from.updatedAt + 1 }) : wb
    const { pinned, favourite, deletedAt } = cur ?? wb
    // A new updatedAt tells the open editor (and other tabs) that the contents changed.
    const changed = !cur || json(toSyncData(cur)) !== json(toSyncData(next))
    await db.workbooks.put({ ...next, pinned, favourite, deletedAt, sync, updatedAt: changed ? Math.max(Date.now(), (cur?.updatedAt ?? 0) + 1) : cur!.updatedAt })
  })
  await setSetting(baseKey(wb.id), base)
}

export async function enableSync(wb: Workbook) {
  const a = syncAvailable()
  if (!a.ok) throw new Error(a.reason ?? 'Sync is not available.')
  await useEditor.getState().flush()
  wb = (await db.workbooks.get(wb.id)) ?? wb
  const data = toSyncData(wb)
  const r = await put(wb.id, data, 0)
  await saveLocal(wb, wb, { version: r.version, syncedAt: Date.now(), role: 'owner', lastError: null }, data)
  track('sync')
}

/** Stop syncing on this device. The owner can also delete the cloud copy (shared people lose access). */
export async function disableSync(wb: Workbook, deleteCloudCopy: boolean) {
  if (deleteCloudCopy) await api(`/sync/${wb.id}`, { method: 'DELETE' }).catch((e) => { if (!(e instanceof ApiError && e.status === 404)) throw e })
  await db.workbooks.update(wb.id, { sync: undefined })
  await db.settings.delete(baseKey(wb.id))
}

/**
 * One round: pull remote changes, merge, push local changes. Returns a short status line.
 * Viewers only pull; any local edit they make is replaced by the shared copy.
 */
const inflight = new Map<string, Promise<string>>()
export async function syncNow(id: string): Promise<string> {
  // If a background round is running, wait for it, then run a fresh one so the person sees current data.
  const running = inflight.get(id)
  if (running) await running.catch(() => '')
  const p = runRound(id)
  inflight.set(id, p)
  try { return await p } finally { if (inflight.get(id) === p) inflight.delete(id) }
}

async function runRound(id: string): Promise<string> {
  const st = useSyncStatus.getState()
  useSyncStatus.setState({ busy: { ...st.busy, [id]: true } })
  let msg = ''
  try {
    msg = await round(id)
  } catch (e) {
    msg = (e as Error).message
    const wb = await db.workbooks.get(id)
    if (e instanceof ApiError && e.status === 404 && wb?.sync) {
      // Removed in the cloud (owner turned sharing off): keep the local copy as a normal workbook.
      await db.workbooks.update(id, { sync: undefined })
      await db.settings.delete(baseKey(id))
      msg = 'The shared copy was removed. Your copy stays on this device.'
    } else if (wb?.sync && e instanceof ApiError && e.status !== 0) {
      await db.workbooks.update(id, { sync: { ...wb.sync, lastError: msg } })
    }
  } finally {
    const s = useSyncStatus.getState()
    useSyncStatus.setState({ busy: { ...s.busy, [id]: false }, last: { ...s.last, [id]: msg } })
  }
  return msg
}

async function round(id: string): Promise<string> {
  await useEditor.getState().flush()
  const wb = await db.workbooks.get(id)
  if (!wb?.sync) return 'Sync is off for this workbook.'
  const base = await getSetting<SyncData | null>(baseKey(id), null)
  const local = toSyncData(wb)
  const localChanged = !base || json(local) !== json(base)
  const { version } = await api<{ version: number }>(`/sync/${id}/version`)
  const remoteChanged = version !== wb.sync.version

  if (!remoteChanged && !localChanged) {
    await db.workbooks.update(id, { sync: { ...wb.sync, syncedAt: Date.now(), lastError: null } })
    return 'Up to date'
  }
  if (!remoteChanged && localChanged) {
    if (wb.sync.role === 'viewer') return 'View only: your changes are not shared.'
    try {
      const r = await put(id, local, wb.sync.version)
      await saveLocal(wb, wb, { ...wb.sync, version: r.version, syncedAt: Date.now(), lastError: null }, local)
      return 'Your changes were uploaded'
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e
      // Someone saved in between: fall through to a merge with their copy.
    }
  }
  const remote = await api<Remote>(`/sync/${id}`)
  const fresh = (await db.workbooks.get(id))!
  const freshLocal = toSyncData(fresh)
  if (remote.role === 'viewer') {
    const next = applyToLocal(fresh, remote.data)
    await saveLocal(fresh, next, { ...fresh.sync!, version: remote.version, role: 'viewer', syncedAt: Date.now(), lastError: null }, remote.data)
    return `Updated from ${remote.updatedBy}`
  }
  const merged = mergeWorkbookData(base, freshLocal, remote.data)
  const next = applyToLocal(fresh, merged.data)
  let v = remote.version
  if (json(merged.data) !== json(remote.data)) {
    const r = await put(id, merged.data, remote.version)
    v = r.version
  }
  await saveLocal(fresh, next, { ...fresh.sync!, version: v, role: remote.role, syncedAt: Date.now(), lastError: null }, merged.data)
  return merged.conflicts
    ? `Merged with ${remote.updatedBy}'s changes. ${merged.conflicts} cell${merged.conflicts > 1 ? 's were' : ' was'} changed on both sides; the newer edit was kept.`
    : `Merged with ${remote.updatedBy}'s changes`
}

export const listCloud = () => api<CloudList>('/sync')
export const getRemote = (id: string) => api<Remote>(`/sync/${id}`)
export const addMember = (id: string, email: string, role: 'editor' | 'viewer') => api<{ ok: true; hasAccount: boolean }>(`/sync/${id}/members`, { method: 'POST', json: { email, role } })
export const removeMember = (id: string, email: string) => api(`/sync/${id}/members/${encodeURIComponent(email)}`, { method: 'DELETE' })

/** Bring a workbook someone shared with you onto this device. Shared workbooks don't count toward any limit. */
export async function openShared(item: CloudItem): Promise<string> {
  const remote = await getRemote(item.id)
  const existing = await db.workbooks.get(item.id)
  const now = Date.now()
  const wb: Workbook = existing
    ? applyToLocal(existing, remote.data)
    : { id: item.id, name: remote.data.name, emoji: remote.data.emoji, description: remote.data.description, sheets: remote.data.sheets, createdAt: now, updatedAt: now }
  if (existing?.deletedAt) await db.workbooks.update(item.id, { deletedAt: null })
  await saveLocal(existing ?? wb, { ...wb, deletedAt: null }, { version: remote.version, syncedAt: now, role: remote.role, owner: item.owner, lastError: null }, remote.data)
  return item.id
}

let timer: ReturnType<typeof setInterval> | null = null
/** Every 30 seconds while the app is open and visible, sync the workbooks that have sync on. */
export function startSyncLoop() {
  if (timer) return
  const tick = async () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine || !syncAvailable().ok) return
    const list = await db.workbooks.filter((w) => !!w.sync && !w.deletedAt).toArray()
    for (const w of list) if (!inflight.has(w.id)) await syncNow(w.id)
  }
  timer = setInterval(() => void tick(), 30_000)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void tick() })
  setTimeout(() => void tick(), 3000)
}
