// Professional spreadsheet layer: cell formats, merges, number formats, conditional formatting,
// inserting/deleting rows and columns with formula references kept correct, fill series and
// paste special. Everything is keyed by row and column ids, so it survives sorting and filtering.
import type { BorderSide, CellStyle, CellValue, Column, CondRule, MergeRange, Row, Sheet, Workbook } from '@/types'
import { isError, type FValue } from './formula'
import { colLetter, letterIndex, uid } from '@/utils/id'

export const styleKey = (rowId: string, colId: string) => `${rowId}|${colId}`
export const headerKey = (colId: string) => `h|${colId}`

export interface Area { rowIds: string[]; colIds: string[] }

export function getStyle(sheet: Sheet, rowId: string | null, colId: string): CellStyle | undefined {
  return sheet.styles?.[rowId === null ? headerKey(colId) : styleKey(rowId, colId)]
}

const clean = (s: CellStyle): CellStyle | null => {
  const out: CellStyle = {}
  for (const [k, v] of Object.entries(s) as [keyof CellStyle, unknown][]) {
    if (v === undefined || v === null || v === false || v === '' || (k === 'border' && v && !Object.keys(v as object).length)) continue
    ;(out as Record<string, unknown>)[k] = v
  }
  return Object.keys(out).length ? out : null
}

/** Merge a style change into every cell of an area. `includeHeader` also styles the heading row. */
export function applyStyle(sheet: Sheet, area: Area, patch: CellStyle | ((prev: CellStyle) => CellStyle), includeHeader = false): Sheet {
  const styles = { ...(sheet.styles ?? {}) }
  const keys: string[] = []
  for (const r of area.rowIds) for (const c of area.colIds) keys.push(styleKey(r, c))
  if (includeHeader) for (const c of area.colIds) keys.push(headerKey(c))
  for (const k of keys) {
    const prev = styles[k] ?? {}
    const next = clean(typeof patch === 'function' ? patch(prev) : { ...prev, ...patch })
    if (next) styles[k] = next
    else delete styles[k]
  }
  return { ...sheet, styles }
}

export function clearFormats(sheet: Sheet, area: Area, includeHeader = false): Sheet {
  const styles = { ...(sheet.styles ?? {}) }
  for (const r of area.rowIds) for (const c of area.colIds) delete styles[styleKey(r, c)]
  if (includeHeader) for (const c of area.colIds) delete styles[headerKey(c)]
  return { ...sheet, styles }
}

/** Borders for an area: 'all', 'outside', 'inside', 'top', 'bottom', 'left', 'right' or 'none'. */
export function applyBorders(sheet: Sheet, area: Area, where: 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right' | 'none', side: BorderSide): Sheet {
  const last = { r: area.rowIds.length - 1, c: area.colIds.length - 1 }
  let s = sheet
  area.rowIds.forEach((rid, ri) => area.colIds.forEach((cid, ci) => {
    s = applyStyle(s, { rowIds: [rid], colIds: [cid] }, (prev) => {
      if (where === 'none') return { ...prev, border: undefined }
      const b = { ...(prev.border ?? {}) }
      const set = (k: 'top' | 'bottom' | 'left' | 'right', on: boolean) => { if (on) b[k] = side }
      if (where === 'all') { set('top', true); set('bottom', true); set('left', true); set('right', true) }
      if (where === 'outside' || where === 'top') set('top', ri === 0)
      if (where === 'outside' || where === 'bottom') set('bottom', ri === last.r)
      if (where === 'outside' || where === 'left') set('left', ci === 0)
      if (where === 'outside' || where === 'right') set('right', ci === last.c)
      if (where === 'inside') { set('bottom', ri < last.r); set('right', ci < last.c) }
      return { ...prev, border: b }
    })
  }))
  return s
}

// ---------------- merges ----------------

