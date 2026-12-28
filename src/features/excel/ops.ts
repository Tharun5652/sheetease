// Spreadsheet commands used by the ribbon, the right-click menu and keyboard shortcuts.
// Each one is a single undoable change through the editor store.
import type { CellStyle, CellValue, ChartSpec, Column, Row, Sheet, Workbook } from '@/types'
import { useEditor } from '@/store/editor'
import { newColumn, newRow, newSheet } from '@/database/repo'
import { computeSheet, formatValue, isFormula, type FValue } from '@/engines/formula'
import {
  applyBorders, applyStyle, clearFormats, deleteCellsShiftUp, deleteColumnsKeepingRefs, deleteRowsKeepingRefs, fillSeries, insertCellsShiftDown,
  insertColumns, insertRows, merge, shiftFormula, styleKey, textWidth, transposeClip, unmerge, type Area, type Clip, type ClipCell, type PasteMode,
} from '@/engines/sheetformat'
import { colWidth, type CellPos, type Sel } from './Grid'
import { notify } from '@/components/shared/notify'
import { uid } from '@/utils/id'
import type { BorderSide } from '@/types'

export interface Ctx { sheet: Sheet; rows: Row[]; sel: Sel | null; active: CellPos | null }

const store = () => useEditor.getState()

/** Protected sheets: true (with a message) when any of these cells is locked, so nothing should change. */
export function blocked(sheet: Sheet, rowIds: string[], colIds: string[] = sheet.columns.map((c) => c.id)): boolean {
  if (!sheet.protection?.on) return false
  if (rowIds.length && rowIds.every((r) => colIds.every((c) => sheet.styles?.[styleKey(r, c)]?.locked === false))) return false
  notify.info(rowIds.length * colIds.length > 1 ? 'These cells are protected' : 'This cell is protected', 'Unprotect the sheet in Review → Protect sheet to change it.')
  return true
}
const blockedArea = (ctx: Ctx, a: Area | null) => !!a && blocked(ctx.sheet, a.rowIds, a.colIds)
const blockedFormat = (ctx: Ctx, a: Area | null) => !ctx.sheet.protection?.allowFormat && blockedArea(ctx, a)
const allRows = (ctx: Ctx) => ctx.sheet.rows.map((r) => r.id)

export function areaOf(ctx: Ctx, wholeColumns = false): Area | null {
  if (!ctx.sel) return null
  const { sheet, rows, sel } = ctx
  const rowIds = (wholeColumns ? rows : rows.slice(sel.r1, sel.r2 + 1)).map((r) => r.id)
  const colIds = sheet.columns.slice(sel.c1, sel.c2 + 1).filter((c) => !c.hidden).map((c) => c.id)
  return { rowIds, colIds }
}
const selIsWholeColumns = (ctx: Ctx) => !!ctx.sel && ctx.sel.r1 === 0 && ctx.sel.r2 === ctx.rows.length - 1 && ctx.rows.length > 0

export function styleAtActive(ctx: Ctx): CellStyle {
  if (!ctx.active) return {}
  const row = ctx.rows[ctx.active.r], col = ctx.sheet.columns[ctx.active.c]
  return (row && col && ctx.sheet.styles?.[styleKey(row.id, col.id)]) || {}
}

export function format(ctx: Ctx, patch: CellStyle | ((p: CellStyle) => CellStyle), label = 'Format cells') {
  const a = areaOf(ctx)
  if (!a || blockedFormat(ctx, a)) return
  // Formatting a whole column also formats its heading.
  store().updateSheet((s) => applyStyle(s, a, patch, selIsWholeColumns(ctx)), label)
}

export function toggle(ctx: Ctx, key: 'bold' | 'italic' | 'underline' | 'strike' | 'wrap') {
  const on = !styleAtActive(ctx)[key]
  format(ctx, (p) => ({ ...p, [key]: on }), on ? `Turn on ${key}` : `Turn off ${key}`)
}

export function borders(ctx: Ctx, where: Parameters<typeof applyBorders>[2], side: BorderSide) {
  const a = areaOf(ctx)
  if (a && !blockedFormat(ctx, a)) store().updateSheet((s) => applyBorders(s, a, where, side), 'Borders')
}

