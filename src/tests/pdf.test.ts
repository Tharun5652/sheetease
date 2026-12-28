import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { tableFrom, type TextBit } from '@/engines/pdfTable'
import { buildPdf } from '@/services/pdfTools'

const line = (y: number, ...cells: [number, string][]): TextBit[] => cells.map(([x, s]) => ({ x, y, s, w: s.length * 5 }))
async function sample(n: number) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < n; i++) d.addPage([300 + i, 400]).drawText(`Page ${i + 1}`, { x: 20, y: 200, font: f })
  return { kind: 'pdf' as const, name: 'a.pdf', bytes: await d.save() }
}
describe('PDF tools', () => {
  it('finds rows and columns, an empty cell, and a heading repeated on page 2', () => {
    const head: [number, string][] = [[20, 'Date'], [100, 'Item'], [220, 'Amount']]
    const page1 = [...line(700, [20, 'Shop report 2026']), ...line(680, ...head), ...line(660, [20, '01/12/2026'], [100, 'Teddy'], [130, 'bear'], [225, '499.00']), ...line(640, [20, '02/12/2026'], [225, '20.00'])]
    const page2 = [...line(700, ...head), ...line(680, [20, '03/12/2026'], [100, 'Pens'], [225, '40.00'])]
    expect(tableFrom([page1, page2])).toEqual([['Date', 'Item', 'Amount'], ['01/12/2026', 'Teddy bear', '499.00'], ['02/12/2026', '', '20.00'], ['03/12/2026', 'Pens', '40.00']])
  })
  it('returns nothing for plain text', () => { expect(tableFrom([line(700, [20, 'Just a letter'])])).toEqual([]) })
  it('joins, reorders, repeats and turns pages', async () => {
    const out = await PDFDocument.load(await buildPdf([await sample(2), await sample(3)], [{ source: 1, page: 2, turn: 90 }, { source: 0, page: 0, turn: 0 }], { numbers: true }))
    expect(out.getPages().map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([[302, 90], [300, 0]])
  })
})
