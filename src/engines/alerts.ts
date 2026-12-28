// What needs attention today, read from the records themselves: stock at or under its reorder
// level, and dates that are due (payments, deliveries, follow-ups, expiry).
import type { Column, Sheet, Workbook } from '@/types'
import { localDay } from '@/database/repo'
import { computeSheet, formatValue } from './formula'

export interface Alert {
  kind: 'stock' | 'overdue' | 'soon'
  sheetId: string
  /** The first few records, by name. */
  names: string[]
  count: number
  /** The column the alert is about. */
  column: string
  /** First record, for the link. */
  rowId: string
}

const DUE = /\bdue\b|deliver(y|)\s*(by|date|on)|follow.?up|expir|renew|valid (till|until|upto|up to)|return by|pay by|deadline|warranty/i
const EXPIRY = /expir|renew|valid|warranty/i
const FINISHED = /^(paid|delivered|done|completed?|closed|settled|cancelled|canceled|returned|received|resolved|yes)$/i
const STATE = /status|state|paid|settled|done|delivered|closed|completed/i
/** A sheet without a status column can't say a date is dealt with, so old dates are left alone after this long. */
const FORGET_DAYS = 60

const nameColumn = (cols: Column[]) => cols.find((c) => c.type === 'text' && /customer|client|name|product|item|student|site|party|supplier/i.test(c.name)) ?? cols.find((c) => c.type === 'text')

export function alertsFor(sheet: Sheet, wb?: Workbook, now = new Date()): Alert[] {
  const cols = sheet.columns
  const num = (c: Column) => ['number', 'currency', 'formula'].includes(c.type)
  const reorder = cols.find((c) => num(c) && /re-?order|min(imum)?\b.*(stock|level|qty|quantity)|low stock/i.test(c.name) && !/need/i.test(c.name))
  const stock = cols.find((c) => num(c) && c.id !== reorder?.id && /in stock|on hand|stock|closing|available/i.test(c.name) && !/value|price|cost|damag|min/i.test(c.name))
  const due = cols.filter((c) => (c.type === 'date' || c.type === 'formula') && DUE.test(c.name))
  if ((!reorder || !stock) && !due.length) return []

  const { values } = computeSheet(sheet, wb)
  const at = (c: Column) => cols.indexOf(c)
  const who = nameColumn(cols)
  const label = (i: number) => (who ? formatValue(values[i][at(who)], who) : '') || `Row ${i + 2}`
  const out: Alert[] = []
  const add = (kind: Alert['kind'], column: string, rows: number[]) => {
    if (rows.length) out.push({ kind, sheetId: sheet.id, column, count: rows.length, names: rows.slice(0, 3).map(label), rowId: sheet.rows[rows[0]].id })
  }

  if (reorder && stock) add('stock', stock.name, values.flatMap((v, i) => { const s = v[at(stock)], r = v[at(reorder)]; return typeof s === 'number' && typeof r === 'number' && s <= r ? [i] : [] }))

  const states = cols.filter((c) => ['select', 'checkbox', 'text', 'formula'].includes(c.type) && STATE.test(c.name) && !DUE.test(c.name))
  const balance = cols.find((c) => num(c) && /balance|outstanding|amount due|pending/i.test(c.name))
  const finished = (v: (typeof values)[number]) => states.some((c) => { const x = v[at(c)]; return x === true || (typeof x === 'string' && FINISHED.test(x.trim())) }) || (!!balance && typeof v[at(balance)] === 'number' && (v[at(balance)] as number) <= 0)
  const day = (offset: number) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset))
  const today = day(0)
  for (const c of due) {
    const expiry = EXPIRY.test(c.name)
    const until = day(expiry ? 30 : 3), oldest = states.length || balance ? '' : day(-FORGET_DAYS)
    const open = values.map((v, i) => ({ i, d: v[at(c)], done: !expiry && finished(v) })).filter((x): x is { i: number; d: string; done: boolean } => typeof x.d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x.d) && !x.done).sort((a, b) => a.d.localeCompare(b.d))
    add('overdue', c.name, open.filter((x) => x.d.slice(0, 10) < today && x.d >= oldest).map((x) => x.i))
    add('soon', c.name, open.filter((x) => x.d.slice(0, 10) >= today && x.d.slice(0, 10) <= until).map((x) => x.i))
  }
  return out
}

/** One line for a list: "3 products to reorder", "Due date passed for 2 records". */
export function alertText(a: Alert): string {
  const n = `${a.count} record${a.count > 1 ? 's' : ''}`
  if (a.kind === 'stock') return `${a.count} item${a.count > 1 ? 's' : ''} low on stock`
  const expiry = EXPIRY.test(a.column)
  return a.kind === 'overdue' ? `${n} past ${expiry ? 'its' : 'the'} ${a.column.toLowerCase()}`.replace('its', a.count > 1 ? 'their' : 'its') : `${n}: ${a.column.toLowerCase()} is close`
}