export function clearFmt(ctx: Ctx) {
  const a = areaOf(ctx)
  if (a && !blockedFormat(ctx, a)) store().updateSheet((s) => clearFormats(s, a, selIsWholeColumns(ctx)), 'Clear formats')
}

export function clearContents(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || blockedArea(ctx, a)) return
  const cols = new Set(a.colIds.filter((id) => { const c = ctx.sheet.columns.find((x) => x.id === id); return c && c.type !== 'formula' }))
  const rows = new Set(a.rowIds)
  store().updateSheet((s) => ({ ...s, rows: s.rows.map((r) => (rows.has(r.id) ? { ...r, cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, cols.has(k) ? null : v])), updatedAt: Date.now() } : r)) }), 'Clear contents')
}

export function doMerge(ctx: Ctx, center: boolean) {
  const a = areaOf(ctx)
  if (a && !blockedArea(ctx, a)) store().updateSheet((s) => merge(s, a, center), center ? 'Merge and centre' : 'Merge cells')
}
export function doUnmerge(ctx: Ctx) {
  const a = areaOf(ctx)
  if (a && !blockedArea(ctx, a)) store().updateSheet((s) => unmerge(s, a), 'Unmerge cells')
}

/** Change the decimals shown, starting from the cell's current format. */
export function decimals(ctx: Ctx, delta: 1 | -1) {
  const cur = styleAtActive(ctx).numFmt ?? (ctx.active && ['currency'].includes(ctx.sheet.columns[ctx.active.c]?.type) ? '"₹"#,##0.00' : '#,##0')
  const m = /0(\.0*)?/.exec(cur.replace(/"[^"]*"/g, ''))
  const n = Math.max(0, Math.min(10, (m?.[1]?.length ? m[1].length - 1 : 0) + delta))
  const next = cur.replace(/0(\.0*)?(?=[^"]*(?:"[^"]*"[^"]*)*$)/, n ? `0.${'0'.repeat(n)}` : '0')
  format(ctx, { numFmt: next }, 'Decimal places')
}

/** A new record holding these cells. */
export const rowWith = (cells: Row['cells']) => newRow(cells)

// ---------------- rows, columns and cells ----------------

const sheetIndex = (ctx: Ctx, displayRow: number) => {
  const id = ctx.rows[displayRow]?.id
  const i = id ? ctx.sheet.rows.findIndex((r) => r.id === id) : -1
  return i < 0 ? ctx.sheet.rows.length : i
}

export function insertRowsAt(ctx: Ctx, where: 'above' | 'below') {
  if (!ctx.sel) return
  const count = ctx.sel.r2 - ctx.sel.r1 + 1
  const at = where === 'above' ? sheetIndex(ctx, ctx.sel.r1) : sheetIndex(ctx, ctx.sel.r2) + 1
  const fresh = Array.from({ length: count }, () => newRow())
  store().apply((wb) => insertRows(wb, ctx.sheet.id, at, fresh), `Insert ${count} row${count > 1 ? 's' : ''}`)
}

export function deleteSelectedRows(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || blocked(ctx.sheet, a.rowIds)) return 0
  store().apply((wb) => deleteRowsKeepingRefs(wb, ctx.sheet.id, a.rowIds), 'Delete rows')
  return a.rowIds.length
}

export function insertColumnsAt(ctx: Ctx, where: 'left' | 'right') {
  if (!ctx.sel) return
  const count = ctx.sel.c2 - ctx.sel.c1 + 1
  const at = where === 'left' ? ctx.sel.c1 : ctx.sel.c2 + 1
  const used = new Set(ctx.sheet.columns.map((c) => c.name.toLowerCase()))
  const cols: Column[] = []
  for (let i = 0, n = ctx.sheet.columns.length + 1; cols.length < count; n++) { const name = `Column ${n}`; if (!used.has(name.toLowerCase())) { cols.push(newColumn(name)); i++ } }
  store().apply((wb) => insertColumns(wb, ctx.sheet.id, at, cols), `Insert ${count} column${count > 1 ? 's' : ''}`)
}

export function deleteSelectedColumns(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || a.colIds.length >= ctx.sheet.columns.length || blocked(ctx.sheet, allRows(ctx), a.colIds)) return 0
  store().apply((wb) => deleteColumnsKeepingRefs(wb, ctx.sheet.id, a.colIds), 'Delete columns')
  return a.colIds.length
}

export function insertCells(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || !ctx.sel || blocked(ctx.sheet, allRows(ctx), a.colIds)) return
  store().updateSheet((s) => insertCellsShiftDown(s, sheetIndex(ctx, ctx.sel!.r1), a.colIds, a.rowIds.length, () => newRow()), 'Insert cells')
}
export function deleteCells(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || !ctx.sel || blocked(ctx.sheet, allRows(ctx), a.colIds)) return
  store().updateSheet((s) => deleteCellsShiftUp(s, sheetIndex(ctx, ctx.sel!.r1), a.colIds, a.rowIds.length), 'Delete cells')
}

export function hideRows(ctx: Ctx) {
  const a = areaOf(ctx)
  if (a) store().updateSheet((s) => ({ ...s, hiddenRows: [...new Set([...(s.hiddenRows ?? []), ...a.rowIds])] }), 'Hide rows')
}
export function unhideRows() { store().updateSheet((s) => ({ ...s, hiddenRows: [] }), 'Unhide rows') }
export function hideColumns(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || a.colIds.length >= ctx.sheet.columns.filter((c) => !c.hidden).length) return
  const ids = new Set(a.colIds)
  store().updateSheet((s) => ({ ...s, columns: s.columns.map((c) => (ids.has(c.id) ? { ...c, hidden: true } : c)) }), 'Hide columns')
}
export function unhideColumns() { store().updateSheet((s) => ({ ...s, columns: s.columns.map((c) => (c.hidden ? { ...c, hidden: false } : c)) }), 'Unhide columns') }

export function setWidth(colIds: string[], width: number) {
  const ids = new Set(colIds)
  store().updateSheet((s) => ({ ...s, columns: s.columns.map((c) => (ids.has(c.id) ? { ...c, width: Math.max(24, Math.min(1200, Math.round(width))) } : c)) }), 'Column width')
}
export function setHeight(rowIds: (string | null)[], height: number) {
  const h = Math.max(16, Math.min(600, Math.round(height)))
  store().updateSheet((s) => {
    const rowHeights = { ...(s.rowHeights ?? {}) }
    let headerHeight = s.headerHeight
    for (const id of rowIds) { if (id === null) headerHeight = h; else rowHeights[id] = h }
    return { ...s, rowHeights, headerHeight }
  }, 'Row height')
}

/** Fit column widths to their longest value (and heading). */
export function autoFitColumns(sheet: Sheet, colIds: string[], wb?: Workbook) {
  const { values } = computeSheet(sheet, wb)
  const ids = new Set(colIds)
  store().updateSheet((s) => ({
    ...s,
    columns: s.columns.map((c, ci) => {
      if (!ids.has(c.id)) return c
      if (c.type === 'photo') return { ...c, width: 150 }
      let w = textWidth(c.name, '600 12px system-ui') + 64
      values.forEach((row, ri) => {
        const st = s.styles?.[styleKey(s.rows[ri].id, c.id)]
        if (st?.wrap) return
        const font = `${st?.bold ? '700 ' : ''}${st?.size ? (st.size * 4) / 3 : 13.5}px ${st?.font ?? 'system-ui'}`
        w = Math.max(w, textWidth(formatValue(row[ci] as FValue, c), font) + 28)
      })
      return { ...c, width: Math.min(600, Math.ceil(w)) }
    }),
  }), 'Auto-fit columns')
}

/** Fit row heights to wrapped text and larger fonts. */
export function autoFitRows(sheet: Sheet, rowIds: string[], wb?: Workbook) {
  const { values } = computeSheet(sheet, wb)
  const want = new Set(rowIds)
  store().updateSheet((s) => {
    const rowHeights = { ...(s.rowHeights ?? {}) }
    s.rows.forEach((r, ri) => {
      if (!want.has(r.id)) return
      let h = 0
      s.columns.forEach((c, ci) => {
        if (c.hidden) return
        const st = s.styles?.[styleKey(r.id, c.id)]
        const px = st?.size ? (st.size * 4) / 3 : 13.5
        const line = px * 1.35
        const text = formatValue(values[ri][ci] as FValue, c)
        const lines = st?.wrap ? Math.max(1, Math.ceil(textWidth(text, `${px}px system-ui`) / Math.max(20, colWidth(c) - 22))) + (text.match(/\n/g)?.length ?? 0) : 1
        h = Math.max(h, lines * line + 14)
      })
      if (h <= 40) delete rowHeights[r.id]
      else rowHeights[r.id] = Math.ceil(h)
    })
    return { ...s, rowHeights }
  }, 'Auto-fit rows')
}

export function freezePanes(ctx: Ctx, mode: 'here' | 'row' | 'column' | 'none') {
  store().updateSheet((s) => {
    if (mode === 'none') return { ...s, frozenRows: 0, frozenColumns: 0 }
    if (mode === 'row') return { ...s, frozenRows: 1 }
    if (mode === 'column') return { ...s, frozenColumns: 1 }
    const r = ctx.active?.r ?? 0
    const c = ctx.active ? s.columns.slice(0, ctx.active.c).filter((x) => !x.hidden).length : 0
    return { ...s, frozenRows: r, frozenColumns: c }
  }, 'Freeze panes')
}

// ---------------- clipboard, fill, paste special ----------------

let clip: (Clip & { text: string; values: FValue[][]; sheetId: string; fromRow: number; fromCol: number }) | null = null
export const hasClip = () => !!clip

export function copy(ctx: Ctx, cut = false, wb?: Workbook): string | null {
  const a = areaOf(ctx)
  if (!a || !ctx.sel) return null
  if (cut && blockedArea(ctx, a)) return null
  const { values } = computeSheet(ctx.sheet, wb)
  const idx = new Map(ctx.sheet.rows.map((r, i) => [r.id, i]))
  const cells: ClipCell[][] = a.rowIds.map((rid) => {
    const row = ctx.sheet.rows[idx.get(rid)!]
    return a.colIds.map((cid) => ({ value: row.cells[cid] ?? null, style: ctx.sheet.styles?.[styleKey(rid, cid)] }))
  })
  const vals = a.rowIds.map((rid) => a.colIds.map((cid) => values[idx.get(rid)!][ctx.sheet.columns.findIndex((c) => c.id === cid)]))
  const text = vals.map((r) => r.map((v, j) => formatValue(v, ctx.sheet.columns.find((c) => c.id === a.colIds[j]))).join('\t')).join('\n')
  clip = { cells, origin: { r: ctx.sel.r1, c: ctx.sel.c1 }, cut: cut ? { sheetId: ctx.sheet.id, rowIds: a.rowIds, colIds: a.colIds } : undefined, text, values: vals, sheetId: ctx.sheet.id, fromRow: idx.get(a.rowIds[0])! + 2, fromCol: ctx.sheet.columns.findIndex((c) => c.id === a.colIds[0]) }
  void navigator.clipboard?.writeText(text).catch(() => undefined)
  return text
}

/** Paste our own copy. Returns false when the clipboard holds something else (pasted as text). */
export function pasteInternal(ctx: Ctx, mode: PasteMode = 'all', systemText?: string): boolean {
  if (!clip || !ctx.active) return false
  if (systemText !== undefined && systemText.replace(/\r/g, '').trim() !== clip.text.trim()) return false
  const c0 = clip
  const grid = mode === 'transpose' ? transposeClip(c0.cells) : c0.cells
  const vals = mode === 'transpose' ? c0.values[0]?.map((_, j) => c0.values.map((r) => r[j])) ?? [] : c0.values
  const start = ctx.active
  if (blocked(ctx.sheet, ctx.rows.slice(start.r, start.r + grid.length).map((r) => r.id), ctx.sheet.columns.slice(start.c, start.c + (grid[0]?.length ?? 1)).map((c) => c.id))) return true
  store().updateSheet((s) => {
    let rows = [...s.rows]
    const order = ctx.rows.map((r) => r.id)
    const targetIds: string[] = []
    for (let i = 0; i < grid.length; i++) {
      let id = order[start.r + i]
      if (!id) { const nr = newRow(); rows.push(nr); id = nr.id; order.push(id) }
      targetIds.push(id)
    }
    const styles = { ...(s.styles ?? {}) }
    // A cut moves: clear the source first (it may overlap the target).
    if (c0.cut && c0.cut.sheetId === s.id) {
      const rs = new Set(c0.cut.rowIds), cs = new Set(c0.cut.colIds)
      rows = rows.map((r) => (rs.has(r.id) ? { ...r, cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, cs.has(k) ? null : v])) } : r))
      for (const r of rs) for (const c of cs) delete styles[styleKey(r, c)]
    }
    const index = new Map(rows.map((r, i) => [r.id, i]))
    grid.forEach((line, i) => {
      const ri = index.get(targetIds[i])!
      const cells = { ...rows[ri].cells }
      line.forEach((cell, j) => {
        const col = s.columns[start.c + j]
        if (!col || col.type === 'formula' || col.type === 'photo') return
        if (mode !== 'formats') {
          let v: CellValue = mode === 'values' ? (vals[i]?.[j] as CellValue) ?? null : cell.value
          if (Array.isArray(v)) v = null
          if (typeof v === 'string' && isFormula(v) && mode !== 'values') v = shiftFormula(v, ri + 2 - (c0.fromRow + (mode === 'transpose' ? j : i)), start.c + j - (c0.fromCol + (mode === 'transpose' ? i : j)))
          cells[col.id] = v
        }
        if (mode === 'all' || mode === 'formats' || mode === 'transpose') {
          const k = styleKey(targetIds[i], col.id)
          if (cell.style) styles[k] = cell.style
          else if (mode === 'formats') delete styles[k]
        }
      })
      rows[ri] = { ...rows[ri], cells, updatedAt: Date.now() }
    })
    return { ...s, rows, styles }
  }, mode === 'all' ? 'Paste' : `Paste ${mode}`)
  if (c0.cut) clip = null
  return true
}

