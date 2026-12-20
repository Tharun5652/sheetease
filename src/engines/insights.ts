// Smart insights: on-device statistics that describe a sheet in plain sentences.
import type { Sheet } from '@/types'
import { computeSheet, formatValue } from './formula'

export interface Insight {
  title: string
  detail: string
  tone: 'info' | 'good' | 'warn'
}

export function insightsFor(sheet: Sheet): Insight[] {
  const out: Insight[] = []
  if (!sheet.rows.length) return [{ title: 'No records yet', detail: 'Add a few records and SheetEase will summarise them here.', tone: 'info' }]
  const { values, totals } = computeSheet(sheet)
  out.push({ title: `${sheet.rows.length.toLocaleString('en-IN')} records`, detail: `in ${sheet.columns.length} columns.`, tone: 'info' })
  sheet.columns.forEach((c, ci) => {
    const nums = values.map((r) => r[ci]).filter((v): v is number => typeof v === 'number')
    if (nums.length >= 3 && (c.type === 'number' || c.type === 'currency' || c.type === 'formula')) {
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length
      const sd = Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length)
      if (totals[ci] !== null) out.push({ title: `${c.name}: ${formatValue(totals[ci], c.type === 'formula' ? undefined : c)} in total`, detail: `Average ${formatValue(Math.round(mean * 100) / 100, c.type === 'formula' ? undefined : c)} per record; highest ${formatValue(Math.max(...nums), c.type === 'formula' ? undefined : c)}.`, tone: 'info' })
      if (sd > 0) {
        const outliers = values.map((r, ri) => ({ v: r[ci], ri })).filter((x) => typeof x.v === 'number' && Math.abs(((x.v as number) - mean) / sd) > 2.5)
        if (outliers.length) out.push({ title: `Unusual ${c.name.toLowerCase()} values`, detail: `Row${outliers.length > 1 ? 's' : ''} ${outliers.slice(0, 5).map((o) => o.ri + 1).join(', ')} ${outliers.length > 1 ? 'are' : 'is'} far from the usual range. Worth a second look.`, tone: 'warn' })
      }
    }
    if (c.type === 'select' || (c.type === 'text' && c.remember)) {
      const counts = new Map<string, number>()
      values.forEach((r) => r[ci] !== null && r[ci] !== '' && counts.set(String(r[ci]), (counts.get(String(r[ci])) ?? 0) + 1))
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])
      if (top.length > 1) out.push({ title: `Most common ${c.name.toLowerCase()}: ${top[0][0]}`, detail: `${top[0][1]} of ${values.length} records (${Math.round((top[0][1] / values.length) * 100)}%). Next: ${top[1][0]} (${top[1][1]}).`, tone: 'info' })
    }
    const missing = sheet.rows.filter((r) => c.type !== 'formula' && (r.cells[c.id] === null || r.cells[c.id] === undefined || r.cells[c.id] === '')).length
    if (missing && c.required) out.push({ title: `${missing} record${missing > 1 ? 's' : ''} missing ${c.name.toLowerCase()}`, detail: 'This field is required. Excel Doctor can list them.', tone: 'warn' })
  })
  const unverified = sheet.rows.filter((r) => r.unverified?.length).length
  if (unverified) out.push({ title: `${unverified} record${unverified > 1 ? 's' : ''} need a check`, detail: 'They were read from a photo, voice or a sentence and haven’t been confirmed yet.', tone: 'warn' })
  else out.push({ title: 'All values confirmed', detail: 'No automatically extracted values are waiting for review.', tone: 'good' })
  return out
}
