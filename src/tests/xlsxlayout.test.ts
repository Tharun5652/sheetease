import { describe, expect, it } from 'vitest'
import { newColumn, newRow, newSheet } from '@/database/repo'
import { workbookToXlsx, xlsxToSheets } from '@/engines/excel'
import { computeSheet } from '@/engines/formula'
import type { Workbook } from '@/types'

function build() {
  const a = newColumn('Item'), b = newColumn('Amount', 'number'), cc = newColumn('Note')
  const rows = [newRow({ [a.id]: 'Pens', [b.id]: 10, [cc.id]: 'x' }), newRow({ [a.id]: 'Books', [b.id]: 32.5, [cc.id]: 'y' }), newRow({ [a.id]: 'Bags (merged across)' })]
  const s1 = newSheet('Data', [a, b, cc], rows)
  s1.styles = {
    [`${rows[0].id}|${a.id}`]: { bold: true, italic: true, color: '#A83B43', fill: '#FFF0DC', h: 'center', wrap: true, border: { bottom: { style: 'thick', color: '#790B13' } } },
    [`${rows[1].id}|${b.id}`]: { numFmt: '0.0%' },
    [`h|${a.id}`]: { fill: '#3D5A80', color: '#FFFFFF', bold: true, size: 14 },
  }
  s1.merges = [{ r1: rows[2].id, c1: a.id, r2: rows[2].id, c2: cc.id }]
  s1.notes = { [`${rows[1].id}|${a.id}`]: { text: 'Check the price', at: 1 } }
  s1.links = { [`${rows[0].id}|${cc.id}`]: 'https://example.com/pens' }
  s1.rowHeights = { [rows[1].id]: 40 }
  s1.hiddenRows = [rows[2].id]
  s1.frozenRows = 1
  s1.showGridlines = false
  s1.page = { paper: 'A3', orientation: 'landscape', margins: { top: 1, bottom: 1, left: 0.5, right: 0.5, header: 0.3, footer: 0.3 }, centerH: true, fit: 'width', scale: 100, printTitles: true, footer: { center: 'Page &[Page] of &[Pages]' } }
  const x = newColumn('Total', 'number')
  const s2 = newSheet('Summary', [x], [newRow({ [x.id]: '=SUM(Data!B2:B4)' })])
  const wb: Workbook = { id: 'w', name: 'Layout', sheets: [s1, s2], createdAt: 0, updatedAt: 0, deletedAt: null, names: [{ name: 'Amounts', ref: 'Data!B2:B4' }] }
  return { wb, a, b, cc, rows }
}

describe('XLSX layout round trip', () => {
  it('keeps formatting, merges, notes, links, sizes, page setup, names and other-sheet formulas', async () => {
    const { wb } = build()
    const blob = await workbookToXlsx(wb, { loadPhoto: async () => undefined })
    const ExcelJS = (await import('exceljs')).default
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(await blob.arrayBuffer())
    const ws = book.getWorksheet('Data')!
    expect(ws.getCell('A2').font?.bold).toBe(true)
    expect(ws.getCell('A2').fill).toMatchObject({ fgColor: { argb: 'FFFFF0DC' } })
    expect(ws.getCell('B3').numFmt).toBe('0.0%')
    expect((ws.model as { merges?: string[] }).merges).toContain('A4:C4')
    expect(ws.pageSetup.paperSize).toBe(8)
    expect(ws.pageSetup.orientation).toBe('landscape')
    expect(ws.headerFooter.oddFooter).toBe('&CPage &P of &N')
    expect(ws.getRow(4).hidden).toBe(true)

    const back = await xlsxToSheets(blob)
    const d = back.sheets[0]
    const [ra, rb, rc] = d.rows
    const [ca, cb, cc] = d.columns
    expect(d.styles?.[`${ra.id}|${ca.id}`]).toMatchObject({ bold: true, italic: true, color: '#A83B43', fill: '#FFF0DC', h: 'center', wrap: true, border: { bottom: { style: 'thick', color: '#790B13' } } })
    expect(d.styles?.[`${rb.id}|${cb.id}`]).toMatchObject({ numFmt: '0.0%' })
    expect(d.styles?.[`h|${ca.id}`]).toMatchObject({ fill: '#3D5A80', size: 14 })
    expect(d.merges).toEqual([{ r1: rc.id, c1: ca.id, r2: rc.id, c2: cc.id }])
    expect(d.notes?.[`${rb.id}|${ca.id}`]?.text).toBe('Check the price')
    expect(d.links?.[`${ra.id}|${cc.id}`]).toBe('https://example.com/pens')
    expect(d.rowHeights?.[rb.id]).toBe(40)
    expect(d.hiddenRows).toEqual([rc.id])
    expect(d.frozenRows).toBe(1)
    expect(d.showGridlines).toBe(false)
    expect(d.page).toMatchObject({ paper: 'A3', orientation: 'landscape', centerH: true, fit: 'width', printTitles: true, footer: { center: 'Page &[Page] of &[Pages]' } })
    expect(d.page?.margins.top).toBe(1)
    expect(back.names).toEqual([{ name: 'Amounts', ref: 'Data!B2:B4' }])
    const s = back.sheets[1]
    expect(s.rows[0].cells[s.columns[0].id]).toBe('=SUM(Data!B2:B4)')
    const fakeWb = { ...wb, sheets: back.sheets, names: back.names }
    expect(computeSheet(s, fakeWb).values[0][0]).toBe(42.5)
  })
})

import { zipInflatedSize } from '@/engines/excel'
describe('import safety', () => {
  it('measures a zip before unpacking and refuses zip bombs', async () => {
    const { zipSync } = await import('fflate')
    const ok = zipSync({ 'a.txt': new TextEncoder().encode('hello world') })
    expect(zipInflatedSize(ok)).toBe(11)
    expect(zipInflatedSize(new Uint8Array([1, 2, 3, 4]))).toBeNull()
    // A small file that claims to expand to 1 GB.
    const bomb = zipSync({ 'big.xml': new Uint8Array(1000) }, { level: 9 })
    const v = new DataView(bomb.buffer)
    for (let i = bomb.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x02014b50) { v.setUint32(i + 24, 1024 ** 3, true); break }
    expect(zipInflatedSize(bomb)).toBe(1024 ** 3)
    await expect(xlsxToSheets(new Blob([bomb]))).rejects.toThrow(/400 MB/)
  })
})
