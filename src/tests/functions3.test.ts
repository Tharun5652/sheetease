// Phase 3 functions, checked against the values Microsoft documents for Excel.
import { describe, expect, it } from 'vitest'
import { computeSheet, evaluate, parse, SUPPORTED_FUNCTIONS } from '@/engines/formula'
import type { Sheet, Workbook } from '@/types'
import { FUNCTION_INFO } from '@/engines/functionInfo'

const ctx = { cell: () => null, columnIndex: () => -1, currentRow: 2, lastRow: 1 }
const ev = (f: string) => evaluate(parse(f), ctx)
const near = (f: string, want: number, digits = 2) => expect(ev(f) as number).toBeCloseTo(want, digits)

describe('maths', () => {
  it('rounding, integers and trigonometry', () => {
    expect(ev('=GCD(24,36)')).toBe(12)
    expect(ev('=LCM(4,6)')).toBe(12)
    expect(ev('=COMBIN(8,2)')).toBe(28)
    expect(ev('=PERMUT(100,3)')).toBe(970200)
    expect(ev('=MROUND(10,3)')).toBe(9)
    expect(ev('=EVEN(1.5)')).toBe(2)
    expect(ev('=ODD(1.5)')).toBe(3)
    expect(ev('=ODD(3)')).toBe(3)
    expect(ev('=TRUNC(-8.9)')).toBe(-8)
    expect(ev('=QUOTIENT(-10,3)')).toBe(-3)
    expect(ev('=FACT(5)')).toBe(120)
    expect(ev('=SIGN(-4)')).toBe(-1)
    expect(ev('=LOG(8,2)')).toBe(3)
    expect(ev('=SUMSQ(3,4)')).toBe(25)
    near('=DEGREES(PI())', 180, 9)
    near('=ATAN2(1,1)', Math.PI / 4, 9)
    expect(ev('=SUBTOTAL(9,2,3,4)')).toBe(9)
    expect(ev('=SUBTOTAL(1,2,4)')).toBe(3)
    expect(ev('=LN(0)')).toBe('#NUM!')
  })
})

describe('statistics', () => {
  it('spread and position', () => {
    near('=STDEV.S(2,4,4,4,5,5,7,9)', 2.13809, 4)
    expect(ev('=STDEV.P(2,4,4,4,5,5,7,9)')).toBe(2)
    near('=VAR.S(1,2,3,4)', 1.66667, 4)
    expect(ev('=MODE(1,2,2,3)')).toBe(2)
    expect(ev('=MODE(1,2,3)')).toBe('#N/A')
    near('=GEOMEAN(4,5,8,7,11,4,3)', 5.476987, 5)
    near('=HARMEAN(4,5,8,7,11,4,3)', 5.028376, 5)
    near('=AVEDEV(4,5,6,7,5,4,3)', 1.020408, 5)
    expect(ev('=DEVSQ(4,5,8,7,11,4,3)')).toBe(48)
  })
  it('percentiles, ranks and regression', () => {
    const s: Sheet = { id: 's', name: 'S', columns: [{ id: 'a', name: 'A', type: 'number' }, { id: 'b', name: 'B', type: 'number' }, { id: 'f', name: 'F', type: 'text' }], rows: [] }
    const ys = [3, 2, 4, 5, 6], xs = [9, 7, 12, 15, 17]
    s.rows = ys.map((y, i) => ({ id: `r${i}`, cells: { a: y, b: xs[i] }, createdAt: 0, updatedAt: 0 }))
    s.rows[0].cells.f = '=CORREL(A2:A6,B2:B6)'
    s.rows[1].cells.f = '=PERCENTILE.INC(A2:A6,0.3)'
    s.rows[2].cells.f = '=QUARTILE(B2:B6,1)'
    s.rows[3].cells.f = '=RANK.EQ(4,A2:A6)'
    s.rows[4].cells.f = '=SLOPE(A2:A6,B2:B6)'
    const v = computeSheet(s).values
    expect(v[0][2] as number).toBeCloseTo(0.997054486, 6)
    expect(v[1][2] as number).toBeCloseTo(3.2, 6)
    expect(v[2][2]).toBe(9)
    expect(v[3][2]).toBe(3)
    expect(v[4][2] as number).toBeCloseTo(0.4, 1)
  })
})