/** Fill from a selection into the cells next to it, continuing patterns. */
export function fill(ctx: Ctx, from: Sel, to: Sel) {
  const { sheet, rows } = ctx
  if (blocked(sheet, rows.slice(to.r1, to.r2 + 1).map((r) => r.id), sheet.columns.slice(to.c1, to.c2 + 1).map((c) => c.id))) return
  store().updateSheet((s) => {
    const next = [...s.rows]
    const styles = { ...(s.styles ?? {}) }
    const index = new Map(next.map((r, i) => [r.id, i]))
    const set = (displayRow: number, ci: number, v: CellValue, style?: CellStyle) => {
      const row = rows[displayRow]
      const col = sheet.columns[ci]
      if (!row || !col || col.type === 'formula' || col.type === 'photo' || col.hidden) return
      const i = index.get(row.id)!
      next[i] = { ...next[i], cells: { ...next[i].cells, [col.id]: v }, updatedAt: Date.now() }
      const k = styleKey(row.id, col.id)
      if (style) styles[k] = style
      else delete styles[k]
    }
    const raw = (r: number, c: number) => rows[r]?.cells[sheet.columns[c]?.id] ?? null
    const st = (r: number, c: number) => (rows[r] ? s.styles?.[styleKey(rows[r].id, sheet.columns[c].id)] : undefined)
    const vertical = to.c1 === from.c1 && to.c2 === from.c2
    if (vertical) {
      const down = to.r1 > from.r2
      const count = to.r2 - to.r1 + 1
      for (let c = from.c1; c <= from.c2; c++) {
        const seedRows = Array.from({ length: from.r2 - from.r1 + 1 }, (_, i) => from.r1 + i)
        const ordered = down ? seedRows : [...seedRows].reverse()
        const vals = fillSeries(ordered.map((r) => raw(r, c)), count, down ? 1 : -1, 0)
        vals.forEach((v, k) => set(down ? to.r1 + k : to.r2 - k, c, v, st(ordered[k % ordered.length], c)))
      }
    } else {
      const right = to.c1 > from.c2
      const count = to.c2 - to.c1 + 1
      for (let r = from.r1; r <= from.r2; r++) {
        const seedCols = Array.from({ length: from.c2 - from.c1 + 1 }, (_, i) => from.c1 + i)
        const ordered = right ? seedCols : [...seedCols].reverse()
        const vals = fillSeries(ordered.map((c) => raw(r, c)), count, 0, right ? 1 : -1)
        vals.forEach((v, k) => set(r, right ? to.c1 + k : to.c2 - k, v, st(r, ordered[k % ordered.length])))
      }
    }
    return { ...s, rows: next, styles }
  }, 'Fill')
}

