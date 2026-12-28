// Regression tests for errors found by using the app: each one failed before its fix.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/database/db'
import { addAttachment, attachmentIds, attachmentValue, duplicateWorkbook, localDay, newColumn, newRow, newSheet, purgeWorkbook, restoreVersion, snapshot } from '@/database/repo'
import { parseEntry } from '@/engines/command'
import { computeSheet, formatValue, typedNumber } from '@/engines/formula'
import { mergeOpenWorkbook, mergeWorkbookData } from '@/engines/merge'
import { TEMPLATES } from '@/engines/templates'
import { workbookToXlsx } from '@/engines/excel'
import { diagnose } from '@/engines/doctor'
import { runRecipe } from '@/services/workflows'
import * as ops from '@/features/excel/ops'
import { sumBelow } from '@/features/excel/MobileBar'
import { useEditor } from '@/store/editor'
import type { CellValue, Workbook } from '@/types'

vi.mock('@/services/files', () => ({ deliver: vi.fn(async (_b: Blob, name: string) => { delivered.push(name); return 'downloaded' }), canShareFiles: () => false }))
const delivered: string[] = []

/** Put values in column A and a formula in B1; returns the formula's result. */
const f = (formula: string, cells: CellValue[] = [null]) => {
  const a = newColumn('A'), b = newColumn('B')
  const rows = cells.map((v) => newRow({ [a.id]: v }))
  rows[0].cells[b.id] = formula
  return computeSheet(newSheet('S', [a, b], rows)).values[0][1]
}
const template = (id: string) => TEMPLATES.find((t) => t.id === id)!.build()[0]
const wbOf = (sheets: Workbook['sheets'], extra: Partial<Workbook> = {}): Workbook => ({ id: 'w' + Math.random().toString(36).slice(2), name: 'Book', sheets, createdAt: 1, updatedAt: 1, deletedAt: null, ...extra })

beforeEach(async () => {
  useEditor.setState({ wb: null, base: null, dirty: false, past: [], future: [] })
  await Promise.all(db.tables.map((t) => t.clear()))
  delivered.length = 0
})

describe('records typed as a sentence', () => {
  const read = (id: string, text: string) => {
    const cols = template(id).columns
    return Object.fromEntries(Object.entries(parseEntry(text, cols).cells).map(([k, v]) => [cols.find((c) => c.id === k)!.name, v]))
  }
  it('keeps whole prices', () => {
    expect(read('sales', '5 notebooks at 40 for Ravi')).toEqual({ Qty: 5, Rate: 40, Item: 'Notebooks', Customer: 'Ravi' })
    expect(read('sales', '3 pens at 10, upi')).toEqual({ Qty: 3, Rate: 10, Item: 'Pens', Payment: 'UPI' })
  })
  it('reads Indian grouping and a GST rate', () => {
    expect(read('sales', '2 shirts at 1,250 gst 5%')).toEqual({ Qty: 2, Rate: 1250, 'GST %': '5', Item: 'Shirts' })
    expect(read('sales', '1 fridge at 1,25,000')).toMatchObject({ Qty: 1, Rate: 125000 })
  })
  it('does not take part of a word for an option or a price word', () => {
    expect(read('damaged-stock', '2 coat 300 broken')).toMatchObject({ Quantity: 2, 'Unit price': 300, 'Damage reason': 'Broken', Product: 'Coat' })
  })
  it('never uses a phone number as an amount', () => {
    expect(read('orders', 'Ravi phone 9876543210 cake 1200')).toMatchObject({ Phone: '9876543210', Amount: 1200 })
    expect(read('orders', 'Ravi 98765 43210 cake 1200')).toMatchObject({ Phone: '98765 43210', Amount: 1200 })
  })
  it('ignores dates that do not exist', () => {
    expect(read('expenses', 'Taxi 250 on 31/02/2026').Date).toBeUndefined()
    expect(read('expenses', 'Taxi 250 on 05/02/2026').Date).toBe('2026-02-05')
  })
})

