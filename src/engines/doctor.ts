// Excel Doctor: deterministic checks that find problems in a sheet and propose fixes.
// Nothing is changed until the user reviews the before/after preview and applies it.
import type { CellValue, Sheet, Workbook } from '@/types'
import { computeSheet, isError, isFormula } from './formula'

export type Severity = 'error' | 'warning' | 'tip'
export interface Issue {
  id: string
  kind: 'required' | 'duplicate-row' | 'duplicate-key' | 'type' | 'whitespace' | 'variant' | 'formula' | 'range' | 'option' | 'email' | 'phone' | 'date' | 'empty-row'
  severity: Severity
  rowId?: string
  columnId?: string
  message: string
  before?: CellValue
  /** A proposed fix. `undefined` means there is no automatic fix; `{ deleteRow: true }` removes the row. */
  fix?: { value: CellValue } | { deleteRow: true }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE = /^\+?[\d\s()-]{7,16}$/

export function levenshtein(a: string, b: string) {
  if (a === b) return 0
  const m = a.length, n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}

export function diagnose(sheet: Sheet, wb?: Workbook): Issue[] {
  const issues: Issue[] = []
  const { values } = computeSheet(sheet, wb)
  let n = 0
  const add = (i: Omit<Issue, 'id'>) => issues.push({ ...i, id: `i${n++}` })

  // Empty and duplicate rows
  const seen = new Map<string, number>()
  sheet.rows.forEach((row, ri) => {
    const inputs = sheet.columns.filter((c) => c.type !== 'formula')
    const sig = inputs.map((c) => String(row.cells[c.id] ?? '').trim().toLowerCase()).join('\u0001')
    if (inputs.every((c) => row.cells[c.id] === null || row.cells[c.id] === undefined || row.cells[c.id] === '')) {
      add({ kind: 'empty-row', severity: 'tip', rowId: row.id, message: `Row ${ri + 1} is empty.`, fix: { deleteRow: true } })
      return
    }
    if (seen.has(sig)) add({ kind: 'duplicate-row', severity: 'warning', rowId: row.id, message: `Row ${ri + 1} is an exact duplicate of row ${seen.get(sig)! + 1}.`, fix: { deleteRow: true } })
    else seen.set(sig, ri)
  })

  sheet.columns.forEach((col, ci) => {
    const keys = new Map<string, number>()
    const variants = new Map<string, Map<string, number>>()
    sheet.rows.forEach((row, ri) => {
      const raw = row.cells[col.id]
      const empty = raw === null || raw === undefined || raw === ''
      const at = `Row ${ri + 1}, ${col.name}`
      if (col.type === 'formula' || isFormula(raw)) {
        const v = values[ri][ci]
        if (isError(v)) add({ kind: 'formula', severity: 'error', rowId: row.id, columnId: col.id, message: `${at}: the formula returns ${v}.` })
        return
      }
      if (empty) {
        if (col.required && !(col.showIf && String(row.cells[col.showIf.columnId] ?? '') !== col.showIf.equals)) add({ kind: 'required', severity: 'error', rowId: row.id, columnId: col.id, message: `${at} is required but empty.` })
        return
      }
      if (typeof raw === 'string') {
        const clean = raw.replace(/\s+/g, ' ').trim()
        if (clean !== raw && col.type !== 'longtext') add({ kind: 'whitespace', severity: 'tip', rowId: row.id, columnId: col.id, message: `${at} has extra spaces.`, before: raw, fix: { value: clean } })
      }
      if (col.type === 'number' || col.type === 'currency') {
        const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/[,₹$\s]/g, '').replace(/^rs\.?/i, ''))
        if (Number.isNaN(num)) add({ kind: 'type', severity: 'error', rowId: row.id, columnId: col.id, message: `${at}: “${raw}” is not a number.`, before: raw })
        else {
          if (typeof raw !== 'number') add({ kind: 'type', severity: 'warning', rowId: row.id, columnId: col.id, message: `${at}: number stored as text.`, before: raw, fix: { value: num } })
          if (col.min !== undefined && num < col.min) add({ kind: 'range', severity: 'error', rowId: row.id, columnId: col.id, message: `${at}: ${num} is below the minimum ${col.min}.`, before: raw })
          if (col.max !== undefined && num > col.max) add({ kind: 'range', severity: 'error', rowId: row.id, columnId: col.id, message: `${at}: ${num} is above the maximum ${col.max}.`, before: raw })
        }
      }
      if (col.type === 'date' && !/^\d{4}-\d{2}-\d{2}/.test(String(raw))) {
        const d = parseLooseDate(String(raw))
        add({ kind: 'date', severity: 'warning', rowId: row.id, columnId: col.id, message: `${at}: “${raw}” is not a recognised date.`, before: raw, fix: d ? { value: d } : undefined })
      }
      if (col.type === 'email' && !EMAIL.test(String(raw).trim())) add({ kind: 'email', severity: 'warning', rowId: row.id, columnId: col.id, message: `${at}: “${raw}” doesn’t look like an email address.`, before: raw })
      if (col.type === 'phone' && !PHONE.test(String(raw).trim())) add({ kind: 'phone', severity: 'warning', rowId: row.id, columnId: col.id, message: `${at}: “${raw}” doesn’t look like a phone number.`, before: raw })
      if (col.type === 'select' && col.options?.length && !col.options.includes(String(raw))) {
        const match = col.options.find((o) => o.toLowerCase() === String(raw).trim().toLowerCase())
        add({ kind: 'option', severity: match ? 'tip' : 'warning', rowId: row.id, columnId: col.id, message: `${at}: “${raw}” is not one of the choices.`, before: raw, fix: match ? { value: match } : undefined })
      }
      if (col.unique) {
        const k = String(raw).trim().toLowerCase()
        if (keys.has(k)) add({ kind: 'duplicate-key', severity: 'error', rowId: row.id, columnId: col.id, message: `${at}: “${raw}” is already used in row ${keys.get(k)! + 1}.` })
        else keys.set(k, ri)
      }
      if ((col.type === 'text' || col.type === 'select') && typeof raw === 'string') {
        const norm = raw.replace(/\s+/g, ' ').trim().toLowerCase()
        if (!variants.has(norm)) variants.set(norm, new Map())
        const m = variants.get(norm)!
        m.set(raw.trim(), (m.get(raw.trim()) ?? 0) + 1)
      }
    })
    // Smart Merge: spellings of the same value that differ only by case, spacing or one typo.
    const groups = [...variants.entries()]
    const canonical = new Map<string, string>()
    for (const [norm, spellings] of groups) {
      const best = [...spellings.entries()].sort((a, b) => b[1] - a[1])[0][0]
      canonical.set(norm, best)
    }
    const norms = groups.map(([k]) => k)
    const counts = new Map(groups.map(([k, s]) => [k, [...s.values()].reduce((a, b) => a + b, 0)]))
    for (let i = 0; i < norms.length; i++) for (let j = 0; j < norms.length; j++) {
      const a = norms[i], b = norms[j]
      if (a === b || a.length < 5 || counts.get(a)! >= counts.get(b)!) continue
      if (levenshtein(a, b) === 1 && !/\d/.test(a + b)) canonical.set(a, canonical.get(b)!)
    }
    sheet.rows.forEach((row, ri) => {
      const raw = row.cells[col.id]
      if (typeof raw !== 'string' || !(col.type === 'text' || col.type === 'select')) return
      const target = canonical.get(raw.replace(/\s+/g, ' ').trim().toLowerCase())
      if (target && target !== raw && target !== raw.replace(/\s+/g, ' ').trim()) add({ kind: 'variant', severity: 'tip', rowId: row.id, columnId: col.id, message: `Row ${ri + 1}, ${col.name}: “${raw}” looks like another spelling of “${target}”.`, before: raw, fix: { value: target } })
    })
  })
  const order: Record<Severity, number> = { error: 0, warning: 1, tip: 2 }
  return issues.sort((a, b) => order[a.severity] - order[b.severity])
}

