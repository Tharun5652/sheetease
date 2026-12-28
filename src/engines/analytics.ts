// Group and total the records of a sheet for the Analytics page: by any column, over a period,
// with dates put together by day, week, month or year. Runs on the device, on computed values.
import type { Column, Sheet, Workbook } from '@/types'
import { localDay } from '@/database/repo'
import { computeSheet, formatValue, isError } from './formula'

export type Measure = 'sum' | 'average' | 'count' | 'min' | 'max'
export type Bucket = 'day' | 'week' | 'month' | 'year'
export type Period = 'all' | 'today' | '7d' | '30d' | 'month' | 'last-month' | 'fy' | 'custom'

export const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'fy', label: 'This financial year (Apr–Mar)' },
  { value: 'custom', label: 'Choose dates' },
]

/** First and last day of a period, both included. */
export function periodRange(p: Period, now = new Date()): { from: string; to: string } | null {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate()
  const day = (yy: number, mm: number, dd: number) => localDay(new Date(yy, mm, dd))
  if (p === 'today') return { from: localDay(now), to: localDay(now) }
  if (p === '7d') return { from: day(y, m, d - 6), to: localDay(now) }
  if (p === '30d') return { from: day(y, m, d - 29), to: localDay(now) }
  if (p === 'month') return { from: day(y, m, 1), to: day(y, m + 1, 0) }
  if (p === 'last-month') return { from: day(y, m - 1, 1), to: day(y, m, 0) }
  if (p === 'fy') { const s = m >= 3 ? y : y - 1; return { from: day(s, 3, 1), to: day(s + 1, 3, 0) } }
  return null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)

/** The bucket a day falls in: a key that sorts by time, and a label to show. Weeks start on Monday. */
export function bucketOf(date: string, by: Bucket): { key: string; label: string } {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  if (by === 'year') return { key: String(y), label: String(y) }
  if (by === 'month') return { key: date.slice(0, 7), label: `${MONTHS[m - 1]} ${y}` }
  const t = new Date(Date.UTC(y, m - 1, d))
  if (by === 'week') t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7))
  const key = t.toISOString().slice(0, 10)
  const label = `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}${by === 'week' ? '' : ` ${t.getUTCFullYear()}`}`
  return { key, label: by === 'week' ? `Week of ${label}` : label }
}

export interface AnalysisOptions {
  group: Column
  /** The column to add up; null counts records. */
  measure: Column | null
  agg: Measure
  bucket?: Bucket
  /** Keep only records whose date is inside the range. */
  range?: { column: Column; from: string; to: string } | null
}
export interface Analysis {
  groups: { key: string; name: string; value: number; records: number }[]
  /** Over every record in the period, not only the groups drawn on the chart. */
  total: number
  records: number
  /** Cells left out because their formula shows an error. */
  errors: number
}

export function analyse(sheet: Sheet, wb: Workbook | undefined, o: AnalysisOptions): Analysis {
  const { values } = computeSheet(sheet, wb)
  const gi = sheet.columns.findIndex((c) => c.id === o.group.id)
  const mi = o.measure ? sheet.columns.findIndex((c) => c.id === o.measure!.id) : -1
  const di = o.range ? sheet.columns.findIndex((c) => c.id === o.range!.column.id) : -1
  const map = new Map<string, { name: string; list: number[]; records: number }>()
  const all: number[] = []
  let records = 0, errors = 0
  for (const r of values) {
    if (o.range) {
      const d = r[di]
      if (!isDay(d) || d.slice(0, 10) < o.range.from || d.slice(0, 10) > o.range.to) continue
    }
    records++
    const g = r[gi]
    const b = o.group.type === 'date' && isDay(g) ? bucketOf(g, o.bucket ?? 'day') : null
    const name = b?.label ?? (formatValue(g, o.group).trim() || '(blank)')
    // "Cash" and "cash " are the same group.
    const key = b?.key ?? name.toLowerCase()
    const e = map.get(key) ?? { name, list: [], records: 0 }
    e.records++
    const v = mi >= 0 ? r[mi] : 1
    if (isError(v)) errors++
    if (typeof v === 'number') { e.list.push(v); all.push(v) }
    map.set(key, e)
  }
  const agg = (l: number[], n: number) => {
    if (o.agg === 'count' || mi < 0) return n
    if (!l.length) return 0
    const sum = l.reduce((a, x) => a + x, 0)
    const v = o.agg === 'sum' ? sum : o.agg === 'average' ? sum / l.length : l.reduce((a, x) => (o.agg === 'min' ? Math.min(a, x) : Math.max(a, x)))
    return Number((Math.round((v + Number.EPSILON) * 100) / 100).toPrecision(15))
  }
  const groups = [...map.entries()].map(([key, e]) => ({ key, name: e.name, value: agg(e.list, e.records), records: e.records }))
  if (o.group.type === 'date') groups.sort((a, b) => (a.name === '(blank)' ? 1 : b.name === '(blank)' ? -1 : a.key.localeCompare(b.key)))
  else groups.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
  return { groups, total: agg(all, records), records, errors }
}

/** What fits on a chart: the largest groups, with the rest added together (when adding makes sense). */
export function forChart(a: Analysis, isDate: boolean, agg: Measure, max = 12) {
  if (isDate) return a.groups.filter((g) => g.name !== '(blank)').slice(-60)
  if (a.groups.length <= max) return a.groups
  const top = a.groups.slice(0, max - 1), rest = a.groups.slice(max - 1)
  if (agg !== 'sum' && agg !== 'count') return a.groups.slice(0, max)
  return [...top, { key: '__other', name: `Other (${rest.length})`, value: Math.round(rest.reduce((s, g) => s + g.value, 0) * 100) / 100, records: rest.reduce((s, g) => s + g.records, 0) }]
}
