// SheetEase calculation engine: a small, safe spreadsheet formula evaluator.
// No eval(), no network: formulas are tokenised and parsed into a tree, then evaluated
// against the sheet. Arithmetic runs on decimal.js so money adds up exactly (0.1 + 0.2 = 0.3).
import Decimal from 'decimal.js'
import type { CellValue, Column, Sheet } from '@/types'
import { colLetter, letterIndex } from '@/utils/id'

export type FValue = number | string | boolean | null | FValue[]
export const ERR = { div0: '#DIV/0!', ref: '#REF!', name: '#NAME?', value: '#VALUE!', circ: '#CIRC!', na: '#N/A', num: '#NUM!' } as const
const ERRORS = new Set<string>(Object.values(ERR))
export const isError = (v: unknown): v is string => typeof v === 'string' && ERRORS.has(v)

type Tok = { t: 'num' | 'str' | 'ref' | 'name' | 'col' | 'op' | 'lp' | 'rp' | 'comma' | 'colon'; v: string }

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
        throw new Error(ERR.name)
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
  if (Number.isNaN(n)) throw new Error(ERR.value)
  return n
}
const numbersIn = (vals: FValue[]) => flat(vals).filter((x): x is number => typeof x === 'number')
const toStr = (v: FValue): string => (Array.isArray(v) ? toStr(v[0] ?? null) : v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v))
const truthy = (v: FValue) => (typeof v === 'string' ? (v.toUpperCase() === 'TRUE' ? true : v.toUpperCase() === 'FALSE' ? false : toNumber(v) !== 0) : toNumber(v) !== 0)
const round = (n: number, d: number, mode: Decimal.Rounding) => D(n).toDecimalPlaces(Math.max(0, d), mode).toNumber() * 1 + 0
const roundNeg = (n: number, d: number, mode: Decimal.Rounding) => {
  if (d >= 0) return round(n, d, mode)
  const f = 10 ** -d
  return D(n).div(f).toDecimalPlaces(0, mode).mul(f).toNumber()
}