export function applyFixes(sheet: Sheet, issues: Issue[]): Sheet {
  const deletes = new Set(issues.filter((i) => i.fix && 'deleteRow' in i.fix).map((i) => i.rowId))
  const values = new Map<string, CellValue>()
  for (const i of issues) if (i.fix && 'value' in i.fix && i.rowId && i.columnId) values.set(`${i.rowId}:${i.columnId}`, i.fix.value)
  return {
    ...sheet,
    rows: sheet.rows
      .filter((r) => !deletes.has(r.id))
      .map((r) => {
        let changed = false
        const cells = { ...r.cells }
        for (const c of sheet.columns) {
          const k = `${r.id}:${c.id}`
          if (values.has(k)) { cells[c.id] = values.get(k)!; changed = true }
        }
        return changed ? { ...r, cells, updatedAt: Date.now() } : r
      }),
  }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export function parseLooseDate(s: string): string | null {
  const t = s.trim().toLowerCase()
  const pad = (n: number) => String(n).padStart(2, '0')
  const out = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null)
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t)
  if (m) { const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]); return out(y, Number(m[2]), Number(m[1])) } // Indian D/M/Y
  m = /^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s,-]+(\d{2,4})$/.exec(t)
  if (m && MONTHS.includes(m[2])) { const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]); return out(y, MONTHS.indexOf(m[2]) + 1, Number(m[1])) }
  m = /^([a-z]{3})[a-z]*\s(\d{1,2}),?\s(\d{4})$/.exec(t)
  if (m && MONTHS.includes(m[1])) return out(Number(m[3]), MONTHS.indexOf(m[1]) + 1, Number(m[2]))
  return null
}