export function mergeAt(sheet: Sheet, rowId: string, colId: string): { merge: MergeRange; rows: number; cols: number; anchor: boolean } | null {
  if (!sheet.merges?.length) return null
  const ri = sheet.rows.findIndex((r) => r.id === rowId)
  const ci = sheet.columns.findIndex((c) => c.id === colId)
  for (const m of sheet.merges) {
    const b = mergeBounds(sheet, m)
    if (!b) continue
    if (ri >= b.r1 && ri <= b.r2 && ci >= b.c1 && ci <= b.c2) return { merge: m, rows: b.r2 - b.r1 + 1, cols: b.c2 - b.c1 + 1, anchor: ri === b.r1 && ci === b.c1 }
  }
  return null
}

export function mergeBounds(sheet: Sheet, m: MergeRange) {
  const r1 = sheet.rows.findIndex((r) => r.id === m.r1), r2 = sheet.rows.findIndex((r) => r.id === m.r2)
  const c1 = sheet.columns.findIndex((c) => c.id === m.c1), c2 = sheet.columns.findIndex((c) => c.id === m.c2)
  if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) return null
  return { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) }
}

/** Merge an area. Values outside the top-left cell are cleared, as in Excel (the caller warns first). */
export function merge(sheet: Sheet, area: Area, center = false): Sheet {
  if (area.rowIds.length * area.colIds.length < 2) return sheet
  const order = new Map(sheet.rows.map((r, i) => [r.id, i]))
  const corder = new Map(sheet.columns.map((c, i) => [c.id, i]))
  const rows = [...area.rowIds].sort((a, b) => order.get(a)! - order.get(b)!)
  const cols = [...area.colIds].sort((a, b) => corder.get(a)! - corder.get(b)!)
  const m: MergeRange = { r1: rows[0], r2: rows[rows.length - 1], c1: cols[0], c2: cols[cols.length - 1] }
  const b = mergeBounds(sheet, m)!
  const inside = (mm: MergeRange) => { const x = mergeBounds(sheet, mm); return x && !(x.r2 < b.r1 || x.r1 > b.r2 || x.c2 < b.c1 || x.c1 > b.c2) }
  const merges = [...(sheet.merges ?? []).filter((x) => !inside(x)), m]
  const rowsOut = sheet.rows.map((r, ri) => {
    if (ri < b.r1 || ri > b.r2) return r
    const cells = { ...r.cells }
    sheet.columns.forEach((c, ci) => { if (ci >= b.c1 && ci <= b.c2 && !(ri === b.r1 && ci === b.c1)) cells[c.id] = null })
    return { ...r, cells }
  })
  let s: Sheet = { ...sheet, merges, rows: rowsOut }
  if (center) s = applyStyle(s, { rowIds: [m.r1], colIds: [m.c1] }, { h: 'center', v: 'middle' })
  return s
}

export function unmerge(sheet: Sheet, area: Area): Sheet {
  const rs = new Set(area.rowIds), cs = new Set(area.colIds)
  return { ...sheet, merges: (sheet.merges ?? []).filter((m) => {
    const b = mergeBounds(sheet, m)
    if (!b) return false
    for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) if (rs.has(sheet.rows[r].id) && cs.has(sheet.columns[c].id)) return false
    return true
  }) }
}

/** Values the merge would clear, so the editor can warn before merging. */
export function valuesLostByMerge(sheet: Sheet, area: Area): number {
  let n = 0
  area.rowIds.forEach((rid, i) => {
    const row = sheet.rows.find((r) => r.id === rid)
    area.colIds.forEach((cid, j) => { if ((i || j) && row && row.cells[cid] !== null && row.cells[cid] !== undefined && row.cells[cid] !== '') n++ })
  })
  return n
}