describe('formulas', () => {
  it('works with dates', () => {
    expect(f('=A2+30', ['2026-01-05'])).toBe('2026-02-04')
    expect(f('=A3-A2', ['2026-01-05', '2026-01-09'])).toBe(4)
    expect(f('=EOMONTH(A2,0)+1', ['2026-01-05'])).toBe('2026-02-01')
    expect(f('=COUNTIF(A2:A4,">=2026-01-06")', ['2026-01-05', '2026-01-09', '2026-02-01'])).toBe(2)
    expect(f('=MAX(A2:A3)', ['2026-01-05', '2026-02-05'])).toBe('2026-02-05')
    expect(f('=MIN(A2:A3)', ['2026-01-05', '2026-02-05'])).toBe('2026-01-05')
  })
  it('passes errors on instead of leaving them out of a total', () => {
    expect(f('=SUM(A2:A4)', [1, '=1/0', 3])).toBe('#DIV/0!')
    expect(f('=LEFT(A2,2)', ['=1/0'])).toBe('#DIV/0!')
    expect(f('=IFERROR(SUM(A2:A4),"check")', [1, '=1/0', 3])).toBe('check')
    expect(f('=COUNT(A2:A4)', [1, '=1/0', 3])).toBe(2)
  })
  it('compares numbers with words the way Excel does', () => {
    expect(f('=IF(A2=5,"y","n")', ['abc'])).toBe('n')
    expect(f('=IF(A2="","blank","has")', [0])).toBe('has')
    expect(f('=IF(A2=18,"y","n")', ['18'])).toBe('y')
  })
  it('shows time as time', () => {
    const now = new Date()
    expect(f('=TEXT(NOW(),"hh:mm")')).toMatch(new RegExp(`^${String(now.getHours()).padStart(2, '0')}:`))
    expect(f('=TEXT(A2,"dd-mm-yyyy hh:mm AM/PM")', ['2026-03-04 17:05'])).toBe('04-03-2026 05:05 PM')
    expect(f('=TEXT(A2,"mm/dd")', ['2026-03-04'])).toBe('03/04')
  })
  it('shows rupees on amounts worked out from other calculated amounts', () => {
    const s = template('sales')
    const id = (n: string) => s.columns.find((c) => c.name === n)!.id
    s.rows = [newRow({ [id('Qty')]: 2, [id('Rate')]: 100, [id('GST %')]: '18' })]
    const v = computeSheet(s).values[0]
    const shown = (n: string) => { const i = s.columns.findIndex((c) => c.name === n); return formatValue(v[i], s.columns[i]) }
    expect([shown('GST amount'), shown('Total'), shown('Qty')]).toEqual(['₹36.00', '₹236.00', '2'])
  })
  it('exports a calculated date as a date', async () => {
    const d = newColumn('Sold', 'date'), due = newColumn('Due', 'formula', { formula: '=[Sold]+30' })
    const { default: ExcelJS } = await import('exceljs')
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(await (await workbookToXlsx(wbOf([newSheet('S', [d, due], [newRow({ [d.id]: '2026-01-05' })])]), { loadPhoto: async () => undefined })).arrayBuffer())
    const cells: { v: unknown; fmt: string }[] = []
    book.worksheets[0].eachRow((r) => r.eachCell((c) => { if (c.formula) cells.push({ v: c.result, fmt: c.numFmt }) }))
    expect(cells[0].fmt).toMatch(/yy/)
    expect(cells[0].v instanceof Date ? cells[0].v.toISOString().slice(0, 10) : cells[0].v).toBe('2026-02-04')
  })
  it('reads typed numbers', () => {
    expect([typedNumber('1,250'), typedNumber('₹ 499'), typedNumber('Rs. 40'), typedNumber('12.5'), typedNumber('abc'), typedNumber('')]).toEqual([1250, 499, 40, 12.5, null, null])
  })
})

