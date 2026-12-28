// Bills from records: find the item, quantity, rate and GST columns, work out the tax the way a
// GST invoice shows it, and describe the payment for a UPI QR. No network, no layout: the PDF is
// drawn in invoicePdf.ts.
//
// Rules followed: CGST Rule 46 (particulars of a tax invoice; serial number up to 16 characters,
// letters, digits, "-" and "/"), CGST Act s.32 (only registered persons may collect GST) and the
// NPCI UPI linking specification (upi://pay with pa, pn, am, cu, tn).
import Decimal from 'decimal.js'
import type { CellValue, Column, Row, Sheet, Workbook } from '@/types'
import { computeSheet, typedNumber, type FValue } from './formula'

export interface BusinessProfile {
  name: string
  address: string
  phone: string
  email: string
  gstin: string
  /** GST state code, e.g. "29" for Karnataka. */
  state: string
  upi: string
  /** Bill numbers are prefix + running number. */
  prefix: string
  next: number
  terms: string
}
export const EMPTY_PROFILE: BusinessProfile = { name: '', address: '', phone: '', email: '', gstin: '', state: '', upi: '', prefix: 'INV-', next: 1, terms: '' }

export const GST_STATES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha',
  22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu',
  34: 'Puducherry', 35: 'Andaman and Nicobar Islands', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other Territory',
}
/** In code order. (Object keys like "10" would otherwise come before "01".) */
export const STATE_LIST = Object.entries(GST_STATES).sort(([a], [b]) => Number(a) - Number(b)).map(([code, name]) => ({ code, name }))

/** Checks the shape of a GSTIN and its last character, which is computed from the other 14. */
export function validGstin(gstin: string): boolean {
  const g = gstin.trim().toUpperCase()
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g) || !GST_STATES[g.slice(0, 2)]) return false
  const set = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const p = set.indexOf(g[i]) * (i % 2 ? 2 : 1)
    sum += Math.floor(p / 36) + (p % 36)
  }
  return set[(36 - (sum % 36)) % 36] === g[14]
}
export const validUpi = (id: string) => /^[a-z0-9._-]{2,256}@[a-z][a-z0-9.-]{1,64}$/i.test(id.trim())
export const validBillNo = (no: string) => /^[A-Za-z0-9/-]{1,16}$/.test(no)

export interface BillLine { item: string; hsn: string; qty: number; unit: string; rate: number; discount: number; gst: number }
export interface BillDraft {
  number: string
  date: string
  customer: string
  customerPhone: string
  customerAddress: string
  customerGstin: string
  /** Place of supply (GST state code). */
  place: string
  lines: BillLine[]
  /** Rates already contain GST. */
  inclusive: boolean
  roundOff: boolean
  /** Already received, e.g. an advance. */
  paid: number
}

const has = (re: RegExp) => (c: Column) => re.test(c.name)
const isNum = (c: Column) => ['number', 'currency', 'formula'].includes(c.type)

