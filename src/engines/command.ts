// Zero Excel Mode: turn a plain sentence into a record, on the device, with rules.
// "5 teddy bears at 499, packaging damaged" → Product: teddy bears, Quantity: 5, Unit price: 499, Damage reason: Packaging damaged.
// Works with English, and with Hindi or Kannada digits and common field words.
import type { CellValue, Column } from '@/types'
import { levenshtein } from './doctor'

const DIGITS: Record<string, string> = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9', '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9' }
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, ek: 1, do: 2, teen: 3, char: 4, paanch: 5, एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, ಒಂದು: 1, ಎರಡು: 2, ಮೂರು: 3, ನಾಲ್ಕು: 4, ಐದು: 5 }
const PRICE_WORDS = ['at', '@', 'for', 'price', 'rate', 'cost', 'each', 'rs', 'rs.', '₹', 'inr', 'rupees', 'दाम', 'कीमत', 'रुपये', 'ಬೆಲೆ', 'ರೂ']
const QTY_HINT = /qty|quantity|count|units|pcs|nos|मात्रा|संख्या|ಪ್ರಮಾಣ/i
const PRICE_HINT = /price|rate|cost|amount|mrp|value|दाम|कीमत|ಬೆಲೆ/i
const DATE_WORDS: Record<string, number> = { today: 0, yesterday: -1, tomorrow: 1, आज: 0, कल: -1, ಇಂದು: 0, ನಿನ್ನೆ: -1 }