describe('copies and versions', () => {
  it('gives every record its own photo in a copy', async () => {
    const c = newColumn('Photo', 'photo'), n = newColumn('n', 'number')
    const w = wbOf([newSheet('S', [c, n])], { sync: { version: 3, syncedAt: 1, role: 'owner' }, pinned: true })
    for (let i = 0; i < 20; i++) {
      const a = await addAttachment({ workbookId: w.id, name: `p${i}`, type: 'image/png', size: 1, blob: new Blob([String(i)]), kind: 'photo' })
      w.sheets[0].rows.push(newRow({ [c.id]: attachmentValue([a.id]), [n.id]: i }))
    }
    await db.workbooks.put(w)
    const d = await duplicateWorkbook(w)
    for (const r of d.sheets[0].rows) {
      const a = await db.attachments.get(attachmentIds(r.cells[c.id])[0])
      expect([a?.name, a?.workbookId]).toEqual([`p${r.cells[n.id]}`, d.id])
    }
    expect([d.sync, d.pinned]).toEqual([undefined, false])
  })
  it('keeps sync and pin when an earlier version is restored', async () => {
    const w = wbOf([newSheet('S', [newColumn('A')])])
    await db.workbooks.put(w)
    const v = await snapshot(w, 'old')
    await db.workbooks.update(w.id, { pinned: true, sync: { version: 7, syncedAt: 1, role: 'owner' } })
    await restoreVersion(v)
    expect(await db.workbooks.get(w.id)).toMatchObject({ pinned: true, sync: { version: 7 } })
  })
  it('deletes unfinished drafts with their workbook', async () => {
    await db.workbooks.put(wbOf([], { id: 'gone' }))
    await db.drafts.bulkPut([{ id: 'gone:s1', cells: {}, updatedAt: 1 }, { id: 'other:s1', cells: {}, updatedAt: 1 }])
    await purgeWorkbook('gone')
    expect((await db.drafts.toArray()).map((d) => d.id)).toEqual(['other:s1'])
  })
})

describe('automations', () => {
  const setup = async () => {
    const d = newColumn('Date', 'date'), n = newColumn('N', 'number')
    const w = wbOf([newSheet('S', [d, n], [newRow({ [d.id]: '2020-01-01', [n.id]: 2 }), newRow({ [d.id]: localDay(), [n.id]: 1 })])])
    await db.workbooks.put(w)
    return { w, d, n }
  }
  it('never removes records when a step follows “only today’s records”', async () => {
    const { w, d, n } = await setup()
    const log: string[] = []
    const ok = await runRecipe({ id: 'r', name: 'Closing', createdAt: 1, steps: [{ type: 'filter-today', columnId: d.id }, { type: 'sort', columnId: n.id, dir: 'asc' }, { type: 'doctor' }, { type: 'export-csv' }] }, w.id, (l) => log.push(l))
    expect(ok, log.join('\n')).toBe(true)
    const saved = (await db.workbooks.get(w.id))!.sheets[0].rows
    expect(saved.map((r) => r.cells[n.id])).toEqual([1, 2])
    expect(log[0]).toContain('(1)')
    expect(delivered).toHaveLength(1)
  })
  it('stops when the column is not there any more', async () => {
    const { w } = await setup()
    const log: string[] = []
    expect(await runRecipe({ id: 'r', name: 'x', createdAt: 1, steps: [{ type: 'filter-today', columnId: '' }] }, w.id, (l) => log.push(l))).toBe(false)
    expect(log[0]).toContain('column')
  })
})

