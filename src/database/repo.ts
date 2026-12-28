import { db } from './db'
import type { ActivityEntry, Attachment, Column, RecipeStep, Row, Sheet, Version, Workbook } from '@/types'
import { uid } from '@/utils/id'
import { ensureProjectSlot } from '@/services/account'
import { track } from '@/services/telemetry'

/** Today's date here (not in UTC), as 2026-12-28. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const newColumn = (name: string, type: Column['type'] = 'text', extra: Partial<Column> = {}): Column => ({ id: uid('c'), name, type, ...extra })
export const newRow = (cells: Row['cells'] = {}, source: Row['source'] = 'manual'): Row => ({ id: uid('r'), cells, createdAt: Date.now(), updatedAt: Date.now(), source })
export const newSheet = (name = 'Sheet 1', columns: Column[] = [], rows: Row[] = []): Sheet => ({ id: uid('s'), name, columns, rows, showTotals: true })

export async function createWorkbook(name: string, sheets: Sheet[] = [newSheet('Sheet 1', [newColumn('Item'), newColumn('Quantity', 'number'), newColumn('Notes')])], extra: Partial<Workbook> = {}) {
  await ensureProjectSlot()
  const wb: Workbook = { id: uid('w'), name, sheets, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null, ...extra }
  await db.workbooks.put(wb)
  await snapshot(wb, 'Created')
  await logActivity('Created workbook', name, wb.id)
  track('workbook_created')
  return wb
}

/** Tells other tabs of SheetEase that a workbook was saved, so a stale copy open there is not saved over it. */
export const workbookChannel: BroadcastChannel | null = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sheetease.workbooks') : null

export async function saveWorkbook(wb: Workbook) {
  const updatedAt = Date.now()
  const key = await db.workbooks.put({ ...wb, updatedAt })
  workbookChannel?.postMessage({ id: wb.id, updatedAt })
  return key
}

export async function duplicateWorkbook(wb: Workbook) {
  await ensureProjectSlot()
  // The copy is its own workbook: not pinned, and not joined to the original's cloud sync.
  const { sync: _sync, ...rest } = wb
  const copy: Workbook = structuredClone({ ...rest, id: uid('w'), name: `${wb.name} (copy)`, createdAt: Date.now(), updatedAt: Date.now(), pinned: false, deletedAt: null })
  await db.transaction('rw', db.workbooks, db.attachments, async () => {
    // Copy photos so the duplicate stays independent, and point its cells at the new copies.
    const map = new Map<string, string>()
    for (const a of await db.attachments.where('workbookId').equals(wb.id).toArray()) {
      const id = uid('a')
      map.set(a.id, id)
      await db.attachments.put({ ...a, id, workbookId: copy.id })
    }
    for (const s of copy.sheets) {
      for (const r of s.rows) for (const [k, v] of Object.entries(r.cells)) {
        const ids = attachmentIds(v)
        if (ids.length) r.cells[k] = attachmentValue(ids.map((x) => map.get(x) ?? x))
      }
      if (s.page?.logoId) s.page.logoId = map.get(s.page.logoId) ?? s.page.logoId
    }
    if (copy.sourceFileId) copy.sourceFileId = map.get(copy.sourceFileId) ?? copy.sourceFileId
    await db.workbooks.put(copy)
  })
  return copy
}

export async function moveToTrash(id: string) {
  const wb = await db.workbooks.get(id)
  if (!wb) return
  await snapshot(wb, 'Before moving to Recently Deleted')
  await db.workbooks.update(id, { deletedAt: Date.now() })
  await logActivity('Moved to Recently Deleted', wb.name, id)
}
export async function restoreFromTrash(id: string) {
  await ensureProjectSlot()
  return db.workbooks.update(id, { deletedAt: null })
}

export async function purgeWorkbook(id: string) {
  await db.transaction('rw', [db.workbooks, db.attachments, db.versions, db.drafts], async () => {
    await db.workbooks.delete(id)
    await db.attachments.where('workbookId').equals(id).delete()
    await db.versions.where('workbookId').equals(id).delete()
    await db.drafts.where('id').startsWith(`${id}:`).delete()
  })
}

const MAX_VERSIONS = 60
export async function snapshot(wb: Workbook, label: string) {
  const v: Version = { id: uid('v'), workbookId: wb.id, createdAt: Date.now(), label, data: JSON.stringify(wb), rowCount: wb.sheets.reduce((n, s) => n + s.rows.length, 0) }
  await db.versions.put(v)
  const all = await db.versions.where('workbookId').equals(wb.id).sortBy('createdAt')
  if (all.length > MAX_VERSIONS) await db.versions.bulkDelete(all.slice(0, all.length - MAX_VERSIONS).map((x) => x.id))
  return v
}

export async function restoreVersion(v: Version) {
  const current = await db.workbooks.get(v.workbookId)
  if (current) await snapshot(current, 'Before restoring an earlier version')
  const wb = JSON.parse(v.data) as Workbook
  // Contents go back in time; how the workbook is kept now (pin, favourite, sync) does not.
  const { pinned, favourite, sync } = current ?? wb
  await db.workbooks.put({ ...wb, pinned, favourite, sync, updatedAt: Date.now(), deletedAt: null })
  await logActivity('Restored version', `${wb.name} · ${new Date(v.createdAt).toLocaleString()}`, wb.id)
  return wb
}

export async function logActivity(action: string, detail?: string, workbookId?: string, step?: RecipeStep) {
  const e: ActivityEntry = { id: uid('e'), at: Date.now(), action, detail, workbookId, step }
  await db.activity.put(e)
  const count = await db.activity.count()
  if (count > 500) {
    const old = await db.activity.orderBy('at').limit(count - 500).primaryKeys()
    await db.activity.bulkDelete(old)
  }
}

export async function addAttachment(a: Omit<Attachment, 'id' | 'createdAt'>) {
  const att: Attachment = { ...a, id: uid('a'), createdAt: Date.now() }
  await db.attachments.put(att)
  return att
}

export const attachmentIds = (v: unknown): string[] => (typeof v === 'string' && v.startsWith('att:') ? v.split('|').map((x) => x.replace(/^att:/, '')).filter(Boolean) : [])
export const attachmentValue = (ids: string[]) => (ids.length ? ids.map((i) => 'att:' + i).join('|') : null)

export async function rememberValues(columns: Column[], cells: Row['cells']) {
  const now = Date.now()
  for (const c of columns) {
    if (!c.remember) continue
    const v = cells[c.id]
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') continue
    const value = String(v)
    if (value.startsWith('att:') || value.length > 80) continue
    const id = `${c.name.toLowerCase()}::${value}`
    const prev = await db.memory.get(id)
    await db.memory.put({ id, field: c.name.toLowerCase(), value, count: (prev?.count ?? 0) + 1, lastUsed: now })
  }
}

export async function suggestionsFor(field: string, limit = 6) {
  const rows = await db.memory.where('field').equals(field.toLowerCase()).toArray()
  return rows.sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed).slice(0, limit).map((r) => r.value)
}

export const getAttachment = (id: string) => db.attachments.get(id)
