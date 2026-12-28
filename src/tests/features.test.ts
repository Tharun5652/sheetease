// The features added after the audit: bills, alerts, analytics by period and import into a sheet.
import { describe, expect, it } from 'vitest'
import { alertsFor, alertText } from '@/engines/alerts'
import { analyse, bucketOf, forChart, periodRange } from '@/engines/analytics'
import { csvToSheet } from '@/engines/csv'
import { matchColumns, planImport } from '@/engines/importmap'
import { amountInWords, billProblems, billRows, billTotals, draftFromRows, EMPTY_PROFILE, numberCells, upiLink, validGstin, type BusinessProfile } from '@/engines/invoice'
import { TEMPLATES } from '@/engines/templates'
import { computeSheet, isError } from '@/engines/formula'
import { newColumn, newRow, newSheet } from '@/database/repo'
import type { CellValue, Sheet } from '@/types'

const template = (id: string, rows: Record<string, CellValue>[] = []) => {
  const s = TEMPLATES.find((t) => t.id === id)!.build()[0]
  return { ...s, rows: rows.map((r) => newRow(Object.fromEntries(Object.entries(r).map(([k, v]) => [s.columns.find((c) => c.name === k)!.id, v])))) }
}
const col = (s: Sheet, n: string) => s.columns.find((c) => c.name === n)!
const seller: BusinessProfile = { ...EMPTY_PROFILE, name: 'Asha Stores', gstin: '27AAPFU0939F1ZV', upi: 'asha@okbank' }

describe('bills', () => {
  const sheet = () => template('sales', [
    { Date: '2026-12-01', 'Invoice no.': 'A-1', Customer: 'Ravi', Item: 'Pen', Qty: 10, Rate: 10, 'Discount %': 10, 'GST %': '18' },
    { Date: '2026-12-01', 'Invoice no.': 'A-1', Customer: 'Ravi', Item: 'Book', Qty: 1, Rate: 99.99, 'GST %': '5' },
    { Date: '2026-12-02', Customer: 'Meena', Item: 'Bag', Qty: 1, Rate: 500, 'GST %': '18' },
  ])
  it('checks a GSTIN', () => {
    expect([validGstin('27AAPFU0939F1ZV'), validGstin('27AAPFU0939F1ZX'), validGstin('99AAPFU0939F1ZV'), validGstin('')]).toEqual([true, false, false, false])
  })
  it('puts records with the same number on one bill, with the sheet’s own totals', () => {
    const s = sheet()
    const rows = billRows(s, [s.rows[0].id])
    expect(rows).toHaveLength(2)
    const b = draftFromRows(s, rows, undefined, seller, '2026-12-28')
    expect(b).toMatchObject({ number: 'A-1', date: '2026-12-01', customer: 'Ravi', place: '27' })
    expect(b.lines.map((l) => [l.item, l.qty, l.rate, l.discount, l.gst])).toEqual([['Pen', 10, 10, 10, 18], ['Book', 1, 99.99, 0, 5]])
    const t = billTotals(b, seller)
    const totals = computeSheet(s).values.slice(0, 2).reduce((n, v) => n + (v[s.columns.indexOf(col(s, 'Total'))] as number), 0)
    expect(t.total).toBeCloseTo(totals, 2)
    expect(t.taxes).toEqual([{ rate: 5, taxable: 99.99, cgst: 2.5, sgst: 2.5, igst: 0 }, { rate: 18, taxable: 90, cgst: 8.1, sgst: 8.1, igst: 0 }])
  })
  it('uses IGST for another state, and takes GST out of inclusive prices', () => {
    const s = sheet()
    const b = { ...draftFromRows(s, [s.rows[2]], undefined, seller, '2026-12-28'), place: '29' }
    expect(billTotals(b, seller).taxes[0]).toMatchObject({ igst: 90, cgst: 0, sgst: 0 })
    const inc = billTotals({ ...b, inclusive: true }, seller)
    expect([inc.subtotal, inc.tax, inc.total]).toEqual([423.73, 76.27, 500])
  })
  it('charges no GST without a GSTIN, and says so', () => {
    const s = sheet(), plain = { ...seller, gstin: '' }
    const b = draftFromRows(s, [s.rows[2]], undefined, plain, '2026-12-28')
    expect(billTotals(b, plain)).toMatchObject({ total: 500, tax: 0, withGst: false })
    expect(billProblems(b, plain)).toMatchObject({ stop: [], note: [expect.stringContaining('GSTIN')] })
    expect(billProblems({ ...b, number: 'a number that is too long' }, plain).stop).toHaveLength(1)
  })
  it('takes the advance off an order', () => {
    const s = template('orders', [{ Customer: 'Ravi', Item: 'Cake', Amount: 1200.4, 'Advance paid': 200 }])
    const b = { ...draftFromRows(s, s.rows, undefined, { ...seller, gstin: '' }, '2026-12-28'), roundOff: true }
    expect(billTotals(b, { ...seller, gstin: '' })).toMatchObject({ total: 1200, round: -0.4, due: 1000 })
    expect([b.number, b.lines[0].rate, b.customer]).toEqual(['INV-1', 1200.4, 'Ravi'])
  })
  it('writes the UPI link the way the specification asks', () => {
    expect(upiLink(seller, 1000, 'Bill A-1')).toBe('upi://pay?pa=asha@okbank&pn=Asha%20Stores&am=1000.00&cu=INR&tn=Bill%20A-1')
  })
  it('says the amount in words', () => {
    expect(amountInWords(125040.5)).toBe('Rupees One Lakh Twenty Five Thousand Forty and Fifty Paise Only')
    expect(amountInWords(10000000)).toBe('Rupees One Crore Only')
    expect(amountInWords(0)).toBe('Rupees Zero Only')
  })
  it('writes the number only into empty cells', () => {
    const s = sheet()
    expect(numberCells(s, [s.rows[0]])).toBeNull()
    expect(numberCells(s, [s.rows[2]])).toEqual({ colId: col(s, 'Invoice no.').id, rowIds: [s.rows[2].id] })
    // "Invoice no." allows no repeats, so it is not filled for several records.
    expect(numberCells(s, s.rows)).toBeNull()
  })
})

