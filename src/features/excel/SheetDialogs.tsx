// Ribbon dialogs: find and replace, sort, filter, conditional formatting, named ranges, charts,
// pivot tables, Goal Seek, workbook comparison, functions, protection, data tools and more.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import type { CellStyle, ChartType, CondType, Sheet, Workbook } from '@/types'
import { db } from '@/database/db'
import { addAttachment, attachmentIds, attachmentValue, newColumn } from '@/database/repo'
import { useEditor } from '@/store/editor'
import { computeSheet, formatValue, isFormula, parse, type Node } from '@/engines/formula'
import { FUNCTION_INFO, ERROR_HELP, type FunctionCategory } from '@/engines/functionInfo'
import { NUMBER_FORMATS, formatWithNumFmt, newCondRule, styleKey } from '@/engines/sheetformat'
import { notify } from '@/components/shared/notify'
import { colLetter, cn, letterIndex } from '@/utils/id'
import * as ops from './ops'
import type { DialogKind } from './Ribbon'
import { FormulaBuilder } from './FormulaBuilder'

export interface DialogProps {
  kind: DialogKind | null
  close: () => void
  wb: Workbook
  ctx: ops.Ctx
  onFilter: (f: { colId: string; op: 'contains' | 'equals' | 'empty' | 'notempty' | 'gt' | 'lt'; value: string }) => void
  onSelectCell: (rowId: string, colId: string) => void
  onUseFormula: (formula: string) => void
}

const SOLID = '!bg-[#790B13] !text-[#FFF0DC]'

function Shell({ open, close, title, description, children, footer, wide }: { open: boolean; close: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <GlassDialog open={open} onOpenChange={(o) => { if (!o) close() }}>
      <GlassDialogContent className={cn('max-h-[88dvh] overflow-y-auto!', wide && 'sm:!max-w-[760px]')}>
        <GlassDialogTitle>{title}</GlassDialogTitle>
        {description && <GlassDialogDescription>{description}</GlassDialogDescription>}
        <div className="flex flex-col gap-3 text-[14px]">{children}</div>
        <GlassDialogFooter>{footer ?? <GlassDialogClose onClick={close}>Close</GlassDialogClose>}</GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="flex flex-col gap-1 text-[13px]"><span className="text-muted">{label}</span>{children}</label>
)

export function SheetDialogs(p: DialogProps) {
  const k = p.kind
  return (
    <>
      {(k === 'find' || k === 'replace') && <FindReplace {...p} replace={k === 'replace'} />}
      {k === 'sort' && <SortDialog {...p} />}
      {k === 'filter' && <FilterDialog {...p} />}
      {k === 'cond' && <CondDialog {...p} />}
      {k === 'names' && <NamesDialog {...p} />}
      {k === 'chart' && <ChartDialog {...p} />}
      {k === 'pivot' && <PivotDialog {...p} />}
      {k === 'goal' && <GoalDialog {...p} />}
      {k === 'compare' && <CompareDialog {...p} />}
      {k === 'functions' && <FunctionsDialog {...p} />}
      {k === 'protect' && <ProtectDialog {...p} />}
      {k === 'dedupe' && <DedupeDialog {...p} />}
      {k === 'textcols' && <TextColsDialog {...p} />}
      {k === 'paste' && <PasteSpecialDialog {...p} />}
      {k === 'qrcode' && <CodeDialog {...p} />}
      {k === 'styles' && <StylesDialog {...p} />}
      {k === 'audit' && <AuditDialog {...p} />}
      {k === 'nlformula' && <NlFormulaDialog {...p} />}
      {k === 'formulabuilder' && (
        <Shell open close={p.close} title="Formula Builder" description="Pick what you want in words. SheetEase writes the formula and shows the result for the first record.">
          <FormulaBuilder sheet={p.ctx.sheet} wb={p.wb} onUse={(f) => { p.onUseFormula(f); p.close() }} />
        </Shell>
      )}
    </>
  )
}

// ---------------- find and replace ----------------

function FindReplace({ close, wb, ctx, replace, onSelectCell }: DialogProps & { replace: boolean }) {
  const [q, setQ] = useState('')
  const [r, setR] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [whole, setWhole] = useState(false)
  const [allSheets, setAllSheets] = useState(false)
  const [pos, setPos] = useState(-1)
  const hits = useMemo(() => {
    if (!q) return []
    const out: { sheet: Sheet; rowId: string; colId: string; text: string }[] = []
    for (const s of allSheets ? wb.sheets : [ctx.sheet]) {
      const { values } = computeSheet(s, wb)
      s.rows.forEach((row, ri) => s.columns.forEach((c, ci) => {
        const text = formatValue(values[ri][ci], c)
        const a = matchCase ? text : text.toLowerCase(), b = matchCase ? q : q.toLowerCase()
        if (whole ? a === b : a.includes(b)) out.push({ sheet: s, rowId: row.id, colId: c.id, text })
      }))
    }
    return out
  }, [q, matchCase, whole, allSheets, wb, ctx.sheet])
  const next = () => {
    if (!hits.length) return notify.info('No matches')
    const i = (pos + 1) % hits.length
    setPos(i)
    const h = hits[i]
    if (h.sheet.id !== ctx.sheet.id) useEditor.getState().setSheet(h.sheet.id)
    setTimeout(() => onSelectCell(h.rowId, h.colId), 30)
  }
  const replaceAll = () => {
    if (!q) return
    let n = 0
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi')
    useEditor.getState().apply((w) => ({
      ...w,
      sheets: w.sheets.map((s) => (!allSheets && s.id !== ctx.sheet.id ? s : {
        ...s,
        rows: s.rows.map((row) => {
          let changed = false
          const cells = { ...row.cells }
          for (const c of s.columns) {
            const v = cells[c.id]
            if (v === null || v === undefined || typeof v === 'boolean' || c.type === 'photo' || (typeof v === 'string' && (v.startsWith('att:') || isFormula(v)))) continue
            const t = String(v)
            const hit = whole ? (matchCase ? t === q : t.toLowerCase() === q.toLowerCase()) : re.test(t)
            re.lastIndex = 0
            if (!hit) continue
            const out = whole ? r : t.replace(re, r)
            cells[c.id] = typeof v === 'number' && out !== '' && !Number.isNaN(Number(out)) ? Number(out) : out
            changed = true
            n++
          }
          return changed ? { ...row, cells, updatedAt: Date.now() } : row
        }),
      })),
    }), 'Replace all')
    notify.success(n ? `Replaced ${n} value${n > 1 ? 's' : ''}` : 'Nothing to replace', n ? 'Formulas are not changed. Undo with Ctrl+Z.' : undefined)
  }
  return (
    <Shell open close={close} title={replace ? 'Find and replace' : 'Find'} footer={<>
      <GlassDialogClose onClick={close}>Close</GlassDialogClose>
      {replace && <button type="button" className="btn-plain h-11 rounded-full border border-line px-4" onClick={replaceAll}>Replace all</button>}
      <button type="button" className={cn('btn-plain h-11 rounded-full px-5', SOLID)} onClick={next}>Find next</button>
    </>}>
      <Field label="Find what"><input autoFocus className="field" value={q} onChange={(e) => { setQ(e.target.value); setPos(-1) }} onKeyDown={(e) => e.key === 'Enter' && next()} aria-label="Find what" /></Field>
      {replace && <Field label="Replace with"><input className="field" value={r} onChange={(e) => setR(e.target.value)} aria-label="Replace with" /></Field>}
      <div className="flex flex-wrap gap-4 text-[13px]">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> Match entire cell</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={allSheets} onChange={(e) => setAllSheets(e.target.checked)} /> All sheets</label>
      </div>
      <p className="text-[12.5px] text-muted" aria-live="polite">{q ? `${hits.length} match${hits.length === 1 ? '' : 'es'}${pos >= 0 && hits.length ? ` · showing ${pos + 1}` : ''}` : 'Type to search the values you see.'}</p>
    </Shell>
  )
}

// ---------------- sort and filter ----------------

function SortDialog({ close, wb, ctx }: DialogProps) {
  const cols = ctx.sheet.columns.filter((c) => c.type !== 'photo')
  const [levels, setLevels] = useState<ops.SortLevel[]>([{ colId: (ctx.active ? ctx.sheet.columns[ctx.active.c] : cols[0])?.id ?? '', dir: 'asc' }])
  return (
    <Shell open close={close} title="Sort records" description="Sorts the records themselves (it can be undone). Records with empty values go last." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} onClick={() => { ops.sortRecords(ctx.sheet, levels, wb); close() }}>Sort</GlassDialogClose>
    </>}>
      {levels.map((l, i) => (
        <div key={i} className="flex items-end gap-2">
          <Field label={i === 0 ? 'Sort by' : 'Then by'}>
            <select className="field" value={l.colId} aria-label={i === 0 ? 'Sort by' : `Then by ${i}`} onChange={(e) => setLevels(levels.map((x, j) => (j === i ? { ...x, colId: e.target.value } : x)))}>{cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
          <Field label="Order">
            <select className="field" value={l.dir} aria-label="Order" onChange={(e) => setLevels(levels.map((x, j) => (j === i ? { ...x, dir: e.target.value as 'asc' | 'desc' } : x)))}><option value="asc">A to Z / smallest first</option><option value="desc">Z to A / largest first</option></select>
          </Field>
          {i > 0 && <button type="button" className="btn-plain h-10" aria-label="Remove level" onClick={() => setLevels(levels.filter((_, j) => j !== i))}>✕</button>}
        </div>
      ))}
      {levels.length < 4 && <button type="button" className="btn-plain self-start text-accent" onClick={() => setLevels([...levels, { colId: cols[0]?.id ?? '', dir: 'asc' }])}>+ Add level</button>}
    </Shell>
  )
}

