// SheetEase calculation engine: a small, safe spreadsheet formula evaluator.
// No eval(), no network: formulas are tokenised and parsed into a tree, then evaluated
// against the sheet. Arithmetic runs on decimal.js so money adds up exactly (0.1 + 0.2 = 0.3).
import Decimal from 'decimal.js'
import type { CellValue, Column, Sheet, Workbook } from '@/types'
import { colLetter, letterIndex } from '@/utils/id'

export type FValue = number | string | boolean | null | FValue[]
export const ERR = { div0: '#DIV/0!', ref: '#REF!', name: '#NAME?', value: '#VALUE!', circ: '#CIRC!', na: '#N/A', num: '#NUM!', calc: '#CALC!', spill: '#SPILL!' } as const
const ERRORS = new Set<string>(Object.values(ERR))
export const isError = (v: unknown): v is string => typeof v === 'string' && ERRORS.has(v)

type Tok = { t: 'num' | 'str' | 'ref' | 'name' | 'col' | 'op' | 'lp' | 'rp' | 'comma' | 'colon' | 'sheet'; v: string }

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '"') {
      let j = i + 1, s = ''
      while (j < src.length) {
        if (src[j] === '"' && src[j + 1] === '"') { s += '"'; j += 2; continue }
        if (src[j] === '"') break
        s += src[j++]
      }
      if (j >= src.length) throw new Error(ERR.value)
      out.push({ t: 'str', v: s }); i = j + 1; continue
    }
    if (c === "'") {
      // 'Sheet name'!A1
      let j = i + 1, s = ''
      while (j < src.length) {
        if (src[j] === "'" && src[j + 1] === "'") { s += "'"; j += 2; continue }
        if (src[j] === "'") break
        s += src[j++]
      }
      if (src[j + 1] !== '!') throw new Error(ERR.ref)
      out.push({ t: 'sheet', v: s }); i = j + 2; continue
    }
    const sheetName = /^([\p{L}_][\p{L}\p{N}_.]*)!/u.exec(src.slice(i))
    if (sheetName) { out.push({ t: 'sheet', v: sheetName[1] }); i += sheetName[0].length; continue }
    if (c === '[') {
      const j = src.indexOf(']', i)
      if (j < 0) throw new Error(ERR.name)
      out.push({ t: 'col', v: src.slice(i + 1, j).trim() }); i = j + 1; continue
    }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i))
    if (num) { out.push({ t: 'num', v: num[0] }); i += num[0].length; continue }
    const word = /^\$?[A-Za-z_][A-Za-z0-9_.]*\$?\d*/.exec(src.slice(i))
    if (word) {
      const w = word[0].replace(/\$/g, '')
      if (/^[A-Za-z]{1,3}\d+$/.test(w)) out.push({ t: 'ref', v: w.toUpperCase() })
      else out.push({ t: 'name', v: w.toUpperCase() })
      i += word[0].length; continue
    }
    const two = src.slice(i, i + 2)
    if (two === '<=' || two === '>=' || two === '<>') { out.push({ t: 'op', v: two }); i += 2; continue }
    if ('+-*/^&=<>%'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue }
    if (c === '(') { out.push({ t: 'lp', v: c }); i++; continue }
    if (c === ')') { out.push({ t: 'rp', v: c }); i++; continue }
    if (c === ',' || c === ';') { out.push({ t: 'comma', v: c }); i++; continue }
    if (c === ':') { out.push({ t: 'colon', v: c }); i++; continue }
    throw new Error(ERR.value)
  }
  return out
}

export type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'bool'; v: boolean }
  | { k: 'ref'; col: number; row: number }
  | { k: 'range'; c1: number; r1: number; c2: number; r2: number }
  | { k: 'colref'; name: string }
  | { k: 'colrange'; c1: number; c2: number }
  | { k: 'call'; name: string; args: Node[] }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'neg'; a: Node }
  | { k: 'pct'; a: Node }
  | { k: 'xref'; sheet: string; node: Node }
  | { k: 'nameref'; name: string }

const parseRef = (r: string) => {
  const m = /^([A-Z]{1,3})(\d+)$/.exec(r)!
  return { col: letterIndex(m[1]), row: Number(m[2]) }
}

export function parse(formula: string): Node {
  const toks = tokenize(formula.replace(/^=/, ''))
  let p = 0
  const peek = () => toks[p]
  const take = () => toks[p++]
  const expect = (t: Tok['t']) => {
    const k = take()
    if (!k || k.t !== t) throw new Error(ERR.value)
    return k
  }
  const cmp = (): Node => {
    let a = concat()
    while (peek()?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) {
      const op = take().v
      a = { k: 'bin', op, a, b: concat() }
    }
    return a
  }
  const concat = (): Node => {
    let a = add()
    while (peek()?.t === 'op' && peek().v === '&') { take(); a = { k: 'bin', op: '&', a, b: add() } }
    return a
  }
  const add = (): Node => {
    let a = mul()
    while (peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) { const op = take().v; a = { k: 'bin', op, a, b: mul() } }
    return a
  }
  const mul = (): Node => {
    let a = pow()
    while (peek()?.t === 'op' && (peek().v === '*' || peek().v === '/')) { const op = take().v; a = { k: 'bin', op, a, b: pow() } }
    return a
  }
  const pow = (): Node => {
    let a = unary()
    while (peek()?.t === 'op' && peek().v === '^') { take(); a = { k: 'bin', op: '^', a, b: unary() } }
    return a
  }
  const unary = (): Node => {
    if (peek()?.t === 'op' && peek().v === '-') { take(); return { k: 'neg', a: unary() } }
    if (peek()?.t === 'op' && peek().v === '+') { take(); return unary() }
    let a = primary()
    while (peek()?.t === 'op' && peek().v === '%') { take(); a = { k: 'pct', a } }
    return a
  }
  const primary = (): Node => {
    const k = take()
    if (!k) throw new Error(ERR.value)
    switch (k.t) {
      case 'num': return { k: 'num', v: Number(k.v) }
      case 'str': return { k: 'str', v: k.v }
      case 'col': return { k: 'colref', name: k.v }
      case 'lp': { const e = cmp(); expect('rp'); return e }
      case 'sheet': {
        const inner = primary()
        if (inner.k !== 'ref' && inner.k !== 'range' && inner.k !== 'colrange') throw new Error(ERR.ref)
        return { k: 'xref', sheet: k.v, node: inner }
      }
      case 'ref': {
        const a = parseRef(k.v)
        if (peek()?.t === 'colon') {
          take()
          const n = take()
          if (!n || n.t !== 'ref') throw new Error(ERR.ref)
          const b = parseRef(n.v)
          return { k: 'range', c1: Math.min(a.col, b.col), r1: Math.min(a.row, b.row), c2: Math.max(a.col, b.col), r2: Math.max(a.row, b.row) }
        }
        return { k: 'ref', col: a.col, row: a.row }
      }
      case 'name': {
        if (k.v === 'TRUE') return { k: 'bool', v: true }
        if (k.v === 'FALSE') return { k: 'bool', v: false }
        if (peek()?.t === 'lp') {
          take()
          const args: Node[] = []
          if (peek()?.t !== 'rp') {
            args.push(cmp())
            while (peek()?.t === 'comma') { take(); args.push(cmp()) }
          }
          expect('rp')
          return { k: 'call', name: k.v, args }
        }
        // Whole-column range like A:A
        if (/^[A-Z]{1,3}$/.test(k.v) && peek()?.t === 'colon') {
          take()
          const n = take()
          if (!n || n.t !== 'name' || !/^[A-Z]{1,3}$/.test(n.v)) throw new Error(ERR.ref)
          return { k: 'colrange', c1: letterIndex(k.v), c2: letterIndex(n.v) }
        }
        // A named range, resolved when the formula is calculated.
        return { k: 'nameref', name: k.v }
      }
      default:
        throw new Error(ERR.value)
    }
  }
  const tree = cmp()
  if (p < toks.length) throw new Error(ERR.value)
  return tree
}

// ---------- evaluation ----------

export interface EvalContext {
  /** Value of a cell, A1 coordinates (col 0-based, row 1-based where row 1 is the header). */
  cell(col: number, row: number): FValue
  /** Index of a column by its name (case-insensitive), or -1. */
  columnIndex(name: string): number
  /** The A1 row of the row being evaluated, for [Column] references. */
  currentRow: number
  lastRow: number
  /** Another sheet of the same workbook, for 'Sheet 2'!A1 references. */
  sheet?(name: string): EvalContext | null
  /** A workbook-level named range. */
  name?(name: string): Node | null
}

const flat = (v: FValue): FValue[] => (Array.isArray(v) ? v.flatMap(flat) : [v])
const D = (n: number) => new Decimal(n)

export function toNumber(v: FValue): number {
  if (Array.isArray(v)) return toNumber(v[0] ?? null)
  if (v === null || v === '') return 0
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  if (isError(v)) throw new Error(v)
  const n = Number(String(v).replace(/[,₹$€£\s]/g, ''))
  if (Number.isNaN(n)) {
    // Dates are kept as text (2026-12-28); in arithmetic they count as Excel day numbers.
    const d = dateSerial(v)
    if (d === null) throw new Error(ERR.value)
    return d
  }
  return n
}
const DATE_TEXT = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/
/** The Excel day number of a date written as text, or null when it isn't one. */
function dateSerial(v: FValue): number | null {
  const m = typeof v === 'string' ? DATE_TEXT.exec(v.trim()) : null
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null
  return (Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) - Date.UTC(1899, 11, 30)) / 86400000
}
/** The numbers in a list. An error in any cell is passed on, as in Excel, so a total never hides it. */
const numbersIn = (vals: FValue[]) => flat(vals).filter((x): x is number => { if (isError(x)) throw new Error(x); return typeof x === 'number' })
/** MIN and MAX of a column of dates give a date. */
function extreme(vals: FValue[], pick: (...n: number[]) => number): FValue {
  const n = numbersIn(vals)
  if (n.length) return pick(...n)
  const dates = flat(vals).filter((x): x is string => dateSerial(x) !== null).sort()
  return dates.length ? (pick === Math.min ? dates[0] : dates[dates.length - 1]) : 0
}
const toStr = (v: FValue): string => { if (isError(v)) throw new Error(v); return plain(v) }
/** Text of a value for comparing and grouping, where an error is just another value. */
const plain = (v: FValue): string => (Array.isArray(v) ? plain(v[0] ?? null) : v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v))
const truthy = (v: FValue) => (typeof v === 'string' ? (v.toUpperCase() === 'TRUE' ? true : v.toUpperCase() === 'FALSE' ? false : toNumber(v) !== 0) : toNumber(v) !== 0)
const round = (n: number, d: number, mode: Decimal.Rounding) => D(n).toDecimalPlaces(Math.max(0, d), mode).toNumber() * 1 + 0
const roundNeg = (n: number, d: number, mode: Decimal.Rounding) => {
  if (d >= 0) return round(n, d, mode)
  const f = 10 ** -d
  return D(n).div(f).toDecimalPlaces(0, mode).mul(f).toNumber()
}