describe('alerts', () => {
  const now = new Date(2026, 11, 28)
  it('finds stock at or under the reorder level', () => {
    const s = template('inventory', [{ Product: 'Pen', 'In stock': 2, 'Reorder level': 5 }, { Product: 'Bag', 'In stock': 9, 'Reorder level': 5 }, { Product: 'New', 'In stock': 0 }])
    const a = alertsFor(s, undefined, now)
    expect(a).toMatchObject([{ kind: 'stock', count: 1, names: ['Pen'] }])
    expect(alertText(a[0])).toBe('1 item low on stock')
  })
  it('finds overdue and coming dates, and forgets what is settled', () => {
    const s = template('khata', [
      { Customer: 'Late', 'Credit given': 100, 'Due date': '2026-12-20' }, { Customer: 'Soon', 'Credit given': 100, 'Due date': '2026-12-30' }, { Customer: 'Later', 'Credit given': 100, 'Due date': '2027-02-01' },
      { Customer: 'Settled', 'Credit given': 100, 'Due date': '2026-12-20', Settled: true }, { Customer: 'Paid', 'Credit given': 100, 'Payment received': 100, 'Due date': '2026-12-20' },
    ])
    expect(alertsFor(s, undefined, now).map((a) => [a.kind, a.names])).toEqual([['overdue', ['Late']], ['soon', ['Soon']]])
  })
  it('stays quiet for a delivered order and a plain date column', () => {
    expect(alertsFor(template('orders', [{ Customer: 'A', Amount: 5, 'Deliver by': '2026-12-01', Status: 'Delivered' }]), undefined, now)).toEqual([])
    expect(alertsFor(template('expenses', [{ Date: '2026-12-01', Amount: 5 }]), undefined, now)).toEqual([])
  })
})

