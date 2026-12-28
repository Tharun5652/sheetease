import { describe, expect, it } from 'vitest'
import { alterDesign, designSheet, templateFor } from '@/engines/designer'
import { computeSheet } from '@/engines/formula'
import { newRow, newSheet } from '@/database/repo'

const names = (t: string) => designSheet(t).columns.map((c) => c.name)

describe('sheet designer', () => {
  it('makes exactly the columns that were asked for, with or without commas', () => {
    const d = designSheet('create a excel for the damage report, serial number product photo image')
    expect(d.name).toBe('Damage report')
    expect(d.columns.map((c) => [c.name, c.type])).toEqual([['Serial number', 'formula'], ['Product', 'text'], ['Photo', 'photo']])
    expect(d.suggestions).toContain('Damage reason')
    expect(names('Create an excel sheet for damage report with serial number, product, photo and price')).toEqual(['Serial number', 'Product', 'Photo', 'Price'])
    expect(names('damage report serial number product name quantity price photo')).toEqual(['Serial number', 'Product name', 'Quantity', 'Price', 'Total', 'Photo'])
  })
  it('understands everyday wording, slips and lists it has never seen', () => {
    expect(names('Track bakery orders with date, customer, phone, item, quantity, price, payment mode and status')).toEqual(['Date', 'Customer', 'Phone', 'Item', 'Quantity', 'Price', 'Total', 'Payment mode', 'Status'])
    expect(names('sheet with prodct name, quantiy, mobile no')).toEqual(['Product name', 'Quantity', 'Phone'])
    expect(names('make a sheet with name, phone and amount')).toEqual(['Name', 'Phone', 'Amount'])
    expect(names('columns: fabric type, thread shade, customer phone, delivery date')).toEqual(['Fabric type', 'Thread shade', 'Customer phone', 'Delivery date'])
    expect(names('stock list with price and quantity')[0]).toBe('Product')
  })
  it('starts from the usual columns when only the purpose is given', () => {
    expect(names('visitor register')).toContain('Purpose')
    expect(names('expense sheet with photo')).toEqual(expect.arrayContaining(['Amount', 'Photo']))
    expect(templateFor(designSheet('I need a damaged stock report'))).toBe('damaged-stock')
    expect(templateFor(designSheet('damage report with product, photo'))).toBeUndefined()
    expect(designSheet('blah blah').columns).toEqual([])
  })
  it('reads Hindi, Kannada and mixed requests', () => {
    expect(names('attendance sheet beku with name, date, phone')).toEqual(['Name', 'Date', 'Phone'])
    expect(names('ek excel banao with naam, mobile number aur rakam')).toEqual(['Name', 'Mobile number', 'Amount'])
    expect(designSheet('columns: दिनांक, नाम, राशि').columns.map((c) => c.type)).toEqual(expect.arrayContaining(['text', 'currency']))
    expect(designSheet('ಹಾಜರಾತಿ ಹಾಳೆ ಬೇಕು').purpose).toBe('attendance')
  })
  it('works out serial numbers, totals, balances and percentages', () => {
    const check = (text: string, input: Record<string, unknown>, want: Record<string, unknown>) => {
      const d = designSheet(text)
      const at = (n: string) => d.columns.findIndex((c) => c.name === n)
      const row = () => newRow(Object.fromEntries(Object.entries(input).map(([k, v]) => [d.columns[at(k)].id, v as never])))
      const { values } = computeSheet(newSheet('S', d.columns, [row(), row()]))
      for (const [k, v] of Object.entries(want)) expect(values[1][at(k)], k).toBe(v)
    }
    check('serial number, product, quantity, price, gst, total', { Quantity: 2, Price: 100, 'GST %': '18' }, { 'Serial number': 2, Total: 236 })
    check('fees register with student, fees, paid, balance', { Fees: 5000, Paid: 1500 }, { Balance: 3500 })
    check('stock with product, opening stock, received, sold, in stock', { 'Opening stock': 10, Received: 5, Sold: 3 }, { 'In stock': 12 })
    check('marks sheet with student, marks, maximum marks, percentage', { Marks: 45, 'Maximum marks': 60 }, { Percentage: 75 })
  })
  it('keeps the title and the number of rows', () => {
    const d = designSheet('make a sheet called Toy Shop Damage with product, photo and 20 rows')
    expect(d.name).toBe('Toy Shop Damage'); expect(d.rows).toBe(20); expect(d.columns.map((c) => c.name)).toEqual(['Product', 'Photo'])
  })
  it('changes the design when asked', () => {
    let d = designSheet('damage report with serial number, product, photo')
    const go = (t: string) => { const r = alterDesign(d, t); expect(r.problem, t).toBeUndefined(); d = r.design; return r }
    go('add price and quantity after product')
    expect(d.columns.map((c) => c.name)).toEqual(['Serial number', 'Product', 'Price', 'Quantity', 'Total', 'Photo'])
    go('rename product to toy name'); expect(d.columns[1].name).toBe('Toy name')
    go('remove the photo column and add shop name'); expect(d.columns.map((c) => c.name)).toEqual(['Serial number', 'Toy name', 'Price', 'Quantity', 'Total', 'Shop name'])
    go('move shop to first'); expect(d.columns[0].name).toBe('Shop name')
    go('add status'); go('status choices are new, sent, closed'); expect(d.columns.at(-1)?.options).toEqual(['New', 'Sent', 'Closed'])
    go('make shop required'); expect(d.columns[0].required).toBe(true)
    go('call it Toy damage'); expect(d.name).toBe('Toy damage')
    go('change price to number'); expect(d.columns.find((c) => c.name === 'Price')?.type).toBe('number')
    go('add warranty card number'); expect(d.columns.at(-1)?.name).toBe('Warranty card number')
    go('photo add madu'); expect(d.columns.at(-1)?.type).toBe('photo')
  })
  it('says so when it does not understand, and changes nothing', () => {
    const d = designSheet('damage report with product, photo')
    const r = alterDesign(d, 'remove colour')
    expect(r.problem).toContain('colour'); expect(r.design.columns).toEqual(d.columns)
    expect(alterDesign(d, 'qwerty zxcv').problem).toBeTruthy()
  })
  it('turns a calculation back into a typed value when a part of it is removed', () => {
    const r = alterDesign(designSheet('product, quantity, price, total'), 'remove quantity')
    expect(r.design.columns.find((c) => c.name === 'Total')).toMatchObject({ type: 'currency' })
  })
})