// ---------------- data tools ----------------

export interface SortLevel { colId: string; dir: 'asc' | 'desc' }
/** Sort the records themselves (Data → Sort), by several columns. */
export function sortRecords(sheet: Sheet, levels: SortLevel[], wb?: Workbook) {
  const { values } = computeSheet(sheet, wb)
  const idx = levels.map((l) => ({ ...l, ci: sheet.columns.findIndex((c) => c.id === l.colId) })).filter((l) => l.ci >= 0)
  const order = sheet.rows.map((r, i) => ({ r, v: values[i] }))
  order.sort((a, b) => {
    for (const l of idx) {
      const x = a.v[l.ci], y = b.v[l.ci]
      const ex = x === null || x === '', ey = y === null || y === ''
      if (ex && ey) continue
      if (ex) return 1
      if (ey) return -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' })
      if (c) return l.dir === 'asc' ? c : -c
    }
    return 0
  })
  store().updateSheet((s) => ({ ...s, rows: order.map((o) => o.r) }), 'Sort')
}

export function removeDuplicates(sheet: Sheet, colIds: string[], wb?: Workbook): number {
  const { values } = computeSheet(sheet, wb)
  const cis = colIds.map((id) => sheet.columns.findIndex((c) => c.id === id)).filter((i) => i >= 0)
  const seen = new Set<string>()
  const drop: string[] = []
  sheet.rows.forEach((r, i) => {
    const key = cis.map((ci) => String(values[i][ci] ?? '').trim().toLowerCase()).join('\u0001')
    if (cis.every((ci) => values[i][ci] === null || values[i][ci] === '')) return
    if (seen.has(key)) drop.push(r.id)
    else seen.add(key)
  })
  if (drop.length) store().apply((wb2) => deleteRowsKeepingRefs(wb2, sheet.id, drop), 'Remove duplicates')
  return drop.length
}

