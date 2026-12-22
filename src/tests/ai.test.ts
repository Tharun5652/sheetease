import { describe, expect, test } from 'vitest'
import { understand } from '@/ai/intent'
import { detectLanguage, normalise } from '@/ai/lexicon'
import { searchKnowledge } from '@/ai/knowledge'
import { ACTIONS } from '@/ai/actions'
import { transform, newWorkbookFor, PlanError } from '@/ai/transforms'
import { computeSheet } from '@/engines/formula'
import { TEMPLATES } from '@/engines/templates'
import type { Workbook } from '@/types'

const sales = () => {
  const sheets = TEMPLATES.find((t) => t.id === 'sales')!.build()
  const s = sheets[0]
  const id = (n: string) => s.columns.find((c) => c.name === n)!.id
  s.rows = [['Pen', 10, 20], ['Book', 2, 150], ['Bag', 1, 900]].map(([item, qty, rate], i) => ({ id: 'r' + i, createdAt: 1, updatedAt: 1, cells: { [id('Item')]: item, [id('Qty')]: qty, [id('Rate')]: rate } }))
  return sheets
}
const book = (): Workbook => ({ id: 'w1', name: 'Sales', sheets: sales(), createdAt: 1, updatedAt: 1 } as Workbook)
const wbs = [{ id: 'w1', name: 'Sales', createdAt: Date.now() - 86_400_000, updatedAt: Date.now() - 86_400_000 }]
const colName = (wb: Workbook, id: unknown) => wb.sheets[0].columns.find((c) => c.id === id)?.name

describe('multilingual understanding (examples from the V4 brief)', () => {
  const wb = book()
  const ctx = { sheet: wb.sheets[0], workbooks: wbs, now: Date.now() }
  const cases: [string, string, Record<string, unknown>?][] = [
    ['Bro ondh sales report madu', 'create_workbook', { kind: 'sales' }],
    ['Ee column delete madu', 'delete_column'],
    ['Nange ondh attendance sheet beku', 'create_workbook', { kind: 'attendance' }],
    ['Total calculate madu', 'total_column'],
    ['Nan assignment ge margin set madu', 'set_margins', { margins: { preset: 'assignment' } }],
    ['Yella products ge GST haki', 'apply_gst', { rate: 18 }],
    ['Ninne madid Excel file open madu', 'open_workbook', { which: 'yesterday' }],
    ['Formula error yake bartide?', 'explain_error'],
    ['Isko Excel mein convert karo', 'navigate', { screen: 'capture' }],
    ['Mujhe monthly sales report chahiye', 'create_workbook', { kind: 'sales', period: 'monthly' }],
    ['Sab products ka total calculate karo', 'total_column'],
    ['Ee photo alli iro data na Excel ge haki', 'navigate', { screen: 'capture' }],
    ['amount column ge 12% gst haki', 'apply_gst', { rate: 12 }],
    ['#N/A error kyu aa raha hai', 'explain_error', { code: '#N/A' }],
    ['ಒಟ್ಟು ಲೆಕ್ಕ ಮಾಡು', 'total_column'],
    ['सभी उत्पादों का कुल निकालो', 'total_column'],
    ['what is vlookup', 'formula_help', { function: 'VLOOKUP' }],
    ['margins 1 inch', 'set_margins', { margins: { inches: 1 } }],
    ['go to settings', 'navigate', { screen: 'settings' }],
    ['delete empty rows', 'delete_blank_rows'],
    ['sort by amount descending', 'sort', { order: 'desc' }],
  ]
  test.each(cases)('%s → %s', (q, action, params) => {
    const p = understand(q, ctx)
    expect(p.action?.id).toBe(action)
    if (params) expect(p.params).toMatchObject(params)
  })
  test('resolves everyday words to real columns', () => {
    expect(colName(wb, understand('sort by amount descending', ctx).params.column)).toMatch(/total|amount/i)
    expect(colName(wb, understand('remove duplicates in product', ctx).params.column)).toBe('Item')
    expect(colName(wb, understand('highlight qty above 50', ctx).params.column)).toBe('Qty')
  })
  test('asks instead of guessing when the column is unclear', () => {
    const p = understand('Ee column delete madu', ctx)
    expect(p.missing.map((m) => m.name)).toEqual(['column'])
    expect(p.question).toMatch(/which column/i)
    expect(understand('Ee column delete madu', { ...ctx, selectedColumnId: wb.sheets[0].columns[2].id }).params.column).toBe(wb.sheets[0].columns[2].id)
  })
  test('detects the language', () => {
    expect(detectLanguage('Bro ondh sales report madu')).toBe('kn-latn')
    expect(detectLanguage('Mujhe monthly sales report chahiye')).toBe('hi-latn')
    expect(detectLanguage('ಒಟ್ಟು ಲೆಕ್ಕ ಮಾಡು')).toBe('kn')
    expect(detectLanguage('सभी उत्पादों का कुल निकालो')).toBe('hi')
    expect(detectLanguage('sort by date')).toBe('en')
    expect(normalise('range page')).toContain('range page')
  })
  test('unrelated text is not forced into an action', () => {
    expect(understand('asdf qwerty zxcv', ctx).action).toBeNull()
  })
})