function FilterDialog({ close, ctx, onFilter }: DialogProps) {
  const [colId, setColId] = useState((ctx.active ? ctx.sheet.columns[ctx.active.c] : ctx.sheet.columns[0])?.id ?? '')
  const [op, setOp] = useState<'contains' | 'equals' | 'empty' | 'notempty' | 'gt' | 'lt'>('contains')
  const [value, setValue] = useState('')
  return (
    <Shell open close={close} title="Filter records" description="Show only the records that match. Filters change the view, not the data; combine several by adding more." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} onClick={() => { onFilter({ colId, op, value }); close() }}>Apply filter</GlassDialogClose>
    </>}>
      <Field label="Column"><select className="field" value={colId} onChange={(e) => setColId(e.target.value)}>{ctx.sheet.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Condition"><select className="field" value={op} onChange={(e) => setOp(e.target.value as typeof op)}>
        <option value="contains">contains</option><option value="equals">equals</option><option value="gt">is greater than</option><option value="lt">is less than</option><option value="empty">is empty</option><option value="notempty">is not empty</option>
      </select></Field>
      {op !== 'empty' && op !== 'notempty' && <Field label="Value"><input className="field" value={value} onChange={(e) => setValue(e.target.value)} /></Field>}
    </Shell>
  )
}

// ---------------- conditional formatting ----------------

const COND_LABEL: Record<CondType, string> = { greater: 'Greater than', less: 'Less than', between: 'Between', equal: 'Equal to', contains: 'Text contains', duplicate: 'Duplicate values', unique: 'Unique values', top: 'Top N', bottom: 'Bottom N', blank: 'Blank', notblank: 'Not blank', dataBar: 'Data bars', colorScale: 'Colour scale (red → green)' }
const COND_STYLES: { label: string; style: CellStyle }[] = [
  { label: 'Light red fill, dark red text', style: { fill: '#F8D7D3', color: '#8A1C1C' } },
  { label: 'Green fill, dark green text', style: { fill: '#D7EBD0', color: '#1E5C2B' } },
  { label: 'Yellow fill, dark yellow text', style: { fill: '#FCEBC5', color: '#7A5300' } },
  { label: 'Burgundy fill, cream text', style: { fill: '#790B13', color: '#FFF0DC' } },
  { label: 'Bold burgundy text', style: { color: '#790B13', bold: true } },
]