/** Split a text column into new columns to its right. */
export function textToColumns(sheet: Sheet, colId: string, delimiter: string, names?: string[]): number {
  const ci = sheet.columns.findIndex((c) => c.id === colId)
  if (ci < 0 || !delimiter) return 0
  const parts = sheet.rows.map((r) => String(r.cells[colId] ?? '').split(delimiter).map((x) => x.trim()))
  const n = Math.max(1, ...parts.map((p) => p.length))
  if (n < 2) return 0
  const base = sheet.columns[ci].name
  const cols = Array.from({ length: n - 1 }, (_, i) => newColumn(names?.[i + 1] ?? `${base} ${i + 2}`))
  store().apply((wb) => {
    const w = insertColumns(wb, sheet.id, ci + 1, cols)
    return { ...w, sheets: w.sheets.map((s) => (s.id !== sheet.id ? s : {
      ...s,
      rows: s.rows.map((r, i) => {
        const p = parts[sheet.rows.findIndex((x) => x.id === r.id)] ?? parts[i]
        const cells = { ...r.cells, [colId]: num(p[0]) }
        cols.forEach((c, k) => { cells[c.id] = num(p[k + 1] ?? null) })
        return { ...r, cells }
      }),
    })) }
  }, 'Text to columns')
  return n
}
const num = (s: string | null): CellValue => (s === null || s === '' ? null : /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s)

