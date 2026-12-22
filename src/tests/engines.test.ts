import { describe, expect, it } from 'vitest'
import { computeSheet, evaluate, parse, toExcelFormula } from '@/engines/formula'
import { parseEntry } from '@/engines/command'
import { applyFixes, diagnose, parseLooseDate } from '@/engines/doctor'
import { csvToSheet, neutralise, sheetToCsv } from '@/engines/csv'
import { TEMPLATES } from '@/engines/templates'
import { newColumn, newRow, newSheet } from '@/database/repo'
import { workbookToXlsx, xlsxToSheets } from '@/engines/excel'
import { decrypt, encrypt } from '@/engines/backup'

const ctx = { cell: () => null, columnIndex: () => -1, currentRow: 2, lastRow: 1 }
const ev = (f: string) => evaluate(parse(f), ctx)

describe('formula engine', () => {
  it('does exact decimal arithmetic', () => {
    expect(ev('=0.1+0.2')).toBe(0.3)
    expect(ev('=2+3*4')).toBe(14)
    expect(ev('=(2+3)*4')).toBe(20)
    expect(ev('=-2^2')).toBe(4)
    expect(ev('=10%')).toBe(0.1)
    expect(ev('=1/0')).toBe('#DIV/0!')
  })
  it('supports functions and text', () => {
    expect(ev('=ROUND(2.345,2)')).toBe(2.35)
    expect(ev('=IF(3>2,"yes","no")')).toBe('yes')
    expect(ev('="a"&"b"')).toBe('ab')
    expect(ev('=UPPER("sheet")')).toBe('SHEET')
    expect(ev('=NOPE(1)')).toBe('#NAME?')
    expect(ev('=SUM(1,2,3)')).toBe(6)
    expect(ev('=ROUND(1234,-2)')).toBe(1200)
  })
  it('computes a sheet with column and A1 formulas, totals and cycles', () => {
    const q = newColumn('Quantity', 'number')
    const p = newColumn('Price', 'currency')
    const t = newColumn('Total', 'formula', { formula: '=[Quantity]*[Price]' })
    const x = newColumn('Note')
    const s = newSheet('S', [q, p, t, x], [newRow({ [q.id]: 5, [p.id]: 499 }), newRow({ [q.id]: '2', [p.id]: 100.5, [x.id]: '=SUM(C2:C3)' }), newRow({ [x.id]: '=D4' })])
    const c = computeSheet(s)
    expect(c.values[0][2]).toBe(2495)
    expect(c.values[1][2]).toBe(201)
    expect(c.values[1][3]).toBe(2696)
    expect(c.values[2][3]).toBe('#CIRC!')
    expect(c.totals[2]).toBe(2696)
    expect(toExcelFormula('=[Quantity]*[Price]', s.columns, 7)).toBe('A7*B7')
  })
  it('evaluates COUNTIF/SUMIF', () => {
    const a = newColumn('Cat')
    const b = newColumn('Amt', 'number')
    const r = newColumn('R', 'formula', { formula: '=SUMIF(A2:A4,"food",B2:B4)' })
    const s = newSheet('S', [a, b, r], [newRow({ [a.id]: 'Food', [b.id]: 10 }), newRow({ [a.id]: 'Travel', [b.id]: 5 }), newRow({ [a.id]: 'food', [b.id]: 7 })])
    expect(computeSheet(s).values[0][2]).toBe(17)
  })
})

describe('Zero Excel Mode parser', () => {
  it('parses the damaged-stock sentence', () => {
    const [sheet] = TEMPLATES.find((t) => t.id === 'damaged-stock')!.build()
    const r = parseEntry('5 teddy bears at 499, packaging damage', sheet.columns)
    const by = (n: string) => r.cells[sheet.columns.find((c) => c.name === n)!.id]
    expect(by('Quantity')).toBe(5)
    expect(by('Unit price')).toBe(499)
    expect(by('Damage reason')).toBe('Packaging damaged')
    expect(by('Product')).toBe('Teddy bears')
  })
  it('reads explicit fields and Hindi digits', () => {
    const cols = [newColumn('Item', 'text', { required: true }), newColumn('Qty', 'number'), newColumn('Rate', 'currency')]
    const r = parseEntry('rate ४५ qty 3 notebook', cols)
    expect(r.cells[cols[2].id]).toBe(45)
    expect(r.cells[cols[1].id]).toBe(3)
    expect(r.cells[cols[0].id]).toBe('Notebook')
  })
})

