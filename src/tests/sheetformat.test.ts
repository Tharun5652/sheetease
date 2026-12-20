import { describe, expect, it } from 'vitest'
import { adjustFormulaForStructure, applyBorders, applyStyle, conditionalStyles, deleteRowsKeepingRefs, fillSeries, formatWithNumFmt, insertColumns, insertRows, merge, mergeAt, shiftFormula, unmerge, valuesLostByMerge } from '@/engines/sheetformat'
import { computeSheet } from '@/engines/formula'
import type { Sheet, Workbook } from '@/types'

const sheet = (): Sheet => ({
  id: 's', name: 'Sales',
  columns: [{ id: 'a', name: 'Item', type: 'text' }, { id: 'b', name: 'Qty', type: 'number' }, { id: 'c', name: 'Note', type: 'text' }],
  rows: [1, 2, 3, 4].map((n) => ({ id: `r${n}`, cells: { a: `Item ${n}`, b: n * 10 }, createdAt: 0, updatedAt: 0 })),
})

describe('number formats', () => {
  it('formats like Excel', () => {
    expect(formatWithNumFmt(1234567.891, '#,##0.00')).toBe('12,34,567.89')
    expect(formatWithNumFmt(1234567.891, '#,##0.00', false)).toBe('1,234,567.89')
    expect(formatWithNumFmt(1234.5, '"₹"#,##0.00')).toBe('₹1,234.50')
    expect(formatWithNumFmt(-1234.5, '"₹"#,##0.00')).toBe('-₹1,234.50')
    expect(formatWithNumFmt(0.256, '0%')).toBe('26%')
    expect(formatWithNumFmt(0.25678, '0.00%')).toBe('25.68%')
    expect(formatWithNumFmt(3.14159, '0.000')).toBe('3.142')
    expect(formatWithNumFmt(12345, '0.00E+00')).toBe('1.23E+04')
    expect(formatWithNumFmt(-50, '#,##0;(#,##0)')).toBe('(50)')
    expect(formatWithNumFmt('2026-12-20', 'dd-mm-yyyy')).toBe('20-12-2026')
    expect(formatWithNumFmt('2026-12-20', 'd mmmm yyyy')).toBe('20 December 2026')
    expect(formatWithNumFmt('2026-12-20', 'ddd, dd-mmm-yy')).toBe('Sun, 20-Dec-26')
    expect(formatWithNumFmt('2026-12-20 14:05', 'hh:mm')).toBe('14:05')
    expect(formatWithNumFmt(46376, 'dd-mm-yyyy')).toBe('20-12-2026')
    expect(formatWithNumFmt(5, 'General')).toBe('5')
    expect(formatWithNumFmt('abc', '#,##0')).toBe('abc')
  })
})

describe('styles and merges', () => {
  it('applies and clears styles over an area', () => {
    let s = applyStyle(sheet(), { rowIds: ['r1', 'r2'], colIds: ['a', 'b'] }, { bold: true, fill: '#FFF0DC' })
    expect(Object.keys(s.styles!)).toHaveLength(4)
    s = applyStyle(s, { rowIds: ['r1'], colIds: ['a'] }, { bold: false, fill: undefined })
    expect(s.styles!['r1|a']).toBeUndefined()
    s = applyBorders(s, { rowIds: ['r1', 'r2'], colIds: ['a', 'b'] }, 'outside', { style: 'medium', color: '#790B13' })
    expect(s.styles!['r1|a'].border).toEqual({ top: { style: 'medium', color: '#790B13' }, left: { style: 'medium', color: '#790B13' } })
    expect(s.styles!['r2|b'].border).toEqual({ bottom: { style: 'medium', color: '#790B13' }, right: { style: 'medium', color: '#790B13' } })
  })
  it('merges, finds and unmerges', () => {
    const area = { rowIds: ['r1', 'r2'], colIds: ['a', 'b'] }
    expect(valuesLostByMerge(sheet(), area)).toBe(3)
    let s = merge(sheet(), area, true)
    expect(s.rows[1].cells.b).toBeNull()
    expect(s.rows[0].cells.a).toBe('Item 1')
    expect(mergeAt(s, 'r1', 'a')).toMatchObject({ rows: 2, cols: 2, anchor: true })
    expect(mergeAt(s, 'r2', 'b')).toMatchObject({ anchor: false })
    expect(s.styles!['r1|a']).toMatchObject({ h: 'center' })
    s = unmerge(s, { rowIds: ['r2'], colIds: ['b'] })
    expect(s.merges).toEqual([])
  })
})