export function groupRows(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a || a.rowIds.length < 1) return
  store().updateSheet((s) => ({ ...s, groups: [...(s.groups ?? []).filter((g) => !g.rowIds.some((id) => a.rowIds.includes(id))), { id: uid('g'), rowIds: a.rowIds, collapsed: false }] }), 'Group rows')
}
export function ungroupRows(ctx: Ctx) {
  const a = areaOf(ctx)
  if (!a) return
  store().updateSheet((s) => ({ ...s, groups: (s.groups ?? []).filter((g) => !g.rowIds.some((id) => a.rowIds.includes(id))) }), 'Ungroup rows')
}

/**
 * Goal Seek: change one input cell until a formula cell reaches a target. Works on the numbers,
 * with the secant method, and reports when it cannot get there.
 */
export function goalSeek(sheet: Sheet, wb: Workbook | undefined, target: { rowId: string; colId: string }, input: { rowId: string; colId: string }, goal: number): { ok: boolean; value?: number; result?: number } {
  const ti = sheet.rows.findIndex((r) => r.id === target.rowId), tc = sheet.columns.findIndex((c) => c.id === target.colId)
  const ii = sheet.rows.findIndex((r) => r.id === input.rowId)
  if (ti < 0 || tc < 0 || ii < 0) return { ok: false }
  const f = (x: number) => {
    const rows = sheet.rows.map((r, i) => (i === ii ? { ...r, cells: { ...r.cells, [input.colId]: x } } : r))
    const s2 = { ...sheet, rows }
    const w2 = wb ? { ...wb, sheets: wb.sheets.map((s) => (s.id === sheet.id ? s2 : s)) } : undefined
    const v = computeSheet(s2, w2).values[ti][tc]
    return typeof v === 'number' ? v - goal : Number.NaN
  }
  const start = Number(sheet.rows[ii].cells[input.colId]) || 0
  let x0 = start, x1 = start === 0 ? 1 : start * 1.1
  let y0 = f(x0), y1 = f(x1)
  for (let k = 0; k < 100; k++) {
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) return { ok: false }
    if (Math.abs(y1) < 1e-7) break
    if (y1 === y0) { x1 += 1; y1 = f(x1); continue }
    const x2 = x1 - (y1 * (x1 - x0)) / (y1 - y0)
    x0 = x1; y0 = y1; x1 = x2; y1 = f(x1)
  }
  if (!(Math.abs(y1) < 1e-6 * Math.max(1, Math.abs(goal)))) return { ok: false }
  const value = Number(x1.toPrecision(12))
  return { ok: true, value, result: y1 + goal }
}

