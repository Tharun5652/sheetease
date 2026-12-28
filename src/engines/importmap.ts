// Add the records of a CSV or Excel file to a sheet that already exists: match the file's columns
// to the sheet's, convert the values to each column's type, and leave out records already there.
import type { CellValue, Column, Row, Sheet, Workbook } from '@/types'
import { newColumn, newRow } from '@/database/repo'
import { levenshtein, parseLooseDate } from './doctor'
import { computeSheet, isError, typedNumber, type FValue } from './formula'

/** For each column of the file: a column id of the sheet, 'new' to add it, or null to leave it out. */
export type Mapping = Record<string, string | 'new' | null>

const SAME: string[][] = [
  ['qty', 'quantity', 'units', 'pcs', 'nos', 'count'], ['rate', 'price', 'unitprice', 'mrp', 'sellingprice'], ['amount', 'total', 'value', 'grandtotal'],
  ['phone', 'mobile', 'contact', 'phonenumber', 'mobilenumber', 'phoneno', 'mobileno', 'contactno'], ['customer', 'client', 'buyer', 'party', 'customername', 'partyname'],
  ['item', 'product', 'productname', 'itemname', 'description', 'particulars'], ['date', 'orderdate', 'billdate', 'invoicedate'], ['invoiceno', 'invoicenumber', 'billno', 'billnumber'],
  ['barcode', 'sku', 'skubarcode', 'code', 'itemcode', 'productcode'], ['instock', 'stock', 'closingstock', 'onhand'], ['student', 'studentname', 'name'], ['rollno', 'rollnumber', 'roll'], ['email', 'emailaddress', 'mail'], ['remarks', 'notes', 'comments'],
]
const key = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}%]/gu, '')

export function matchColumns(source: Column[], target: Column[]): Mapping {
  const free = new Set(target.filter((c) => c.type !== 'formula' && c.type !== 'photo').map((c) => c.id))
  const out: Mapping = {}
  const take = (s: Column, t?: Column) => { if (t && out[s.id] === undefined && free.has(t.id)) { out[s.id] = t.id; free.delete(t.id) } }
  const each = (same: (a: string, b: string) => boolean) => { for (const s of source) if (out[s.id] === undefined) take(s, target.find((t) => free.has(t.id) && same(key(s.name), key(t.name)))) }
  each((a, b) => a !== '' && a === b)
  each((a, b) => SAME.some((g) => g.includes(a) && g.includes(b)))
  each((a, b) => a.length > 4 && b.length > 4 && levenshtein(a, b) <= Math.floor(Math.max(a.length, b.length) / 6))
  // A column the sheet works out itself is left out; anything else unknown is offered as a new column.
  for (const s of source) out[s.id] ??= target.some((t) => key(t.name) === key(s.name)) ? null : 'new'
  return out
}

function convert(v: FValue, c: Column): { value: CellValue; ok: boolean } {
  if (v === null || v === undefined || v === '' || Array.isArray(v)) return { value: null, ok: true }
  if (typeof v === 'string' && v.startsWith('att:')) return { value: null, ok: true }
  if (isError(v)) return { value: null, ok: false }
  const text = String(v).trim()
  switch (c.type) {
    case 'number': case 'currency': {
      if (typeof v === 'number') return { value: v, ok: true }
      const n = typedNumber(text.replace(/%$/, ''))
      return n === null ? { value: text, ok: false } : { value: n, ok: true }
    }
    case 'date': {
      if (/^\d{4}-\d{2}-\d{2}/.test(text)) return { value: text.slice(0, 10), ok: true }
      const d = parseLooseDate(text)
      return d ? { value: d, ok: true } : { value: text, ok: false }
    }
    case 'checkbox': return { value: v === true || /^(true|yes|y|1|present|paid|done|✓|✔)$/i.test(text), ok: true }
    case 'select': {
      const hit = c.options?.find((o) => o.toLowerCase() === text.toLowerCase() || o.toLowerCase() === text.replace(/%$/, '').toLowerCase())
      return { value: hit ?? text, ok: !!hit || !c.options?.length }
    }
    default: return { value: typeof v === 'number' || typeof v === 'boolean' ? String(v) : text, ok: true }
  }
}

export interface ImportPlan {
  columns: Column[]
  rows: Row[]
  /** Records left out because they are already in the sheet. */
  duplicates: number
  /** Values kept as they were because they do not fit the column. */
  doubtful: number
  empty: number
}

export function planImport(source: Sheet, target: Sheet, mapping: Mapping, opts: { skipDuplicates: boolean; wb?: Workbook }): ImportPlan {
  const { values } = computeSheet(source, opts.wb)
  const columns: Column[] = []
  const to = source.columns.map((s) => {
    const m = mapping[s.id]
    if (!m) return null
    if (m !== 'new') return target.columns.find((c) => c.id === m) ?? null
    const c = newColumn(s.name, s.type === 'formula' ? 'text' : s.type === 'photo' ? 'text' : s.type, s.options ? { options: s.options } : {})
    if (s.type === 'formula' && values.some((v) => typeof v[source.columns.indexOf(s)] === 'number')) c.type = 'number'
    columns.push(c)
    return c
  })
  const used = to.filter((c): c is Column => !!c)
  const norm = (v: CellValue | undefined) => (v === null || v === undefined ? '' : String(v).trim().toLowerCase())
  // A record is "already there" when a no-repeats column matches, or else when every matched value does.
  const uniques = used.filter((c) => c.unique)
  const compare = used.filter((c) => !columns.includes(c))
  const whole = (cells: Row['cells']) => compare.map((c) => norm(cells[c.id])).join('\u0001')
  const seenUnique = new Set(target.rows.flatMap((r) => uniques.map((c) => `${c.id}\u0001${norm(r.cells[c.id])}`)))
  const seenWhole = new Set(target.rows.map((r) => whole(r.cells)))
  let duplicates = 0, doubtful = 0, empty = 0
  const rows: Row[] = []
  for (const line of values) {
    const cells: Row['cells'] = {}
    const unsure: string[] = []
    to.forEach((c, i) => {
      if (!c) return
      const r = convert(line[i], c)
      if (r.value === null) return
      cells[c.id] = r.value
      if (!r.ok) unsure.push(c.id)
    })
    if (!Object.keys(cells).length) { empty++; continue }
    if (opts.skipDuplicates && compare.length) {
      const again = uniques.some((c) => norm(cells[c.id]) && seenUnique.has(`${c.id}\u0001${norm(cells[c.id])}`)) || (!uniques.some((c) => norm(cells[c.id])) && seenWhole.has(whole(cells)))
      if (again) { duplicates++; continue }
    }
    for (const c of uniques) seenUnique.add(`${c.id}\u0001${norm(cells[c.id])}`)
    doubtful += unsure.length
    rows.push({ ...newRow(cells, 'import'), ...(unsure.length ? { unverified: unsure } : {}) })
  }
  return { columns, rows, duplicates, doubtful, empty }
}
