// Pivot tables: group records by one column and total, count or average another. Used by Insert → Pivot
// table and by the assistant ("summary of Amount by Customer").
import { newColumn, newRow, newSheet } from '@/database/repo'
import { computeSheet, type FValue } from '@/engines/formula'
import type { CellStyle, Sheet, Workbook } from '@/types'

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