describe('Excel Doctor', () => {
  it('finds and fixes problems', () => {
    const name = newColumn('Name', 'text', { required: true })
    const qty = newColumn('Qty', 'number', { min: 0 })
    const s = newSheet('S', [name, qty], [
      newRow({ [name.id]: 'Teddy Bear', [qty.id]: 1 }),
      newRow({ [name.id]: 'Teddy Bear', [qty.id]: 1 }),
      newRow({ [name.id]: ' teddy bear ', [qty.id]: '3' }),
      newRow({ [name.id]: 'Teddy Baer', [qty.id]: -1 }),
      newRow({ [qty.id]: 'abc' }),
    ])
    const issues = diagnose(s)
    const kinds = issues.map((i) => i.kind)
    expect(kinds).toContain('duplicate-row')
    expect(kinds).toContain('required')
    expect(kinds).toContain('type')
    expect(kinds).toContain('range')
    expect(kinds).toContain('whitespace')
    expect(kinds).toContain('variant')
    const fixed = applyFixes(s, issues.filter((i) => i.fix))
    expect(fixed.rows.length).toBe(4)
    expect(fixed.rows[1].cells[qty.id]).toBe(3)
    expect(parseLooseDate('20/12/2026')).toBe('2026-12-20')
    expect(parseLooseDate('5 Jan 2027')).toBe('2027-01-05')
  })
})