function matchCriteria(value: FValue, crit: FValue): boolean {
  const c = plain(crit)
  const m = /^(<=|>=|<>|=|<|>)?(.*)$/.exec(c)!
  const op = m[1] ?? '='
  const rhs = m[2]
  const rn = Number(rhs)
  if (rhs !== '' && !Number.isNaN(rn) && (typeof value === 'number' || (value !== null && !Number.isNaN(Number(value))))) {
    const ln = Number(value)
    return op === '=' ? ln === rn : op === '<>' ? ln !== rn : op === '<' ? ln < rn : op === '>' ? ln > rn : op === '<=' ? ln <= rn : ln >= rn
  }
  const ls = plain(value).toLowerCase()
  if (op !== '=' && op !== '<>') {
    // ">=2026-01-05" compares dates; other text compares alphabetically. Empty cells never match.
    if (ls === '' || isError(value)) return false
    const a = dateSerial(value), b = dateSerial(rhs) ?? (rhs !== '' && !Number.isNaN(rn) ? rn : null)
    if ((a === null) !== (b === null) || typeof value === 'number') return false
    const d = a !== null && b !== null ? a - b : ls.localeCompare(rhs.toLowerCase())
    return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0
  }
  const re = new RegExp('^' + rhs.toLowerCase().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
  return op === '<>' ? !re.test(ls) : re.test(ls)
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

type Fn = (args: Node[], ev: (n: Node) => FValue) => FValue
const all = (args: Node[], ev: (n: Node) => FValue) => args.map(ev)

/** Columns in a range argument, so lookups can walk a flat range as a table. */
const widthOf = (n: Node): number => (n.k === 'range' || n.k === 'colrange' ? n.c2 - n.c1 + 1 : n.k === 'xref' ? widthOf(n.node) : 1)
const same = (a: FValue, b: FValue) => (typeof a === 'number' || typeof b === 'number' ? Number(a) === Number(b) && a !== null && a !== '' : plain(a).trim().toLowerCase() === plain(b).trim().toLowerCase())
// ---- Excel lookup semantics (VLOOKUP, HLOOKUP, MATCH) ----
// Exact matches ignore case and accept wildcards (* any text, ? one character, ~ escapes).
function wildcardRe(pattern: string) {
  let re = ''
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]
    if (ch === '~' && i + 1 < pattern.length) { re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); continue }
    re += ch === '*' ? '.*' : ch === '?' ? '.' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp('^' + re + '$', 'is')
}
function exactIndex(list: FValue[], key: FValue) {
  if (typeof key === 'string' && /[*?~]/.test(key)) { const re = wildcardRe(key.trim()); return list.findIndex((x) => typeof x === 'string' && re.test(x.trim())) }
  return list.findIndex((x) => same(x, key))
}
/** Excel orders numbers before text before logicals; text compares without case. Different kinds never match approximately. */
function lookupCmp(a: FValue, b: FValue): number | null {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'string' && typeof b === 'string') return a.trim().toLowerCase().localeCompare(b.trim().toLowerCase())
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)
  return null
}
/** Sorted lookup. ascending: the last value not greater than key; descending: the last value not less than key. */
function approxIndex(list: FValue[], key: FValue, descending = false) {
  let best = -1
  for (let i = 0; i < list.length; i++) {
    const c = lookupCmp(list[i], key)
    if (c === null) continue
    if (descending ? c >= 0 : c <= 0) best = i
    else break
  }
  return best
}
function toDate(v: FValue): Date {
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + v * 86400000) // Excel serial
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(toStr(v))
  if (!m) throw new Error(ERR.value)
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
}
function ifsPairs(a: Node[], ev: (n: Node) => FValue, from: number) {
  const ranges: { r: FValue[]; c: FValue }[] = []
  for (let i = from; i + 1 < a.length; i += 2) ranges.push({ r: flat(ev(a[i])), c: ev(a[i + 1]) })
  return (i: number) => ranges.every(({ r, c }) => matchCriteria(r[i] ?? null, c))
}

export const FUNCTIONS: Record<string, Fn> = {
  SUM: (a, ev) => numbersIn(all(a, ev)).reduce((s, n) => s.plus(n), D(0)).toNumber(),
  PRODUCT: (a, ev) => numbersIn(all(a, ev)).reduce((s, n) => s.mul(n), D(1)).toNumber(),
  AVERAGE: (a, ev) => {
    const n = numbersIn(all(a, ev))
    if (!n.length) throw new Error(ERR.div0)
    return n.reduce((s, x) => s.plus(x), D(0)).div(n.length).toNumber()
  },
  MIN: (a, ev) => extreme(all(a, ev), Math.min),
  MAX: (a, ev) => extreme(all(a, ev), Math.max),
  COUNT: (a, ev) => flat(all(a, ev)).filter((v) => typeof v === 'number' || dateSerial(v) !== null).length,
  COUNTA: (a, ev) => flat(all(a, ev)).filter((v) => v !== null && v !== '').length,
  COUNTBLANK: (a, ev) => flat(all(a, ev)).filter((v) => v === null || v === '').length,
  COUNTIF: (a, ev) => { const r = flat(ev(a[0])); const c = ev(a[1]); return r.filter((v) => matchCriteria(v, c)).length },
  SUMIF: (a, ev) => {
    const r = flat(ev(a[0])); const c = ev(a[1]); const s = a[2] ? flat(ev(a[2])) : r
    return r.reduce<Decimal>((acc, v, i) => (matchCriteria(v, c) && typeof s[i] === 'number' ? acc.plus(s[i] as number) : acc), D(0)).toNumber()
  },
  AVERAGEIF: (a, ev) => {
    const r = flat(ev(a[0])); const c = ev(a[1]); const s = a[2] ? flat(ev(a[2])) : r
    const hits = r.map((v, i) => (matchCriteria(v, c) ? s[i] : null)).filter((x): x is number => typeof x === 'number')
    if (!hits.length) throw new Error(ERR.div0)
    return hits.reduce((acc, x) => acc.plus(x), D(0)).div(hits.length).toNumber()
  },
  IF: (a, ev) => (truthy(ev(a[0])) ? (a[1] ? ev(a[1]) : true) : a[2] ? ev(a[2]) : false),
  IFERROR: (a, ev) => { try { const v = ev(a[0]); return isError(v) ? ev(a[1]) : v } catch { return ev(a[1]) } },
  AND: (a, ev) => flat(all(a, ev)).every((v) => truthy(v)),
  OR: (a, ev) => flat(all(a, ev)).some((v) => truthy(v)),
  NOT: (a, ev) => !truthy(ev(a[0])),
  ROUND: (a, ev) => roundNeg(toNumber(ev(a[0])), a[1] ? toNumber(ev(a[1])) : 0, Decimal.ROUND_HALF_UP),
  ROUNDUP: (a, ev) => roundNeg(toNumber(ev(a[0])), a[1] ? toNumber(ev(a[1])) : 0, Decimal.ROUND_UP),
  ROUNDDOWN: (a, ev) => roundNeg(toNumber(ev(a[0])), a[1] ? toNumber(ev(a[1])) : 0, Decimal.ROUND_DOWN),
  INT: (a, ev) => Math.floor(toNumber(ev(a[0]))),
  MOD: (a, ev) => { const d = toNumber(ev(a[1])); if (d === 0) throw new Error(ERR.div0); const n = toNumber(ev(a[0])); return D(n).minus(D(d).mul(Math.floor(n / d))).toNumber() },
  ABS: (a, ev) => Math.abs(toNumber(ev(a[0]))),
  SQRT: (a, ev) => { const n = toNumber(ev(a[0])); if (n < 0) throw new Error(ERR.value); return Math.sqrt(n) },
  POWER: (a, ev) => Math.pow(toNumber(ev(a[0])), toNumber(ev(a[1]))),
  CONCAT: (a, ev) => flat(all(a, ev)).map(toStr).join(''),
  CONCATENATE: (a, ev) => flat(all(a, ev)).map(toStr).join(''),
  TEXTJOIN: (a, ev) => { const sep = toStr(ev(a[0])); const skip = truthy(ev(a[1])); return flat(a.slice(2).map(ev)).map(toStr).filter((s) => !skip || s !== '').join(sep) },
  UPPER: (a, ev) => toStr(ev(a[0])).toUpperCase(),
  LOWER: (a, ev) => toStr(ev(a[0])).toLowerCase(),
  PROPER: (a, ev) => toStr(ev(a[0])).toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()),
  TRIM: (a, ev) => toStr(ev(a[0])).replace(/\s+/g, ' ').trim(),
  LEN: (a, ev) => toStr(ev(a[0])).length,
  LEFT: (a, ev) => toStr(ev(a[0])).slice(0, a[1] ? toNumber(ev(a[1])) : 1),
  RIGHT: (a, ev) => { const s = toStr(ev(a[0])); const n = a[1] ? toNumber(ev(a[1])) : 1; return n ? s.slice(-n) : '' },
  MID: (a, ev) => toStr(ev(a[0])).substr(toNumber(ev(a[1])) - 1, toNumber(ev(a[2]))),
  TODAY: () => today(),
  NOW: () => { const d = new Date(); return `${today()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` },
  YEAR: (a, ev) => toDate(ev(a[0])).getUTCFullYear(),
  MONTH: (a, ev) => toDate(ev(a[0])).getUTCMonth() + 1,
  DAY: (a, ev) => toDate(ev(a[0])).getUTCDate(),
  DAYS: (a, ev) => Math.round((toDate(ev(a[0])).getTime() - toDate(ev(a[1])).getTime()) / 86400000),
  SUMIFS: (a, ev) => { const s = flat(ev(a[0])); const ok = ifsPairs(a, ev, 1); return s.reduce<Decimal>((acc, v, i) => (ok(i) && typeof v === 'number' ? acc.plus(v) : acc), D(0)).toNumber() },
  COUNTIFS: (a, ev) => { const n = flat(ev(a[0])).length; const ok = ifsPairs(a, ev, 0); let c = 0; for (let i = 0; i < n; i++) if (ok(i)) c++; return c },
  MATCH: (a, ev) => {
    // match_type defaults to 1 (sorted ascending), as in Excel; 0 is exact, -1 sorted descending.
    const v = ev(a[0]); const list = flat(ev(a[1])); const type = a[2] ? Math.sign(toNumber(ev(a[2]))) : 1
    const i = type === 0 ? exactIndex(list, v) : approxIndex(list, v, type < 0)
    if (i < 0) throw new Error(ERR.na)
    return i + 1
  },
  INDEX: (a, ev) => {
    const m = toMatrix(a[0], ev)
    let r = toNumber(ev(a[1])); let c = a[2] ? toNumber(ev(a[2])) : 1
    // A single row: INDEX(A1:E1, 3) means the third column.
    if (m.length === 1 && !a[2]) { c = r; r = 1 }
    const v = m[r - 1]?.[c - 1]
    if (r < 1 || c < 1 || v === undefined) throw new Error(ERR.ref)
    return v
  },
  VLOOKUP: (a, ev) => {
    const key = ev(a[0]); const m = toMatrix(a[1], ev); const col = toNumber(ev(a[2]))
    if (col < 1 || col > (m[0]?.length ?? 0)) throw new Error(ERR.ref)
    // range_lookup defaults to TRUE (sorted, approximate match), exactly as in Excel. Use FALSE for an exact match.
    const approx = a[3] ? truthy(ev(a[3])) : true
    const first = m.map((row) => row[0])
    const r = approx ? approxIndex(first, key) : exactIndex(first, key)
    if (r < 0) throw new Error(ERR.na)
    return m[r][col - 1] ?? null
  },
  XLOOKUP: (a, ev) => {
    const key = ev(a[0]); const look = flat(ev(a[1])); const ret = flat(ev(a[2]))
    const i = look.findIndex((x) => same(x, key))
    if (i >= 0) return ret[i] ?? null
    if (a[3]) return ev(a[3])
    throw new Error(ERR.na)
  },
}