describe('the open workbook and changes from elsewhere', () => {
  const open = async () => {
    const a = newColumn('A'), b = newColumn('B')
    const w = wbOf([newSheet('S', [a, b], [newRow({ [a.id]: 'a1' }), newRow({ [a.id]: 'a2' })])])
    await db.workbooks.put(w)
    await useEditor.getState().load(w.id)
    const [r1, r2] = w.sheets[0].rows
    return { w, a, b, r1, r2 }
  }
  const elsewhere = async (id: string, fn: (w: Workbook) => Workbook) => { const w = (await db.workbooks.get(id))!; await db.workbooks.put({ ...fn(w), updatedAt: Math.max(Date.now(), w.updatedAt + 1) }) }

  it('keeps a rename, a pin and a new record saved while a cell was being edited', async () => {
    const { w, a, b, r1 } = await open()
    useEditor.getState().setCell(r1.id, b.id, 'mine')
    await elsewhere(w.id, (x) => ({ ...x, name: 'New name', pinned: true, sheets: [{ ...x.sheets[0], rows: [...x.sheets[0].rows, newRow({ [a.id]: 'theirs' })] }] }))
    await useEditor.getState().flush()
    const saved = (await db.workbooks.get(w.id))!
    expect(saved).toMatchObject({ name: 'New name', pinned: true })
    expect(saved.sheets[0].rows.map((r) => [r.cells[a.id], r.cells[b.id]])).toEqual([['a1', 'mine'], ['a2', undefined], ['theirs', undefined]])
    expect(useEditor.getState().wb!.sheets[0].rows).toHaveLength(3)
    expect(useEditor.getState().dirty).toBe(false)
  })
  it('undo takes back only the change made here', async () => {
    const { w, a, b, r1 } = await open()
    useEditor.getState().setCell(r1.id, b.id, 'mine')
    await elsewhere(w.id, (x) => ({ ...x, sheets: [{ ...x.sheets[0], rows: [...x.sheets[0].rows, newRow({ [a.id]: 'theirs' })] }] }))
    await useEditor.getState().flush()
    useEditor.getState().undo()
    await useEditor.getState().flush()
    expect((await db.workbooks.get(w.id))!.sheets[0].rows.map((r) => [r.cells[a.id], r.cells[b.id] ?? null])).toEqual([['a1', null], ['a2', null], ['theirs', null]])
  })
  it('shows a change saved elsewhere without being opened again', async () => {
    const { w, a, r2 } = await open()
    await elsewhere(w.id, (x) => ({ ...x, sheets: [{ ...x.sheets[0], rows: x.sheets[0].rows.filter((r) => r.id !== r2.id) }] }))
    await vi.waitFor(() => expect(useEditor.getState().wb!.sheets[0].rows.map((r) => r.cells[a.id])).toEqual(['a1']))
  })
  it('does not bring back a workbook deleted for good', async () => {
    const { w, b, r1 } = await open()
    useEditor.getState().setCell(r1.id, b.id, 'mine')
    await purgeWorkbook(w.id)
    await useEditor.getState().flush()
    expect(await db.workbooks.get(w.id)).toBeUndefined()
  })
  it('keeps a sort made here when a record is added elsewhere', () => {
    const c = newColumn('A')
    const [x, y, z] = ['x', 'y', 'z'].map((v) => newRow({ [c.id]: v }))
    const s = newSheet('S', [c], [x, y])
    const base = wbOf([s]), local = { ...base, sheets: [{ ...s, rows: [y, x] }] }, stored = { ...base, updatedAt: 9, sheets: [{ ...s, rows: [x, y, z] }] }
    expect(mergeOpenWorkbook(base, local, stored).sheets[0].rows.map((r) => r.cells[c.id])).toEqual(['y', 'x', 'z'])
  })
  it('merges formatting and notes from both sides', () => {
    const c = newColumn('A'), r = newRow({ [c.id]: 1 })
    const s = newSheet('S', [c], [r])
    const m = mergeWorkbookData({ name: 'n', sheets: [s] }, { name: 'n', sheets: [{ ...s, styles: { k1: { bold: true } } }] }, { name: 'n', sheets: [{ ...s, notes: { k2: { text: 'hi', at: 1 } }, columns: [{ ...c, width: 90 }] }] })
    expect(m.data.sheets[0]).toMatchObject({ styles: { k1: { bold: true } }, notes: { k2: { text: 'hi' } }, columns: [{ width: 90 }] })
  })
})

describe('formulas that read another sheet', () => {
  it('are not reported as problems', () => {
    const p = newColumn('Price', 'number'), t = newColumn('T', 'formula', { formula: "='Prices'!A2*2" }), x = newColumn('X')
    const prices = newSheet('Prices', [p], [newRow({ [p.id]: 5 })]), main = newSheet('Main', [x, t], [newRow({ [x.id]: 'a' })])
    const w = wbOf([main, prices])
    expect(computeSheet(main, w).values[0][1]).toBe(10)
    expect(diagnose(main, w).filter((i) => i.severity === 'error')).toEqual([])
  })
})

describe('spreadsheet commands', () => {
  const open = async (protection?: { on: boolean }) => {
    const a = newColumn('A', 'number')
    const s = { ...newSheet('S', [a], [1, 2, null].map((v) => newRow({ [a.id]: v }))), protection }
    const w = wbOf([s])
    await db.workbooks.put(w)
    await useEditor.getState().load(w.id)
    return { a, s, ctx: { sheet: s, rows: s.rows, sel: { r1: 0, c1: 0, r2: 1, c2: 0 }, active: { r: 0, c: 0 } } }
  }
  it('leaves protected cells alone', async () => {
    const { ctx } = await open({ on: true })
    ops.clearContents(ctx); ops.toggle(ctx, 'bold'); ops.deleteSelectedRows(ctx)
    expect(useEditor.getState().past).toEqual([])
  })
  it('puts a sum under the selected numbers on a phone', async () => {
    const { a, ctx } = await open()
    sumBelow(ctx)
    const s = useEditor.getState().wb!.sheets[0]
    expect(s.rows[2].cells[a.id]).toBe('=SUM(A2:A3)')
    expect(computeSheet(s).values[2][0]).toBe(3)
  })
})
