// Visual Formula Builder: pick what you want in words; it writes the formula and explains it.
import { useMemo, useState } from 'react'
import type { Column, Sheet, Workbook } from '@/types'
import { computeSheet, formatValue, parse, SUPPORTED_FUNCTIONS } from '@/engines/formula'
import { colLetter } from '@/utils/id'

type Recipe = { id: string; label: string; explain: (a: string, b: string, n: string) => string; build: (a: string, b: string, n: string) => string; needs: ('a' | 'b' | 'n')[] }

const RECIPES: Recipe[] = [
  { id: 'mul', label: 'Multiply two columns', needs: ['a', 'b'], build: (a, b) => `=[${a}]*[${b}]`, explain: (a, b) => `${a} × ${b} for each record` },
  { id: 'add', label: 'Add two columns', needs: ['a', 'b'], build: (a, b) => `=[${a}]+[${b}]`, explain: (a, b) => `${a} + ${b}` },
  { id: 'sub', label: 'Subtract (difference / balance)', needs: ['a', 'b'], build: (a, b) => `=[${a}]-[${b}]`, explain: (a, b) => `${a} − ${b}` },
  { id: 'pct', label: 'Percentage of a column', needs: ['a', 'n'], build: (a, _b, n) => `=ROUND([${a}]*${n || 0}/100,2)`, explain: (a, _b, n) => `${n || 0}% of ${a}` },
  { id: 'gst', label: 'Add GST / tax', needs: ['a', 'n'], build: (a, _b, n) => `=ROUND([${a}]*(1+${n || 18}/100),2)`, explain: (a, _b, n) => `${a} plus ${n || 18}% tax` },
  { id: 'disc', label: 'Apply a discount %', needs: ['a', 'b'], build: (a, b) => `=ROUND([${a}]*(1-[${b}]/100),2)`, explain: (a, b) => `${a} less ${b}% discount` },
  { id: 'if', label: 'Flag when a value is low', needs: ['a', 'n'], build: (a, _b, n) => `=IF([${a}]<=${n || 0},"Low","OK")`, explain: (a, _b, n) => `“Low” when ${a} is ${n || 0} or less` },
  { id: 'join', label: 'Join two text columns', needs: ['a', 'b'], build: (a, b) => `=[${a}]&" "&[${b}]`, explain: (a, b) => `${a} and ${b} in one text` },
  { id: 'days', label: 'Days between two dates', needs: ['a', 'b'], build: (a, b) => `=DAYS([${a}],[${b}])`, explain: (a, b) => `days from ${b} to ${a}` },
  { id: 'round', label: 'Round a number', needs: ['a', 'n'], build: (a, _b, n) => `=ROUND([${a}],${n || 0})`, explain: (a, _b, n) => `${a} rounded to ${n || 0} decimals` },
]

export function FormulaBuilder({ sheet, wb, onUse, initial }: { sheet: Sheet; wb?: Workbook; onUse: (formula: string) => void; initial?: string }) {
  const cols = sheet.columns.filter((c) => c.type !== 'photo')
  const nums = cols.filter((c) => ['number', 'currency', 'formula'].includes(c.type))
  const [rid, setRid] = useState('mul')
  const r = RECIPES.find((x) => x.id === rid)!
  const [a, setA] = useState(nums[0]?.name ?? cols[0]?.name ?? '')
  const [b, setB] = useState(nums[1]?.name ?? cols[1]?.name ?? '')
  const [n, setN] = useState('18')
  const [manual, setManual] = useState(initial ?? '')
  const formula = manual || r.build(a, b, n)
  const preview = useMemo(() => {
    try {
      parse(formula)
      if (!sheet.rows.length) return 'Add a record to see a result.'
      const probe: Sheet = { ...sheet, columns: [...sheet.columns, { id: '__probe', name: '__probe', type: 'formula', formula }] }
      const { values } = computeSheet(probe, wb)
      return `First record → ${formatValue(values[0][values[0].length - 1])}`
    } catch (e) {
      return `Can’t read this formula (${(e as Error).message}).`
    }
  }, [formula, sheet, wb])
  const select = (value: string, set: (v: string) => void, list: Column[], label: string) => (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="text-muted">{label}</span>
      <select className="field" value={value} onChange={(e) => { set(e.target.value); setManual('') }}>
        {list.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
      </select>
    </label>
  )
  return (
    <div className="space-y-3">
      <label className="flex flex-col gap-1 text-[13px]">
        <span className="text-muted">I want to…</span>
        <select className="field" value={rid} onChange={(e) => { setRid(e.target.value); setManual('') }}>
          {RECIPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        {r.needs.includes('a') && select(a, setA, rid === 'join' ? cols : nums.length ? nums : cols, 'Column')}
        {r.needs.includes('b') && select(b, setB, rid === 'join' ? cols : nums.length ? nums : cols, rid === 'disc' ? 'Discount % column' : 'And')}
        {r.needs.includes('n') && (
          <label className="flex flex-col gap-1 text-[13px]"><span className="text-muted">Number</span><input className="field" inputMode="decimal" value={n} onChange={(e) => { setN(e.target.value.replace(/[^\d.]/g, '')); setManual('') }} /></label>
        )}
      </div>
      <div className="rounded-xl border border-line bg-bg/50 p-3">
        <p className="text-[12px] text-muted">Formula</p>
        <input className="mt-1 w-full bg-transparent font-mono text-[13px] outline-none" value={formula} onChange={(e) => setManual(e.target.value)} aria-label="Formula" />
        <p className="mt-2 text-[13px]">{manual ? 'Your own formula' : r.explain(a, b, n)}</p>
        <p className="mt-1 text-[12px] text-accent">{preview}</p>
      </div>
      <details className="text-[12px] text-muted">
        <summary className="cursor-pointer">How formulas work</summary>
        <p className="mt-2">Use <code>[Column name]</code> for the same record, or Excel-style references like <code>A2</code> and <code>SUM(D2:D20)</code>. Columns here: {sheet.columns.map((c, i) => `${colLetter(i)} = ${c.name}`).join(', ')}.</p>
        <p className="mt-1">Supported functions: {SUPPORTED_FUNCTIONS.join(', ')}.</p>
      </details>
      <button type="button" className="btn-plain w-full justify-center bg-primary !text-primary-ink hover:!bg-primary/90" onClick={() => onUse(formula)}>Use this formula</button>
    </div>
  )
}