function matchCriteria(value: FValue, crit: FValue): boolean {
  const c = toStr(crit)
  const m = /^(<=|>=|<>|=|<|>)?(.*)$/.exec(c)!
  const op = m[1] ?? '='
  const rhs = m[2]
  const rn = Number(rhs)
  if (rhs !== '' && !Number.isNaN(rn) && (typeof value === 'number' || (value !== null && !Number.isNaN(Number(value))))) {
    const ln = Number(value)
    return op === '=' ? ln === rn : op === '<>' ? ln !== rn : op === '<' ? ln < rn : op === '>' ? ln > rn : op === '<=' ? ln <= rn : ln >= rn
  }
  const ls = toStr(value).toLowerCase()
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
const widthOf = (n: Node) => (n.k === 'range' || n.k === 'colrange' ? n.c2 - n.c1 + 1 : 1)
const same = (a: FValue, b: FValue) => (typeof a === 'number' || typeof b === 'number' ? Number(a) === Number(b) && a !== null && a !== '' : toStr(a).trim().toLowerCase() === toStr(b).trim().toLowerCase())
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
  MIN: (a, ev) => { const n = numbersIn(all(a, ev)); return n.length ? Math.min(...n) : 0 },
  MAX: (a, ev) => { const n = numbersIn(all(a, ev)); return n.length ? Math.max(...n) : 0 },
  COUNT: (a, ev) => numbersIn(all(a, ev)).length,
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
  NOW: () => new Date().toISOString().slice(0, 16).replace('T', ' '),
  YEAR: (a, ev) => toDate(ev(a[0])).getUTCFullYear(),
  MONTH: (a, ev) => toDate(ev(a[0])).getUTCMonth() + 1,
  DAY: (a, ev) => toDate(ev(a[0])).getUTCDate(),
  DAYS: (a, ev) => Math.round((toDate(ev(a[0])).getTime() - toDate(ev(a[1])).getTime()) / 86400000),
  SUMIFS: (a, ev) => { const s = flat(ev(a[0])); const ok = ifsPairs(a, ev, 1); return s.reduce<Decimal>((acc, v, i) => (ok(i) && typeof v === 'number' ? acc.plus(v) : acc), D(0)).toNumber() },
  COUNTIFS: (a, ev) => { const n = flat(ev(a[0])).length; const ok = ifsPairs(a, ev, 0); let c = 0; for (let i = 0; i < n; i++) if (ok(i)) c++; return c },
  MATCH: (a, ev) => { const v = ev(a[0]); const i = flat(ev(a[1])).findIndex((x) => same(x, v)); if (i < 0) throw new Error(ERR.na); return i + 1 },
  INDEX: (a, ev) => {
    const vals = flat(ev(a[0])); const w = widthOf(a[0])
    const r = toNumber(ev(a[1])); const c = a[2] ? toNumber(ev(a[2])) : 1
    const v = vals[(r - 1) * w + (c - 1)]
    if (r < 1 || c < 1 || c > w || v === undefined) throw new Error(ERR.ref)
    return v
  },
  VLOOKUP: (a, ev) => {
    const key = ev(a[0]); const vals = flat(ev(a[1])); const w = widthOf(a[1]); const col = toNumber(ev(a[2]))
    if (col < 1 || col > w) throw new Error(ERR.ref)
    for (let r = 0; r * w < vals.length; r++) if (same(vals[r * w], key)) return vals[r * w + col - 1] ?? null
    throw new Error(ERR.na)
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
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** The common TEXT() formats: numbers (0, 0.00, #,##0, #,##0.00, 0%, ₹#,##0.00) and dates (dd, mm, mmm, mmmm, yy, yyyy). */
function textFormat(v: FValue, fmt: string): string {
  if (/[dmy]/i.test(fmt) && !/[#0]/.test(fmt)) {
    const d = toDate(v)
    return fmt.replace(/yyyy|yy|mmmm|mmm|mm|m|dd|d/gi, (t) => {
      const k = t.toLowerCase()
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
    const key = ev(a[0]); const vals = flat(ev(a[1])); const w = widthOf(a[1]); const row = toNumber(ev(a[2]))
    for (let c = 0; c < w; c++) if (same(vals[c], key)) { const v = vals[(row - 1) * w + c]; if (v === undefined) throw new Error(ERR.ref); return v }
    throw new Error(ERR.na)
  },
} satisfies Record<string, Fn>)

export const SUPPORTED_FUNCTIONS = Object.keys(FUNCTIONS).sort()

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
      case 'neg': return D(toNumber(ev(n.a))).neg().toNumber()
      case 'pct': return D(toNumber(ev(n.a))).div(100).toNumber()
      case 'call': {
        const f = FUNCTIONS[n.name]
        if (!f) throw new Error(ERR.name)
        return f(n.args, ev)
      }
      case 'bin': {
        const a = ev(n.a)
        const b = ev(n.b)
        if (isError(a)) throw new Error(a)
        if (isError(b)) throw new Error(b)
        switch (n.op) {
          case '+': return D(toNumber(a)).plus(toNumber(b)).toNumber()
          case '-': return D(toNumber(a)).minus(toNumber(b)).toNumber()
          case '*': return D(toNumber(a)).mul(toNumber(b)).toNumber()
          case '/': { const d = toNumber(b); if (d === 0) throw new Error(ERR.div0); return D(toNumber(a)).div(d).toNumber() }
          case '^': return Math.pow(toNumber(a), toNumber(b))
          case '&': return toStr(a) + toStr(b)
          default: {
            const na = typeof a === 'number' || typeof b === 'number'
            const x = na ? toNumber(a) : toStr(a).toLowerCase()
            const y = na ? toNumber(b) : toStr(b).toLowerCase()
            switch (n.op) {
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
}

export function coerce(v: CellValue, col?: Column): FValue {
  if (v === undefined || v === null || v === '') return null
  if (col && (col.type === 'number' || col.type === 'currency') && typeof v === 'string' && !isFormula(v)) {
    const n = Number(v.replace(/[,₹$€£\s]/g, ''))
    return Number.isNaN(n) ? v : n
  }
  return v
}

const moneyFormulas = new Map<string, boolean>()

export function computeSheet(sheet: Sheet): Computed {
  const cols = sheet.columns
  const rows = sheet.rows
  // A calculation built from money columns is shown as money (₹0.00), like the Excel export does.
  const money = cols.filter((c) => c.type === 'currency').map((c) => `[${c.name.toLowerCase()}]`)
  for (const c of cols) if (c.type === 'formula') moneyFormulas.set(c.id, money.some((m) => (c.formula ?? '').toLowerCase().includes(m)))
  const nameIdx = new Map(cols.map((c, i) => [c.name.trim().toLowerCase(), i]))
  const memo = new Map<string, FValue>()
  const visiting = new Set<string>()
  const parsed = new Map<string, Node | string>()
  const getTree = (f: string): Node | string => {
    let t = parsed.get(f)
    if (t === undefined) {
      try { t = parse(f) } catch (e) { t = isError((e as Error).message) ? (e as Error).message : ERR.value }
      parsed.set(f, t)
    }
    return t
  }
  const lastRow = rows.length + 1
  const cell = (c: number, r: number): FValue => {
    const ri = r - 2
    if (c < 0 || c >= cols.length) return ERR.ref
    if (r === 1) return cols[c].name
    if (ri < 0 || ri >= rows.length) return null
    const key = `${c}:${ri}`
    if (memo.has(key)) return memo.get(key)!
    const col = cols[c]
    const raw = col.type === 'formula' && col.formula ? col.formula : rows[ri].cells[col.id]
    if (!isFormula(raw)) {
      const v = coerce(raw ?? null, col)
      memo.set(key, v)
      return v
    }
    if (visiting.has(key)) return ERR.circ
    visiting.add(key)
    const tree = getTree(raw as string)
    const v = typeof tree === 'string' ? tree : evaluate(tree, { cell, columnIndex: (n) => nameIdx.get(n.toLowerCase()) ?? -1, currentRow: r, lastRow })
    visiting.delete(key)
    const out = Array.isArray(v) ? (v[0] ?? null) : v
    memo.set(key, out)
    return out
  }
  const values = rows.map((_, ri) => cols.map((_, ci) => cell(ci, ri + 2)))
  const totals = cols.map((c, ci) => {
    if (c.total === false) return null
    if (!(c.total || c.type === 'currency' || (c.type === 'formula' && values.some((r) => typeof r[ci] === 'number')))) return null
    if (c.type !== 'number' && c.type !== 'currency' && c.type !== 'formula') return null
    return values.reduce((s, r) => (typeof r[ci] === 'number' ? s.plus(r[ci] as number) : s), D(0)).toNumber()
  })
  return { values, totals }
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
      const m = /^(CONCAT|TEXTJOIN|XLOOKUP|DAYS|IFS|SWITCH|MAXIFS|MINIFS|IFNA)\(/i.exec(formula.slice(i))
      if (m) { out += `_xlfn.${m[1].toUpperCase()}(`; i += m[0].length - 1; continue }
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