function CondDialog({ close, ctx }: DialogProps) {
  const a = ops.areaOf(ctx)
  const colIds = a?.colIds ?? []
  const [type, setType] = useState<CondType>('greater')
  const [v1, setV1] = useState('')
  const [v2, setV2] = useState('')
  const [si, setSi] = useState(0)
  const rules = ctx.sheet.conditional ?? []
  const add = () => {
    if (!colIds.length) return
    const rule = newCondRule(colIds, type, v1 || undefined, v2 || undefined, COND_STYLES[si].style as { fill?: string; color?: string; bold?: boolean })
    useEditor.getState().updateSheet((s) => ({ ...s, conditional: [...(s.conditional ?? []), rule] }), 'Conditional formatting')
    notify.success('Rule added', 'It updates as values change and is kept in the Excel file.')
  }
  const needs1 = ['greater', 'less', 'between', 'equal', 'contains', 'top', 'bottom'].includes(type)
  return (
    <Shell open close={close} wide title="Conditional formatting" description={`Applies to: ${colIds.map((id) => ctx.sheet.columns.find((c) => c.id === id)?.name).join(', ') || 'select cells first'} (whole columns).`} footer={<>
      <GlassDialogClose onClick={close}>Close</GlassDialogClose>
      <button type="button" className={cn('btn-plain h-11 rounded-full px-5', SOLID)} onClick={add} disabled={!colIds.length}>Add rule</button>
    </>}>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Format cells that are"><select className="field" value={type} onChange={(e) => setType(e.target.value as CondType)} aria-label="Rule type">{(Object.keys(COND_LABEL) as CondType[]).map((t) => <option key={t} value={t}>{COND_LABEL[t]}</option>)}</select></Field>
        {type !== 'dataBar' && type !== 'colorScale' && <Field label="With"><select className="field" value={si} onChange={(e) => setSi(Number(e.target.value))}>{COND_STYLES.map((s, i) => <option key={i} value={i}>{s.label}</option>)}</select></Field>}
        {needs1 && <Field label={type === 'top' || type === 'bottom' ? 'How many' : 'Value'}><input className="field" aria-label="Rule value" value={v1} onChange={(e) => setV1(e.target.value)} /></Field>}
        {type === 'between' && <Field label="And"><input className="field" value={v2} onChange={(e) => setV2(e.target.value)} /></Field>}
      </div>
      {rules.length > 0 && (
        <div className="rounded-xl border border-line">
          <p className="border-b border-line px-3 py-2 text-[12px] font-semibold text-muted">Rules on this sheet</p>
          {rules.map((r) => (
            <div key={r.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
              <span className="rounded px-1.5 py-0.5" style={{ background: r.style.fill, color: r.style.color, fontWeight: r.style.bold ? 700 : undefined }}>Aa</span>
              <span className="flex-1">{COND_LABEL[r.type]}{r.value ? ` ${r.value}` : ''}{r.value2 ? ` and ${r.value2}` : ''} · {r.colIds.map((id) => ctx.sheet.columns.find((c) => c.id === id)?.name).join(', ')}</span>
              <button type="button" className="btn-plain !h-7 text-danger" onClick={() => useEditor.getState().updateSheet((s) => ({ ...s, conditional: (s.conditional ?? []).filter((x) => x.id !== r.id) }), 'Remove rule')}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </Shell>
  )
}

// ---------------- named ranges ----------------

function NamesDialog({ close, wb, ctx }: DialogProps) {
  const a = ops.areaOf(ctx)
  const suggest = useMemo(() => {
    if (!a || !ctx.sel) return ''
    const r1 = ctx.sheet.rows.findIndex((r) => r.id === a.rowIds[0]) + 2
    const r2 = ctx.sheet.rows.findIndex((r) => r.id === a.rowIds[a.rowIds.length - 1]) + 2
    const c1 = ctx.sheet.columns.findIndex((c) => c.id === a.colIds[0]), c2 = ctx.sheet.columns.findIndex((c) => c.id === a.colIds[a.colIds.length - 1])
    const q = /^[A-Za-z_][A-Za-z0-9_]*$/.test(ctx.sheet.name) ? ctx.sheet.name : `'${ctx.sheet.name.replace(/'/g, "''")}'`
    return `${q}!$${colLetter(c1)}$${r1}:$${colLetter(c2)}$${r2}`
  }, [a, ctx])
  const [name, setName] = useState(a ? ctx.sheet.columns.find((c) => c.id === a.colIds[0])?.name.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') ?? '' : '')
  const [ref, setRef] = useState(suggest)
  const names = wb.names ?? []
  const valid = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !FUNCTION_INFO[name.toUpperCase()]
  const add = () => {
    try { parse('=' + ref) } catch { return notify.warning('That reference isn’t valid', 'Use a form like Sheet1!$B$2:$B$20.') }
    if (!valid) return notify.warning('Choose another name', 'Start with a letter; use letters, numbers and _; it can’t look like a cell (A1) or a function.')
    useEditor.getState().apply((w) => ({ ...w, names: [...(w.names ?? []).filter((n) => n.name.toUpperCase() !== name.toUpperCase()), { name, ref }] }), 'Define name')
    notify.success(`“${name}” defined`, `Use it in formulas, e.g. =SUM(${name}).`)
  }
  return (
    <Shell open close={close} wide title="Named ranges" description="Give a range a name and use it in formulas instead of cell references. Names are saved in exported Excel files.">
      <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
        <Field label="Name"><input className="field" aria-label="Range name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Refers to"><input className="field font-mono text-[13px]" aria-label="Refers to" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        <button type="button" className={cn('btn-plain h-10 rounded-full px-4', SOLID)} onClick={add}>Add</button>
      </div>
      {names.length > 0 ? (
        <div className="rounded-xl border border-line">
          {names.map((n) => (
            <div key={n.name} className="flex items-center gap-2 px-3 py-2 text-[13px]">
              <b className="min-w-24">{n.name}</b><code className="flex-1 truncate text-muted">{n.ref}</code>
              <button type="button" className="btn-plain !h-7 text-danger" onClick={() => useEditor.getState().apply((w) => ({ ...w, names: (w.names ?? []).filter((x) => x.name !== n.name) }), 'Delete name')}>Delete</button>
            </div>
          ))}
        </div>
      ) : <p className="text-[13px] text-muted">No names yet.</p>}
    </Shell>
  )
}

// ---------------- charts and pivots ----------------

const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: 'column', label: 'Column' }, { id: 'bar', label: 'Bar' }, { id: 'line', label: 'Line' }, { id: 'area', label: 'Area' }, { id: 'pie', label: 'Pie' }, { id: 'doughnut', label: 'Doughnut' }, { id: 'scatter', label: 'Scatter' },
]

function ChartDialog({ close, ctx }: DialogProps) {
  const text = ctx.sheet.columns.filter((c) => !['photo', 'number', 'currency'].includes(c.type))
  const nums = ctx.sheet.columns.filter((c) => ['number', 'currency', 'formula'].includes(c.type))
  const a = ops.areaOf(ctx)
  const pickedNums = a?.colIds.filter((id) => nums.some((n) => n.id === id)) ?? []
  const [type, setType] = useState<ChartType>('column')
  const [label, setLabel] = useState((text[0] ?? ctx.sheet.columns[0])?.id ?? '')
  const [series, setSeries] = useState<string[]>(pickedNums.length ? pickedNums : nums.slice(0, 1).map((c) => c.id))
  const [title, setTitle] = useState(nums.find((n) => n.id === series[0])?.name ?? 'Chart')
  return (
    <Shell open close={close} title="Insert chart" description="The chart updates as the data changes. In Excel files it is included as a picture on a Charts sheet." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} disabled={!series.length} onClick={() => { ops.addChart(ctx.sheet, { type, title, labelColId: label, seriesColIds: series }); close() }}>Insert</GlassDialogClose>
    </>}>
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
        {CHART_TYPES.map((t) => <button key={t.id} type="button" aria-pressed={type === t.id} onClick={() => setType(t.id)} className={cn('rounded-xl border px-2 py-2 text-[12.5px]', type === t.id ? 'border-[#790B13] bg-primary/10 text-primary' : 'border-line')}>{t.label}</button>)}
      </div>
      <Field label="Title"><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label={type === 'scatter' ? 'X values' : 'Labels (categories)'}><select className="field" value={label} onChange={(e) => setLabel(e.target.value)}>{ctx.sheet.columns.filter((c) => c.type !== 'photo').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <fieldset className="text-[13px]"><legend className="mb-1 text-muted">Values</legend>
        <div className="flex flex-wrap gap-2">{nums.map((c) => <label key={c.id} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1"><input type="checkbox" className="accent-[#790B13]" checked={series.includes(c.id)} onChange={(e) => setSeries(e.target.checked ? [...series, c.id] : series.filter((x) => x !== c.id))} /> {c.name}</label>)}</div>
        {!nums.length && <p className="text-muted">This sheet has no number columns to chart.</p>}
      </fieldset>
    </Shell>
  )
}

function PivotDialog({ close, wb, ctx }: DialogProps) {
  const cols = ctx.sheet.columns.filter((c) => c.type !== 'photo')
  const nums = ctx.sheet.columns.filter((c) => ['number', 'currency', 'formula'].includes(c.type))
  const [rowColId, setRow] = useState(cols.find((c) => c.type === 'select' || c.type === 'text')?.id ?? cols[0]?.id ?? '')
  const [colColId, setCol] = useState('')
  const [valueColId, setVal] = useState(nums[0]?.id ?? '')
  const [agg, setAgg] = useState<ops.PivotSpec['agg']>(nums.length ? 'sum' : 'count')
  const create = () => {
    const s = ops.buildPivot(ctx.sheet, { rowColId, colColId: colColId || undefined, valueColId: valueColId || undefined, agg }, wb)
    useEditor.getState().apply((w) => ({ ...w, sheets: [...w.sheets, s] }), 'Pivot table')
    useEditor.getState().setSheet(s.id)
    notify.success('Pivot table created on a new sheet', 'Add a chart from Insert → Chart for a pivot chart.')
    close()
  }
  return (
    <Shell open close={close} title="Pivot table" description="Summarises this sheet on a new sheet. Create it again after the data changes." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} onClick={create}>Create</GlassDialogClose>
    </>}>
      <Field label="Rows"><select className="field" aria-label="Pivot rows" value={rowColId} onChange={(e) => setRow(e.target.value)}>{cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Columns (optional)"><select className="field" value={colColId} onChange={(e) => setCol(e.target.value)}><option value="">None</option>{cols.filter((c) => c.id !== rowColId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Summarise by"><select className="field" aria-label="Summarise by" value={agg} onChange={(e) => setAgg(e.target.value as typeof agg)}><option value="sum">Sum</option><option value="count">Count</option><option value="average">Average</option><option value="min">Minimum</option><option value="max">Maximum</option></select></Field>
        <Field label="Values"><select className="field" value={valueColId} onChange={(e) => setVal(e.target.value)} disabled={agg === 'count'}><option value="">Records</option>{nums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      </div>
    </Shell>
  )
}

// ---------------- Goal Seek ----------------

function parseCellRef(ref: string, sheet: Sheet) {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(ref.trim())
  if (!m) return null
  const ci = letterIndex(m[1].toUpperCase()), ri = Number(m[2]) - 2
  const row = sheet.rows[ri], col = sheet.columns[ci]
  return row && col ? { rowId: row.id, colId: col.id } : null
}

function GoalDialog({ close, wb, ctx }: DialogProps) {
  const here = ctx.active && ctx.rows[ctx.active.r] ? `${colLetter(ctx.active.c)}${ctx.sheet.rows.findIndex((r) => r.id === ctx.rows[ctx.active!.r].id) + 2}` : ''
  const [setCell, setSetCell] = useState(here)
  const [to, setTo] = useState('')
  const [by, setBy] = useState('')
  const run = () => {
    const t = parseCellRef(setCell, ctx.sheet), i = parseCellRef(by, ctx.sheet)
    if (!t || !i) return notify.warning('Check the cell addresses', 'Use addresses like D5.')
    const tc = ctx.sheet.columns.find((c) => c.id === t.colId)
    const traw = tc?.type === 'formula' ? tc.formula : ctx.sheet.rows.find((r) => r.id === t.rowId)?.cells[t.colId]
    if (!isFormula(traw)) return notify.warning('“Set cell” must contain a formula')
    const res = ops.goalSeek(ctx.sheet, wb, t, i, Number(to))
    if (!res.ok || res.value === undefined) return notify.warning('Goal Seek could not find a solution', 'Try a different starting value in the changing cell.')
    useEditor.getState().setCell(i.rowId, i.colId, res.value)
    notify.success(`Found it: ${by.toUpperCase()} = ${res.value}`, `${setCell.toUpperCase()} is now ${res.result?.toFixed(4)}. Undo with Ctrl+Z.`)
    close()
  }
  return (
    <Shell open close={close} title="Goal Seek" description="Find the input value that makes a formula give the result you want." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <button type="button" className={cn('btn-plain h-11 rounded-full px-5', SOLID)} onClick={run}>Find</button>
    </>}>
      <Field label="Set cell (a formula)"><input className="field font-mono" aria-label="Set cell" value={setCell} onChange={(e) => setSetCell(e.target.value)} placeholder="e.g. D2" /></Field>
      <Field label="To value"><input className="field" aria-label="To value" inputMode="decimal" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      <Field label="By changing cell"><input className="field font-mono" aria-label="By changing cell" value={by} onChange={(e) => setBy(e.target.value)} placeholder="e.g. B2" /></Field>
    </Shell>
  )
}

// ---------------- compare ----------------

function CompareDialog({ close, wb }: DialogProps) {
  const [list, setList] = useState<Workbook[]>([])
  const [other, setOther] = useState('')
  useEffect(() => { void db.workbooks.toArray().then((all) => setList(all.filter((w) => w.id !== wb.id && !w.deletedAt))) }, [wb.id])
  const res = useMemo(() => { const o = list.find((w) => w.id === other); return o ? ops.compareWorkbooks(wb, o) : null }, [other, list, wb])
  return (
    <Shell open close={close} wide title="Compare workbooks" description="Shows the cells that differ, sheet by sheet (sheets are matched by name, cells by position).">
      <Field label="Compare with"><select className="field" aria-label="Compare with" value={other} onChange={(e) => setOther(e.target.value)}><option value="">Choose a workbook…</option>{list.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
      {res && (
        <div className="space-y-2 text-[13px]">
          {res.summary.map((s, i) => <p key={i} className="text-muted">• {s}</p>)}
          <p className="font-semibold">{res.diffs.length ? `${res.diffs.length}${res.diffs.length >= 300 ? '+' : ''} differences` : 'No differences in values.'}</p>
          {res.diffs.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-xl border border-line">
              <table className="w-full text-left text-[12.5px]"><thead className="sticky top-0 bg-surface"><tr><th className="px-2 py-1">Sheet</th><th className="px-2 py-1">Cell</th><th className="px-2 py-1">This workbook</th><th className="px-2 py-1">Other</th></tr></thead>
                <tbody>{res.diffs.map((d, i) => <tr key={i} className="border-t border-line"><td className="px-2 py-1">{d.sheet}</td><td className="px-2 py-1 font-mono">{d.cell}</td><td className="px-2 py-1">{d.before}</td><td className="px-2 py-1 text-primary">{d.after}</td></tr>)}</tbody></table>
            </div>
          )}
        </div>
      )}
    </Shell>
  )
}

// ---------------- functions ----------------

function FunctionsDialog({ close, onUseFormula, ctx }: DialogProps) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<FunctionCategory | 'All'>('All')
  const list = Object.values(FUNCTION_INFO).filter((f) => (cat === 'All' || f.category === cat) && (!q || f.name.includes(q.toUpperCase()) || f.description.toLowerCase().includes(q.toLowerCase())))
  const cats = ['All', ...new Set(Object.values(FUNCTION_INFO).map((f) => f.category))] as (FunctionCategory | 'All')[]
  const range = ctx.sel ? `${colLetter(ctx.sel.c1)}2:${colLetter(ctx.sel.c1)}${ctx.sheet.rows.length + 1}` : 'A2:A10'
  return (
    <Shell open close={close} wide title="Insert function" description={`${Object.keys(FUNCTION_INFO).length} functions. Choose one to put it in the selected cell.`}>
      <div className="flex flex-wrap gap-2">
        <input autoFocus className="field flex-1" placeholder="Search, e.g. loan, average, date" aria-label="Search functions" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field !w-44" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <div className="max-h-[50dvh] overflow-y-auto rounded-xl border border-line">
        {list.map((f) => (
          <button key={f.name} type="button" className="flex w-full flex-col items-start border-b border-line/60 px-3 py-2 text-left last:border-0 hover:bg-primary/6" onClick={() => { onUseFormula(`=${f.name}(${f.syntax.includes('number1') || f.syntax.includes('range') ? range : ''})`); close() }}>
            <span className="font-mono text-[13px] font-semibold">{f.syntax}</span>
            <span className="text-[12.5px] text-muted">{f.category} · {f.description}</span>
          </button>
        ))}
      </div>
    </Shell>
  )
}

// ---------------- protection, duplicates, text to columns, paste special ----------------

function ProtectDialog({ close, ctx }: DialogProps) {
  const pr = ctx.sheet.protection
  const [allowFormat, setAllowFormat] = useState(pr?.allowFormat ?? false)
  const a = ops.areaOf(ctx)
  const set = (on: boolean) => { useEditor.getState().updateSheet((s) => ({ ...s, protection: { on, allowFormat } }), on ? 'Protect sheet' : 'Unprotect sheet'); close() }
  return (
    <Shell open close={close} title={pr?.on ? 'Sheet is protected' : 'Protect sheet'} description="Protection stops accidental changes to locked cells, here and in the Excel file. It is not a security feature: anyone can unprotect the sheet." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      {pr?.on ? <GlassDialogClose variant="solid" className={SOLID} onClick={() => set(false)}>Unprotect</GlassDialogClose> : <GlassDialogClose variant="solid" className={SOLID} onClick={() => set(true)}>Protect</GlassDialogClose>}
    </>}>
      <p className="text-[13px] text-muted">All cells are locked by default. Unlock the cells people should still fill in:</p>
      <div className="flex gap-2">
        <button type="button" className="btn-plain border border-line" disabled={!a} onClick={() => { ops.format(ctx, { locked: false }, 'Unlock cells'); notify.success('Selected cells unlocked') }}>Unlock selected cells</button>
        <button type="button" className="btn-plain border border-line" disabled={!a} onClick={() => { ops.format(ctx, { locked: undefined }, 'Lock cells'); notify.success('Selected cells locked') }}>Lock selected cells</button>
      </div>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[#790B13]" checked={allowFormat} onChange={(e) => setAllowFormat(e.target.checked)} /> Allow formatting while protected</label>
    </Shell>
  )
}

function DedupeDialog({ close, wb, ctx }: DialogProps) {
  const cols = ctx.sheet.columns.filter((c) => c.type !== 'photo')
  const [ids, setIds] = useState<string[]>(cols.map((c) => c.id))
  return (
    <Shell open close={close} title="Remove duplicates" description="Records with the same values in the chosen columns are removed, keeping the first. You can undo." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} disabled={!ids.length} onClick={() => { const n = ops.removeDuplicates(ctx.sheet, ids, wb); notify.success(n ? `Removed ${n} duplicate record${n > 1 ? 's' : ''}` : 'No duplicates found'); close() }}>Remove duplicates</GlassDialogClose>
    </>}>
      <div className="flex flex-wrap gap-2 text-[13px]">{cols.map((c) => <label key={c.id} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1"><input type="checkbox" className="accent-[#790B13]" checked={ids.includes(c.id)} onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))} /> {c.name}</label>)}</div>
    </Shell>
  )
}

function TextColsDialog({ close, ctx }: DialogProps) {
  const col = ctx.active ? ctx.sheet.columns[ctx.active.c] : undefined
  const [d, setD] = useState(',')
  const [custom, setCustom] = useState('')
  const delim = d === 'custom' ? custom : d === 'space' ? ' ' : d === 'tab' ? '\t' : d
  const sample = col ? ctx.sheet.rows.slice(0, 3).map((r) => String(r.cells[col.id] ?? '')).filter(Boolean) : []
  return (
    <Shell open close={close} title={`Text to columns${col ? `: ${col.name}` : ''}`} description="Splits the text in this column into new columns to its right." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} onClick={() => { if (!col) return; const n = ops.textToColumns(ctx.sheet, col.id, delim); notify.success(n ? `Split into ${n} columns` : 'Nothing to split', n ? undefined : 'No value contains that separator.'); close() }}>Split</GlassDialogClose>
    </>}>
      <Field label="Separator"><select className="field" aria-label="Separator" value={d} onChange={(e) => setD(e.target.value)}><option value=",">Comma</option><option value=";">Semicolon</option><option value="space">Space</option><option value="tab">Tab</option><option value="-">Hyphen</option><option value="/">Slash</option><option value="custom">Other…</option></select></Field>
      {d === 'custom' && <Field label="Other separator"><input className="field" value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>}
      {sample.length > 0 && <div className="rounded-xl bg-fg/5 p-3 text-[12.5px]">{sample.map((s, i) => <p key={i}>{s.split(delim || '\u0000').map((x, j) => <span key={j} className="mr-1 rounded bg-primary/10 px-1">{x.trim()}</span>)}</p>)}</div>}
    </Shell>
  )
}

function PasteSpecialDialog({ close, ctx }: DialogProps) {
  const go = (mode: Parameters<typeof ops.pasteInternal>[1]) => { if (!ops.pasteInternal(ctx, mode)) notify.info('Copy cells in SheetEase first'); close() }
  return (
    <Shell open close={close} title="Paste special">
      {([['all', 'Everything', 'Values, formulas and formats'], ['values', 'Values only', 'The results, without formulas or formats'], ['formulas', 'Formulas only', 'Formulas and values, without formats'], ['formats', 'Formats only', 'Fonts, colours, borders and number formats'], ['transpose', 'Transpose', 'Rows become columns']] as const).map(([m, t, d]) => (
        <button key={m} type="button" className="flex flex-col items-start rounded-xl border border-line px-3 py-2 text-left hover:bg-primary/6" onClick={() => go(m)}><b className="text-[14px]">{t}</b><span className="text-[12.5px] text-muted">{d}</span></button>
      ))}
    </Shell>
  )
}

// ---------------- QR codes and barcodes ----------------

function CodeDialog({ close, ctx, wb }: DialogProps) {
  const src = ctx.active ? ctx.sheet.columns[ctx.active.c] : undefined
  const [kind, setKind] = useState<'qr' | 'code128'>('qr')
  const [busy, setBusy] = useState(false)
  const rows = ops.areaOf(ctx)?.rowIds ?? []
  const make = async () => {
    if (!src) return
    setBusy(true)
    try {
      const name = kind === 'qr' ? `${src.name} QR` : `${src.name} barcode`
      let photoCol = ctx.sheet.columns.find((c) => c.type === 'photo' && c.name === name)
      if (!photoCol) { photoCol = newColumn(name, 'photo'); const pc = photoCol; useEditor.getState().updateSheet((s) => ({ ...s, columns: [...s.columns, pc] }), 'Add code column') }
      let n = 0
      for (const rid of rows) {
        const row = ctx.sheet.rows.find((r) => r.id === rid)
        const value = row ? String(row.cells[src.id] ?? '').trim() : ''
        if (!row || !value) continue
        const blob = kind === 'qr' ? await qrBlob(value) : await barcodeBlob(value)
        if (!blob) continue
        const att = await addAttachment({ workbookId: wb.id, rowId: rid, name: `${name}.png`, type: 'image/png', size: blob.size, blob, kind: 'photo', width: 240, height: kind === 'qr' ? 240 : 120 })
        const cur = attachmentIds(useEditor.getState().wb?.sheets.find((s) => s.id === ctx.sheet.id)?.rows.find((r) => r.id === rid)?.cells[photoCol.id] ?? null)
        useEditor.getState().setCell(rid, photoCol.id, attachmentValue([...cur, att.id]))
        n++
      }
      notify.success(n ? `Made ${n} ${kind === 'qr' ? 'QR code' : 'barcode'}${n > 1 ? 's' : ''}` : 'Nothing to encode', n ? `In the “${name}” column, and exported inside the Excel file.` : 'The selected cells are empty.')
      close()
    } catch (e) {
      notify.warning('Could not make the code', (e as Error).message)
    } finally { setBusy(false) }
  }
  return (
    <Shell open close={close} title="QR code or barcode" description={src ? `Encodes the values of “${src.name}” in the selected ${rows.length} row${rows.length === 1 ? '' : 's'} as pictures in a new photo column.` : 'Select cells first.'} footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <button type="button" className={cn('btn-plain h-11 rounded-full px-5', SOLID)} disabled={!src || busy} onClick={make}>{busy ? 'Making…' : 'Make'}</button>
    </>}>
      <div className="flex gap-2">{([['qr', 'QR code'], ['code128', 'Barcode (Code 128)']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn('flex-1 rounded-xl border px-3 py-2 text-[13px]', kind === k ? 'border-[#790B13] bg-primary/10 text-primary' : 'border-line')}>{l}</button>)}</div>
    </Shell>
  )
}

async function qrBlob(text: string): Promise<Blob | null> {
  const QR = (await import('qrcode')).default
  const url = await QR.toDataURL(text, { width: 240, margin: 1, color: { dark: '#28090C', light: '#FFFFFF' } })
  return (await fetch(url)).blob()
}
async function barcodeBlob(text: string): Promise<Blob | null> {
  const JsBarcode = (await import('jsbarcode')).default
  const canvas = document.createElement('canvas')
  JsBarcode(canvas, text, { format: 'CODE128', width: 2, height: 80, displayValue: true, margin: 8, lineColor: '#28090C' })
  return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'))
}

// ---------------- styles and custom number formats ----------------

function StylesDialog({ close, ctx, wb }: DialogProps) {
  const [custom, setCustom] = useState(ops.styleAtActive(ctx).numFmt ?? '#,##0.00')
  const [name, setName] = useState('')
  const sample = ctx.active ? computeSheet(ctx.sheet, wb).values[ctx.sheet.rows.findIndex((r) => r.id === ctx.rows[ctx.active!.r]?.id)]?.[ctx.active.c] ?? 1234.5 : 1234.5
  const saved = wb.cellStyles ?? []
  return (
    <Shell open close={close} wide title="Cell styles and number formats">
      <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Styles</p>
      <div className="flex flex-wrap gap-2">
        {[...ops.BUILTIN_STYLES, ...saved].map((s) => (
          <button key={s.name} type="button" className="rounded-lg border border-line px-3 py-1.5 text-[13px]" style={{ background: s.style.fill, color: s.style.color, fontWeight: s.style.bold ? 700 : undefined }} onClick={() => { ops.format(ctx, (p) => ({ ...p, ...s.style }), `Style: ${s.name}`); close() }}>{s.name}</button>
        ))}
      </div>
      <div className="flex items-end gap-2">
        <Field label="Save the selected cell’s format as a style"><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Style name" /></Field>
        <button type="button" className="btn-plain h-10 border border-line" disabled={!name.trim()} onClick={() => { const st = ops.styleAtActive(ctx); useEditor.getState().apply((w) => ({ ...w, cellStyles: [...(w.cellStyles ?? []).filter((x) => x.name !== name.trim()), { name: name.trim(), style: { ...st, locked: undefined } }] }), 'Save style'); setName(''); notify.success('Style saved') }}>Save</button>
      </div>
      <p className="mt-2 text-[12px] font-semibold tracking-wide text-muted uppercase">Custom number format</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Format code (Excel)"><input className="field font-mono" aria-label="Format code" value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>
        <button type="button" className={cn('btn-plain h-10 rounded-full px-4', SOLID)} onClick={() => { ops.format(ctx, { numFmt: custom || undefined }, 'Number format'); close() }}>Apply</button>
      </div>
      <p className="text-[13px]">Preview: <b>{formatWithNumFmt(sample, custom)}</b></p>
      <p className="text-[12px] text-muted">Examples: {NUMBER_FORMATS.slice(1).map((f) => f.fmt).join('   ')}</p>
    </Shell>
  )
}

// ---------------- formula auditing ----------------

function refsIn(node: Node, out: string[] = []): string[] {
  switch (node.k) {
    case 'ref': out.push(`${colLetter(node.col)}${node.row}`); break
    case 'range': out.push(`${colLetter(node.c1)}${node.r1}:${colLetter(node.c2)}${node.r2}`); break
    case 'colrange': out.push(`${colLetter(node.c1)}:${colLetter(node.c2)}`); break
    case 'colref': out.push(`[${node.name}]`); break
    case 'xref': out.push(`${node.sheet}!${refsIn(node.node, []).join('')}`); break
    case 'nameref': out.push(node.name); break
    case 'call': node.args.forEach((a) => refsIn(a, out)); break
    case 'bin': refsIn(node.a, out); refsIn(node.b, out); break
    case 'neg': case 'pct': refsIn(node.a, out); break
  }
  return out
}
function fnsIn(node: Node, out = new Set<string>()): Set<string> {
  if (node.k === 'call') { out.add(node.name); node.args.forEach((a) => fnsIn(a, out)) }
  else if (node.k === 'bin') { fnsIn(node.a, out); fnsIn(node.b, out) }
  else if (node.k === 'neg' || node.k === 'pct') fnsIn(node.a, out)
  return out
}

function AuditDialog({ close, ctx, wb, onSelectCell }: DialogProps) {
  const row = ctx.active ? ctx.rows[ctx.active.r] : undefined
  const col = ctx.active ? ctx.sheet.columns[ctx.active.c] : undefined
  const si = row ? ctx.sheet.rows.findIndex((r) => r.id === row.id) : -1
  const addr = col && si >= 0 ? `${colLetter(ctx.active!.c)}${si + 2}` : ''
  const raw = col?.type === 'formula' ? col.formula : row && col ? row.cells[col.id] : null
  const value = row && col ? computeSheet(ctx.sheet, wb).values[si]?.[ctx.active!.c] : null
  let precedents: string[] = [], fns: string[] = [], error = ''
  if (isFormula(raw)) { try { const t = parse(String(raw)); precedents = refsIn(t); fns = [...fnsIn(t)] } catch (e) { error = (e as Error).message } }
  // Dependents: formulas on this sheet that mention this address or this column.
  const dependents: { rowId: string; colId: string; addr: string; f: string }[] = []
  if (addr && col) {
    const re = new RegExp(`(^|[^A-Z$])\\$?${colLetter(ctx.active!.c)}\\$?${si + 2}(?!\\d)|\\[${col.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'i')
    ctx.sheet.rows.forEach((r, ri) => ctx.sheet.columns.forEach((c, ci) => {
      const f = c.type === 'formula' ? c.formula : r.cells[c.id]
      if (isFormula(f) && re.test(String(f)) && !(r.id === row?.id && c.id === col.id) && dependents.length < 50) dependents.push({ rowId: r.id, colId: c.id, addr: `${colLetter(ci)}${ri + 2}`, f: String(f) })
    }))
  }
  return (
    <Shell open close={close} wide title={`Trace and explain ${addr}`}>
      <div className="rounded-xl bg-fg/5 p-3 font-mono text-[13px]">{isFormula(raw) ? String(raw) : raw === null || raw === undefined ? '(empty)' : String(raw)}</div>
      <p className="text-[13px]">Result: <b>{formatValue(value ?? null, col)}</b></p>
      {typeof value === 'string' && ERROR_HELP[value] && <p className="rounded-xl bg-danger/8 p-3 text-[13px] text-danger">{ERROR_HELP[value]}</p>}
      {error && <p className="text-[13px] text-danger">The formula can’t be read: {error}</p>}
      {fns.length > 0 && <div className="space-y-1 text-[13px]"><p className="font-semibold">Functions used</p>{fns.map((f) => <p key={f}><code className="font-semibold">{FUNCTION_INFO[f]?.syntax ?? f}</code> — {FUNCTION_INFO[f]?.description ?? 'Not supported by SheetEase.'}</p>)}</div>}
      <div className="grid gap-3 sm:grid-cols-2 text-[13px]">
        <div><p className="font-semibold">Uses (precedents)</p>{precedents.length ? precedents.map((x, i) => <p key={i} className="font-mono">{x}</p>) : <p className="text-muted">Nothing.</p>}</div>
        <div><p className="font-semibold">Used by (dependents)</p>{dependents.length ? dependents.map((d) => <button key={d.rowId + d.colId} type="button" className="block font-mono text-primary underline" onClick={() => { onSelectCell(d.rowId, d.colId); close() }}>{d.addr}</button>) : <p className="text-muted">No formula on this sheet uses it.</p>}</div>
      </div>
    </Shell>
  )
}

// ---------------- natural-language formulas ----------------

/** Turn a request in words into a formula, with deterministic rules (no AI service). */
export function formulaFromWords(text: string, sheet: Sheet): { formula: string; explain: string } | null {
  const t = text.toLowerCase().trim()
  const cols = [...sheet.columns].sort((a, b) => b.name.length - a.name.length)
  const find = (s: string) => cols.find((c) => s.includes(c.name.toLowerCase()))
  const rangeOf = (c: { id: string }) => { const i = sheet.columns.findIndex((x) => x.id === c.id); return `${colLetter(i)}2:${colLetter(i)}${Math.max(2, sheet.rows.length + 1)}` }
  const where = /(?:where|when|if|for)\s+(.+?)\s+(?:is|=|equals)\s+(.+)$/.exec(t)
  const agg = /(total|sum|average|mean|avg|count|number of|how many|max|maximum|highest|min|minimum|lowest)/.exec(t)?.[1]
  const fn = !agg ? null : /total|sum/.test(agg) ? 'SUM' : /average|mean|avg/.test(agg) ? 'AVERAGE' : /count|number of|how many/.test(agg) ? 'COUNT' : /max|highest/.test(agg) ? 'MAX' : 'MIN'
  if (fn && where) {
    const crit = find(where[1]); const target = find(t.slice(0, where.index))
    const value = where[2].replace(/^["']|["']$/g, '').trim()
    const v = /^-?\d+(\.\d+)?$/.test(value) ? value : `"${value.replace(/"/g, '')}"`
    if (crit && fn === 'COUNT') return { formula: `=COUNTIF(${rangeOf(crit)},${v})`, explain: `How many records have ${crit.name} = ${value}` }
    if (crit && target && fn === 'SUM') return { formula: `=SUMIF(${rangeOf(crit)},${v},${rangeOf(target)})`, explain: `Total ${target.name} where ${crit.name} is ${value}` }
    if (crit && target && fn === 'AVERAGE') return { formula: `=AVERAGEIF(${rangeOf(crit)},${v},${rangeOf(target)})`, explain: `Average ${target.name} where ${crit.name} is ${value}` }
    if (crit && target && (fn === 'MAX' || fn === 'MIN')) return { formula: `=${fn}IFS(${rangeOf(target)},${rangeOf(crit)},${v})`, explain: `${fn === 'MAX' ? 'Highest' : 'Lowest'} ${target.name} where ${crit.name} is ${value}` }
  }
  if (fn) {
    const c = find(t)
    if (c) return { formula: `=${fn === 'COUNT' && !['number', 'currency', 'formula'].includes(c.type) ? 'COUNTA' : fn}(${rangeOf(c)})`, explain: `${fn === 'SUM' ? 'Total of' : fn === 'AVERAGE' ? 'Average of' : fn === 'COUNT' ? 'Number of filled cells in' : fn === 'MAX' ? 'Highest' : 'Lowest'} ${c.name}` }
  }
  const pct = /(\d+(?:\.\d+)?)\s*%\s*of\s+(.+)/.exec(t)
  if (pct) { const c = find(pct[2]); if (c) return { formula: `=ROUND([${c.name}]*${pct[1]}/100,2)`, explain: `${pct[1]}% of ${c.name} for each record` } }
  const times = /(.+?)\s+(?:times|multiplied by|x|\*)\s+(.+)/.exec(t)
  if (times) { const a = find(times[1]), b = find(times[2]); if (a && b) return { formula: `=[${a.name}]*[${b.name}]`, explain: `${a.name} × ${b.name} for each record` } }
  const minus = /(.+?)\s+(?:minus|less|-)\s+(.+)/.exec(t)
  if (minus) { const a = find(minus[1]), b = find(minus[2]); if (a && b) return { formula: `=[${a.name}]-[${b.name}]`, explain: `${a.name} − ${b.name} for each record` } }
  const plus = /(.+?)\s+(?:plus|and|\+)\s+(.+)/.exec(t)
  if (plus) { const a = find(plus[1]), b = find(plus[2]); if (a && b && ['number', 'currency', 'formula'].includes(a.type)) return { formula: `=[${a.name}]+[${b.name}]`, explain: `${a.name} + ${b.name} for each record` } }
  if (/days? (between|from)/.test(t)) { const ds = sheet.columns.filter((c) => c.type === 'date'); if (ds.length >= 2) return { formula: `=DAYS([${ds[1].name}],[${ds[0].name}])`, explain: `Days from ${ds[0].name} to ${ds[1].name}` } }
  return null
}

function NlFormulaDialog({ close, ctx, onUseFormula }: DialogProps) {
  const [q, setQ] = useState('')
  const res = q.trim() ? formulaFromWords(q, ctx.sheet) : null
  return (
    <Shell open close={close} title="Ask for a formula in words" description="For example: “total amount where status is paid”, “average marks”, “18% of price”, “quantity times price”." footer={<>
      <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
      <GlassDialogClose variant="solid" className={SOLID} disabled={!res} onClick={() => res && onUseFormula(res.formula)}>Use formula</GlassDialogClose>
    </>}>
      <input autoFocus className="field" aria-label="Describe the formula" value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim() && (res ? (
        <div className="rounded-xl bg-fg/5 p-3"><p className="font-mono text-[13px] font-semibold">{res.formula}</p><p className="mt-1 text-[13px] text-muted">{res.explain}</p></div>
      ) : <p className="text-[13px] text-muted">I couldn’t turn that into a formula. Mention a column name and what to do with it (total, average, count, highest, times, minus, % of).</p>)}
    </Shell>
  )
}

export { styleKey }