// ---------------- number formats ----------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const NUMBER_FORMATS: { id: string; label: string; fmt: string }[] = [
  { id: 'general', label: 'General', fmt: 'General' },
  { id: 'number', label: 'Number', fmt: '#,##0.00' },
  { id: 'integer', label: 'Whole number', fmt: '#,##0' },
  { id: 'currency', label: 'Currency (₹)', fmt: '"₹"#,##0.00' },
  { id: 'accounting', label: 'Accounting (₹)', fmt: '_("₹"* #,##0.00_);_("₹"* (#,##0.00);_("₹"* "-"??_);_(@_)' },
  { id: 'percent', label: 'Percentage', fmt: '0.00%' },
  { id: 'percent0', label: 'Percentage, whole', fmt: '0%' },
  { id: 'date', label: 'Date (dd-mm-yyyy)', fmt: 'dd-mm-yyyy' },
  { id: 'datelong', label: 'Date (20 December 2026)', fmt: 'd mmmm yyyy' },
  { id: 'dateshort', label: 'Date (20-Dec-26)', fmt: 'dd-mmm-yy' },
  { id: 'time', label: 'Time (14:30)', fmt: 'hh:mm' },
  { id: 'datetime', label: 'Date and time', fmt: 'dd-mm-yyyy hh:mm' },
  { id: 'scientific', label: 'Scientific', fmt: '0.00E+00' },
  { id: 'text', label: 'Text', fmt: '@' },
]

const toDate = (v: FValue): Date | null => {
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000))
  if (typeof v !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(v)
  if (!m) return null
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)))
}

function groupDigits(int: string, indian: boolean) {
  if (!indian) return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  if (int.length <= 3) return int
  return int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + int.slice(-3)
}

function formatNumberSection(n: number, fmt: string, indian: boolean): string {
  const f = fmt.replace(/_\(.?|_./g, ' ').replace(/\*./g, '').replace(/\\(.)/g, '$1')
  const literal = (s: string) => s.replace(/"([^"]*)"/g, '$1')
  if (/E\+/i.test(f)) {
    const dec = (/\.(0+)E/i.exec(f)?.[1].length) ?? 0
    return n.toExponential(dec).replace('e', 'E').replace(/E([+-])(\d)$/, 'E$10$2')
  }
  const pct = /%/.test(f.replace(/"[^"]*"/g, ''))
  let x = pct ? n * 100 : n
  const body = /[#0?][#0?,.]*/.exec(f.replace(/"[^"]*"/g, (m) => '\u0000'.repeat(m.length)))
  if (!body) return literal(f)
  const pattern = body[0]
  const decPart = pattern.split('.')[1] ?? ''
  const minDec = (decPart.match(/0/g) ?? []).length
  const maxDec = decPart.replace(/,/g, '').length
  // Trailing commas scale by thousands.
  const scale = (/(,+)$/.exec(pattern.split('.')[0])?.[1].length) ?? 0
  x = x / 1000 ** scale
  let s = Math.abs(x).toFixed(maxDec)
  if (maxDec > minDec) s = s.replace(new RegExp(`0{1,${maxDec - minDec}}$`), '').replace(/\.$/, '')
  let [int, dec] = s.split('.')
  if (/0/.test(pattern.split('.')[0]) === false && int === '0') int = ''
  if (pattern.split('.')[0].replace(/,+$/, '').includes(',')) int = groupDigits(int, indian)
  const num = dec !== undefined ? `${int}.${dec}` : int
  const before = literal(f.slice(0, body.index)), after = literal(f.slice(body.index + pattern.length))
  return `${before}${num}${after}`.replace(/\u0000/g, '')
}

/** Format a value with an Excel number format. Covers the formats people use day to day. */
export function formatWithNumFmt(v: FValue, fmt: string, indian = true): string {
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return formatWithNumFmt(v[0] ?? null, fmt, indian)
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (isError(v as string)) return String(v)
  if (!fmt || fmt === 'General') return typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(11)))) : String(v)
  if (fmt === '@') return String(v)
  const plain = fmt.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '')
  if (/[dmyhs]/i.test(plain) && !/[#0?]/.test(plain.replace(/[hms]+:?/gi, ''))) {
    const d = toDate(v)
    if (!d) return String(v)
    const hasH = /h/i.test(plain)
    return fmt.replace(/"([^"]*)"/g, '$1').replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM\/PM/gi, (t, off: number, whole: string) => {
      const k = t.toLowerCase()
      // "m" after an hour (or before seconds) means minutes, as in Excel.
      const minutes = (k === 'mm' || k === 'm') && hasH && (/h+[^a-z]*$/i.test(whole.slice(0, off)) || /^[^a-z]*s/i.test(whole.slice(off + t.length)))
      if (minutes) return k === 'mm' ? String(d.getUTCMinutes()).padStart(2, '0') : String(d.getUTCMinutes())
      switch (k) {
        case 'yyyy': return String(d.getUTCFullYear())
        case 'yy': return String(d.getUTCFullYear()).slice(-2)
        case 'mmmm': return MONTHS_LONG[d.getUTCMonth()]
        case 'mmm': return MONTHS[d.getUTCMonth()]
        case 'mm': return String(d.getUTCMonth() + 1).padStart(2, '0')
        case 'm': return String(d.getUTCMonth() + 1)
        case 'dddd': return DAYS_LONG[d.getUTCDay()]
        case 'ddd': return DAYS[d.getUTCDay()]
        case 'dd': return String(d.getUTCDate()).padStart(2, '0')
        case 'd': return String(d.getUTCDate())
        case 'hh': return String(/AM\/PM/i.test(fmt) ? d.getUTCHours() % 12 || 12 : d.getUTCHours()).padStart(2, '0')
        case 'h': return String(/AM\/PM/i.test(fmt) ? d.getUTCHours() % 12 || 12 : d.getUTCHours())
        case 'ss': return String(d.getUTCSeconds()).padStart(2, '0')
        case 's': return String(d.getUTCSeconds())
        default: return d.getUTCHours() < 12 ? 'AM' : 'PM'
      }
    })
  }
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,₹\s]/g, ''))
  if (typeof v !== 'number' && (String(v).trim() === '' || Number.isNaN(n))) {
    const sections = fmt.split(';')
    return sections[3] ? sections[3].replace(/@/g, String(v)).replace(/_\(.?|_./g, '').replace(/"([^"]*)"/g, '$1').trim() : String(v)
  }
  const sections = fmt.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)
  if (n < 0 && sections[1]) return formatNumberSection(Math.abs(n), sections[1], indian)
  if (n === 0 && sections[2]) return formatNumberSection(0, sections[2], indian).replace(/\?/g, '')
  const out = formatNumberSection(Math.abs(n), sections[0], indian)
  return n < 0 ? `-${out}` : out
}

