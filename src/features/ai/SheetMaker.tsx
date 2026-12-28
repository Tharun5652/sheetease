// "Make a sheet" in three stages: say what you need, check it and change it by asking, then use it.
// The design comes from src/engines/designer.ts and nothing is saved until the person presses Create.
import { ArrowDown, ArrowLeft, ArrowUp, Camera, Check, ClipboardList, Mic, PencilLine, Plus, Sparkles, Table2, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { notify, errorMessage } from '@/components/shared/notify'
import { Stages } from '@/components/shared/Stages'
import { createWorkbook, logActivity, newRow, newSheet } from '@/database/repo'
import { alterDesign, designSheet, renameColumn, sampleValue, type Design } from '@/engines/designer'
import { isRowNumber } from '@/engines/formula'
import { FIELD_TYPES } from '@/features/excel/ColumnEditor'
import { dictationSupported, startDictation } from '@/features/voice/dictation'
import type { Column, FieldType } from '@/types'
import { cn } from '@/utils/id'

const EXAMPLES = [
  'Damage report with serial number, product, photo and price',
  'Mobile repair shop: customer name, phone, model, problem, estimate, advance, balance, delivery date',
  'Attendance sheet for my class',
  'Stock register with 20 rows',
  'Library books: book name, author, issued to, issue date, return date',
  'Fees list beku: name, phone, fees, paid, balance',
]
const PRIMARY = 'bg-[#790B13] text-[#FFF0DC]'
type Stage = 1 | 2 | 3

function Speak({ onText }: { onText: (t: string) => void }) {
  const [on, setOn] = useState(false)
  if (!dictationSupported()) return null
  const go = async () => {
    setOn(true)
    try { const t = await startDictation(undefined); if (t) onText(t) } catch (e) { notify.error('Voice input', errorMessage(e)) } finally { setOn(false) }
  }
  return <button type="button" className={cn('btn-plain !size-11 shrink-0 justify-center !px-0 border border-line', on && 'text-accent')} aria-label={on ? 'Listening' : 'Speak'} disabled={on} onClick={() => void go()}><Mic className="size-5" /></button>
}
const Chip = ({ children, onClick, label }: { children: ReactNode; onClick: () => void; label?: string }) => (
  <button type="button" aria-label={label} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-fg/6 px-3 py-1.5 text-left text-[13px] hover:bg-primary/10" onClick={onClick}>{children}</button>
)

export function SheetMaker() {
  const nav = useNavigate()
  const [query] = useSearchParams()
  const linked = (query.get('ask') ?? '').slice(0, 1500)
  const [text, setText] = useState(linked)
  const [stage, setStage] = useState<Stage>(1)
  const [design, setDesign] = useState<Design | null>(null)
  const [past, setPast] = useState<Design[]>([])
  const [change, setChange] = useState('')
  const [said, setSaid] = useState<{ ask: string; did: string[]; problem?: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [made, setMade] = useState<{ id: string; sheetId: string; name: string; photo: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const top = useRef<HTMLDivElement>(null)

  const go = (s: Stage) => { setStage(s); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })) }
  const start = (t: string) => {
    if (!t.trim()) return
    const d = designSheet(t)
    if (!d.columns.length) return notify.warning('What should the sheet hold?', 'Name a few columns, like “product, quantity, price”, or say what it is for, like “damage report”.')
    setText(t); setDesign(d); setPast([]); setSaid(null); setOpen(null); go(2)
  }
  // Opened from Home or from a chat preview with the request already written.
  const began = useRef(false)
  useEffect(() => { if (linked && !began.current) { began.current = true; start(linked) } })

  const put = (next: Design) => { if (design) setPast((p) => [...p.slice(-29), design]); setDesign(next) }
  const tell = (t: string) => {
    if (!design || !t.trim()) return
    const r = alterDesign(design, t.slice(0, 500))
    if (r.did.length) put(r.design)
    setSaid({ ask: t, did: r.did, problem: r.problem })
    if (r.did.length || !r.problem) setChange('')
  }
  const undo = () => { const last = past.at(-1); if (last) { setDesign(last); setPast(past.slice(0, -1)); setSaid({ ask: 'Undo', did: ['Went back one change'] }) } }
  const setCol = (id: string, p: Partial<Column>) => design && put({ ...design, columns: design.columns.map((c) => (c.id === id ? { ...c, ...p } : c)) })
  const move = (i: number, by: -1 | 1) => {
    if (!design || i + by < 0 || i + by >= design.columns.length) return
    const columns = [...design.columns]; [columns[i], columns[i + by]] = [columns[i + by], columns[i]]
    put({ ...design, columns })
  }
  const setType = (c: Column, type: FieldType) => setCol(c.id, { type, formula: type === 'formula' ? c.formula ?? '=' : undefined, options: type === 'select' ? c.options ?? ['Option 1', 'Option 2'] : undefined })

  const create = async () => {
    if (!design || busy) return
    const names = design.columns.map((c) => c.name.trim().toLowerCase())
    if (names.some((n) => !n)) return notify.warning('A column has no name', 'Give every column a name first.')
    if (new Set(names).size < names.length) return notify.warning('Two columns have the same name', 'Rename one of them first.')
    setBusy(true)
    try {
      const name = design.name.trim() || 'New sheet'
      const sheet = newSheet(name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 30), design.columns.map((c) => ({ ...c, name: c.name.trim() })), Array.from({ length: design.rows }, () => newRow({})))
      const wb = await createWorkbook(name, [sheet], { emoji: '✨' })
      await logActivity('Created from description', name, wb.id)
      setMade({ id: wb.id, sheetId: sheet.id, name, photo: design.columns.some((c) => c.type === 'photo') })
      go(3)
    } catch (e) { notify.error('Could not create the sheet', errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <div ref={top} className="mx-auto max-w-4xl scroll-mt-20" data-testid="sheet-maker">
      <Stages stage={stage} labels={['Say it', 'Check it', 'Use it']} />

      {stage === 1 && (
        <div className="panel rise-in p-5 md:p-7">
          <label className="font-display text-[20px] font-semibold" htmlFor="desc">What sheet do you need?</label>
          <p className="mt-1 text-[14px] text-muted">Write it the way you would tell a person. English, Kannada, Hindi or a mix. Small spelling mistakes are fine.</p>
          <textarea id="desc" rows={4} className="field mt-4 !h-auto py-3 text-[16px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="Create an Excel for the damage report with serial number, product, photo" />
          <div className="mt-3 flex items-center justify-end gap-2">
            <Speak onText={(t) => setText((x) => (x ? `${x} ${t}` : t))} />
            <GlassButton size="lg" material="tinted" className={cn(PRIMARY, 'max-sm:flex-1')} icon={<Sparkles />} disabled={!text.trim()} onClick={() => start(text)}>Design my sheet</GlassButton>
          </div>
          <p className="mt-5 mb-2 text-[13px] font-medium text-muted">Or start from an example</p>
          <div className="flex flex-wrap gap-2">{EXAMPLES.map((e) => <Chip key={e} onClick={() => start(e)}>{e}</Chip>)}</div>
        </div>
      )}

      {stage === 2 && design && (
        <div className="space-y-4">
          <div className="panel rise-in p-4 md:p-5">
            <label className="text-[13px] text-muted" htmlFor="sheet-name">Sheet name</label>
            <input id="sheet-name" className="font-display block w-full bg-transparent !text-[22px] font-bold outline-none focus:underline" value={design.name} onChange={(e) => setDesign({ ...design, name: e.target.value })} />
            <p className="mt-3 mb-1.5 text-[13px] text-muted">This is how it will look. The values are only examples.</p>
            <div className="max-w-full overflow-x-auto rounded-xl border border-line" tabIndex={0} role="region" aria-label="Preview of the sheet">
              <table className="w-full text-[13.5px]" data-testid="design-preview">
                <thead className="bg-fg/5 text-left"><tr>{design.columns.map((c) => <th key={c.id} className="px-3 py-2 font-semibold whitespace-nowrap">{c.name}</th>)}</tr></thead>
                <tbody className="divide-y divide-line text-muted">{[0, 1].map((r) => <tr key={r}>{design.columns.map((c) => <td key={c.id} className="px-3 py-2 whitespace-nowrap">{sampleValue(c, r)}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {design.notes.length > 0 && <ul className="mt-3 space-y-0.5 text-[13px] text-muted">{design.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            {design.rows > 0 && <p className="mt-2 text-[13px] text-muted">{design.rows} empty records will be ready to fill in.</p>}
          </div>

          <div className="panel rise-in p-4 md:p-5">
            <label className="font-semibold" htmlFor="change">Want something different? Just say it.</label>
            <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); tell(change) }}>
              <input id="change" className="field min-w-0 flex-1 !text-[16px]" value={change} onChange={(e) => setChange(e.target.value)} placeholder="add price after product" enterKeyHint="send" autoComplete="off" />
              <Speak onText={tell} />
              <GlassButton size="md" material="tinted" className={PRIMARY} type="submit" disabled={!change.trim()}>Change</GlassButton>
            </form>
            <div aria-live="polite" data-testid="design-said">
              {said && (
                <div className="mt-3 rounded-xl bg-fg/5 px-3 py-2 text-[14px]">
                  <p className="text-[12.5px] text-muted">“{said.ask}”</p>
                  {said.did.map((d) => <p key={d} className="flex items-start gap-1.5"><Check className="mt-0.5 size-4 shrink-0 text-success" />{d}</p>)}
                  {said.problem && <p className="mt-0.5">{said.problem}</p>}
                </div>
              )}
            </div>
            {(design.suggestions.length > 0 || design.unsure.length > 0) && (
              <div className="mt-3">
                <p className="mb-1.5 text-[13px] text-muted">{design.suggestions.length ? 'People often add' : 'Should these be columns too?'}</p>
                <div className="flex flex-wrap gap-2">
                  {design.suggestions.map((s) => <Chip key={s} label={`Add ${s}`} onClick={() => tell(`add ${s}`)}><Plus className="size-3.5" />{s}</Chip>)}
                  {design.unsure.map((s) => <Chip key={s} label={`Add ${s}`} onClick={() => tell(`add ${s}`)}><Plus className="size-3.5" />{s}?</Chip>)}
                </div>
              </div>
            )}
          </div>

          <div className="panel rise-in p-4 md:p-5">
            <p className="font-semibold">Columns</p>
            <p className="text-[13px] text-muted">Tap a column to rename it, change its kind or move it.</p>
            <ul className="mt-2 divide-y divide-line" data-testid="design-columns">
              {design.columns.map((c, i) => (
                <li key={c.id} className="py-1">
                  <div className="flex items-center gap-1">
                    <button type="button" className="press flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                      <span className="w-5 shrink-0 text-right text-[13px] text-faint tabular-nums">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{c.name || 'No name'}</span>
                      <span className="shrink-0 text-[13px] text-muted">{isRowNumber(c) ? 'Counts by itself' : FIELD_TYPES.find((t) => t.value === c.type)?.label}</span>
                      <PencilLine aria-hidden className="size-4 shrink-0 text-faint" />
                    </button>
                    <button type="button" className="btn-plain !size-11 justify-center !px-0" aria-label={`Remove ${c.name}`} disabled={design.columns.length < 2} onClick={() => tell(`remove ${c.name}`)}><X className="size-4" /></button>
                  </div>
                  {open === c.id && (
                    <div className="grid gap-3 px-1 pt-1 pb-3 sm:grid-cols-2">
                      <label className="text-[13px] text-muted">Name<input className="field mt-1 !text-[16px] text-fg" value={c.name} onChange={(e) => setDesign(renameColumn(design, c.id, e.target.value))} /></label>
                      <label className="text-[13px] text-muted">Holds<select className="field mt-1 !text-[16px] text-fg" value={c.type} onChange={(e) => setType(c, e.target.value as FieldType)}>{FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
                      {c.type === 'select' && <label className="text-[13px] text-muted sm:col-span-2">Choices, separated by commas<input key={c.options?.join()} className="field mt-1 !text-[16px] text-fg" defaultValue={c.options?.join(', ')} onBlur={(e) => { const options = [...new Set(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))]; if (options.length && options.join() !== c.options?.join()) setCol(c.id, { options }) }} /></label>}
                      {c.type === 'formula' && <label className="text-[13px] text-muted sm:col-span-2">Calculation<input className="field mt-1 font-mono !text-[16px] text-fg" value={c.formula ?? '='} onChange={(e) => setDesign({ ...design, columns: design.columns.map((x) => (x.id === c.id ? { ...x, formula: e.target.value } : x)) })} /></label>}
                      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                        <button type="button" className="btn-plain border border-line" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /> Earlier</button>
                        <button type="button" className="btn-plain border border-line" disabled={i === design.columns.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /> Later</button>
                        {c.type !== 'formula' && <label className="flex min-h-11 items-center gap-2 text-[14px]"><input type="checkbox" checked={!!c.required} onChange={(e) => setCol(c.id, { required: e.target.checked })} /> Must be filled in</label>}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button type="button" className="btn-plain border border-line" onClick={() => go(1)}><ArrowLeft className="size-4" /> Back</button>
              <button type="button" className="btn-plain border border-line" disabled={!past.length} onClick={undo}><Undo2 className="size-4" /> Undo</button>
            </div>
            <GlassButton size="lg" material="tinted" className={cn(PRIMARY, 'max-sm:w-full')} icon={<Table2 />} disabled={busy} onClick={() => void create()}>Create this sheet</GlassButton>
          </div>
        </div>
      )}

      {stage === 3 && made && (
        <div className="panel rise-in p-6 text-center md:p-9" data-testid="sheet-ready">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
          <h2 className="font-display mt-4 text-[22px] font-bold">“{made.name}” is ready</h2>
          <p className="mt-1 text-[14px] text-muted">What would you like to do first?</p>
          <div className="mx-auto mt-5 grid max-w-xl gap-3 sm:grid-cols-3">
            <Next icon={<Table2 />} title="Open the sheet" sub="Type in the table" onClick={() => nav(`/app/w/${made.id}`)} />
            <Next icon={<ClipboardList />} title="Fill a form" sub="One record at a time" onClick={() => nav(`/app/w/${made.id}/form?sheet=${made.sheetId}`)} />
            <Next icon={<Camera />} title={made.photo ? 'Take photos' : 'Scan'} sub="Photo, barcode or bill" onClick={() => nav('/app/capture')} />
          </div>
          <button type="button" className="btn-plain mt-5" onClick={() => { setText(''); setDesign(null); setMade(null); go(1) }}><Plus className="size-4" /> Make another sheet</button>
        </div>
      )}
    </div>
  )
}
const Next = ({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub: string; onClick: () => void }) => (
  <button type="button" className="press flex items-center gap-3 rounded-2xl border border-line bg-fg/4 p-4 text-left hover:bg-primary/10 sm:flex-col sm:text-center" onClick={onClick}>
    <span className="text-accent [&_svg]:size-6">{icon}</span><span><span className="block font-semibold">{title}</span><span className="block text-[13px] text-muted">{sub}</span></span>
  </button>
)