describe('formula references', () => {
  it('shifts relative references and keeps absolute ones', () => {
    expect(shiftFormula('=A2*$B$2+B$1+$C3', 1, 1)).toBe('=B3*$B$2+C$1+$C4')
    expect(shiftFormula('=SUM(A2:A5)&"A2"', 2, 0)).toBe('=SUM(A4:A7)&"A2"')
    expect(shiftFormula("=Stock!A2+'My sheet'!B2", 1, 0)).toBe("=Stock!A3+'My sheet'!B3")
    expect(shiftFormula('=A2', -5, 0)).toBe('=#REF!')
  })
  it('adjusts references when rows and columns move', () => {
    expect(adjustFormulaForStructure('=SUM(B2:B5)', 'row', 3, 1, 'S', 'S')).toBe('=SUM(B2:B6)')
    expect(adjustFormulaForStructure('=B4+B2', 'row', 3, -1, 'S', 'S')).toBe('=B3+B2')
    expect(adjustFormulaForStructure('=B3', 'row', 3, -1, 'S', 'S')).toBe('=#REF!')
    expect(adjustFormulaForStructure('=C2', 'col', 1, 1, 'S', 'S')).toBe('=D2')
    expect(adjustFormulaForStructure('=Other!C2+C2', 'col', 1, 1, 'Other', 'S')).toBe('=Other!D2+C2')
  })
  it('keeps totals right after inserting and deleting records', () => {
    const s = sheet()
    s.rows[0].cells.c = '=SUM(B3:B5)'
    let wb: Workbook = { id: 'w', name: 'W', sheets: [s], createdAt: 0, updatedAt: 0 }
    wb = insertRows(wb, 's', 1, [{ id: 'new', cells: { b: 1000 }, createdAt: 0, updatedAt: 0 }])
    expect(wb.sheets[0].rows[0].cells.c).toBe('=SUM(B4:B6)')
    expect(computeSheet(wb.sheets[0]).values[0][2]).toBe(90)
    wb = deleteRowsKeepingRefs(wb, 's', ['r3'])
    expect(wb.sheets[0].rows[0].cells.c).toBe('=SUM(B4:B5)')
    expect(computeSheet(wb.sheets[0]).values[0][2]).toBe(60)
    wb = insertColumns(wb, 's', 0, [{ id: 'z', name: 'New', type: 'text' }])
    expect(wb.sheets[0].rows[0].cells.c).toBe('=SUM(C4:C5)')
  })
})

describe('fill series', () => {
  it('continues patterns', () => {
    expect(fillSeries([1, 3], 3)).toEqual([5, 7, 9])
    expect(fillSeries([5], 2)).toEqual([6, 7])
    expect(fillSeries(['2026-01-30', '2026-01-31'], 2)).toEqual(['2026-02-01', '2026-02-02'])
    expect(fillSeries(['Mon'], 3)).toEqual(['Tue', 'Wed', 'Thu'])
    expect(fillSeries(['January', 'March'], 2)).toEqual(['May', 'July'])
    expect(fillSeries(['Item 09'], 2)).toEqual(['Item 10', 'Item 11'])
    expect(fillSeries(['=A2*2'], 2)).toEqual(['=A3*2', '=A4*2'])
    expect(fillSeries(['x', 'y'], 3)).toEqual(['x', 'y', 'x'])
  })
})

describe('conditional formatting', () => {
  it('highlights, scales and bars', () => {
    const s = sheet()
    s.rows[1].cells.a = 'Item 1'
    s.conditional = [
      { id: '1', colIds: ['b'], type: 'greater', value: '25', style: { fill: '#f00' } },
      { id: '2', colIds: ['a'], type: 'duplicate', style: { bold: true } },
      { id: '3', colIds: ['b'], type: 'dataBar', style: {} },
    ]
    const m = conditionalStyles(s, computeSheet(s).values)
    expect(m.get('r3|b')?.style?.fill).toBe('#f00')
    expect(m.get('r1|b')?.style).toBeUndefined()
    expect(m.get('r1|a')?.style?.bold).toBe(true)
    expect(m.get('r3|a')?.style).toBeUndefined()
    expect(m.get('r4|b')?.bar).toBe(1)
    expect(m.get('r2|b')?.bar).toBe(0.5)
  })
})

import { duplicateSheet as dupSheet, moveSheet as mvSheet } from '@/engines/sheetformat'
import { newColumn, newRow, newSheet } from '@/database/repo'
describe('sheet management', () => {
  it('duplicates a sheet with new row ids and remapped formatting', () => {
    const a = newColumn('A')
    const r = newRow({ [a.id]: 'x' })
    const s = { ...newSheet('One', [a], [r]), styles: { [`${r.id}|${a.id}`]: { bold: true }, [`h|${a.id}`]: { italic: true } }, merges: [{ r1: r.id, c1: a.id, r2: r.id, c2: a.id }] }
    const d = dupSheet(s, 'Two')
    expect(d.id).not.toBe(s.id)
    expect(d.rows[0].id).not.toBe(r.id)
    expect(d.rows[0].cells[a.id]).toBe('x')
    expect(d.styles?.[`${d.rows[0].id}|${a.id}`]).toEqual({ bold: true })
    expect(d.styles?.[`h|${a.id}`]).toEqual({ italic: true })
    expect(d.merges?.[0].r1).toBe(d.rows[0].id)
    const wb = { id: 'w', name: 'w', sheets: [s, d], createdAt: 0, updatedAt: 0, deletedAt: null }
    expect(mvSheet(wb, d.id, -1).sheets.map((x) => x.name)).toEqual(['Two', 'One'])
    expect(mvSheet(wb, s.id, -1)).toBe(wb)
  })
})