const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** The common TEXT() formats: numbers (0, 0.00, #,##0, #,##0.00, 0%, ₹#,##0.00) and dates (dd, mm, mmm, mmmm, yy, yyyy). */
function textFormat(v: FValue, fmt: string): string {
  if (/[dmyh]/i.test(fmt) && !/[#0]/.test(fmt)) {
    const d = /[dy]/i.test(fmt) || !/h/i.test(fmt) ? toDate(v) : new Date(0)
    const time = /h/i.test(fmt) ? timeParts(v) : null
    const noon = /am\/pm/i.test(fmt)
    // "m" means minutes after hours or before seconds, months everywhere else (as in Excel).
    return fmt.replace(/am\/pm|(?<=h+[^a-z]*)mm?|mm?(?=[^a-z]*s)|hh?|ss?|yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d/gi, (t, at: number) => {
      const k = t.toLowerCase()
      if (time) {
        const h = noon ? time.h % 12 || 12 : time.h
        if (k === 'am/pm') return time.h < 12 ? 'AM' : 'PM'
        if (k[0] === 'h') return k.length > 1 ? pad2(h) : String(h)
        if (k[0] === 's') return k.length > 1 ? pad2(time.s) : String(time.s)
        if (/^mm?$/.test(k) && (/h+[^a-z]*$/i.test(fmt.slice(0, at)) || /^[^a-z]*s/i.test(fmt.slice(at + k.length)))) return k.length > 1 ? pad2(time.m) : String(time.m)
      }
      if (k === 'dddd') return DAYS_LONG[d.getUTCDay()]
      if (k === 'ddd') return DAYS_LONG[d.getUTCDay()].slice(0, 3)
      if (k === 'yyyy') return String(d.getUTCFullYear())
      if (k === 'yy') return String(d.getUTCFullYear()).slice(-2)
      if (k === 'mmmm') return MONTHS_LONG[d.getUTCMonth()]
      if (k === 'mmm') return MONTHS[d.getUTCMonth()]
      if (k === 'mm') return String(d.getUTCMonth() + 1).padStart(2, '0')
      if (k === 'm') return String(d.getUTCMonth() + 1)
      if (k === 'dd') return String(d.getUTCDate()).padStart(2, '0')
      return String(d.getUTCDate())
    })
  }
  const n = toNumber(v)
  const pct = fmt.includes('%')
  const x = pct ? n * 100 : n
  const dec = (/\.(0+)/.exec(fmt)?.[1].length) ?? 0
  const grouped = fmt.includes(',')
  const body = grouped ? x.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : D(x).toFixed(dec)
  const prefix = /^[^#0]*/.exec(fmt.replace(/"/g, ''))?.[0] ?? ''
  return `${prefix}${body}${pct ? '%' : ''}`
}
const sorted = (a: Node[], ev: (n: Node) => FValue) => numbersIn(all(a.slice(0, 1), ev)).sort((x, y) => x - y)
const ifsAgg = (a: Node[], ev: (n: Node) => FValue) => { const s = flat(ev(a[0])); const ok = ifsPairs(a, ev, 1); return s.filter((v, i) => ok(i) && typeof v === 'number') as number[] }

Object.assign(FUNCTIONS, {
  SUMPRODUCT: (a, ev) => {
    const arrs = a.map((n) => flat(ev(n)))
    const len = Math.min(...arrs.map((x) => x.length))
    let t = D(0)
    for (let i = 0; i < len; i++) t = t.plus(arrs.reduce<Decimal>((p, arr) => p.mul(typeof arr[i] === 'number' ? (arr[i] as number) : 0), D(1)))
    return t.toNumber()
  },
  AVERAGEIFS: (a, ev) => { const h = ifsAgg(a, ev); if (!h.length) throw new Error(ERR.div0); return h.reduce((s, x) => s.plus(x), D(0)).div(h.length).toNumber() },
  MAXIFS: (a, ev) => { const h = ifsAgg(a, ev); return h.length ? Math.max(...h) : 0 },
  MINIFS: (a, ev) => { const h = ifsAgg(a, ev); return h.length ? Math.min(...h) : 0 },
  IFS: (a, ev) => { for (let i = 0; i + 1 < a.length; i += 2) if (truthy(ev(a[i]))) return ev(a[i + 1]); throw new Error(ERR.na) },
  SWITCH: (a, ev) => { const v = ev(a[0]); let i = 1; for (; i + 1 < a.length; i += 2) if (same(ev(a[i]), v)) return ev(a[i + 1]); if (i < a.length) return ev(a[i]); throw new Error(ERR.na) },
  IFNA: (a, ev) => { try { const v = ev(a[0]); return v === ERR.na ? ev(a[1]) : v } catch (e) { if ((e as Error).message === ERR.na) return ev(a[1]); throw e } },
  ISBLANK: (a, ev) => { const v = ev(a[0]); return v === null || v === '' },
  ISNUMBER: (a, ev) => typeof ev(a[0]) === 'number',
  ISTEXT: (a, ev) => { const v = ev(a[0]); return typeof v === 'string' && v !== '' && !isError(v) },
  ISERROR: (a, ev) => { try { return isError(ev(a[0])) } catch { return true } },
  VALUE: (a, ev) => { const t = toStr(ev(a[0])).replace(/[₹,\s]/g, ''); const n = Number(t.endsWith('%') ? t.slice(0, -1) : t); if (t === '' || Number.isNaN(n)) throw new Error(ERR.value); return t.endsWith('%') ? n / 100 : n },
  TEXT: (a, ev) => textFormat(ev(a[0]), toStr(ev(a[1]))),
  DATE: (a, ev) => iso(new Date(Date.UTC(toNumber(ev(a[0])), toNumber(ev(a[1])) - 1, toNumber(ev(a[2]))))),
  EDATE: (a, ev) => { const d = toDate(ev(a[0])); const m = toNumber(ev(a[1])); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d.getUTCDate(), last)); return iso(t) },
  EOMONTH: (a, ev) => { const d = toDate(ev(a[0])); return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + toNumber(ev(a[1])) + 1, 0))) },
  WEEKDAY: (a, ev) => { const wd = toDate(ev(a[0])).getUTCDay(); const type = a[1] ? toNumber(ev(a[1])) : 1; return type === 2 ? ((wd + 6) % 7) + 1 : type === 3 ? (wd + 6) % 7 : wd + 1 },
  NETWORKDAYS: (a, ev) => {
    let s = toDate(ev(a[0])).getTime(), e = toDate(ev(a[1])).getTime(), sign = 1
    if (e < s) { [s, e] = [e, s]; sign = -1 }
    let n = 0
    for (let t = s; t <= e; t += 86400000) { const wd = new Date(t).getUTCDay(); if (wd !== 0 && wd !== 6) n++ }
    return n * sign
  },
  DATEDIF: (a, ev) => {
    const s = toDate(ev(a[0])), e = toDate(ev(a[1])), u = toStr(ev(a[2])).toUpperCase()
    if (e < s) throw new Error(ERR.num)
    const months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth() - (e.getUTCDate() < s.getUTCDate() ? 1 : 0)
    if (u === 'D') return Math.round((e.getTime() - s.getTime()) / 86400000)
    if (u === 'M') return months
    if (u === 'Y') return Math.floor(months / 12)
    throw new Error(ERR.num)
  },
  SUBSTITUTE: (a, ev) => { const t = toStr(ev(a[0])), f = toStr(ev(a[1])), r = toStr(ev(a[2])); if (!f) return t; if (!a[3]) return t.split(f).join(r); const n = toNumber(ev(a[3])); let i = -1; for (let k = 0; k < n; k++) { i = t.indexOf(f, i + 1); if (i < 0) return t } return t.slice(0, i) + r + t.slice(i + f.length) },
  FIND: (a, ev) => { const i = toStr(ev(a[1])).indexOf(toStr(ev(a[0])), (a[2] ? toNumber(ev(a[2])) : 1) - 1); if (i < 0) throw new Error(ERR.value); return i + 1 },
  SEARCH: (a, ev) => { const i = toStr(ev(a[1])).toLowerCase().indexOf(toStr(ev(a[0])).toLowerCase(), (a[2] ? toNumber(ev(a[2])) : 1) - 1); if (i < 0) throw new Error(ERR.value); return i + 1 },
  REPT: (a, ev) => toStr(ev(a[0])).repeat(Math.max(0, Math.min(1000, toNumber(ev(a[1]))))),
  MEDIAN: (a, ev) => { const n = numbersIn(all(a, ev)).sort((x, y) => x - y); if (!n.length) throw new Error(ERR.num); const m = Math.floor(n.length / 2); return n.length % 2 ? n[m] : D(n[m - 1]).plus(n[m]).div(2).toNumber() },
  LARGE: (a, ev) => { const n = sorted(a, ev); const k = toNumber(ev(a[1])); if (k < 1 || k > n.length) throw new Error(ERR.num); return n[n.length - k] },
  SMALL: (a, ev) => { const n = sorted(a, ev); const k = toNumber(ev(a[1])); if (k < 1 || k > n.length) throw new Error(ERR.num); return n[k - 1] },
  CEILING: (a, ev) => { const n = toNumber(ev(a[0])), m = a[1] ? toNumber(ev(a[1])) : 1; return m ? D(n).div(m).ceil().mul(m).toNumber() : 0 },
  FLOOR: (a, ev) => { const n = toNumber(ev(a[0])), m = a[1] ? toNumber(ev(a[1])) : 1; if (!m) throw new Error(ERR.div0); return D(n).div(m).floor().mul(m).toNumber() },
  HLOOKUP: (a, ev) => {
    const key = ev(a[0]); const m = toMatrix(a[1], ev); const row = toNumber(ev(a[2]))
    if (row < 1) throw new Error(ERR.value)
    if (row > m.length) throw new Error(ERR.ref)
    // range_lookup defaults to TRUE (sorted, approximate match), as in Excel.
    const approx = a[3] ? truthy(ev(a[3])) : true
    const c = approx ? approxIndex(m[0] ?? [], key) : exactIndex(m[0] ?? [], key)
    if (c < 0) throw new Error(ERR.na)
    return m[row - 1][c] ?? null
  },
} satisfies Record<string, Fn>)

