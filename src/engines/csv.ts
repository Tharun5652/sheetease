import Papa from 'papaparse'
import type { CellValue, Sheet, Workbook } from '@/types'
import { computeSheet, formatValue } from './formula'
import { newColumn, newRow, newSheet } from '@/database/repo'

/**
 * CSV formula-injection protection (OWASP): a cell starting with = + - @ tab or CR is
 * prefixed with an apostrophe so spreadsheet apps show it as text instead of running it.
 * Plain negative numbers are left alone.
 */
export function neutralise(value: string): string {
  if (/^-?\d+(\.\d+)?$/.test(value)) return value
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

export function sheetToCsv(sheet: Sheet, hidden: Set<string> = new Set(), wb?: Workbook): string {
  const { values } = computeSheet(sheet, wb)
  const cols = sheet.columns.map((c, i) => ({ c, i })).filter(({ c }) => !hidden.has(c.id) && c.type !== 'photo')
  const data = [cols.map(({ c }) => neutralise(c.name))]
  values.forEach((row) => data.push(cols.map(({ c, i }) => neutralise(c.type === 'currency' && typeof row[i] === 'number' ? String(row[i]) : formatValue(row[i], c.type === 'currency' ? undefined : c)))))
  return '\ufeff' + Papa.unparse(data)
}

export function csvToSheet(text: string, name = 'Imported'): { sheet: Sheet; warnings: string[] } {
  const warnings: string[] = []
  const res = Papa.parse<string[]>(text.replace(/^\ufeff/, ''), { skipEmptyLines: 'greedy' })
  if (res.errors.length) warnings.push(`${res.errors.length} line(s) had formatting problems and were read as well as possible.`)
  const [header = [], ...body] = res.data
  if (body.length > 50000) warnings.push('Only the first 50,000 rows were imported.')
  const columns = header.slice(0, 200).map((h, i) => newColumn(String(h).trim().replace(/^'/, '') || `Column ${i + 1}`))
  let neutralised = 0
  const rows = body.slice(0, 50000).map((line) => {
    const cells: Record<string, CellValue> = {}
    columns.forEach((c, i) => {
      let v: string = (line[i] ?? '').trim()
      // Never turn imported text into a live formula: a leading apostrophe marks literal text,
      // exactly as in Excel.
      if (v.startsWith('=')) { v = "'" + v; neutralised++ }
      cells[c.id] = v === '' ? null : /^-?\d+(\.\d+)?$/.test(v) && !/^0\d/.test(v) ? Number(v) : v
    })
    return newRow(cells, 'import')
  })
  columns.forEach((c) => {
    const vals = rows.map((r) => r.cells[c.id]).filter((v) => v !== null)
    if (vals.length && vals.every((v) => typeof v === 'number')) c.type = /price|amount|cost|total|rate|value/i.test(c.name) ? 'currency' : 'number'
    else if (vals.length && vals.every((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))) c.type = 'date'
  })
  if (neutralised) warnings.push(`${neutralised} cell(s) that looked like formulas were imported as plain text for safety.`)
  return { sheet: { ...newSheet(name, columns, rows), showTotals: false }, warnings }
}