describe('CSV', () => {
  it('neutralises formula injection on export and import', () => {
    expect(neutralise('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`)
    expect(neutralise('-12.5')).toBe('-12.5')
    expect(neutralise('@SUM(1)')).toBe("'@SUM(1)")
    const { sheet, warnings } = csvToSheet('Name,Amount\nTea,10\n"=cmd|calc",5\n')
    expect(sheet.columns[1].type).toBe('currency')
    expect(sheet.rows[1].cells[sheet.columns[0].id]).toBe("'=cmd|calc")
    expect(computeSheet(sheet).values[1][0]).toBe("'=cmd|calc")
    expect(warnings.join(' ')).toMatch(/plain text/)
    const out = sheetToCsv({ ...sheet, rows: sheet.rows.map((r) => ({ ...r, cells: { ...r.cells } })) })
    expect(out).toContain("'=cmd|calc")
  })
})

describe('XLSX round trip', () => {
  it('exports real formulas and totals, then imports them back', async () => {
    const [sheet] = TEMPLATES.find((t) => t.id === 'sales')!.build()
    const c = (n: string) => sheet.columns.find((x) => x.name === n)!.id
    sheet.rows.push(newRow({ [c('Item')]: 'Notebook', [c('Qty')]: 10, [c('Rate')]: 45, [c('Discount %')]: 10, [c('GST %')]: '18', [c('Date')]: '2026-12-20' }))
    sheet.rows.push(newRow({ [c('Item')]: 'Pen', [c('Qty')]: 5, [c('Rate')]: 10, [c('Discount %')]: 0, [c('GST %')]: '5', [c('Date')]: '2026-12-20' }))
    const wb = { id: 'w', name: 'Test', sheets: [sheet], createdAt: 0, updatedAt: 0 }
    const blob = await workbookToXlsx(wb, { loadPhoto: async () => undefined })
    expect(blob.size).toBeGreaterThan(1000)
    const ExcelJS = (await import('exceljs')).default
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(await blob.arrayBuffer())
    const ws = book.worksheets[0]
    expect(ws.getCell('I2').value).toMatchObject({ formula: 'ROUND(E2*F2*(1-G2/100),2)', result: 405 })
    expect(ws.getCell('K2').value).toMatchObject({ result: 477.9 })
    expect((ws.getCell('K4').value as { formula: string }).formula).toBe('SUBTOTAL(9,K2:K3)')
    const back = await xlsxToSheets(blob)
    expect(back.sheets[0].rows.length).toBe(3) // two records + the totals row
    expect(back.sheets[0].rows[0].cells[back.sheets[0].columns[8].id]).toBe('=ROUND(E2*F2*(1-G2/100),2)')
    expect(computeSheet(back.sheets[0]).values[0][8]).toBe(405)
  })
  it('rejects files that are not xlsx', async () => {
    await expect(xlsxToSheets(new Blob(['hello']))).rejects.toThrow(/not a valid/)
  })
})

describe('backup encryption', () => {
  it('round-trips with the right passphrase and rejects a wrong one', async () => {
    const data = new TextEncoder().encode('secret records')
    const enc = await encrypt(data, 'correct horse')
    expect(new TextDecoder().decode(await decrypt(enc, 'correct horse'))).toBe('secret records')
    await expect(decrypt(enc, 'wrong')).rejects.toThrow(/Wrong passphrase/)
  }, 20000)
})

describe('lookup and date functions', () => {
  const ctx = (grid: (string | number | null)[][]) => ({
    cell: (c: number, r: number) => grid[r - 1]?.[c] ?? null,
    columnIndex: () => -1,
    currentRow: 2,
    lastRow: grid.length,
  })
  const run = (f: string, grid: (string | number | null)[][]) => evaluate(parse(f), ctx(grid) as never)
  const table = [['Code', 'Name', 'Price'], ['A1', 'Pen', 10], ['B2', 'Book', 45], ['C3', 'Bag', 300]]
  it('VLOOKUP, XLOOKUP, MATCH and INDEX read a table', () => {
    expect(run('=VLOOKUP("B2",A2:C4,3,FALSE)', table)).toBe(45)
    expect(run('=XLOOKUP("Bag",B2:B4,C2:C4)', table)).toBe(300)
    expect(run('=XLOOKUP("Cup",B2:B4,C2:C4,"none")', table)).toBe('none')
    expect(run('=MATCH("Book",B2:B4,0)', table)).toBe(2)
    expect(run('=INDEX(A2:C4,3,2)', table)).toBe('Bag')
  })
  it('lookups follow Excel defaults: approximate unless FALSE/0, wildcards on exact matches', () => {
    const bands = [['Min', 'Grade'], [0, 'F'], [40, 'C'], [60, 'B'], [80, 'A']]
    // VLOOKUP without the 4th argument is a sorted (approximate) lookup in Excel.
    expect(run('=VLOOKUP(72,A2:B5,2)', bands)).toBe('B')
    expect(run('=VLOOKUP(80,A2:B5,2)', bands)).toBe('A')
    expect(run('=VLOOKUP(72,A2:B5,2,TRUE)', bands)).toBe('B')
    expect(run('=VLOOKUP(72,A2:B5,2,FALSE)', bands)).toBe('#N/A')
    expect(run('=VLOOKUP(-5,A2:B5,2)', bands)).toBe('#N/A')
    expect(run('=VLOOKUP(72,A2:B5,3)', bands)).toBe('#REF!')
    // Text approximate match on a sorted list, and wildcard exact matches.
    expect(run('=VLOOKUP("Bz",B2:C4,2)', [['Code', 'Name', 'Price'], ['', 'Bag', 300], ['', 'Book', 45], ['', 'Pen', 10]])).toBe(45)
    expect(run('=VLOOKUP("Bo*",B2:C4,2,FALSE)', table)).toBe(45)
    expect(run('=VLOOKUP("P?n",B2:C4,2,FALSE)', table)).toBe(10)
    expect(run('=VLOOKUP("B~*",B2:C4,2,FALSE)', table)).toBe('#N/A')
    // MATCH: default 1 (ascending), 0 exact, -1 descending.
    expect(run('=MATCH(72,A2:A5)', bands)).toBe(3)
    expect(run('=MATCH(40,A2:A5,0)', bands)).toBe(2)
    expect(run('=MATCH(65,A2:A5,-1)', [['x'], [100], [80], [60], [40]])).toBe(2)
    expect(run('=MATCH("b*",B2:B4,0)', table)).toBe(2)
    // HLOOKUP: same defaults, row checks.
    const row = [[0, 40, 60, 80], ['F', 'C', 'B', 'A']]
    expect(run('=HLOOKUP(65,A1:D2,2)', row)).toBe('B')
    expect(run('=HLOOKUP(60,A1:D2,2,FALSE)', row)).toBe('B')
    expect(run('=HLOOKUP(65,A1:D2,3)', row)).toBe('#REF!')
    expect(run('=HLOOKUP(65,A1:D2,0)', row)).toBe('#VALUE!')
  })
  it('SUMIFS, COUNTIFS and date parts', () => {
    expect(run('=SUMIFS(C2:C4,C2:C4,">20")', table)).toBe(345)
    expect(run('=COUNTIFS(C2:C4,">5",B2:B4,"B*")', table)).toBe(2)
    expect(run('=YEAR("2026-12-20")+MONTH("2026-12-20")+DAY("2026-12-20")', table)).toBe(2058)
    expect(run('=DAYS("2026-12-20","2026-12-01")', table)).toBe(19)
  })
  it('newer functions are exported with the _xlfn prefix', () => {
    expect(toExcelFormula('=XLOOKUP([Name],B2:B4,C2:C4)', [{ name: 'Name' } as never], 5)).toBe('_xlfn.XLOOKUP(A5,B2:B4,C2:C4)')
  })
})