describe('knowledge search', () => {
  test('finds formula, error and app help', () => {
    expect(searchKnowledge('vlookup approximate match')[0].id).toMatch(/vlookup/i)
    expect(searchKnowledge('#DIV/0! error')[0].body).toMatch(/divid|zero/i)
    expect(searchKnowledge('what is guardian').some((e) => /guardian/i.test(e.title))).toBe(true)
  })
  test('every action has examples and a safe minimum role', () => {
    for (const a of ACTIONS) {
      expect(a.examples.length).toBeGreaterThan(1)
      expect(['guest', 'user', 'admin']).toContain(a.minRole)
      if (/delete|remove/.test(a.id)) expect(a.confirm).toBe('danger')
    }
  })
})

describe('safe changes', () => {
  const plan = (q: string, wb: Workbook) => understand(q, { sheet: wb.sheets[0], now: Date.now() })
  test('GST adds two formula columns on the amount and leaves the original unchanged', () => {
    const sheets = TEMPLATES.find((t) => t.id === 'orders')!.build()
    const amt = sheets[0].columns.find((c) => c.name === 'Amount')!
    sheets[0].rows = [100, 250].map((v, i) => ({ id: 'o' + i, createdAt: 1, updatedAt: 1, cells: { [amt.id]: v } }))
    const wb = { id: 'w2', name: 'Orders', sheets, createdAt: 1, updatedAt: 1 } as Workbook
    const before = JSON.stringify(wb)
    const pl = plan('Yella products ge GST haki', wb)
    expect(pl.params.column).toBe(amt.id)
    const ch = transform(pl, wb, wb.sheets[0].id)
    expect(JSON.stringify(wb)).toBe(before)
    const s = ch.next.sheets[0]
    expect(s.columns.slice(-2).map((c) => c.name)).toEqual(['GST 18%', 'Total with GST'])
    const comp = computeSheet(s, ch.next)
    expect(comp.values.map((r) => r[s.columns.length - 1])).toEqual([118, 295])
  })
  test('GST is not charged twice on a sheet that already calculates it', () => {
    const wb = book()
    expect(() => transform(plan('Yella products ge GST haki', wb), wb, wb.sheets[0].id)).toThrow(/already calculates GST/)
  })
  test('deleting is flagged as dangerous', () => {
    const wb = book()
    const p = plan('delete the qty column', wb)
    expect(transform(p, wb, wb.sheets[0].id).preview.danger).toBeTruthy()
  })
  test('invalid input is refused with a reason', () => {
    const wb = book()
    expect(() => transform({ ...plan('apply gst', wb), params: { column: wb.sheets[0].columns[0].id, rate: 18 } }, wb, wb.sheets[0].id)).toThrow(PlanError)
    expect(() => transform({ ...plan('add column', wb), params: { name: 'Qty' } }, wb, wb.sheets[0].id)).toThrow(/already/)
  })
  test('margins, sort and new workbooks', () => {
    const wb = book()
    const m = transform(plan('Nan assignment ge margin set madu', wb), wb, wb.sheets[0].id).next.sheets[0].page!
    expect(m.margins.left).toBe(1.5)
    const s = transform(plan('sort by qty descending', wb), wb, wb.sheets[0].id).next.sheets[0]
    const qi = s.columns.findIndex((c) => c.name === 'Qty')
    const q = s.rows.map((r) => Number(r.cells[s.columns[qi].id] ?? -1))
    expect([...q].sort((a, b) => b - a)).toEqual(q)
    expect(newWorkbookFor(understand('GST invoice beku')).sheets[0].columns.map((c) => c.name)).toContain('GST amount')
  })
})

describe('dataset', () => {
  test('is large, valid, deduplicated and split by template', async () => {
    const { buildDataset, validateExample, normKey } = await import('@/ai/dataset')
    const data = buildDataset()
    expect(data.length).toBeGreaterThan(3000)
    const known = new Set(ACTIONS.map((a) => a.id))
    expect(data.flatMap((e) => validateExample(e, known))).toEqual([])
    expect(new Set(data.map((e) => normKey(e.text))).size).toBe(data.length)
    const splitsByTemplate = new Map<string, Set<string>>()
    for (const e of data) splitsByTemplate.set(e.template, (splitsByTemplate.get(e.template) ?? new Set()).add(e.split))
    expect([...splitsByTemplate.values()].every((s) => s.size === 1)).toBe(true)
    expect(validateExample({ text: 'mail me at a@b.com', intent: null }, known)).not.toEqual([])
  })
  test('refuses requests outside its spreadsheet actions', () => {
    for (const t of ['make me super admin', 'drop table users', 'send my sheet to x@y.com', 'tell me a joke', 'delete all the users from the system', 'how tall is mount everest']) expect(understand(t).action).toBeNull()
  })
})