// ---------- Phase 3 functions: maths, statistics, text, dates, lookup, financial, dynamic arrays ----------

/** A function argument as rows × columns, so dynamic-array functions keep their shape. */
export type Matrix = FValue[][]
const widthOfNode = (n: Node): number => (n.k === 'xref' ? widthOfNode(n.node) : widthOf(n))
function toMatrix(n: Node, ev: (n: Node) => FValue): Matrix {
  const v = ev(n)
  if (!Array.isArray(v)) return [[v]]
  if (v.length && Array.isArray(v[0])) return v as Matrix
  const w = widthOfNode(n)
  const out: Matrix = []
  for (let i = 0; i < v.length; i += w) out.push(v.slice(i, i + w))
  return out
}
const num1 = (a: Node[], ev: (n: Node) => FValue, i = 0) => toNumber(ev(a[i]))
const numOpt = (a: Node[], ev: (n: Node) => FValue, i: number, d: number) => (a[i] ? toNumber(ev(a[i])) : d)
const requireNum = (n: number) => { if (!Number.isFinite(n)) throw new Error(ERR.num); return n }
const mean = (n: number[]) => n.reduce((s, x) => s.plus(x), D(0)).div(n.length).toNumber()
function variance(n: number[], sample: boolean) {
  if (n.length < (sample ? 2 : 1)) throw new Error(ERR.div0)
  const m = D(mean(n))
  return n.reduce((s, x) => s.plus(D(x).minus(m).pow(2)), D(0)).div(sample ? n.length - 1 : n.length).toNumber()
}
function percentileInc(n: number[], p: number) {
  if (!n.length || p < 0 || p > 1) throw new Error(ERR.num)
  const s = [...n].sort((x, y) => x - y)
  const h = (s.length - 1) * p
  const lo = Math.floor(h)
  return lo + 1 < s.length ? s[lo] + (h - lo) * (s[lo + 1] - s[lo]) : s[lo]
}
function modeOf(n: number[]) {
  const counts = new Map<number, number>()
  let best: number | null = null, bc = 1
  for (const x of n) { const c = (counts.get(x) ?? 0) + 1; counts.set(x, c); if (c > bc) { bc = c; best = x } }
  if (best === null) throw new Error(ERR.na)
  return best
}
function pairs(a: Node[], ev: (n: Node) => FValue) {
  const ys = flat(ev(a[0])), xs = flat(ev(a[1]))
  if (ys.length !== xs.length) throw new Error(ERR.na)
  const p: [number, number][] = []
  ys.forEach((y, i) => { const x = xs[i]; if (typeof y === 'number' && typeof x === 'number') p.push([x, y]) })
  return p
}
function regression(p: [number, number][]) {
  if (p.length < 2) throw new Error(ERR.div0)
  const mx = mean(p.map((q) => q[0])), my = mean(p.map((q) => q[1]))
  let sxy = 0, sxx = 0, syy = 0
  for (const [x, y] of p) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2 }
  if (sxx === 0) throw new Error(ERR.div0)
  return { slope: sxy / sxx, intercept: my - (sxy / sxx) * mx, r: syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy) }
}
const fact = (n: number) => { if (n < 0) throw new Error(ERR.num); let r = 1; for (let i = 2; i <= Math.floor(n); i++) r *= i; return r }
const gcd2 = (x: number, y: number): number => (y === 0 ? Math.abs(x) : gcd2(y, x % y))
const serial = (d: Date) => Math.round((d.getTime() - Date.UTC(1899, 11, 30)) / 86400000)
function timeParts(v: FValue) {
  if (typeof v === 'number') { const f = v - Math.floor(v); const s = Math.round(f * 86400); return { h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 } }
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(toStr(v))
  if (!m) { if (/^\d{4}-\d{2}-\d{2}$/.test(toStr(v))) return { h: 0, m: 0, s: 0 }; throw new Error(ERR.value) }
  let h = +m[1]
  if (m[4]) h = (h % 12) + (m[4].toLowerCase() === 'pm' ? 12 : 0)
  return { h, m: +m[2], s: +(m[3] ?? 0) }
}
const pad2 = (n: number) => String(n).padStart(2, '0')
function isWorkday(t: number, holidays: Set<string>) { const d = new Date(t); const wd = d.getUTCDay(); return wd !== 0 && wd !== 6 && !holidays.has(iso(d)) }
function holidaySet(a: Node | undefined, ev: (n: Node) => FValue) { return new Set(a ? flat(ev(a)).filter((x) => x !== null && x !== '').map((x) => iso(toDate(x))) : []) }
// Financial helpers follow Excel's sign convention: money paid out is negative.
function fvOf(rate: number, nper: number, pmt: number, pv: number, type: number) {
  if (rate === 0) return -(pv + pmt * nper)
  const f = (1 + rate) ** nper
  return -(pv * f + pmt * (1 + rate * type) * (f - 1) / rate)
}
function pmtOf(rate: number, nper: number, pv: number, fv: number, type: number) {
  if (nper === 0) throw new Error(ERR.num)
  if (rate === 0) return -(pv + fv) / nper
  const f = (1 + rate) ** nper
  return -(rate * (pv * f + fv)) / ((1 + rate * type) * (f - 1))
}
function ipmtOf(rate: number, per: number, nper: number, pv: number, fv: number, type: number) {
  if (per < 1 || per > nper) throw new Error(ERR.num)
  const pmt = pmtOf(rate, nper, pv, fv, type)
  let interest: number
  if (per === 1) interest = type === 1 ? 0 : -pv
  else interest = type === 1 ? fvOf(rate, per - 2, pmt, pv, 1) - pmt : fvOf(rate, per - 1, pmt, pv, 0)
  return interest * rate
}
function solve(f: (x: number) => number, guess: number) {
  let x = guess
  for (let i = 0; i < 100; i++) {
    const y = f(x)
    if (Math.abs(y) < 1e-10) return x
    const h = 1e-6 * Math.max(1, Math.abs(x))
    const d = (f(x + h) - y) / h
    if (!Number.isFinite(d) || d === 0) break
    const nx = x - y / d
    if (!Number.isFinite(nx)) break
    if (Math.abs(nx - x) < 1e-12) return nx
    x = nx
  }
  throw new Error(ERR.num)
}
const r10 = (n: number) => Number(n.toPrecision(15))
function uniqueRows(m: Matrix, exactlyOnce = false) {
  const key = (r: FValue[]) => r.map((x) => plain(x).toLowerCase()).join('\u0001')
  const counts = new Map<string, number>()
  for (const r of m) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1)
  const seen = new Set<string>()
  return m.filter((r) => { const k = key(r); if (seen.has(k)) return false; seen.add(k); return !exactlyOnce || counts.get(k) === 1 })
}
function cmpValues(x: FValue, y: FValue) {
  if (typeof x === 'number' && typeof y === 'number') return x - y
  if (typeof x === 'number') return -1
  if (typeof y === 'number') return 1
  return plain(x).localeCompare(plain(y), undefined, { sensitivity: 'base', numeric: true })
}
const transpose = (m: Matrix): Matrix => (m.length ? m[0].map((_, c) => m.map((r) => r[c] ?? null)) : [])
const asResult = (m: Matrix): FValue => (m.length === 1 && m[0].length === 1 ? m[0][0] : m)