export function addChart(sheet: Sheet, spec: Omit<ChartSpec, 'id' | 'createdAt'>) {
  store().updateSheet((s) => ({ ...s, charts: [...(s.charts ?? []), { ...spec, id: uid('ch'), createdAt: Date.now() }] }), 'Insert chart')
  void sheet
}

export interface PivotSpec { rowColId: string; colColId?: string; valueColId?: string; agg: 'sum' | 'count' | 'average' | 'min' | 'max' }

/** Build a pivot table as a new sheet (its values, plus a total row and column). */
export function buildPivot(sheet: Sheet, spec: PivotSpec, wb?: Workbook): Sheet {
  const { values } = computeSheet(sheet, wb)
  const ci = (id?: string) => (id ? sheet.columns.findIndex((c) => c.id === id) : -1)
  const rI = ci(spec.rowColId), cI = ci(spec.colColId), vI = ci(spec.valueColId)
  const label = (v: FValue) => (v === null || v === '' ? '(blank)' : String(v))
  const rowKeys: string[] = [], colKeys: string[] = []
  const cells = new Map<string, number[]>()
  values.forEach((r) => {
    const rk = label(r[rI]); const ck = cI >= 0 ? label(r[cI]) : 'Total'
    if (!rowKeys.includes(rk)) rowKeys.push(rk)
    if (!colKeys.includes(ck)) colKeys.push(ck)
    const v = vI >= 0 ? r[vI] : 1
    const list = cells.get(`${rk}\u0001${ck}`) ?? []
    if (spec.agg === 'count' ? v !== null && v !== '' : typeof v === 'number') list.push(typeof v === 'number' ? v : 1)
    cells.set(`${rk}\u0001${ck}`, list)
  })
  rowKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  colKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const agg = (l: number[]): number | null => {
    if (!l.length) return spec.agg === 'count' || spec.agg === 'sum' ? 0 : null
    if (spec.agg === 'count') return l.length
    if (spec.agg === 'sum') return Number(l.reduce((s, x) => s + x, 0).toPrecision(15))
    if (spec.agg === 'average') return Number((l.reduce((s, x) => s + x, 0) / l.length).toPrecision(15))
    if (spec.agg === 'min') return Math.min(...l)
    return Math.max(...l)
  }
  const first = newColumn(sheet.columns[rI]?.name ?? 'Row', 'text')
  const valueCols = colKeys.map((k) => newColumn(cI >= 0 ? k : `${spec.agg === 'count' ? 'Count' : spec.agg[0].toUpperCase() + spec.agg.slice(1)} of ${sheet.columns[vI]?.name ?? 'records'}`, 'number', { total: true }))
  const totalCol = cI >= 0 ? newColumn('Grand total', 'number', { total: true }) : null
  const rowsOut = rowKeys.map((rk) => {
    const r = newRow({ [first.id]: rk })
    const all: number[] = []
    colKeys.forEach((ck, j) => { const l = cells.get(`${rk}\u0001${ck}`) ?? []; all.push(...l); r.cells[valueCols[j].id] = agg(l) })
    if (totalCol) r.cells[totalCol.id] = agg(all)
    return r
  })
  const out = newSheet(`Pivot of ${sheet.name}`.slice(0, 31), [first, ...valueCols, ...(totalCol ? [totalCol] : [])], rowsOut)
  out.showTotals = spec.agg === 'sum' || spec.agg === 'count'
  out.styles = Object.fromEntries(out.columns.map((c) => [`h|${c.id}`, { bold: true, fill: '#790B13', color: '#FFF0DC' } as CellStyle]))
  return out
}