// ---------------- conditional formatting ----------------

export interface CondResult { style?: CondRule['style']; bar?: number; scale?: string }

const mix = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const x = p(a), y = p(b)
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

/** Conditional formats for every cell, keyed by row id then column id. */
export function conditionalStyles(sheet: Sheet, values: FValue[][]): Map<string, CondResult> {
  const out = new Map<string, CondResult>()
  for (const rule of sheet.conditional ?? []) {
    for (const colId of rule.colIds) {
      const ci = sheet.columns.findIndex((c) => c.id === colId)
      if (ci < 0) continue
      const col = values.map((r) => r[ci])
      const nums = col.filter((v): v is number => typeof v === 'number')
      const min = nums.length ? Math.min(...nums) : 0, max = nums.length ? Math.max(...nums) : 0
      const counts = new Map<string, number>()
      for (const v of col) if (v !== null && v !== '') counts.set(String(v).toLowerCase(), (counts.get(String(v).toLowerCase()) ?? 0) + 1)
      const k = Math.max(1, Number(rule.value) || 10)
      const sorted = [...nums].sort((a, b) => b - a)
      col.forEach((v, ri) => {
        const key = styleKey(sheet.rows[ri].id, colId)
        const n = typeof v === 'number' ? v : Number.NaN
        const a = Number(rule.value), b = Number(rule.value2)
        let hit = false
        switch (rule.type) {
          case 'greater': hit = n > a; break
          case 'less': hit = n < a; break
          case 'between': hit = n >= Math.min(a, b) && n <= Math.max(a, b); break
          case 'equal': hit = typeof v === 'number' ? n === a : String(v ?? '').toLowerCase() === String(rule.value ?? '').toLowerCase(); break
          case 'contains': hit = String(v ?? '').toLowerCase().includes(String(rule.value ?? '').toLowerCase()) && !!rule.value; break
          case 'duplicate': hit = v !== null && v !== '' && (counts.get(String(v).toLowerCase()) ?? 0) > 1; break
          case 'unique': hit = v !== null && v !== '' && counts.get(String(v).toLowerCase()) === 1; break
          case 'top': hit = typeof v === 'number' && sorted.indexOf(v) < k; break
          case 'bottom': hit = typeof v === 'number' && sorted.length - 1 - sorted.lastIndexOf(v) < k; break
          case 'blank': hit = v === null || v === ''; break
          case 'notblank': hit = !(v === null || v === ''); break
          case 'dataBar': if (typeof v === 'number' && max > min) out.set(key, { ...out.get(key), bar: (v - Math.min(0, min)) / (max - Math.min(0, min)) }); else if (typeof v === 'number' && max === min && max !== 0) out.set(key, { ...out.get(key), bar: 1 }); break
          case 'colorScale': if (typeof v === 'number' && max > min) out.set(key, { ...out.get(key), scale: mix('#F8D7D3', '#D7EBD0', (v - min) / (max - min)) }); break
        }
        if (hit) out.set(key, { ...out.get(key), style: { ...out.get(key)?.style, ...rule.style } })
      })
    }
  }
  return out
}