/** Which column holds what. Only names and types are used, so it works on any sheet. */
export function billColumns(cols: Column[]) {
  const find = (re: RegExp, ok: (c: Column) => boolean = () => true, not?: RegExp) => cols.find((c) => ok(c) && c.type !== 'photo' && has(re)(c) && !(not && not.test(c.name)))
  const customer = find(/customer|client|buyer|party|sold to|bill to|ग्राहक|ಗ್ರಾಹಕ/i, (c) => c.type !== 'phone', /phone|mobile|address|gst|state/i)
  const text = (c: Column) => c.type === 'text' || c.type === 'longtext' || c.type === 'select'
  return {
    customer,
    item: find(/item|product|description|particular|service|goods|details|वस्तु|ಐಟಂ/i, text) ?? cols.find((c) => c.type === 'text' && c.required && c.id !== customer?.id),
    qty: find(/qty|quantity|units?\b|pcs|nos\b|मात्रा|ಪ್ರಮಾಣ/i, isNum, /price|rate|cost|value/i),
    unit: find(/^unit$|^uom$|^uqc$/i, text),
    rate: find(/rate|unit price|price|mrp/i, isNum, /total|gst|tax|cost/i) ?? find(/amount|price|charge|fee/i, isNum, /gst|tax|total|paid|balance|advance/i),
    discount: find(/discount.*%|%.*discount|^discount$/i, isNum),
    gst: find(/gst.*%|gst.*rate|tax.*%|^gst$/i, (c) => isNum(c) || c.type === 'select'),
    hsn: find(/hsn|\bsac\b/i),
    date: cols.find((c) => c.type === 'date' && /invoice|bill|order|sale|^date$/i.test(c.name)) ?? cols.find((c) => c.type === 'date'),
    number: find(/invoice.*(no|num|#)|bill.*(no|num|#)|^invoice$|^bill$/i),
    phone: cols.find((c) => c.type === 'phone') ?? find(/phone|mobile/i),
    address: find(/address/i, text),
    gstin: find(/gstin|gst no/i),
    state: find(/state|place of supply/i, text),
    paid: find(/advance|amount paid|received/i, isNum),
  }
}

const str = (v: FValue | undefined) => (v === null || v === undefined || Array.isArray(v) || typeof v === 'boolean' ? '' : String(v).replace(/^'/, '').trim())
const num = (v: FValue | undefined) => (typeof v === 'number' ? v : typedNumber(str(v).replace(/%$/, '')) ?? 0)

/** Records that belong on the same bill: those chosen, or every record with the same bill number. */
export function billRows(sheet: Sheet, ids: string[]): Row[] {
  const chosen = sheet.rows.filter((r) => ids.includes(r.id))
  const { number } = billColumns(sheet.columns)
  if (chosen.length !== 1 || !number) return chosen
  const no = str(chosen[0].cells[number.id])
  return no ? sheet.rows.filter((r) => str(r.cells[number.id]) === no) : chosen
}

export function draftFromRows(sheet: Sheet, rows: Row[], wb: Workbook | undefined, profile: BusinessProfile, today: string): BillDraft {
  const c = billColumns(sheet.columns)
  const { values } = computeSheet(sheet, wb)
  const at = new Map(sheet.rows.map((r, i) => [r.id, i]))
  const get = (r: Row, col?: Column) => (col ? values[at.get(r.id)!]?.[sheet.columns.indexOf(col)] : undefined)
  const first = <T,>(pick: (r: Row) => T) => rows.map(pick).find((v) => v !== '' && v !== 0 && v !== undefined)
  const customerGstin = str(first((r) => str(get(r, c.gstin)))).toUpperCase()
  const stateName = str(first((r) => str(get(r, c.state)))).toLowerCase()
  const place = (validGstin(customerGstin) ? customerGstin.slice(0, 2) : STATE_LIST.find((s) => s.name.toLowerCase() === stateName || s.code === stateName)?.code) ?? sellerState(profile)
  return {
    number: str(first((r) => str(get(r, c.number)))) || `${profile.prefix}${profile.next}`,
    date: str(first((r) => str(get(r, c.date)))).slice(0, 10) || today,
    customer: str(first((r) => str(get(r, c.customer)))),
    customerPhone: str(first((r) => str(get(r, c.phone)))),
    customerAddress: str(first((r) => str(get(r, c.address)))),
    customerGstin,
    place,
    lines: rows.map((r) => ({
      item: str(get(r, c.item)) || 'Item',
      hsn: str(get(r, c.hsn)),
      qty: c.qty ? num(get(r, c.qty)) || 1 : 1,
      unit: str(get(r, c.unit)),
      rate: num(get(r, c.rate)),
      discount: num(get(r, c.discount)),
      gst: num(get(r, c.gst)),
    })),
    inclusive: false,
    roundOff: false,
    paid: rows.reduce((s, r) => s + num(get(r, c.paid)), 0),
  }
}

export const sellerState = (p: BusinessProfile) => (validGstin(p.gstin) ? p.gstin.trim().slice(0, 2) : p.state)

export interface BillTotals {
  lines: (BillLine & { taxable: number; tax: number; total: number })[]
  /** Tax grouped by rate, split the way the bill shows it. */
  taxes: { rate: number; taxable: number; cgst: number; sgst: number; igst: number }[]
  subtotal: number
  tax: number
  round: number
  total: number
  due: number
  /** GST is charged on this bill (the seller has a GSTIN). */
  withGst: boolean
  interState: boolean
}

const r2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)

export function billTotals(b: BillDraft, p: BusinessProfile): BillTotals {
  const withGst = validGstin(p.gstin)
  const interState = withGst && !!b.place && b.place !== sellerState(p)
  const lines = b.lines.map((l) => {
    const gst = withGst ? l.gst : 0
    const gross = new Decimal(l.qty || 0).times(l.rate || 0).times(new Decimal(100).minus(l.discount || 0)).div(100)
    // With GST inside the price, the taxable value is what is left after taking the tax out.
    const taxable = r2(b.inclusive && gst ? gross.times(100).div(100 + gst) : gross)
    const tax = b.inclusive && gst ? r2(gross).minus(taxable) : r2(taxable.times(gst).div(100))
    return { ...l, gst, taxable: taxable.toNumber(), tax: tax.toNumber(), total: taxable.plus(tax).toNumber() }
  })
  const sum = (f: (l: (typeof lines)[number]) => number, list = lines) => list.reduce((s, l) => s.plus(f(l)), new Decimal(0))
  const taxes = [...new Set(lines.filter((l) => l.gst > 0).map((l) => l.gst))].sort((a, b2) => a - b2).map((rate) => {
    const of = lines.filter((l) => l.gst === rate)
    const tax = sum((l) => l.tax, of)
    const half = r2(tax.div(2))
    return { rate, taxable: sum((l) => l.taxable, of).toNumber(), cgst: interState ? 0 : half.toNumber(), sgst: interState ? 0 : tax.minus(half).toNumber(), igst: interState ? tax.toNumber() : 0 }
  })
  const subtotal = sum((l) => l.taxable), tax = sum((l) => l.tax)
  const exact = subtotal.plus(tax)
  const total = b.roundOff ? exact.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : exact
  return { lines, taxes, subtotal: subtotal.toNumber(), tax: tax.toNumber(), round: total.minus(exact).toNumber(), total: total.toNumber(), due: Decimal.max(0, total.minus(b.paid || 0)).toNumber(), withGst, interState }
}

/** What must be put right before the bill can be made, and what is only worth knowing. */
export function billProblems(b: BillDraft, p: BusinessProfile): { stop: string[]; note: string[] } {
  const stop: string[] = [], note: string[] = []
  if (!p.name.trim()) stop.push('Add your business name.')
  if (p.gstin.trim() && !validGstin(p.gstin)) stop.push('Your GSTIN doesn’t look right. Check all 15 characters.')
  if (p.upi.trim() && !validUpi(p.upi)) stop.push('Your UPI ID should look like name@bank.')
  if (!validBillNo(b.number)) stop.push('The bill number can have up to 16 letters, digits, “-” and “/”.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date)) stop.push('Choose the bill date.')
  if (!b.lines.length) stop.push('Add at least one item.')
  if (b.lines.some((l) => !(l.qty > 0) || !(l.rate >= 0) || l.discount < 0 || l.discount > 100 || l.gst < 0)) stop.push('Check the quantities, rates and discounts.')
  if (b.lines.length && b.lines.every((l) => !l.rate)) stop.push('No prices were found. Type the rate for each item.')
  if (b.customerGstin.trim() && !validGstin(b.customerGstin)) stop.push('The customer’s GSTIN doesn’t look right.')
  if (!p.gstin.trim() && b.lines.some((l) => l.gst > 0)) note.push('No GST is added, because only a business with a GSTIN may charge it. Add your GSTIN to make a tax invoice.')
  if (validGstin(p.gstin)) {
    if (!b.place) stop.push('Choose the place of supply (the customer’s state).')
    if (b.lines.some((l) => !l.hsn.trim())) note.push('Some items have no HSN or SAC code. Many tax invoices need one.')
  }
  return { stop, note }
}

/** upi://pay link for the amount due. Payment apps show the amount filled in. */
export function upiLink(p: BusinessProfile, amount: number, note: string): string {
  const q = [['pa', p.upi.trim()], ['pn', p.name.trim().slice(0, 50)], ...(amount > 0 ? [['am', amount.toFixed(2)]] : []), ['cu', 'INR'], ['tn', note.slice(0, 50)]]
  // The "@" stays readable: several apps do not decode it.
  return 'upi://pay?' + q.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, '@')}`).join('&')
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
function words(n: number): string {
  if (n < 20) return ONES[n]
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim()
  for (const [size, name] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']] as const) if (n >= size) return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim()
  return ''
}
/** 1,25,040.50 → "Rupees One Lakh Twenty Five Thousand Forty and Fifty Paise Only". */
export function amountInWords(amount: number): string {
  const paise = Math.round(amount * 100)
  const rupees = Math.floor(paise / 100), p = paise % 100
  return `Rupees ${rupees ? words(rupees) : 'Zero'}${p ? ` and ${words(p)} Paise` : ''} Only`
}

/** Where a new bill number can be written back: records whose number cell is still empty. */
export function numberCells(sheet: Sheet, rows: Row[]): { colId: string; rowIds: string[] } | null {
  const c = billColumns(sheet.columns).number
  if (!c || c.type === 'formula' || (c.unique && rows.length > 1)) return null
  const empty = (v: CellValue | undefined) => v === null || v === undefined || v === ''
  const rowIds = rows.filter((r) => empty(r.cells[c.id])).map((r) => r.id)
  return rowIds.length ? { colId: c.id, rowIds } : null
}