/** Differences between two workbooks, sheet by sheet and cell by cell (by position). */
export function compareWorkbooks(a: Workbook, b: Workbook, limit = 300) {
  const out: { sheet: string; cell: string; before: string; after: string }[] = []
  const summary: string[] = []
  for (const sa of a.sheets) {
    const sb = b.sheets.find((s) => s.name.toLowerCase() === sa.name.toLowerCase())
    if (!sb) { summary.push(`“${sa.name}” is only in ${a.name}`); continue }
    const va = computeSheet(sa, a).values, vb = computeSheet(sb, b).values
    if (sa.rows.length !== sb.rows.length) summary.push(`“${sa.name}”: ${sa.rows.length} vs ${sb.rows.length} records`)
    const cols = Math.max(sa.columns.length, sb.columns.length)
    for (let c = 0; c < cols; c++) if ((sa.columns[c]?.name ?? '') !== (sb.columns[c]?.name ?? '')) out.push({ sheet: sa.name, cell: `${colName(c)}1`, before: sa.columns[c]?.name ?? '', after: sb.columns[c]?.name ?? '' })
    for (let r = 0; r < Math.max(va.length, vb.length); r++) for (let c = 0; c < cols; c++) {
      const x = formatValue(va[r]?.[c] ?? null, sa.columns[c]), y = formatValue(vb[r]?.[c] ?? null, sb.columns[c])
      if (x !== y && out.length < limit) out.push({ sheet: sa.name, cell: `${colName(c)}${r + 2}`, before: x, after: y })
    }
  }
  for (const sb of b.sheets) if (!a.sheets.some((s) => s.name.toLowerCase() === sb.name.toLowerCase())) summary.push(`“${sb.name}” is only in ${b.name}`)
  return { diffs: out, summary }
}
const colName = (i: number) => { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) } return s }

export const BUILTIN_STYLES: { name: string; style: CellStyle }[] = [
  { name: 'Title', style: { bold: true, size: 18, color: '#790B13' } },
  { name: 'Heading 1', style: { bold: true, size: 15, color: '#450609', border: { bottom: { style: 'thick', color: '#790B13' } } } },
  { name: 'Heading 2', style: { bold: true, size: 13, color: '#450609', border: { bottom: { style: 'medium', color: '#D4B58C' } } } },
  { name: 'Total', style: { bold: true, border: { top: { style: 'thin', color: '#790B13' }, bottom: { style: 'double', color: '#790B13' } } } },
  { name: 'Good', style: { fill: '#D7EBD0', color: '#1E5C2B' } },
  { name: 'Bad', style: { fill: '#F8D7D3', color: '#8A1C1C' } },
  { name: 'Neutral', style: { fill: '#FCEBC5', color: '#7A5300' } },
  { name: 'Note', style: { fill: '#FFF7E6', border: { top: { style: 'thin', color: '#B2B2B2' }, bottom: { style: 'thin', color: '#B2B2B2' }, left: { style: 'thin', color: '#B2B2B2' }, right: { style: 'thin', color: '#B2B2B2' } } } },
  { name: 'Brand header', style: { bold: true, fill: '#790B13', color: '#FFF0DC', h: 'center' } },
  { name: 'Currency', style: { numFmt: '"₹"#,##0.00' } },
  { name: 'Percent', style: { numFmt: '0%' } },
]