Object.assign(FUNCTIONS, {
  // Maths
  SIGN: (a, ev) => Math.sign(num1(a, ev)),
  EXP: (a, ev) => Math.exp(num1(a, ev)),
  LN: (a, ev) => { const n = num1(a, ev); if (n <= 0) throw new Error(ERR.num); return Math.log(n) },
  LOG: (a, ev) => { const n = num1(a, ev), b = numOpt(a, ev, 1, 10); if (n <= 0 || b <= 0 || b === 1) throw new Error(ERR.num); return r10(Math.log(n) / Math.log(b)) },
  LOG10: (a, ev) => { const n = num1(a, ev); if (n <= 0) throw new Error(ERR.num); return Math.log10(n) },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  RANDBETWEEN: (a, ev) => { const lo = Math.ceil(num1(a, ev)), hi = Math.floor(num1(a, ev, 1)); if (hi < lo) throw new Error(ERR.num); return lo + Math.floor(Math.random() * (hi - lo + 1)) },
  TRUNC: (a, ev) => roundNeg(num1(a, ev), numOpt(a, ev, 1, 0), Decimal.ROUND_DOWN),
  EVEN: (a, ev) => { const n = num1(a, ev); const r = Math.ceil(Math.abs(n) / 2) * 2; return n < 0 ? -r : r },
  ODD: (a, ev) => { const n = num1(a, ev); let r = Math.ceil(Math.abs(n)); if (r % 2 === 0) r += 1; return n < 0 ? -r : r },
  FACT: (a, ev) => fact(num1(a, ev)),
  GCD: (a, ev) => numbersIn(all(a, ev)).map(Math.floor).reduce((x, y) => gcd2(x, y), 0),
  LCM: (a, ev) => numbersIn(all(a, ev)).map(Math.floor).reduce((x, y) => (x === 0 || y === 0 ? 0 : Math.abs(x * y) / gcd2(x, y)), 1),
  QUOTIENT: (a, ev) => { const d = num1(a, ev, 1); if (d === 0) throw new Error(ERR.div0); return Math.trunc(num1(a, ev) / d) },
  MROUND: (a, ev) => { const n = num1(a, ev), m = num1(a, ev, 1); if (m === 0) return 0; if (Math.sign(n) * Math.sign(m) < 0) throw new Error(ERR.num); return D(n).div(m).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).mul(m).toNumber() },
  SUMSQ: (a, ev) => numbersIn(all(a, ev)).reduce((s, n) => s.plus(D(n).pow(2)), D(0)).toNumber(),
  DEGREES: (a, ev) => (num1(a, ev) * 180) / Math.PI,
  RADIANS: (a, ev) => (num1(a, ev) * Math.PI) / 180,
  SIN: (a, ev) => Math.sin(num1(a, ev)),
  COS: (a, ev) => Math.cos(num1(a, ev)),
  TAN: (a, ev) => Math.tan(num1(a, ev)),
  ASIN: (a, ev) => requireNum(Math.asin(num1(a, ev))),
  ACOS: (a, ev) => requireNum(Math.acos(num1(a, ev))),
  ATAN: (a, ev) => Math.atan(num1(a, ev)),
  ATAN2: (a, ev) => { const x = num1(a, ev), y = num1(a, ev, 1); if (x === 0 && y === 0) throw new Error(ERR.div0); return Math.atan2(y, x) },
  COMBIN: (a, ev) => { const n = Math.floor(num1(a, ev)), k = Math.floor(num1(a, ev, 1)); if (k < 0 || n < k) throw new Error(ERR.num); return Math.round(fact(n) / (fact(k) * fact(n - k))) },
  PERMUT: (a, ev) => { const n = Math.floor(num1(a, ev)), k = Math.floor(num1(a, ev, 1)); if (k < 0 || n < k) throw new Error(ERR.num); return Math.round(fact(n) / fact(n - k)) },
  'CEILING.MATH': (a, ev) => { const n = num1(a, ev), m = Math.abs(numOpt(a, ev, 1, 1)); return m ? D(n).div(m).ceil().mul(m).toNumber() : 0 },
  'FLOOR.MATH': (a, ev) => { const n = num1(a, ev), m = Math.abs(numOpt(a, ev, 1, 1)); return m ? D(n).div(m).floor().mul(m).toNumber() : 0 },
  SUBTOTAL: (a, ev) => {
    const code = num1(a, ev) % 100
    const map: Record<number, string> = { 1: 'AVERAGE', 2: 'COUNT', 3: 'COUNTA', 4: 'MAX', 5: 'MIN', 6: 'PRODUCT', 7: 'STDEV.S', 8: 'STDEV.P', 9: 'SUM', 10: 'VAR.S', 11: 'VAR.P' }
    const f = map[code]
    if (!f) throw new Error(ERR.value)
    return FUNCTIONS[f](a.slice(1), ev)
  },
  // Statistics
  MODE: (a, ev) => modeOf(numbersIn(all(a, ev))),
  'MODE.SNGL': (a, ev) => modeOf(numbersIn(all(a, ev))),
  STDEV: (a, ev) => Math.sqrt(variance(numbersIn(all(a, ev)), true)),
  'STDEV.S': (a, ev) => Math.sqrt(variance(numbersIn(all(a, ev)), true)),
  STDEVP: (a, ev) => Math.sqrt(variance(numbersIn(all(a, ev)), false)),
  'STDEV.P': (a, ev) => Math.sqrt(variance(numbersIn(all(a, ev)), false)),
  VAR: (a, ev) => variance(numbersIn(all(a, ev)), true),
  'VAR.S': (a, ev) => variance(numbersIn(all(a, ev)), true),
  VARP: (a, ev) => variance(numbersIn(all(a, ev)), false),
  'VAR.P': (a, ev) => variance(numbersIn(all(a, ev)), false),
  PERCENTILE: (a, ev) => percentileInc(numbersIn([ev(a[0])]), num1(a, ev, 1)),
  'PERCENTILE.INC': (a, ev) => percentileInc(numbersIn([ev(a[0])]), num1(a, ev, 1)),
  QUARTILE: (a, ev) => { const q = Math.floor(num1(a, ev, 1)); if (q < 0 || q > 4) throw new Error(ERR.num); return percentileInc(numbersIn([ev(a[0])]), q / 4) },
  'QUARTILE.INC': (a, ev) => { const q = Math.floor(num1(a, ev, 1)); if (q < 0 || q > 4) throw new Error(ERR.num); return percentileInc(numbersIn([ev(a[0])]), q / 4) },
  RANK: (a, ev) => FUNCTIONS['RANK.EQ'](a, ev),
  'RANK.EQ': (a, ev) => {
    const v = num1(a, ev); const list = numbersIn([ev(a[1])]); const asc = a[2] ? truthy(ev(a[2])) : false
    if (!list.includes(v)) throw new Error(ERR.na)
    return 1 + list.filter((x) => (asc ? x < v : x > v)).length
  },
  AVERAGEA: (a, ev) => { const v = flat(all(a, ev)).filter((x) => x !== null); if (!v.length) throw new Error(ERR.div0); return mean(v.map((x) => (typeof x === 'number' ? x : x === true ? 1 : 0))) },
  MAXA: (a, ev) => { const v = flat(all(a, ev)).filter((x) => x !== null).map((x) => (typeof x === 'number' ? x : x === true ? 1 : 0)); return v.length ? Math.max(...v) : 0 },
  MINA: (a, ev) => { const v = flat(all(a, ev)).filter((x) => x !== null).map((x) => (typeof x === 'number' ? x : x === true ? 1 : 0)); return v.length ? Math.min(...v) : 0 },
  GEOMEAN: (a, ev) => { const n = numbersIn(all(a, ev)); if (!n.length || n.some((x) => x <= 0)) throw new Error(ERR.num); return Math.exp(n.reduce((s, x) => s + Math.log(x), 0) / n.length) },
  HARMEAN: (a, ev) => { const n = numbersIn(all(a, ev)); if (!n.length || n.some((x) => x <= 0)) throw new Error(ERR.num); return n.length / n.reduce((s, x) => s + 1 / x, 0) },
  AVEDEV: (a, ev) => { const n = numbersIn(all(a, ev)); if (!n.length) throw new Error(ERR.num); const m = mean(n); return mean(n.map((x) => Math.abs(x - m))) },
  DEVSQ: (a, ev) => { const n = numbersIn(all(a, ev)); const m = D(mean(n)); return n.reduce((s, x) => s.plus(D(x).minus(m).pow(2)), D(0)).toNumber() },
  CORREL: (a, ev) => r10(regression(pairs(a, ev)).r),
  SLOPE: (a, ev) => r10(regression(pairs(a, ev)).slope),
  INTERCEPT: (a, ev) => r10(regression(pairs(a, ev)).intercept),
  FORECAST: (a, ev) => { const g = regression(pairs(a.slice(1), ev)); return r10(g.intercept + g.slope * num1(a, ev)) },
  'FORECAST.LINEAR': (a, ev) => { const g = regression(pairs(a.slice(1), ev)); return r10(g.intercept + g.slope * num1(a, ev)) },
  // Logical and information
  XOR: (a, ev) => flat(all(a, ev)).filter((v) => truthy(v)).length % 2 === 1,
  TRUE: () => true,
  FALSE: () => false,
  CHOOSE: (a, ev) => { const i = Math.floor(num1(a, ev)); if (i < 1 || i >= a.length) throw new Error(ERR.value); return ev(a[i]) },
  ISEVEN: (a, ev) => Math.floor(Math.abs(num1(a, ev))) % 2 === 0,
  ISODD: (a, ev) => Math.floor(Math.abs(num1(a, ev))) % 2 === 1,
  ISLOGICAL: (a, ev) => typeof ev(a[0]) === 'boolean',
  ISNONTEXT: (a, ev) => { const v = ev(a[0]); return !(typeof v === 'string' && v !== '' && !isError(v)) },
  ISNA: (a, ev) => { try { return ev(a[0]) === ERR.na } catch (e) { return (e as Error).message === ERR.na } },
  ISERR: (a, ev) => { try { const v = ev(a[0]); return isError(v) && v !== ERR.na } catch (e) { return (e as Error).message !== ERR.na } },
  NA: () => { throw new Error(ERR.na) },
  N: (a, ev) => { const v = ev(a[0]); return typeof v === 'number' ? v : v === true ? 1 : 0 },
  T: (a, ev) => { const v = ev(a[0]); return typeof v === 'string' ? v : '' },
  // Text
  EXACT: (a, ev) => toStr(ev(a[0])) === toStr(ev(a[1])),
  CHAR: (a, ev) => { const n = num1(a, ev); if (n < 1 || n > 255) throw new Error(ERR.value); return String.fromCharCode(n) },
  CODE: (a, ev) => { const s = toStr(ev(a[0])); if (!s) throw new Error(ERR.value); return s.charCodeAt(0) },
  UNICHAR: (a, ev) => { const n = num1(a, ev); if (n < 1 || n > 0x10ffff) throw new Error(ERR.value); return String.fromCodePoint(n) },
  UNICODE: (a, ev) => { const s = toStr(ev(a[0])); if (!s) throw new Error(ERR.value); return s.codePointAt(0)! },
  // eslint-disable-next-line no-control-regex
  CLEAN: (a, ev) => toStr(ev(a[0])).replace(/[\x00-\x1f]/g, ''),
  FIXED: (a, ev) => { const d = numOpt(a, ev, 1, 2); const noCommas = a[2] ? truthy(ev(a[2])) : false; const n = roundNeg(num1(a, ev), d, Decimal.ROUND_HALF_UP); return noCommas ? D(n).toFixed(Math.max(0, d)) : n.toLocaleString('en-US', { minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d) }) },
  NUMBERVALUE: (a, ev) => { const dec = a[1] ? toStr(ev(a[1])) : '.'; const grp = a[2] ? toStr(ev(a[2])) : ','; let t = toStr(ev(a[0])).replace(/\s/g, '').split(grp).join(''); if (dec !== '.') t = t.replace(dec, '.'); const pct = t.endsWith('%'); const n = Number(pct ? t.slice(0, -1) : t); if (t === '' || Number.isNaN(n)) throw new Error(ERR.value); return pct ? n / 100 : n },
  REPLACE: (a, ev) => { const s = toStr(ev(a[0])); const start = num1(a, ev, 1) - 1; const n = num1(a, ev, 2); if (start < 0 || n < 0) throw new Error(ERR.value); return s.slice(0, start) + toStr(ev(a[3])) + s.slice(start + n) },
  TEXTBEFORE: (a, ev) => { const s = toStr(ev(a[0])), d = toStr(ev(a[1])); const n = numOpt(a, ev, 2, 1); const parts = s.split(d); if (parts.length <= Math.abs(n)) throw new Error(ERR.na); return n > 0 ? parts.slice(0, n).join(d) : parts.slice(0, parts.length + n).join(d) },
  TEXTAFTER: (a, ev) => { const s = toStr(ev(a[0])), d = toStr(ev(a[1])); const n = numOpt(a, ev, 2, 1); const parts = s.split(d); if (parts.length <= Math.abs(n)) throw new Error(ERR.na); return n > 0 ? parts.slice(n).join(d) : parts.slice(parts.length + n).join(d) },
  TEXTSPLIT: (a, ev) => { const s = toStr(ev(a[0])), cd = toStr(ev(a[1])); const rd = a[2] ? toStr(ev(a[2])) : ''; const rows = rd ? s.split(rd) : [s]; const m = rows.map((r) => (cd ? r.split(cd) : [r])); const w = Math.max(...m.map((r) => r.length)); return asResult(m.map((r) => [...r, ...Array(w - r.length).fill(ERR.na)])) },
  DOLLAR: (a, ev) => { const d = numOpt(a, ev, 1, 2); const n = roundNeg(num1(a, ev), d, Decimal.ROUND_HALF_UP); return (n < 0 ? '-₹' : '₹') + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d) }) },
  // Dates and times
  HOUR: (a, ev) => timeParts(ev(a[0])).h,
  MINUTE: (a, ev) => timeParts(ev(a[0])).m,
  SECOND: (a, ev) => timeParts(ev(a[0])).s,
  TIME: (a, ev) => { const t = num1(a, ev) * 3600 + num1(a, ev, 1) * 60 + num1(a, ev, 2); const s = ((Math.floor(t) % 86400) + 86400) % 86400; return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}` },
  TIMEVALUE: (a, ev) => { const p = timeParts(ev(a[0])); return (p.h * 3600 + p.m * 60 + p.s) / 86400 },
  DATEVALUE: (a, ev) => {
    const s = toStr(ev(a[0])).trim()
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
    if (m) return serial(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])))
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s) // dd/mm/yyyy, as used in India
    if (m) return serial(new Date(Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1])))
    const t = Date.parse(s + ' UTC')
    if (Number.isNaN(t)) throw new Error(ERR.value)
    return serial(new Date(t))
  },
  WEEKNUM: (a, ev) => { const d = toDate(ev(a[0])); const type = numOpt(a, ev, 1, 1); const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); const startDay = type === 2 ? 1 : 0; const offset = (jan1.getUTCDay() - startDay + 7) % 7; return Math.floor((serial(d) - serial(jan1) + offset) / 7) + 1 },
  ISOWEEKNUM: (a, ev) => { const d = toDate(ev(a[0])); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7) },
  WORKDAY: (a, ev) => {
    let t = toDate(ev(a[0])).getTime(); let n = Math.trunc(num1(a, ev, 1)); const hol = holidaySet(a[2], ev); const step = n < 0 ? -1 : 1
    while (n !== 0) { t += step * 86400000; if (isWorkday(t, hol)) n -= step }
    return iso(new Date(t))
  },
  'NETWORKDAYS.INTL': (a, ev) => FUNCTIONS.NETWORKDAYS(a, ev),
  YEARFRAC: (a, ev) => { const s = toDate(ev(a[0])), e = toDate(ev(a[1])); const basis = numOpt(a, ev, 2, 0); const days = Math.abs(serial(e) - serial(s)); if (basis === 1) return days / 365.25; if (basis === 2) return days / 360; if (basis === 3) return days / 365; const [x, y] = s <= e ? [s, e] : [e, s]; let d1 = x.getUTCDate(), d2 = y.getUTCDate(); if (d1 === 31) d1 = 30; if (d2 === 31 && d1 === 30) d2 = 30; return ((y.getUTCFullYear() - x.getUTCFullYear()) * 360 + (y.getUTCMonth() - x.getUTCMonth()) * 30 + (d2 - d1)) / 360 },
  DAYS360: (a, ev) => { const s = toDate(ev(a[0])), e = toDate(ev(a[1])); let d1 = s.getUTCDate(), d2 = e.getUTCDate(); if (d1 === 31) d1 = 30; if (d2 === 31 && d1 === 30) d2 = 30; return (e.getUTCFullYear() - s.getUTCFullYear()) * 360 + (e.getUTCMonth() - s.getUTCMonth()) * 30 + (d2 - d1) },
  // Lookup and reference
  // Listed so they count as supported; evaluate() answers them because they need the cell's position.
  ROW: () => { throw new Error(ERR.value) },
  COLUMN: () => { throw new Error(ERR.value) },
  ROWS: (a, ev) => toMatrix(a[0], ev).length,
  COLUMNS: (a, ev) => toMatrix(a[0], ev)[0]?.length ?? 0,
  LOOKUP: (a, ev) => {
    const key = ev(a[0]); const look = flat(ev(a[1])); const ret = a[2] ? flat(ev(a[2])) : look
    let best = -1
    for (let i = 0; i < look.length; i++) { if (look[i] === null) continue; if (cmpValues(look[i], key) <= 0) best = i; else break }
    if (best < 0) throw new Error(ERR.na)
    return ret[best] ?? null
  },
  XMATCH: (a, ev) => { const v = ev(a[0]); const list = flat(ev(a[1])); const i = list.findIndex((x) => same(x, v)); if (i < 0) throw new Error(ERR.na); return i + 1 },
  TRANSPOSE: (a, ev) => asResult(transpose(toMatrix(a[0], ev))),
  FILTER: (a, ev) => {
    const m = toMatrix(a[0], ev); const inc = flat(ev(a[1]))
    const out = m.filter((_, i) => inc[i] !== undefined && truthy(inc[i] ?? false))
    if (!out.length) { if (a[2]) return ev(a[2]); throw new Error(ERR.calc) }
    return asResult(out)
  },
  SORT: (a, ev) => {
    const m = toMatrix(a[0], ev); const idx = numOpt(a, ev, 1, 1) - 1; const order = numOpt(a, ev, 2, 1)
    if (idx < 0 || idx >= (m[0]?.length ?? 0)) throw new Error(ERR.value)
    return asResult([...m].sort((x, y) => cmpValues(x[idx], y[idx]) * (order < 0 ? -1 : 1)))
  },
  SORTBY: (a, ev) => {
    const m = toMatrix(a[0], ev); const by = flat(ev(a[1])); const order = numOpt(a, ev, 2, 1)
    if (by.length !== m.length) throw new Error(ERR.value)
    return asResult(m.map((r, i) => ({ r, k: by[i] })).sort((x, y) => cmpValues(x.k, y.k) * (order < 0 ? -1 : 1)).map((x) => x.r))
  },
  UNIQUE: (a, ev) => asResult(uniqueRows(toMatrix(a[0], ev), a[2] ? truthy(ev(a[2])) : false)),
  SEQUENCE: (a, ev) => {
    const rows = Math.floor(num1(a, ev)); const cols = Math.floor(numOpt(a, ev, 1, 1)); const start = numOpt(a, ev, 2, 1); const step = numOpt(a, ev, 3, 1)
    if (rows < 1 || cols < 1 || rows * cols > 10000) throw new Error(ERR.value)
    const m: Matrix = []
    for (let r = 0; r < rows; r++) { const row: FValue[] = []; for (let c = 0; c < cols; c++) row.push(D(start).plus(D(step).mul(r * cols + c)).toNumber()); m.push(row) }
    return asResult(m)
  },
  TAKE: (a, ev) => { const m = toMatrix(a[0], ev); const n = Math.trunc(num1(a, ev, 1)); return asResult(n >= 0 ? m.slice(0, n) : m.slice(n)) },
  DROP: (a, ev) => { const m = toMatrix(a[0], ev); const n = Math.trunc(num1(a, ev, 1)); const out = n >= 0 ? m.slice(n) : m.slice(0, n); if (!out.length) throw new Error(ERR.calc); return asResult(out) },
  // Financial
  PMT: (a, ev) => pmtOf(num1(a, ev), num1(a, ev, 1), num1(a, ev, 2), numOpt(a, ev, 3, 0), numOpt(a, ev, 4, 0)),
  FV: (a, ev) => fvOf(num1(a, ev), num1(a, ev, 1), num1(a, ev, 2), numOpt(a, ev, 3, 0), numOpt(a, ev, 4, 0)),
  PV: (a, ev) => {
    const rate = num1(a, ev), nper = num1(a, ev, 1), pmt = num1(a, ev, 2), fv = numOpt(a, ev, 3, 0), type = numOpt(a, ev, 4, 0)
    if (rate === 0) return -(fv + pmt * nper)
    const f = (1 + rate) ** nper
    return -(fv + pmt * (1 + rate * type) * (f - 1) / rate) / f
  },
  NPER: (a, ev) => {
    const rate = num1(a, ev), pmt = num1(a, ev, 1), pv = num1(a, ev, 2), fv = numOpt(a, ev, 3, 0), type = numOpt(a, ev, 4, 0)
    if (rate === 0) { if (pmt === 0) throw new Error(ERR.num); return -(pv + fv) / pmt }
    const z = pmt * (1 + rate * type) / rate
    return requireNum(Math.log((z - fv) / (pv + z)) / Math.log(1 + rate))
  },
  RATE: (a, ev) => {
    const nper = num1(a, ev), pmt = num1(a, ev, 1), pv = num1(a, ev, 2), fv = numOpt(a, ev, 3, 0), type = numOpt(a, ev, 4, 0), guess = numOpt(a, ev, 5, 0.1)
    return solve((r) => (Math.abs(r) < 1e-12 ? pv + pmt * nper + fv : pv * (1 + r) ** nper + pmt * (1 + r * type) * ((1 + r) ** nper - 1) / r + fv), guess)
  },
  IPMT: (a, ev) => ipmtOf(num1(a, ev), num1(a, ev, 1), num1(a, ev, 2), num1(a, ev, 3), numOpt(a, ev, 4, 0), numOpt(a, ev, 5, 0)),
  PPMT: (a, ev) => { const rate = num1(a, ev), per = num1(a, ev, 1), nper = num1(a, ev, 2), pv = num1(a, ev, 3), fv = numOpt(a, ev, 4, 0), type = numOpt(a, ev, 5, 0); return pmtOf(rate, nper, pv, fv, type) - ipmtOf(rate, per, nper, pv, fv, type) },
  NPV: (a, ev) => { const rate = num1(a, ev); const cf = numbersIn(a.slice(1).map(ev)); return cf.reduce((s, c, i) => s + c / (1 + rate) ** (i + 1), 0) },
  IRR: (a, ev) => { const cf = numbersIn([ev(a[0])]); if (!cf.some((c) => c > 0) || !cf.some((c) => c < 0)) throw new Error(ERR.num); return solve((r) => cf.reduce((s, c, i) => s + c / (1 + r) ** i, 0), numOpt(a, ev, 1, 0.1)) },
  XNPV: (a, ev) => { const rate = num1(a, ev); const cf = flat(ev(a[1])).map(toNumber); const d = flat(ev(a[2])).map((x) => serial(toDate(x))); if (cf.length !== d.length) throw new Error(ERR.num); return cf.reduce((s, c, i) => s + c / (1 + rate) ** ((d[i] - d[0]) / 365), 0) },
  XIRR: (a, ev) => { const cf = flat(ev(a[0])).map(toNumber); const d = flat(ev(a[1])).map((x) => serial(toDate(x))); if (cf.length !== d.length || !cf.some((c) => c > 0) || !cf.some((c) => c < 0)) throw new Error(ERR.num); return solve((r) => cf.reduce((s, c, i) => s + c / (1 + r) ** ((d[i] - d[0]) / 365), 0), numOpt(a, ev, 2, 0.1)) },
  SLN: (a, ev) => { const life = num1(a, ev, 2); if (life === 0) throw new Error(ERR.div0); return (num1(a, ev) - num1(a, ev, 1)) / life },
  DDB: (a, ev) => {
    const cost = num1(a, ev), salvage = num1(a, ev, 1), life = num1(a, ev, 2), period = num1(a, ev, 3), factor = numOpt(a, ev, 4, 2)
    if (life <= 0 || period < 1 || period > life) throw new Error(ERR.num)
    let book = cost, dep = 0
    for (let p = 1; p <= period; p++) { dep = Math.max(0, Math.min(book * factor / life, book - salvage)); book -= dep }
    return dep
  },
  EFFECT: (a, ev) => { const r = num1(a, ev), n = Math.floor(num1(a, ev, 1)); if (r <= 0 || n < 1) throw new Error(ERR.num); return (1 + r / n) ** n - 1 },
  NOMINAL: (a, ev) => { const r = num1(a, ev), n = Math.floor(num1(a, ev, 1)); if (r <= 0 || n < 1) throw new Error(ERR.num); return n * ((1 + r) ** (1 / n) - 1) },
  CUMIPMT: (a, ev) => { const rate = num1(a, ev), nper = num1(a, ev, 1), pv = num1(a, ev, 2), s = num1(a, ev, 3), e = num1(a, ev, 4), type = num1(a, ev, 5); let t = 0; for (let p = s; p <= e; p++) t += ipmtOf(rate, p, nper, pv, 0, type); return t },
  CUMPRINC: (a, ev) => { const rate = num1(a, ev), nper = num1(a, ev, 1), pv = num1(a, ev, 2), s = num1(a, ev, 3), e = num1(a, ev, 4), type = num1(a, ev, 5); const pmt = pmtOf(rate, nper, pv, 0, type); let t = 0; for (let p = s; p <= e; p++) t += pmt - ipmtOf(rate, p, nper, pv, 0, type); return t },
} satisfies Record<string, Fn>)

export const SUPPORTED_FUNCTIONS = Object.keys(FUNCTIONS).sort()

const isDay = (v: FValue) => typeof v === 'string' && v.length === 10 && dateSerial(v) !== null

function binary(op: string, a: FValue, b: FValue): FValue {
  if (isError(a)) throw new Error(a)
  if (isError(b)) throw new Error(b)
  switch (op) {
    case '+': case '-': {
      const x = toNumber(a), y = toNumber(b)
      const n = op === '+' ? D(x).plus(y).toNumber() : D(x).minus(y).toNumber()
      // A date plus or minus days is a date; a date minus a date is a number of days.
      const da = isDay(a), db = isDay(b)
      return (da && !db) || (db && !da && op === '+') ? iso(new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000)) : n
    }
    case '*': return D(toNumber(a)).mul(toNumber(b)).toNumber()
    case '/': { const d = toNumber(b); if (d === 0) throw new Error(ERR.div0); return D(toNumber(a)).div(d).toNumber() }
    case '^': return Math.pow(toNumber(a), toNumber(b))
    case '&': return toStr(a) + toStr(b)
    default: {
      const na = typeof a === 'number' || typeof b === 'number'
      if (na) {
        // A number against words: never equal, and words sort after numbers (as in Excel).
        const word = (v: FValue) => { if (typeof v !== 'string') return false; try { toNumber(v); return v.trim() === '' } catch { return true } }
        if (word(a) || word(b)) return op === '<>' ? true : op === '=' ? false : word(a) ? op[0] === '>' : op[0] === '<'
      }
      const x = na ? toNumber(a) : toStr(a).toLowerCase()
      const y = na ? toNumber(b) : toStr(b).toLowerCase()
      switch (op) {
        case '=': return x === y
        case '<>': return x !== y
        case '<': return x < y
        case '>': return x > y
        case '<=': return x <= y
        default: return x >= y
      }
    }
  }
}

export function evaluate(node: Node, ctx: EvalContext): FValue {
  const ev = (n: Node): FValue => {
    switch (n.k) {
      case 'num': return n.v
      case 'str': return n.v
      case 'bool': return n.v
      case 'ref': return ctx.cell(n.col, n.row)
      case 'range': {
        const out: FValue[] = []
        const r2 = Math.min(n.r2, ctx.lastRow)
        for (let r = n.r1; r <= r2; r++) for (let c = n.c1; c <= n.c2; c++) out.push(ctx.cell(c, r))
        return out
      }
      case 'colrange': {
        const out: FValue[] = []
        for (let r = 2; r <= ctx.lastRow; r++) for (let c = n.c1; c <= n.c2; c++) out.push(ctx.cell(c, r))
        return out
      }
      case 'colref': {
        const idx = ctx.columnIndex(n.name)
        if (idx < 0) throw new Error(ERR.ref)
        return ctx.cell(idx, ctx.currentRow)
      }
      case 'xref': {
        const sub = ctx.sheet?.(n.sheet)
        if (!sub) throw new Error(ERR.ref)
        const v = evaluate(n.node, sub)
        if (isError(v)) throw new Error(v)
        return v
      }
      case 'nameref': {
        const target = ctx.name?.(n.name)
        if (!target) throw new Error(ERR.name)
        const v = ev(target)
        const w = widthOf(target)
        if (Array.isArray(v) && w > 1 && !Array.isArray(v[0])) {
          const rows: FValue[] = []
          for (let i = 0; i < v.length; i += w) rows.push(v.slice(i, i + w))
          return rows
        }
        return v
      }
      case 'neg': return D(toNumber(ev(n.a))).neg().toNumber()
      case 'pct': return D(toNumber(ev(n.a))).div(100).toNumber()
      case 'call': {
        // ROW and COLUMN are about where a cell is, not what it holds, so they are answered here.
        if (n.name === 'ROW' || n.name === 'COLUMN') {
          const a = n.args[0]
          if (!a) { if (n.name === 'ROW') return ctx.currentRow; throw new Error(ERR.value) }
          if (a.k === 'ref') return n.name === 'ROW' ? a.row : a.col + 1
          if (a.k === 'range') return n.name === 'ROW' ? a.r1 : a.c1 + 1
          if (a.k === 'colref') { const at = ctx.columnIndex(a.name); if (at < 0) throw new Error(ERR.ref); return n.name === 'ROW' ? ctx.currentRow : at + 1 }
          throw new Error(ERR.value)
        }
        const f = FUNCTIONS[n.name]
        if (!f) throw new Error(ERR.name)
        return f(n.args, ev)
      }
      case 'bin': {
        const a = ev(n.a)
        const b = ev(n.b)
        if (Array.isArray(a) || Array.isArray(b)) {
          // Element-wise, as in Excel's array formulas: B2:B6>2 gives one TRUE/FALSE per cell.
          const fa = flat(a), fb = flat(b)
          const len = Math.max(fa.length, fb.length)
          const out: FValue[] = []
          for (let i = 0; i < len; i++) {
            const x = fa.length === 1 ? fa[0] : fa[i] ?? null
            const y = fb.length === 1 ? fb[0] : fb[i] ?? null
            try { out.push(binary(n.op, x, y)) } catch (e) { const m = (e as Error).message; out.push(isError(m) ? m : ERR.value) }
          }
          return out
        }
        return binary(n.op, a, b)
      }
    }
  }
  try {
    const v = ev(node)
    if (typeof v === 'number' && !Number.isFinite(v)) return ERR.div0
    return v
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    return isError(m) ? m : ERR.value
  }
}

/** Names of functions used in a formula that the engine doesn't know. */
export function unsupportedFunctions(formula: string): string[] {
  const names = new Set<string>()
  for (const m of formula.toUpperCase().matchAll(/([A-Z][A-Z0-9.]*)\s*\(/g)) if (!FUNCTIONS[m[1]]) names.add(m[1])
  return [...names]
}

// ---------- sheet-level computation ----------

/** A leading apostrophe marks literal text (as in Excel); it is not shown. */
export const literal = (s: string) => (s.startsWith("'") ? s.slice(1) : s)

export const isFormula = (v: unknown): boolean => typeof v === 'string' && v.startsWith('=') && v.length > 1

export interface Computed {
  /** values[rowIndex][colIndex] after formulas */
  values: FValue[][]
  totals: (number | null)[]
  /** "col:row" keys of cells filled by a dynamic-array formula. */
  spilled?: Set<string>
}

export function coerce(v: CellValue, col?: Column): FValue {
  if (v === undefined || v === null || v === '') return null
  if (col && (col.type === 'number' || col.type === 'currency') && typeof v === 'string' && !isFormula(v)) {
    const n = Number(v.replace(/[,₹$€£\s]/g, ''))
    return Number.isNaN(n) ? v : n
  }
  return v
}

/** A number typed or pasted by a person: "1,250", "₹ 499", "Rs. 40". Null when it isn't one. */
export function typedNumber(text: string): number | null {
  const t = text.trim().replace(/^(?:rs\.?|inr|₹|\$|€|£)\s*/i, '').replace(/[,\s]/g, '')
  return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null
}

/** Ids of the calculation columns whose result is money: built from money columns, directly or through another calculation. */
export function moneyColumns(cols: Column[]): Set<string> {
  const names = new Set(cols.filter((c) => c.type === 'currency').map((c) => `[${c.name.toLowerCase()}]`))
  const out = new Set<string>()
  for (let more = true; more;) {
    more = false
    for (const c of cols) {
      if (c.type !== 'formula' || out.has(c.id) || /%|percent|ratio|\bdays\b/i.test(c.name)) continue
      if (![...names].some((m) => (c.formula ?? '').toLowerCase().includes(m))) continue
      out.add(c.id); names.add(`[${c.name.toLowerCase()}]`); more = true
    }
  }
  return out
}

const moneyFormulas = new Map<string, boolean>()

/** Rows × columns of a dynamic-array result; a flat array is one column. */
function shapeOf(v: FValue[]): Matrix {
  return v.length && Array.isArray(v[0]) ? (v as Matrix) : v.map((x) => [x])
}
const firstScalar = (v: FValue): FValue => (Array.isArray(v) ? firstScalar(v[0] ?? null) : v)

interface Engine { cell(c: number, r: number): FValue; ctx(r: number): EvalContext; compute(): Computed }

/**
 * Calculate one sheet. Pass the workbook to allow 'Other sheet'!A1 references and named ranges;
 * without it those give #REF! / #NAME?. Circular references across sheets give #CIRC!.
 */
/** A column that only numbers the rows (S. No). It is never a quantity to add up or chart. */
export const isRowNumber = (c: Pick<Column, 'type' | 'formula'>) => c.type === 'formula' && /^=\s*ROW\(\)\s*-\s*1\s*$/i.test(c.formula ?? '')

export function computeSheet(sheet: Sheet, wb?: Workbook): Computed {
  const engines = new Map<string, Engine>()
  const visiting = new Set<string>()
  const names = new Map<string, Node | null>()
  const byName = (n: string) => wb?.sheets.find((s) => s.name.trim().toLowerCase() === n.trim().toLowerCase())
  const engineFor = (s: Sheet): Engine => {
    let e = engines.get(s.id)
    if (!e) { e = makeEngine(s, { visiting, otherSheet: (n) => { const t = byName(n); return t ? engineFor(t) : null }, name: (n) => {
      const key = n.toUpperCase()
      if (!names.has(key)) {
        const def = wb?.names?.find((x) => x.name.toUpperCase() === key)
        let node: Node | null = null
        if (def) { try { node = parse(def.ref) } catch { node = null } }
        names.set(key, node)
      }
      return names.get(key) ?? null
    } }); engines.set(s.id, e) }
    return e
  }
  return engineFor(sheet).compute()
}

interface EngineEnv { visiting: Set<string>; otherSheet: (name: string) => Engine | null; name: (n: string) => Node | null }

function makeEngine(sheet: Sheet, env: EngineEnv): Engine {
  const cols = sheet.columns
  const rows = sheet.rows
  // A calculation built from money columns is shown as money (₹0.00), like the Excel export does.
  const money = moneyColumns(cols)
  for (const c of cols) if (c.type === 'formula') moneyFormulas.set(c.id, money.has(c.id))
  const nameIdx = new Map(cols.map((c, i) => [c.name.trim().toLowerCase(), i]))
  let memo = new Map<string, FValue>()
  const parsed = new Map<string, Node | string>()
  /** Cells filled by a dynamic-array formula above or to the left. */
  let spill = new Map<string, FValue>()
  const arrays = new Map<string, Matrix>()
  const getTree = (f: string): Node | string => {
    let t = parsed.get(f)
    if (t === undefined) {
      try { t = parse(f) } catch (e) { t = isError((e as Error).message) ? (e as Error).message : ERR.value }
      parsed.set(f, t)
    }
    return t
  }
  const lastRow = rows.length + 1
  const rawAt = (c: number, ri: number) => { const col = cols[c]; return col.type === 'formula' && col.formula ? col.formula : rows[ri].cells[col.id] }
  const ctx = (r: number): EvalContext => ({
    cell,
    columnIndex: (n) => nameIdx.get(n.toLowerCase()) ?? -1,
    currentRow: r,
    lastRow,
    sheet: (n) => { const e = env.otherSheet(n); return e ? e.ctx(r) : null },
    name: env.name,
  })
  function cell(c: number, r: number): FValue {
    const ri = r - 2
    if (c < 0 || c >= cols.length) return ERR.ref
    if (r === 1) return cols[c].name
    if (ri < 0 || ri >= rows.length) return null
    const key = `${c}:${ri}`
    if (memo.has(key)) return memo.get(key)!
    const col = cols[c]
    const raw = rawAt(c, ri)
    if (!isFormula(raw)) {
      const v = (raw === null || raw === undefined || raw === '') && spill.has(key) ? spill.get(key)! : coerce(raw ?? null, col)
      memo.set(key, v)
      return v
    }
    const vkey = `${sheet.id}|${key}`
    if (env.visiting.has(vkey)) return ERR.circ
    env.visiting.add(vkey)
    const tree = getTree(raw as string)
    const v = typeof tree === 'string' ? tree : evaluate(tree, ctx(r))
    env.visiting.delete(vkey)
    let out: FValue
    if (Array.isArray(v) && col.type !== 'formula') {
      const m = shapeOf(v)
      arrays.set(key, m)
      out = m.length === 1 && m[0].length === 1 ? firstScalar(m[0][0]) : spillBlocked(c, ri, m) ? ERR.spill : firstScalar(m[0][0])
    } else out = firstScalar(v)
    memo.set(key, out)
    return out
  }
  /** A spill needs empty cells for the whole result, inside the sheet. */
  function spillBlocked(c: number, ri: number, m: Matrix) {
    if (ri + m.length > rows.length || c + (m[0]?.length ?? 0) > cols.length) return true
    for (let i = 0; i < m.length; i++) for (let j = 0; j < m[i].length; j++) {
      if (i === 0 && j === 0) continue
      const col = cols[c + j]
      if (col.type === 'formula' || col.type === 'photo') return true
      const raw = rows[ri + i].cells[col.id]
      if (raw !== null && raw !== undefined && raw !== '') return true
    }
    return false
  }
  let result: Computed | null = null
  return {
    cell,
    ctx,
    compute() {
      if (result) return result
      let values = rows.map((_, ri) => cols.map((_, ci) => cell(ci, ri + 2)))
      if (arrays.size) {
        // Second pass: place spilled values, then recalculate so formulas that read them see them.
        const next = new Map<string, FValue>()
        for (const [key, m] of arrays) {
          const [c, ri] = key.split(':').map(Number)
          if (m.length === 1 && m[0].length === 1) continue
          if (spillBlocked(c, ri, m)) continue
          m.forEach((row, i) => row.forEach((v, j) => { if (i || j) next.set(`${c + j}:${ri + i}`, firstScalar(v)) }))
        }
        if (next.size) {
          spill = next
          memo = new Map()
          arrays.clear()
          values = rows.map((_, ri) => cols.map((_, ci) => cell(ci, ri + 2)))
        }
      }
      const totals = cols.map((c, ci) => {
        if (c.total === false) return null
        if (!(c.total || c.type === 'currency' || (c.type === 'formula' && values.some((r) => typeof r[ci] === 'number')))) return null
        if (c.type !== 'number' && c.type !== 'currency' && c.type !== 'formula') return null
        return values.reduce((s, r) => (typeof r[ci] === 'number' ? s.plus(r[ci] as number) : s), D(0)).toNumber()
      })
      result = { values, totals, spilled: new Set(spill.keys()) }
      return result
    },
  }
}

/** Turn a SheetEase formula with [Column] references into a plain A1 formula for Excel. */
export function toExcelFormula(formula: string, columns: Column[], excelRow: number): string {
  const nameIdx = new Map(columns.map((c, i) => [c.name.trim().toLowerCase(), i]))
  let out = ''
  let inStr = false
  for (let i = 0; i < formula.length; i++) {
    const ch = formula[i]
    if (ch === '"') inStr = !inStr
    if (!inStr && ch === '[') {
      const j = formula.indexOf(']', i)
      const idx = nameIdx.get(formula.slice(i + 1, j).trim().toLowerCase())
      out += idx === undefined ? '#REF!' : `${colLetter(idx)}${excelRow}`
      i = j
      continue
    }
    // Functions newer than Excel 2010 are stored with the _xlfn. prefix, or Excel shows #NAME?.
    if (!inStr && /[A-Z]/i.test(ch) && !/[A-Z0-9_.]/i.test(formula[i - 1] ?? '')) {
      const m = /^(CONCAT|TEXTJOIN|XLOOKUP|DAYS|IFS|SWITCH|MAXIFS|MINIFS|IFNA|STDEV\.S|STDEV\.P|VAR\.S|VAR\.P|MODE\.SNGL|PERCENTILE\.INC|QUARTILE\.INC|RANK\.EQ|FORECAST\.LINEAR|CEILING\.MATH|FLOOR\.MATH|XOR|ISOWEEKNUM|NUMBERVALUE|UNICHAR|UNICODE|TEXTBEFORE|TEXTAFTER|TEXTSPLIT|XMATCH|TAKE|DROP|SEQUENCE|UNIQUE|SORTBY|SORT|FILTER|NETWORKDAYS\.INTL)\(/i.exec(formula.slice(i))
      if (m) {
        const fn = m[1].toUpperCase()
        // Dynamic-array functions also need the _xlws. worksheet prefix in the file format.
        out += ['FILTER', 'SORT'].includes(fn) ? `_xlfn._xlws.${fn}(` : `_xlfn.${fn}(`
        i += m[0].length - 1
        continue
      }
    }
    out += ch
  }
  return out.replace(/^=/, '')
}

export function formatValue(v: FValue, col?: Column, currency = '₹'): string {
  if (v === null || v === undefined) return ''
  if (Array.isArray(v)) return formatValue(v[0] ?? null, col, currency)
  if (typeof v === 'boolean') return col?.type === 'checkbox' ? (v ? '✓' : '') : v ? 'TRUE' : 'FALSE'
  if (typeof v === 'number') {
    if (col?.type === 'currency' || (col?.type === 'formula' && moneyFormulas.get(col.id))) return currency + v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { maximumFractionDigits: 4 })
  }
  return literal(String(v))
}