// ---------------- references: shifting, inserting, deleting ----------------

const REF = /(^|[^A-Za-z0-9_.\]'!])((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g

/** Walk the parts of a formula outside quoted text. */
function mapOutsideStrings(f: string, fn: (part: string) => string) {
  return f.split(/("(?:[^"]|"")*")/).map((p, i) => (i % 2 ? p : fn(p))).join('')
}

/** Move relative references by rows and columns, as when a formula is copied or filled. */
export function shiftFormula(f: string, dRow: number, dCol: number): string {
  if (!f.startsWith('=')) return f
  return mapOutsideStrings(f, (part) => part.replace(REF, (_m, pre: string, sheet: string | undefined, dc: string, col: string, dr: string, row: string) => {
    const c = dc ? letterIndex(col) : letterIndex(col) + dCol
    const r = dr ? Number(row) : Number(row) + dRow
    if (c < 0 || r < 1) return `${pre}#REF!`
    return `${pre}${sheet ?? ''}${dc}${colLetter(c)}${dr}${r}`
  }))
}

const sameSheetName = (a: string | undefined, name: string) => !a || a.replace(/!$/, '').replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase() === name.toLowerCase()

/**
 * Keep references pointing at the same cells after rows or columns are inserted (count > 0)
 * or deleted (count < 0) at an A1 position. References to deleted cells become #REF!.
 */
export function adjustFormulaForStructure(f: string, axis: 'row' | 'col', at: number, count: number, targetSheet: string, formulaSheet: string): string {
  if (!f.startsWith('=')) return f
  return mapOutsideStrings(f, (part) => part.replace(REF, (m, pre: string, sheet: string | undefined, dc: string, col: string, dr: string, row: string) => {
    const onTarget = sheet ? sameSheetName(sheet, targetSheet) : formulaSheet.toLowerCase() === targetSheet.toLowerCase()
    if (!onTarget) return m
    let c = letterIndex(col), r = Number(row)
    const pos = axis === 'row' ? r : c
    if (count > 0) { if (pos >= at) { if (axis === 'row') r += count; else c += count } }
    else {
      const del = -count
      if (pos >= at && pos < at + del) return `${pre}#REF!`
      if (pos >= at + del) { if (axis === 'row') r -= del; else c -= del }
    }
    return `${pre}${sheet ?? ''}${dc}${colLetter(c)}${dr}${r}`
  }))
}

function adjustWorkbook(wb: Workbook, sheetName: string, axis: 'row' | 'col', at: number, count: number): Workbook {
  return {
    ...wb,
    sheets: wb.sheets.map((s) => ({
      ...s,
      columns: s.columns.map((c) => (c.formula && /![$A-Z]|^=.*[A-Z]\$?\d/.test(c.formula) ? { ...c, formula: adjustFormulaForStructure(c.formula, axis, at, count, sheetName, s.name) } : c)),
      rows: s.rows.map((r) => {
        let changed = false
        const cells: Row['cells'] = {}
        for (const [k, v] of Object.entries(r.cells)) {
          if (typeof v === 'string' && v.startsWith('=')) { const n = adjustFormulaForStructure(v, axis, at, count, sheetName, s.name); cells[k] = n; if (n !== v) changed = true }
          else cells[k] = v
        }
        return changed ? { ...r, cells } : r
      }),
    })),
    names: wb.names?.map((n) => ({ ...n, ref: adjustFormulaForStructure('=' + n.ref, axis, at, count, sheetName, '').slice(1) })),
  }
}

/** Insert blank records before sheet row index `index` (0 = first record). */
export function insertRows(wb: Workbook, sheetId: string, index: number, rows: Row[]): Workbook {
  const s = wb.sheets.find((x) => x.id === sheetId)!
  const next = adjustWorkbook(wb, s.name, 'row', index + 2, rows.length)
  return { ...next, sheets: next.sheets.map((x) => (x.id === sheetId ? { ...x, rows: [...x.rows.slice(0, index), ...rows, ...x.rows.slice(index)] } : x)) }
}

/** Delete records by id, keeping formulas elsewhere pointing at the right rows. */
export function deleteRowsKeepingRefs(wb: Workbook, sheetId: string, ids: string[]): Workbook {
  const s = wb.sheets.find((x) => x.id === sheetId)!
  const drop = new Set(ids)
  // Delete from the bottom so each adjustment sees the right positions.
  const positions = s.rows.map((r, i) => (drop.has(r.id) ? i : -1)).filter((i) => i >= 0).sort((a, b) => b - a)
  let out = wb
  for (const i of positions) out = adjustWorkbook(out, s.name, 'row', i + 2, -1)
  return {
    ...out,
    sheets: out.sheets.map((x) => (x.id === sheetId ? {
      ...x,
      rows: x.rows.filter((r) => !drop.has(r.id)),
      merges: x.merges?.filter((m) => !drop.has(m.r1) && !drop.has(m.r2)),
      hiddenRows: x.hiddenRows?.filter((id) => !drop.has(id)),
    } : x)),
  }
}

export function insertColumns(wb: Workbook, sheetId: string, index: number, cols: Column[]): Workbook {
  const s = wb.sheets.find((x) => x.id === sheetId)!
  const next = adjustWorkbook(wb, s.name, 'col', index, cols.length)
  return { ...next, sheets: next.sheets.map((x) => (x.id === sheetId ? { ...x, columns: [...x.columns.slice(0, index), ...cols, ...x.columns.slice(index)] } : x)) }
}

export function deleteColumnsKeepingRefs(wb: Workbook, sheetId: string, ids: string[]): Workbook {
  const s = wb.sheets.find((x) => x.id === sheetId)!
  const drop = new Set(ids)
  const positions = s.columns.map((c, i) => (drop.has(c.id) ? i : -1)).filter((i) => i >= 0).sort((a, b) => b - a)
  let out = wb
  for (const i of positions) out = adjustWorkbook(out, s.name, 'col', i, -1)
  return {
    ...out,
    sheets: out.sheets.map((x) => (x.id === sheetId ? {
      ...x,
      columns: x.columns.filter((c) => !drop.has(c.id)),
      rows: x.rows.map((r) => { const cells = { ...r.cells }; for (const id of drop) delete cells[id]; return { ...r, cells } }),
      merges: x.merges?.filter((m) => !drop.has(m.c1) && !drop.has(m.c2)),
      conditional: x.conditional?.map((c) => ({ ...c, colIds: c.colIds.filter((id) => !drop.has(id)) })).filter((c) => c.colIds.length),
    } : x)),
  }
}

/** Insert cells and shift the cells below down (within the chosen columns only). */
export function insertCellsShiftDown(sheet: Sheet, rowIndex: number, colIds: string[], count: number, makeRow: () => Row): Sheet {
  const rows = [...sheet.rows]
  while (rows.length < sheet.rows.length + count) rows.push(makeRow())
  for (let i = rows.length - 1; i >= rowIndex; i--) {
    const src = i - count >= rowIndex ? rows[i - count] : null
    const cells = { ...rows[i].cells }
    for (const c of colIds) cells[c] = src ? src.cells[c] ?? null : null
    rows[i] = { ...rows[i], cells }
  }
  return { ...sheet, rows }
}

/** Delete cells and shift the cells below up (within the chosen columns only). */
export function deleteCellsShiftUp(sheet: Sheet, rowIndex: number, colIds: string[], count: number): Sheet {
  const rows = sheet.rows.map((r, i) => {
    if (i < rowIndex) return r
    const src = sheet.rows[i + count]
    const cells = { ...r.cells }
    for (const c of colIds) cells[c] = src ? src.cells[c] ?? null : null
    return { ...r, cells }
  })
  return { ...sheet, rows }
}

// ---------------- fill series ----------------

const WEEKDAYS = [DAYS, DAYS_LONG]
const MONTH_LISTS = [MONTHS, MONTHS_LONG]

/**
 * Continue a pattern, as Excel's fill handle does: numbers and dates by their step, text
 * ending in a number ("Item 1"), weekday and month names, and formulas with relative references.
 */
export function fillSeries(seed: CellValue[], count: number, dRowPerStep = 1, dColPerStep = 0): CellValue[] {
  const out: CellValue[] = []
  if (!seed.length) return out
  if (seed.every((v) => typeof v === 'string' && v.startsWith('='))) {
    for (let i = 0; i < count; i++) {
      const src = seed[i % seed.length] as string
      const k = seed.length + i - (i % seed.length)
      out.push(shiftFormula(src, dRowPerStep * k, dColPerStep * k))
    }
    return out
  }
  const nums = seed.map((v) => (typeof v === 'number' ? v : null))
  if (nums.every((n) => n !== null)) {
    const n = nums as number[]
    const step = n.length > 1 ? (n[n.length - 1] - n[0]) / (n.length - 1) : 1
    for (let i = 1; i <= count; i++) out.push(Number((n[n.length - 1] + step * i).toPrecision(15)))
    return out
  }
  const dates = seed.map((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v + 'T00:00:00Z') : null))
  if (dates.every((d) => d !== null)) {
    const d = dates as number[]
    const step = d.length > 1 ? (d[d.length - 1] - d[0]) / (d.length - 1) : 86400000
    for (let i = 1; i <= count; i++) out.push(new Date(d[d.length - 1] + step * i).toISOString().slice(0, 10))
    return out
  }
  if (seed.every((v) => typeof v === 'string')) {
    const s = seed as string[]
    for (const lists of [WEEKDAYS, MONTH_LISTS]) for (const list of lists) {
      const idx = s.map((x) => list.findIndex((y) => y.toLowerCase() === x.toLowerCase()))
      if (idx.every((i) => i >= 0)) {
        const step = idx.length > 1 ? idx[idx.length - 1] - idx[idx.length - 2] : 1
        const upper = s[s.length - 1] === s[s.length - 1].toUpperCase()
        for (let i = 1; i <= count; i++) { const name = list[(((idx[idx.length - 1] + step * i) % list.length) + list.length) % list.length]; out.push(upper ? name.toUpperCase() : name) }
        return out
      }
    }
    const m = s.map((x) => /^(.*?)(\d+)(\D*)$/.exec(x))
    if (m.every((x) => x) && m.every((x) => x![1] === m[0]![1] && x![3] === m[0]![3])) {
      const n = m.map((x) => Number(x![2]))
      const step = n.length > 1 ? n[n.length - 1] - n[n.length - 2] : 1
      const width = m[m.length - 1]![2].length
      for (let i = 1; i <= count; i++) out.push(`${m[0]![1]}${String(n[n.length - 1] + step * i).padStart(width, '0')}${m[0]![3]}`)
      return out
    }
  }
  for (let i = 0; i < count; i++) out.push(seed[i % seed.length])
  return out
}

