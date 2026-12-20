// Three-way merge for synced workbooks. Two people (or two devices) edit their own copy; when
// they meet, every change made on either side since the last shared copy (the "base") is kept.
// Only when both sides changed the same cell differently does the more recent row edit win,
// and those cells are counted so the app can say so.
import type { CellValue, Column, Row, Sheet } from '@/types'

export interface SyncData {
  name: string
  emoji?: string
  description?: string
  sheets: Sheet[]
}

export interface MergeResult { data: SyncData; conflicts: number }

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

function pick<T>(base: T, local: T, remote: T, preferLocal: boolean): { value: T; conflict: boolean } {
  if (same(local, remote)) return { value: local, conflict: false }
  if (same(local, base)) return { value: remote, conflict: false }
  if (same(remote, base)) return { value: local, conflict: false }
  return { value: preferLocal ? local : remote, conflict: true }
}

/** Merge items that carry an id (rows, columns, sheets), keeping the remote order and then local additions. */
function mergeById<T extends { id: string }>(
  base: T[], local: T[], remote: T[],
  mergeItem: (b: T | undefined, l: T, r: T) => { value: T; conflicts: number },
  changed: (b: T, x: T) => boolean,
): { items: T[]; conflicts: number } {
  const B = new Map(base.map((x) => [x.id, x]))
  const L = new Map(local.map((x) => [x.id, x]))
  const R = new Map(remote.map((x) => [x.id, x]))
  let conflicts = 0
  const out: T[] = []
  const take = (id: string) => {
    const b = B.get(id), l = L.get(id), r = R.get(id)
    if (l && r) { const m = mergeItem(b, l, r); conflicts += m.conflicts; out.push(m.value); return }
    if (l && !r) {
      // Missing remotely: new here, or deleted there. Keep it if it is new or was edited here.
      if (!b || changed(b, l)) out.push(l)
      return
    }
    if (r && !l) {
      if (!b || changed(b, r)) out.push(r)
    }
  }
  const seen = new Set<string>()
  for (const r of remote) { seen.add(r.id); take(r.id) }
  for (const l of local) if (!seen.has(l.id)) { seen.add(l.id); take(l.id) }
  return { items: out, conflicts }
}

function mergeRow(b: Row | undefined, l: Row, r: Row): { value: Row; conflicts: number } {
  const preferLocal = l.updatedAt >= r.updatedAt
  const keys = new Set([...Object.keys(l.cells), ...Object.keys(r.cells)])
  const cells: Record<string, CellValue> = {}
  let conflicts = 0
  for (const k of keys) {
    const m = pick(b?.cells[k] ?? null, l.cells[k] ?? null, r.cells[k] ?? null, preferLocal)
    if (m.conflict) conflicts++
    if (m.value !== null && m.value !== undefined) cells[k] = m.value
  }
  const unverified = pick(b?.unverified, l.unverified, r.unverified, preferLocal).value
  return { value: { ...(preferLocal ? l : r), cells, unverified, updatedAt: Math.max(l.updatedAt, r.updatedAt) }, conflicts }
}

function mergeColumn(b: Column | undefined, l: Column, r: Column) {
  const m = pick<Column | undefined>(b, l, r, false)
  return { value: m.value ?? r, conflicts: 0 }
}

function mergeSheet(b: Sheet | undefined, l: Sheet, r: Sheet): { value: Sheet; conflicts: number } {
  const cols = mergeById(b?.columns ?? [], l.columns, r.columns, mergeColumn, (x, y) => !same(x, y))
  const rows = mergeById(b?.rows ?? [], l.rows, r.rows, mergeRow, (x, y) => x.updatedAt !== y.updatedAt || !same(x.cells, y.cells))
  const meta = (k: 'name' | 'showTotals' | 'frozenColumns') => pick(b?.[k], l[k], r[k], false).value
  return {
    value: { ...r, name: meta('name') as string, showTotals: meta('showTotals') as boolean | undefined, frozenColumns: meta('frozenColumns') as number | undefined, columns: cols.items, rows: rows.items },
    conflicts: rows.conflicts,
  }
}

export function mergeWorkbookData(base: SyncData | null, local: SyncData, remote: SyncData): MergeResult {
  const b = base ?? { name: local.name, sheets: [] }
  const sheets = mergeById(b.sheets, local.sheets, remote.sheets, mergeSheet, (x, y) => !same(x, y))
  const field = <K extends 'name' | 'emoji' | 'description'>(k: K) => pick(b[k], local[k], remote[k], false).value
  return {
    data: { name: field('name') as string, emoji: field('emoji'), description: field('description'), sheets: sheets.items.length ? sheets.items : remote.sheets },
    conflicts: sheets.conflicts,
  }
}