describe('analytics', () => {
  const s = template('expenses', [...Array.from({ length: 15 }, (_, i) => ({ Date: `2026-12-${String(i + 1).padStart(2, '0')}`, Description: `Item ${i}`, Category: i % 2 ? 'Food' : 'Travel', Amount: 10 })), { Date: '2026-03-31', Description: 'old', Category: 'Food', Amount: 1000 }])
  it('totals every record, not only the twelve largest groups', () => {
    const a = analyse(s, undefined, { group: col(s, 'Description'), measure: col(s, 'Amount'), agg: 'sum' })
    expect([a.total, a.groups.length, a.records]).toEqual([1150, 16, 16])
    const chart = forChart(a, false, 'sum')
    expect(chart).toHaveLength(12)
    expect(chart.reduce((n, g) => n + g.value, 0)).toBe(1150)
  })
  it('counts records, averages, and keeps to a period', () => {
    const range = { column: col(s, 'Date'), ...periodRange('fy', new Date(2026, 11, 28))! }
    expect([range.from, range.to]).toEqual(['2026-04-01', '2027-03-31'])
    expect(analyse(s, undefined, { group: col(s, 'Category'), measure: null, agg: 'count', range })).toMatchObject({ total: 15, records: 15 })
    expect(analyse(s, undefined, { group: col(s, 'Category'), measure: col(s, 'Amount'), agg: 'average', range }).total).toBe(10)
    expect(analyse(s, undefined, { group: col(s, 'Date'), measure: col(s, 'Amount'), agg: 'sum', bucket: 'month' }).groups.map((g) => [g.name, g.value])).toEqual([['Mar 2026', 1000], ['Dec 2026', 150]])
  })
  it('starts weeks on Monday', () => {
    expect([bucketOf('2026-12-28', 'week').key, bucketOf('2026-12-27', 'week').key]).toEqual(['2026-12-28', '2026-12-21'])
  })
})

describe('adding records from a file', () => {
  it('matches columns, converts values and leaves out what is there already', () => {
    const s = template('orders', [{ 'Order date': '2026-12-01', Customer: 'Ravi', Phone: '9876543210', Item: 'Cake', Amount: 1200, Status: 'New' }])
    const file = csvToSheet('Date,Customer name,Mobile,Product,Total,Status,Balance,Area\n01-12-2026,Ravi,9876543210,Cake,"1,200",new,0,North\n05-12-2026,Meena,9000000001,Bread,"₹2,500",Delivered,0,South\n06-12-2026,Asha,,Bun,lots,Lost,0,').sheet
    const m = matchColumns(file.columns, s.columns)
    const to = Object.fromEntries(file.columns.map((c) => [c.name, m[c.id] === 'new' ? 'new' : s.columns.find((x) => x.id === m[c.id])?.name ?? null]))
    expect(to).toEqual({ Date: 'Order date', 'Customer name': 'Customer', Mobile: 'Phone', Product: 'Item', Total: 'Amount', Status: 'Status', Balance: null, Area: 'new' })
    const noArea = { ...m, [file.columns[7].id]: null }
    const p = planImport(file, s, noArea, { skipDuplicates: true })
    expect([p.rows.length, p.duplicates, p.columns.length, p.doubtful]).toEqual([2, 1, 0, 2])
    expect(p.rows[0].cells).toMatchObject({ [col(s, 'Order date').id]: '2026-12-05', [col(s, 'Amount').id]: 2500, [col(s, 'Status').id]: 'Delivered', [col(s, 'Phone').id]: '9000000001' })
    expect(p.rows[1].unverified).toEqual([col(s, 'Amount').id, col(s, 'Status').id])
    expect(planImport(file, s, m, { skipDuplicates: false }).columns.map((c) => c.name)).toEqual(['Area'])
  })
  it('uses a no-repeats column to find records that are there', () => {
    const code = newColumn('Code', 'text', { unique: true }), n = newColumn('N', 'number')
    const t = newSheet('T', [code, n], [newRow({ [code.id]: 'A1', [n.id]: 1 })])
    const file = csvToSheet('Code,N\nA1,5\nB2,6\nB2,7').sheet
    expect(planImport(file, t, matchColumns(file.columns, t.columns), { skipDuplicates: true })).toMatchObject({ duplicates: 2, rows: [{ cells: { [n.id]: 6 } }] })
  })
})

describe('templates', () => {
  it('calculate without errors once filled in', () => {
    for (const t of TEMPLATES) for (const s of t.build()) {
      const cells = Object.fromEntries(s.columns.filter((c) => c.type !== 'formula' && c.type !== 'photo').map((c) => [c.id, c.type === 'number' ? 30 : c.type === 'currency' ? 100 : c.type === 'date' ? '2026-12-01' : c.type === 'select' ? c.options![0] : c.type === 'checkbox' ? true : 'x']))
      const errors = computeSheet({ ...s, rows: [newRow(cells)] }).values[0].filter(isError)
      expect(errors, t.name).toEqual([])
    }
  })
})