describe('text and logic', () => {
  it('works like Excel', () => {
    expect(ev('=TEXTBEFORE("Red riding hood","hood")')).toBe('Red riding ')
    expect(ev('=TEXTAFTER("Red riding hood","Red ")')).toBe('riding hood')
    expect(ev('=EXACT("Word","word")')).toBe(false)
    expect(ev('=CHAR(65)')).toBe('A')
    expect(ev('=CODE("A")')).toBe(65)
    expect(ev('=REPLACE("abcdefghijk",6,5,"*")')).toBe('abcde*k')
    expect(ev('=FIXED(1234.567,1)')).toBe('1,234.6')
    expect(ev('=NUMBERVALUE("2.500,27",",",".")')).toBe(2500.27)
    expect(ev('=XOR(TRUE,FALSE)')).toBe(true)
    expect(ev('=XOR(TRUE,TRUE)')).toBe(false)
    expect(ev('=CHOOSE(2,"a","b","c")')).toBe('b')
    expect(ev('=ISEVEN(4)')).toBe(true)
    expect(ev('=ISNA(NA())')).toBe(true)
  })
})

describe('dates and times', () => {
  it('works like Excel', () => {
    expect(ev('=WEEKNUM("2012-03-09")')).toBe(10)
    expect(ev('=ISOWEEKNUM("2012-03-09")')).toBe(10)
    near('=YEARFRAC("2012-01-01","2012-07-30")', 0.58055556, 6)
    expect(ev('=DAYS360("2011-01-30","2011-12-31")')).toBe(330)
    expect(ev('=WORKDAY("2008-10-01",151)')).toBe('2009-04-30')
    expect(ev('=WORKDAY("2008-10-01",-1)')).toBe('2008-09-30')
    expect(ev('=HOUR("15:45")')).toBe(15)
    expect(ev('=MINUTE("3:45 pm")')).toBe(45)
    expect(ev('=TIME(16,48,10)')).toBe('16:48:10')
    expect(ev('=DATEVALUE("2008-08-22")')).toBe(39682)
    expect(ev('=DATEVALUE("22/08/2008")')).toBe(39682)
  })
})

describe('financial', () => {
  it('matches the Excel documentation examples', () => {
    near('=PMT(0.08/12,10,10000)', -1037.03)
    near('=FV(0.06/12,10,-200,-500,1)', 2581.40)
    near('=PV(0.08/12,12*20,500)', -59777.15)
    near('=NPV(0.1,-10000,3000,4200,6800)', 1188.44)
    near('=RATE(48,-200,8000)', 0.0077014, 6)
    near('=NPER(0.12/12,-100,-1000,10000,1)', 59.6738657, 5)
    near('=IPMT(0.1/12,1,36,8000)', -66.67)
    near('=PPMT(0.1/12,1,24,2000)', -75.62)
    near('=CUMIPMT(0.09/12,360,125000,13,24,0)', -11135.23)
    near('=CUMPRINC(0.09/12,360,125000,13,24,0)', -934.11)
    near('=SLN(30000,7500,10)', 2250)
    expect(ev('=DDB(2400,300,10,1)')).toBe(480)
    near('=DDB(2400,300,10,2)', 384)
    near('=EFFECT(0.0525,4)', 0.05354267, 7)
    near('=NOMINAL(0.053543,4)', 0.05250032, 7)
  })
  it('IRR, XNPV and XIRR on ranges', () => {
    const cf = [-10000, 2750, 4250, 3250, 2750]
    const dates = ['2008-01-01', '2008-03-01', '2008-10-30', '2009-02-15', '2009-04-01']
    const s: Sheet = { id: 's', name: 'S', columns: [{ id: 'v', name: 'V', type: 'number' }, { id: 'd', name: 'D', type: 'date' }, { id: 'f', name: 'F', type: 'text' }], rows: cf.map((v, i) => ({ id: `r${i}`, cells: { v, d: dates[i] }, createdAt: 0, updatedAt: 0 })) }
    s.rows[0].cells.f = '=XNPV(0.09,A2:A6,B2:B6)'
    s.rows[1].cells.f = '=XIRR(A2:A6,B2:B6)'
    s.rows[2].cells.f = '=IRR(A2:A6)'
    const v = computeSheet(s).values
    expect(v[0][2] as number).toBeCloseTo(2086.65, 1)
    expect(v[1][2] as number).toBeCloseTo(0.373362535, 6)
    expect(v[2][2] as number).toBeCloseTo(0.11541, 4)
  })
})