// ---------------- clipboard ----------------

export interface ClipCell { value: CellValue; style?: CellStyle }
export interface Clip { cells: ClipCell[][]; origin: { r: number; c: number }; cut?: { sheetId: string; rowIds: string[]; colIds: string[] } }
export type PasteMode = 'all' | 'values' | 'formats' | 'formulas' | 'transpose'

export function transposeClip(c: ClipCell[][]): ClipCell[][] {
  if (!c.length) return c
  return c[0].map((_, j) => c.map((row) => row[j]))
}

export const newCondRule = (colIds: string[], type: CondRule['type'], value?: string, value2?: string, style: CondRule['style'] = { fill: '#F8D7D3', color: '#790B13' }): CondRule => ({ id: uid('cf'), colIds, type, value, value2, style })

/** Measure text for auto-fit, with a canvas when available. */
let measureCtx: CanvasRenderingContext2D | null | undefined
export function textWidth(text: string, font = '13.5px system-ui'): number {
  if (measureCtx === undefined) measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  if (!measureCtx) return text.length * 7.5
  measureCtx.font = font
  return measureCtx.measureText(text).width
}

/** A full copy of a sheet (records, formatting, layout, charts) with fresh row ids. */
export function duplicateSheet(sheet: Sheet, name: string): Sheet {
  const copy = structuredClone(sheet)
  const map = new Map<string, string>()
  copy.rows = copy.rows.map((r) => { const id = uid('r'); map.set(r.id, id); return { ...r, id, createdAt: Date.now(), updatedAt: Date.now() } })
  const rid = (id: string) => map.get(id) ?? id
  const rekey = <T,>(o?: Record<string, T>) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => { const [r, c] = k.split('|'); return [`${r === 'h' ? 'h' : rid(r)}|${c}`, v] })) : o)
  copy.styles = rekey(copy.styles)
  copy.notes = rekey(copy.notes)
  copy.links = rekey(copy.links)
  if (copy.rowHeights) copy.rowHeights = Object.fromEntries(Object.entries(copy.rowHeights).map(([k, v]) => [rid(k), v]))
  copy.hiddenRows = copy.hiddenRows?.map(rid)
  copy.merges = copy.merges?.map((m) => ({ ...m, r1: rid(m.r1), r2: rid(m.r2) }))
  copy.groups = copy.groups?.map((g) => ({ ...g, id: uid('g'), rowIds: g.rowIds.map(rid) }))
  copy.charts = copy.charts?.map((c) => ({ ...c, id: uid('ch') }))
  copy.conditional = copy.conditional?.map((c) => ({ ...c, id: uid('cf') }))
  if (copy.page) copy.page = { ...copy.page, pageBreaks: copy.page.pageBreaks?.map(rid), printArea: copy.page.printArea ? { ...copy.page.printArea, r1: rid(copy.page.printArea.r1), r2: rid(copy.page.printArea.r2) } : undefined }
  return { ...copy, id: uid('s'), name }
}

/** Move a sheet one place left (-1) or right (+1). */
export function moveSheet(wb: Workbook, sheetId: string, by: -1 | 1): Workbook {
  const i = wb.sheets.findIndex((s) => s.id === sheetId)
  const j = i + by
  if (i < 0 || j < 0 || j >= wb.sheets.length) return wb
  const sheets = [...wb.sheets]
  ;[sheets[i], sheets[j]] = [sheets[j], sheets[i]]
  return { ...wb, sheets }
}