export const normaliseDigits = (s: string) => s.replace(/[०-९೦-೯]/g, (d) => DIGITS[d] ?? d)

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Word edges that also hold for Hindi and Kannada, where \b does not.
const START = '(?<![\\p{L}\\p{M}\\p{N}])'
const END = '(?![\\p{L}\\p{M}\\p{N}])'
const NUM = '(-?\\d+(?:\\.\\d+)?)'
const PERCENT = /%|percent|\bgst\b|\btax\b/i
const PERSON = /customer|client|buyer|sold to|given to|borrower|patient|ग्राहक|ಗ್ರಾಹಕ/i
/** The ways a column may be named in a sentence: "GST %" is also "gst", "Rate (₹)" is also "rate". */
const aliases = (name: string) => [...new Set([name, name.replace(/\(.*?\)/g, ' ').replace(/[%₹$€£#.:]/g, ' ').replace(/\s+/g, ' ').trim()])].filter((a) => a.length > 1 || a === name)

/** dd/mm/yyyy as written in India; mm/dd is accepted when it is the only reading. Null when it is no date. */
function writtenDate(a: number, b: number, y: number): string | null {
  const [d, m] = b > 12 && a <= 12 ? [b, a] : [a, b]
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null
}

const isoDay = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface ParsedEntry {
  cells: Record<string, CellValue>
  /** Which columns were filled and from which words, so the preview can explain itself. */
  explain: { columnId: string; from: string }[]
  leftover: string
}

export function parseEntry(input: string, columns: Column[]): ParsedEntry {
  let text = ' ' + normaliseDigits(input).replace(/(\d),(?=(?:\d{2},)*\d{3}(?!\d))/g, '$1').replace(/[,;]+/g, ' , ') + ' '
  const cells: Record<string, CellValue> = {}
  const explain: ParsedEntry['explain'] = []
  const set = (c: Column, v: CellValue, from: string) => {
    if (cells[c.id] !== undefined) return false
    cells[c.id] = v
    explain.push({ columnId: c.id, from })
    return true
  }
  const consume = (s: string) => (text = text.replace(s, ' '))
  const editable = columns.filter((c) => c.type !== 'formula' && c.type !== 'photo')
  const numeric = (c: Column) => c.type === 'number' || c.type === 'currency'

  // 1. Explicit "field: value" or "field value" pairs, longest names first.
  for (const c of [...editable].sort((a, b) => b.name.length - a.name.length)) {
    if (c.type === 'date') continue
    const name = `${START}(?:${aliases(c.name).map(esc).join('|')})`
    const re = numeric(c) ? new RegExp(`${name}\\s*(?:[:=]|is${END}|of${END})?\\s*(?:rs\\.?|₹)?\\s*${NUM}(?![\\p{L}\\p{N}./-]*\\d)`, 'iu')
      : c.type === 'phone' ? new RegExp(`${name}\\s*(?:no\\.?|number)?\\s*(?:[:=]|is${END})?\\s*(\\+?\\d[\\d -]{5,14}\\d)`, 'iu')
        : new RegExp(`${name}\\s*(?:[:=]|is${END})\\s*([^,]+?)(?=\\s,|\\s*$)`, 'iu')
    const m = re.exec(text)
    if (!m) continue
    let v: CellValue = numeric(c) ? Number(m[1]) : m[1].trim()
    if (c.type === 'select' && c.options?.length) {
      const hit = c.options.find((o) => o.toLowerCase() === String(v).replace(/%$/, '').trim().toLowerCase())
      if (!hit) continue
      v = hit
    }
    if (c.type === 'checkbox') v = /^(yes|y|true|done|paid|1|✓|हाँ|ಹೌದು)$/i.test(String(v))
    set(c, v, m[0].trim())
    consume(m[0])
  }
  // A bare 10-digit mobile number is a phone number, never a price.
  const phone = new RegExp(`${START}(?:\\+?91[ -]?)?[6-9]\\d{4}[ -]?\\d{5}${END}`, 'u').exec(text)
  if (phone) {
    const c = editable.find((x) => x.type === 'phone' && cells[x.id] === undefined)
    if (c) { set(c, phone[0].trim(), phone[0].trim()); consume(phone[0]) }
  }
  // 2. Dates
  const dateCol = editable.find((c) => c.type === 'date' && cells[c.id] === undefined)
  if (dateCol) {
    for (const [w, off] of Object.entries(DATE_WORDS)) {
      const re = new RegExp(`(^|\\s)${w}(\\s|$)`, 'i')
      if (re.test(text)) { set(dateCol, isoDay(off), w); consume(w); break }
    }
    const m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(text)
    const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text)
    const day = iso ? writtenDate(+iso[3], +iso[2], +iso[1]) : m ? writtenDate(+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]) : null
    if (day && cells[dateCol.id] === undefined) { set(dateCol, day, (iso ?? m)![0]); consume((iso ?? m)![0]) }
  }
  // 3. Select options mentioned anywhere (fuzzy, so "packaging damage" finds "Packaging damaged").
  for (const c of editable.filter((x) => x.type === 'select' && x.options?.length && cells[x.id] === undefined)) {
    // Options that are numbers (GST 5, 18, …) need the column's name or a % sign, so the 5 in "5 pens" stays a quantity.
    if (c.options!.every((o) => /^\d+(\.\d+)?%?$/.test(o))) {
      const names = [...aliases(c.name), ...(PERCENT.test(c.name) ? ['gst', 'tax'] : [])].map(esc).join('|')
      const m = new RegExp(`${START}(?:${names})\\s*(?:[:=@]|is|at)?\\s*(\\d+(?:\\.\\d+)?)\\s*%?${END}`, 'iu').exec(text)
        ?? (PERCENT.test(c.name) ? new RegExp(`${START}(\\d+(?:\\.\\d+)?)\\s*%\\s*(?:${names})?`, 'iu').exec(text) : null)
      const hit = m && c.options!.find((o) => Number(o.replace('%', '')) === Number(m[1]))
      if (m && hit) { set(c, hit, m[0].trim()); consume(m[0]) }
      continue
    }
    const lower = text.toLowerCase()
    let best: { o: string; score: number; span: string } | null = null
    for (const o of c.options!) {
      const ol = o.toLowerCase()
      // Whole words only: "coat" is not "Co". The longest matching option wins.
      if (new RegExp(START + esc(ol) + END, 'u').test(lower)) { if (!best || best.score > 0 || o.length > best.o.length) best = { o, score: 0, span: o }; continue }
      if (ol.length < 4) continue
      const words = ol.split(/\s+/)
      const tw = lower.split(/\s+/)
      for (let i = 0; i + words.length <= tw.length; i++) {
        const span = tw.slice(i, i + words.length).join(' ')
        const d = levenshtein(span, ol)
        if (d <= Math.max(1, Math.floor(ol.length / 6)) && (!best || d < best.score)) best = { o, score: d, span }
      }
    }
    if (best) { set(c, best.o, best.span); text = text.replace(new RegExp(START + esc(best.span) + END, 'iu'), ' ') }
  }
  // 4. Price: a number after a price word, or with ₹ / rs.
  const priceCol = editable.find((c) => cells[c.id] === undefined && (c.type === 'currency' || PRICE_HINT.test(c.name)) && (c.type === 'currency' || c.type === 'number'))
  if (priceCol) {
    const words = PRICE_WORDS.map((w) => (/^[@₹]/.test(w) ? esc(w) : START + esc(w))).join('|')
    const m = new RegExp(`(?:${words})\\s*(?:rs\\.?|₹)?\\s*(\\d+(?:\\.\\d+)?)(?![\\d.]*\\s*%)|(\\d+(?:\\.\\d+)?)\\s*(?:rs${END}|₹|rupees${END}|/-)`, 'iu').exec(text)
    if (m) { set(priceCol, Number(m[1] ?? m[2]), m[0].trim()); consume(m[0]) }
  }
  // 5. Quantity: a number (or number word) left over.
  const qtyCol = editable.find((c) => cells[c.id] === undefined && c.type === 'number' && QTY_HINT.test(c.name)) ?? editable.find((c) => cells[c.id] === undefined && c.type === 'number')
  if (qtyCol) {
    const m = /(?:^|\s)(\d{1,7}(?:\.\d+)?)(?:\s*(?:x|pcs|nos|units|qty))?(?=\s)/i.exec(text)
    if (m) { set(qtyCol, Number(m[1]), m[0].trim()); consume(m[0]) }
    else {
      for (const [w, n] of Object.entries(WORDS)) {
        const re = new RegExp(`(^|\\s)${w}(\\s|$)`, 'i')
        if (re.test(text)) { set(qtyCol, n, w); text = text.replace(re, ' '); break }
      }
    }
  }
  // 6. Any other currency/number column takes the next number.
  for (const c of editable.filter((x) => cells[x.id] === undefined && numeric(x) && !/%|percent|discount|paid|advance|reorder|opening|\bmin\b/i.test(x.name))) {
    const m = /(?:^|\s)(\d{1,9}(?:\.\d+)?)(?=\s)/.exec(text)
    if (m) { set(c, Number(m[1]), m[1]); consume(m[0]) }
  }
  // "… for Ravi": the person, when the sheet has a column for one.
  const who = editable.find((c) => c.type === 'text' && cells[c.id] === undefined && PERSON.test(c.name))
  const forWho = who && /\s(?:for|to)\s+(\p{L}[\p{L}\p{M}.' ]*?)\s*(?=,|$)/iu.exec(text)
  if (who && forWho && forWho.index > 0 && text.slice(0, forWho.index).trim()) { set(who, forWho[1].trim(), forWho[0].trim()); consume(forWho[0]) }
  // 7. What's left names the main text field (the first required text column, else the first text column).
  const leftover = text.replace(/\s,\s/g, ' ').replace(/\b(the|a|an|reason|because)\b/gi, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:and|of|with|for)\s+)+|(?:\s+(?:and|of|with|for))+$/gi, '')
  const textCol = editable.find((c) => cells[c.id] === undefined && c.type === 'text' && c.required) ?? editable.find((c) => cells[c.id] === undefined && c.type === 'text')
  if (textCol && leftover) {
    const v = leftover.charAt(0).toUpperCase() + leftover.slice(1)
    set(textCol, v, leftover)
    return { cells, explain, leftover: '' }
  }
  return { cells, explain, leftover }
}