function table(): Sheet {
  const names = ['Pen', 'Book', 'Pen', 'Bag', 'Book']
  const qty = [5, 2, 3, 1, 4]
  return {
    id: 's1', name: 'Stock',
    columns: [{ id: 'n', name: 'Item', type: 'text' }, { id: 'q', name: 'Qty', type: 'number' }, { id: 'x', name: 'Out', type: 'text' }, { id: 'y', name: 'Out2', type: 'text' }],
    rows: names.map((n, i) => ({ id: `r${i}`, cells: { n, q: qty[i] }, createdAt: 0, updatedAt: 0 })),
  }
}

describe('dynamic arrays spill into empty cells', () => {
  it('UNIQUE, SORT, FILTER and SEQUENCE', () => {
    const s = table()
    s.rows[0].cells.x = '=UNIQUE(A2:A6)'
    let v = computeSheet(s).values
    expect(v.map((r) => r[2])).toEqual(['Pen', 'Book', 'Bag', null, null])
    s.rows[0].cells.x = '=SORT(A2:B6,2,-1)'
    v = computeSheet(s).values
    expect(v.map((r) => [r[2], r[3]])).toEqual([['Pen', 5], ['Book', 4], ['Pen', 3], ['Book', 2], ['Bag', 1]])
    s.rows[0].cells.x = '=FILTER(A2:A6,B2:B6>2)'
    v = computeSheet(s).values
    expect(v.map((r) => r[2])).toEqual(['Pen', 'Pen', 'Book', null, null])
    s.rows[0].cells.x = '=SEQUENCE(3)'
    s.rows[4].cells.y = '=SUM(C2:C6)'
    v = computeSheet(s).values
    expect(v[4][3]).toBe(6) // formulas see spilled values
  })
  it('gives #SPILL! when the cells below are not empty', () => {
    const s = table()
    s.rows[0].cells.x = '=UNIQUE(A2:A6)'
    s.rows[1].cells.x = 'typed'
    expect(computeSheet(s).values[0][2]).toBe('#SPILL!')
  })
})

describe('workbook references', () => {
  const wb = (): Workbook => {
    const stock = table()
    const report: Sheet = { id: 's2', name: 'Monthly Report', columns: [{ id: 't', name: 'Total', type: 'text' }], rows: [{ id: 'z', cells: {}, createdAt: 0, updatedAt: 0 }] }
    return { id: 'w', name: 'W', sheets: [stock, report], createdAt: 0, updatedAt: 0, names: [{ name: 'Quantities', ref: "'Stock'!B2:B6" }, { name: 'Table', ref: 'Stock!A2:B6' }] }
  }
  it('reads other sheets and named ranges', () => {
    const w = wb()
    w.sheets[1].rows[0].cells.t = "=SUM(Stock!B2:B6)+'Stock'!B2"
    expect(computeSheet(w.sheets[1], w).values[0][0]).toBe(20)
    w.sheets[1].rows[0].cells.t = '=SUM(Quantities)'
    expect(computeSheet(w.sheets[1], w).values[0][0]).toBe(15)
    w.sheets[1].rows[0].cells.t = '=VLOOKUP("Bag",Table,2,FALSE)'
    expect(computeSheet(w.sheets[1], w).values[0][0]).toBe(1)
    w.sheets[1].rows[0].cells.t = '=SUM(Nope)'
    expect(computeSheet(w.sheets[1], w).values[0][0]).toBe('#NAME?')
    w.sheets[1].rows[0].cells.t = '=Missing!A1'
    expect(computeSheet(w.sheets[1], w).values[0][0]).toBe('#REF!')
  })
  it('detects circular references across sheets', () => {
    const w = wb()
    w.sheets[1].rows[0].cells.t = "=Stock!C2"
    w.sheets[0].rows[0].cells.x = "='Monthly Report'!A2"
    expect(computeSheet(w.sheets[1], w).values[0][0]).toBe('#CIRC!')
  })
})

it('supports at least 200 functions', () => {
  expect(SUPPORTED_FUNCTIONS.length).toBeGreaterThanOrEqual(200)
})

it('every supported function has a description, and every description a function', () => {
  expect(SUPPORTED_FUNCTIONS.filter((f) => !FUNCTION_INFO[f])).toEqual([])
  expect(Object.keys(FUNCTION_INFO).filter((f) => !SUPPORTED_FUNCTIONS.includes(f))).toEqual([])
})
