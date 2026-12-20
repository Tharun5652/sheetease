import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { newColumn, newRow, newSheet } from '@/database/repo'
import { buildPivot, compareWorkbooks, goalSeek, removeDuplicates, sortRecords, textToColumns } from '@/features/excel/ops'
import { computeSheet } from '@/engines/formula'
import { useEditor } from '@/store/editor'
import type { Workbook } from '@/types'

const item = newColumn('Item'), city = newColumn('City'), amt = newColumn('Amount', 'number')
function wbOf() {
  const rows = [
    newRow({ [item.id]: 'Pen', [city.id]: 'Pune', [amt.id]: 10 }),
    newRow({ [item.id]: 'Book', [city.id]: 'Delhi', [amt.id]: 40 }),
    newRow({ [item.id]: 'Pen', [city.id]: 'Delhi', [amt.id]: 15 }),
    newRow({ [item.id]: 'Pen', [city.id]: 'Pune', [amt.id]: 10 }),
  ]
  const sheet = newSheet('Sales', [item, city, amt], rows)
  const wb: Workbook = { id: 'w', name: 'Book', sheets: [sheet], createdAt: 0, updatedAt: 0, deletedAt: null }
  useEditor.setState({ wb, sheetId: sheet.id, past: [], future: [], dirty: false })
  return wb
}
const cur = () => useEditor.getState().wb!.sheets[0]

describe('Data tools', () => {
  beforeEach(() => { wbOf() })
  it('sorts by several levels and keeps blanks last', () => {
    sortRecords(cur(), [{ colId: item.id, dir: 'asc' }, { colId: amt.id, dir: 'desc' }])
    expect(cur().rows.map((r) => `${r.cells[item.id]}${r.cells[amt.id]}`)).toEqual(['Book40', 'Pen15', 'Pen10', 'Pen10'])
  })
  it('removes duplicate records by chosen columns', () => {
    expect(removeDuplicates(cur(), [item.id, city.id, amt.id])).toBe(1)
    expect(cur().rows.length).toBe(3)
    expect(removeDuplicates(cur(), [item.id])).toBe(1)
    expect(cur().rows.length).toBe(2)
  })
  it('splits text into columns', () => {
    const s = cur()
    useEditor.getState().updateSheet((x) => ({ ...x, rows: x.rows.map((r, i) => ({ ...r, cells: { ...r.cells, [item.id]: i === 0 ? 'Blue Pen' : 'Red Book' } })) }))
    expect(textToColumns(cur(), item.id, ' ', ['Colour', 'Thing'])).toBeGreaterThan(0)
    const after = cur()
    expect(after.columns.length).toBe(s.columns.length + 1)
    const ci = after.columns.findIndex((c) => c.name === 'Thing')
    expect(after.rows[0].cells[after.columns[ci].id]).toBe('Pen')
  })
  it('builds a pivot table with sums by row and column', () => {
    const p = buildPivot(cur(), { rowColId: item.id, colColId: city.id, valueColId: amt.id, agg: 'sum' })
    const v = computeSheet(p).values
    const names = p.columns.map((c) => c.name)
    const pen = v.find((r) => r[0] === 'Pen')!
    expect(pen[names.indexOf('Pune')]).toBe(20)
    expect(pen[names.indexOf('Delhi')]).toBe(15)
  })
  it('Goal Seek finds the input that gives the target', () => {
    const x = newColumn('x', 'number'), y = newColumn('y', 'formula', { formula: '=[x]*[x]+3' })
    const r = newRow({ [x.id]: 1 })
    const s = newSheet('G', [x, y], [r])
    const res = goalSeek(s, undefined, { rowId: r.id, colId: y.id }, { rowId: r.id, colId: x.id }, 52)
    expect(res.ok).toBe(true)
    expect(res.value!).toBeCloseTo(7, 5)
  })
  it('compares two workbooks cell by cell', () => {
    const a = wbOf()
    const b = structuredClone(a)
    b.sheets[0].rows[1].cells[amt.id] = 45
    b.sheets[0].columns[1] = { ...b.sheets[0].columns[1], name: 'Town' }
    const d = compareWorkbooks(a, b)
    expect(d.diffs).toContainEqual({ sheet: 'Sales', cell: 'C3', before: '40', after: '45' })
    expect(d.diffs).toContainEqual({ sheet: 'Sales', cell: 'B1', before: 'City', after: 'Town' })
  })
})
