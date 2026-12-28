// Three-way merge for synced workbooks. Two people (or two devices) edit their own copy; when
// they meet, every change made on either side since the last shared copy (the "base") is kept.
// Only when both sides changed the same cell differently does the more recent row edit win,
// and those cells are counted so the app can say so.
import type { CellValue, Row, Sheet, Workbook } from '@/types'

export interface SyncData {
  name: string
  emoji?: string
  description?: string
  sheets: Sheet[]
}

export interface MergeResult { data: SyncData; conflicts: number }

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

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
  // Follow the side whose order changed (a sort, an insert in the middle), and slot the other
  // side's own items in after the item they follow there.
  const moved = (x: T[]) => { const now = x.filter((i) => B.has(i.id)).map((i) => i.id); const has = new Set(now); return base.filter((i) => has.has(i.id)).some((i, n) => i.id !== now[n]) }
  const [first, second, known] = moved(local) && !moved(remote) ? [local, remote, L] : [remote, local, R]
  const after = new Map<string, string[]>()
  let prev = ''
  for (const x of second) {
    if (known.has(x.id)) prev = x.id
    else after.set(prev, [...(after.get(prev) ?? []), x.id])
  }
  const extras = (id: string) => { for (const x of after.get(id) ?? []) take(x) }
  const lastId = first.length ? first[first.length - 1].id : ''
  // New items at the very end stay at the end, after the other side's.
  const tail = second.length && !known.has(second[second.length - 1].id) ? prev : null
  if (tail !== '') extras('')
  for (const x of first) { take(x.id); if (x.id !== tail) extras(x.id); if (x.id === lastId && tail !== null) extras(tail) }
  if (!first.length && tail === '') extras('')
  return { items: out, conflicts }
}

function mergeRow(b: Row | undefined, l: Row, r: Row): { value: Row; conflicts: number } {
  if (b === l) return { value: r, conflicts: 0 }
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

/** Merge plain settings key by key, so a rename here and a width change there both survive. */
function mergeKeys<T extends object>(b: T | undefined, l: T, r: T, preferLocal: boolean, skip: string[] = []): T {
  const out = { ...r } as Record<string, unknown>
  const [B, L, R] = [b ?? {}, l, r] as Record<string, unknown>[]
  for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
    if (skip.includes(k)) continue
    const v = pick(B[k], L[k], R[k], preferLocal).value
    if (v === undefined) delete out[k]
    else out[k] = v
  }
  return out as T
}

/** Sheet settings stored per cell or per record: merged entry by entry. */
const MAPS = ['styles', 'notes', 'links', 'rowHeights'] as const

function mergeSheet(b: Sheet | undefined, l: Sheet, r: Sheet, preferLocal: boolean): { value: Sheet; conflicts: number } {
  if (b === l) return { value: r, conflicts: 0 }
  const cols = mergeById(b?.columns ?? [], l.columns, r.columns, (x, y, z) => ({ value: mergeKeys(x, y, z, preferLocal), conflicts: 0 }), (x, y) => !same(x, y))
  const rows = mergeById(b?.rows ?? [], l.rows, r.rows, mergeRow, (x, y) => x.updatedAt !== y.updatedAt || !same(x.cells, y.cells))
  const value: Sheet = { ...mergeKeys(b, l, r, preferLocal, ['columns', 'rows', ...MAPS]), columns: cols.items, rows: rows.items }
  for (const k of MAPS) {
    if (!l[k] && !r[k]) continue
    Object.assign(value, { [k]: mergeKeys<object>(b?.[k], l[k] ?? {}, r[k] ?? {}, preferLocal) })
  }
  return { value, conflicts: rows.conflicts }
}

export function mergeWorkbookData(base: SyncData | null, local: SyncData, remote: SyncData, preferLocal = false): MergeResult {
  const b = base ?? { name: local.name, sheets: [] }
  const sheets = mergeById(b.sheets, local.sheets, remote.sheets, (x, y, z) => mergeSheet(x, y, z, preferLocal), (x, y) => !same(x, y))
  const field = <K extends 'name' | 'emoji' | 'description'>(k: K) => pick(b[k], local[k], remote[k], preferLocal).value
  return {
    data: { name: field('name') as string, emoji: field('emoji'), description: field('description'), sheets: sheets.items.length ? sheets.items : remote.sheets },
    conflicts: sheets.conflicts,
  }
}

/**
 * Bring together the workbook open in the editor (`local`) and the one in storage (`stored`), both
 * grown from `base`. How the workbook is filed (pin, favourite, sync, trash) always comes from storage.
 */
export function mergeOpenWorkbook(base: Workbook, local: Workbook, stored: Workbook): Workbook {
  const sheets = stored.updatedAt === base.updatedAt ? local.sheets : local.sheets === base.sheets ? stored.sheets : mergeWorkbookData(base, local, stored, true).data.sheets
  const { pinned, favourite, sync, deletedAt } = stored
  return { ...mergeKeys<Workbook>(base, local, stored, true, ['sheets', 'updatedAt', 'pinned', 'favourite', 'sync', 'deletedAt']), sheets, pinned, favourite, sync, deletedAt, updatedAt: Math.max(local.updatedAt, stored.updatedAt) }
}
