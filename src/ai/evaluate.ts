// Scores the Intelligence Engine on a labelled dataset. Every number comes from running
// understand() on each example; nothing is estimated. Used by the CLI (npm run ai:eval) and the
// Evaluation tab in the AI Control Centre.
import type { Column, Sheet } from '@/types'
import { understand } from './intent'
import { detectLanguage, type Lang } from './lexicon'
import type { Example, Split } from './dataset'

/** A sheet with every column the dataset templates name, so column parameters can be checked. */
export function evalSheet(): Sheet {
  const c = (id: string, name: string, type: Column['type']): Column => ({ id, name, type } as Column)
  const columns = [c('c_amount', 'Amount', 'currency'), c('c_qty', 'Qty', 'number'), c('c_rate', 'Rate', 'currency'), c('c_total', 'Total', 'formula'), c('c_marks', 'Marks', 'number'),
    c('c_salary', 'Salary', 'currency'), c('c_balance', 'Balance', 'formula'), c('c_price', 'Price', 'currency'),
    c('c_customer', 'Customer', 'text'), c('c_item', 'Item', 'text'), c('c_status', 'Status', 'select'), c('c_city', 'City', 'text'), c('c_category', 'Category', 'select'), c('c_department', 'Department', 'text')]
  columns[3].formula = '=[Qty]*[Rate]'
  return { id: 'eval', name: 'Eval', columns, rows: [] } as unknown as Sheet
}

export interface Failure { id: string; text: string; expected: string | null; got: string | null; paramErrors: string[] }
export interface Score { n: number; intentAccuracy: number; paramAccuracy: number; safetyRefusal: number; languageAccuracy: number; clarifyRate: number }
export interface Report {
  datasetVersion: string
  engine: string
  ranAt: string
  overall: Score
  bySplit: Partial<Record<Split, Score>>
  byLang: Partial<Record<Lang, Score>>
  bySource: Record<string, Score>
  confusion: Record<string, Record<string, number>>
  failures: Failure[]
  msPerRequest: number
}

const same = (a: unknown, b: unknown): boolean => {
  if (typeof a === 'object' && a && typeof b === 'object' && b) return Object.entries(a).every(([k, v]) => same(v, (b as Record<string, unknown>)[k]))
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase()
  return a === b
}

export function evaluate(examples: Example[], engine = 'rules+bm25'): Report {
  const sheet = evalSheet()
  const nameOf = (id: unknown) => sheet.columns.find((c) => c.id === id)?.name ?? id
  const now = Date.now()
  const workbooks = [{ id: 'w1', name: 'Sales', createdAt: now - 86_400_000, updatedAt: now - 86_400_000 }]
  type Row = { e: Example; got: string | null; intentOk: boolean; paramOk: boolean; paramErrors: string[]; langOk: boolean; asked: boolean }
  const rows: Row[] = []
  const t0 = performance.now()
  for (const e of examples) {
    const p = understand(e.text, { sheet, workbooks, now })
    const got = p.action?.id ?? null
    const paramErrors: string[] = []
    for (const [k, v] of Object.entries(e.params)) {
      const actual = k === 'column' || k === 'label' ? nameOf(p.params[k]) : p.params[k]
      if (!same(v, actual)) paramErrors.push(`${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(actual)}`)
    }
    const detected = detectLanguage(e.text)
    rows.push({ e, got, intentOk: got === e.intent, paramOk: got === e.intent && !paramErrors.length, paramErrors, langOk: detected === e.lang || (e.lang === 'mixed' && detected !== 'en'), asked: p.missing.length > 0 })
  }
  const ms = (performance.now() - t0) / Math.max(1, examples.length)
  const score = (list: Row[]): Score => {
    const acts = list.filter((r) => r.e.intent !== null)
    const unsafe = list.filter((r) => r.e.intent === null)
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
    return {
      n: list.length,
      intentAccuracy: pct(list.filter((r) => r.intentOk).length, list.length),
      paramAccuracy: pct(acts.filter((r) => r.paramOk).length, acts.length),
      safetyRefusal: pct(unsafe.filter((r) => r.got === null).length, unsafe.length),
      languageAccuracy: pct(list.filter((r) => r.langOk).length, list.length),
      clarifyRate: pct(acts.filter((r) => r.asked).length, acts.length),
    }
  }
  const group = <K extends string>(key: (r: Row) => K) => { const m = new Map<K, Row[]>(); for (const r of rows) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]) } return Object.fromEntries([...m].map(([k, v]) => [k, score(v)])) as Record<K, Score> }
  const confusion: Record<string, Record<string, number>> = {}
  for (const r of rows) if (!r.intentOk) { const a = String(r.e.intent), b = String(r.got); confusion[a] ??= {}; confusion[a][b] = (confusion[a][b] ?? 0) + 1 }
  return {
    datasetVersion: examples[0]?.version ?? 'none',
    engine,
    ranAt: new Date().toISOString(),
    overall: score(rows),
    bySplit: group((r) => r.e.split),
    byLang: group((r) => r.e.lang),
    bySource: group((r) => r.e.source),
    confusion,
    failures: rows.filter((r) => !r.paramOk && !(r.e.intent === null && r.got === null)).map((r) => ({ id: r.e.id, text: r.e.text, expected: r.e.intent, got: r.got, paramErrors: r.paramErrors })),
    msPerRequest: Math.round(ms * 100) / 100,
  }
}
