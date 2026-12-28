import { Bot, Brain, Check, FilePlus2, MessageSquareText, Mic, Send, Sigma, Sparkles, Table2, X } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/shared/Select'
import { db } from '@/database/db'
import { createWorkbook, newSheet, logActivity } from '@/database/repo'
import { parseEntry } from '@/engines/command'
import { sheetContext, answer, sheetFromDescription, type Answer } from '@/engines/assistant'
import { insightsFor } from '@/engines/insights'
import { formatValue } from '@/engines/formula'
import { blankRow } from '@/store/editor'
import { FIELD_TYPES } from '@/features/excel/ColumnEditor'
import { FormulaBuilder } from '@/features/excel/FormulaBuilder'
import { startDictation, dictationSupported } from '@/features/voice/dictation'
import { PageHeader, Pill } from '@/components/shared/ui'
import { notify, errorMessage } from '@/components/shared/notify'
import type { CellValue, Column, Row } from '@/types'
import { cn } from '@/utils/id'
import { useUI } from '@/store/ui'
import { Command } from './Command'

type Tab = 'do' | 'enter' | 'ask' | 'create' | 'formula'

export default function Assistant() {
  const [tab, setTab] = useState<Tab>('do')
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).reverse().sortBy('updatedAt'), [], [])
  const lastId = useUI((s) => s.lastWorkbookId)
  const [target, setTarget] = useState<string | null>(null)
  useEffect(() => {
    if (!target && workbooks.length) {
      const wb = workbooks.find((w) => w.id === lastId) ?? workbooks[0]
      setTarget(`${wb.id}:${wb.sheets[0].id}`)
    }
  }, [workbooks, lastId, target])
  const [wid, sid] = (target ?? ':').split(':')
  const wb = workbooks.find((w) => w.id === wid)
  const sheet = wb?.sheets.find((s) => s.id === sid)
  const sheetOptions = workbooks.flatMap((w) => w.sheets.map((s) => ({ value: `${w.id}:${s.id}`, label: w.sheets.length > 1 ? `${w.name} › ${s.name}` : w.name })))

  return (
    <div>
      <PageHeader
        eyebrow="AI Assistant · on this device"
        title="Zero Excel Mode"
        subtitle="Say what you want in English, Kannada, Hindi or a mix. SheetEase shows what it understood and exactly what will change, and does nothing until you confirm. It runs on this device, works offline and needs no paid AI service."
      />
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <AdaptiveTabs<Tab> aria-label="Assistant" size="lg" value={tab} onValueChange={setTab} options={[
            { value: 'do', label: 'Ask SheetEase', icon: <Brain /> },
            { value: 'enter', label: 'Add records', icon: <MessageSquareText /> },
            { value: 'ask', label: 'Ask', icon: <Bot /> },
            { value: 'create', label: 'Create sheet', icon: <FilePlus2 /> },
            { value: 'formula', label: 'Formula help', icon: <Sigma /> },
          ]} />
        </div>
        {tab !== 'create' && sheetOptions.length > 0 && <GlassSelect label="Workbook" className="w-full lg:w-80" value={target} onValueChange={setTarget} options={sheetOptions} />}
      </div>
      {tab === 'do' ? <Command wb={wb} sheetId={sheet?.id} workbooks={workbooks} /> : tab === 'create' ? <CreateSheet /> : !sheet || !wb ? (
        <div className="panel p-6 text-muted">Create or import a workbook first. Then the assistant can add to it and answer questions about it.</div>
      ) : tab === 'enter' ? <EnterRecords key={sheet.id} wbId={wb.id} sheetId={sheet.id} sheetColumns={sheet.columns} sheetName={sheet.name} /> : tab === 'ask' ? <Ask key={sheet.id} sheet={sheet} wb={wb} /> : (
        <div className="panel max-w-xl p-5">
          <p className="mb-4 text-[14px] text-muted">Pick what you want to calculate. The builder writes the formula, explains it, and shows the result on your first record. Copy it into a Calculation column in the editor.</p>
          <FormulaBuilder sheet={sheet} wb={wb} onUse={(f) => { void navigator.clipboard?.writeText(f); notify.success('Formula copied', f) }} />
        </div>
      )}
    </div>
  )
}

function EnterRecords({ wbId, sheetId, sheetColumns, sheetName }: { wbId: string; sheetId: string; sheetColumns: Column[]; sheetName: string }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState<{ cells: Record<string, CellValue>; source: string; explain: { columnId: string; from: string }[] }[]>([])
  const [listening, setListening] = useState(false)
  const [partial, setPartial] = useState('')
  const understand = (input: string, source = 'typed') => {
    const lines = input.split(/\n|;(?=\s*\d)/).map((l) => l.trim()).filter(Boolean)
    const parsed = lines.map((l) => ({ ...parseEntry(l, sheetColumns), source: l }))
    const useful = parsed.filter((p) => Object.keys(p.cells).length)
    if (!useful.length) return notify.warning('Nothing recognised', 'Name a quantity, a price or a column, like “4 pens at 10”.')
    setPending((p) => [...p, ...useful.map((u) => ({ cells: u.cells, explain: u.explain, source: u.source }))])
    setText('')
    void source
  }
  const voice = async () => {
    setListening(true)
    try {
      const t = await startDictation(undefined, setPartial)
      setPartial('')
      if (t) understand(t, 'voice')
    } catch (e) {
      notify.error('Voice input', errorMessage(e))
    } finally {
      setListening(false)
    }
  }
  const confirmAll = async () => {
    const wb = await db.workbooks.get(wbId)
    if (!wb) return
    const rows: Row[] = pending.map((p) => { const r = blankRow(sheetColumns); r.cells = { ...r.cells, ...p.cells }; r.source = 'command'; return r })
    const sheets = wb.sheets.map((s) => (s.id === sheetId ? { ...s, rows: [...s.rows, ...rows] } : s))
    await db.workbooks.put({ ...wb, sheets, updatedAt: Date.now() })
    await logActivity('Added from Zero Excel Mode', `${rows.length} record${rows.length > 1 ? 's' : ''} · ${wb.name}`, wb.id)
    notify.success(`Added ${rows.length} record${rows.length > 1 ? 's' : ''} to ${wb.name}`)
    setPending([])
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <div className="panel p-4">
          <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); understand(text) } }} rows={3} className="w-full resize-none bg-transparent text-[17px] outline-none placeholder:text-faint" placeholder={`e.g. “5 teddy bears at 499, packaging damaged”\nOne record per line. English, हिंदी and ಕನ್ನಡ digits work.`} aria-label="Describe records" />
          {partial && <p className="text-[14px] text-accent italic">{partial}…</p>}
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[12px] text-faint">Enter to read · Shift+Enter for a new line</span>
            <div className="flex gap-2">
              {dictationSupported() && <GlassButton size="md" aria-label={listening ? 'Listening' : 'Speak'} className={cn('w-10 !px-0', listening && 'text-[#A83B43]')} icon={<Mic />} onClick={voice} />}
              <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Send />} disabled={!text.trim()} onClick={() => understand(text)}>Read</GlassButton>
            </div>
          </div>
        </div>
        {pending.length > 0 && (
          <div className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold">Impact preview · {pending.length} new record{pending.length > 1 ? 's' : ''}</p>
              <Pill tone="warn">Nothing saved yet</Pill>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead className="bg-fg/4 text-left text-[12px] text-muted"><tr><th className="px-3 py-2">You said</th>{sheetColumns.filter((c) => c.type !== 'photo').map((c) => <th key={c.id} className="px-3 py-2 whitespace-nowrap">{c.name}</th>)}<th /></tr></thead>
                <tbody className="divide-y divide-line">
                  {pending.map((p, i) => (
                    <tr key={i}>
                      <td className="max-w-48 truncate px-3 py-2 text-muted italic">“{p.source}”</td>
                      {sheetColumns.filter((c) => c.type !== 'photo').map((c) => (
                        <td key={c.id} className="px-3 py-1.5">
                          {c.type === 'formula' ? <span className="text-faint">auto</span> : (
                            <input className={cn('h-8 w-full min-w-24 rounded-lg px-2 outline-none focus:ring-2 focus:ring-accent/30', p.cells[c.id] !== undefined ? 'bg-warning/12' : 'bg-transparent')} value={p.cells[c.id] === undefined || p.cells[c.id] === null ? '' : String(p.cells[c.id])} title={p.explain.find((e) => e.columnId === c.id)?.from ? `From “${p.explain.find((e) => e.columnId === c.id)!.from}”` : undefined} onChange={(e) => setPending((all) => all.map((x, k) => (k === i ? { ...x, cells: { ...x.cells, [c.id]: c.type === 'number' || c.type === 'currency' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value || null } } : x)))} />
                          )}
                        </td>
                      ))}
                      <td className="px-2"><button className="btn-plain !h-8 !px-2" aria-label="Remove" onClick={() => setPending(pending.filter((_, k) => k !== i))}><X className="size-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 border-t border-line p-3">
              <button className="btn-plain" onClick={() => setPending([])}>Discard</button>
              <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Check />} onClick={confirmAll}>Add to {sheetName}</GlassButton>
            </div>
          </div>
        )}
      </div>
      <aside className="panel h-fit p-5 text-[14px]">
        <p className="mb-2 font-semibold">How it reads your words</p>
        <ul className="space-y-2 text-muted">
          <li>• A number on its own is a <b>quantity</b>; after “at”, “for”, “₹” or “rs” it’s a <b>price</b>.</li>
          <li>• Words close to a choice (“packaging damage”) pick that choice.</li>
          <li>• “today”, “yesterday”, “आज”, “ಇಂದು” or 20/12/2026 fill the date.</li>
          <li>• “Column: value” always works, e.g. “Recorded by: Ravi”.</li>
          <li>• What’s left names the item.</li>
        </ul>
        <p className="mt-4 text-[12px] text-faint">Values it filled are highlighted. Edit anything before adding. Records added here are marked “from a sentence” in the Data Confidence Review.</p>
      </aside>
    </div>
  )
}

function Ask({ sheet, wb }: { sheet: import('@/types').Sheet; wb: import('@/types').Workbook }) {
  const [q, setQ] = useState('')
  const [log, setLog] = useState<{ q: string; a: Answer }[]>([])
  const insights = useMemo(() => insightsFor(sheet, wb), [sheet, wb])
  const num = sheet.columns.find((c) => c.type === 'currency' || c.type === 'formula' || c.type === 'number')
  const cat = sheet.columns.find((c) => c.type === 'select')
  const examples = [num && `total ${num.name}`, num && cat && `average ${num.name} by ${cat.name}`, cat && `how many where ${cat.name} is ${cat.options?.[0] ?? ''}`, 'what is missing'].filter(Boolean) as string[]
  const ask = (text: string) => { if (!text.trim()) return; setLog((l) => [{ q: text, a: answer(text, sheet, wb) }, ...l]); setQ('') }
  const [busyAi, setBusyAi] = useState(false)
  const askAi = async (i: number, question: string) => {
    setBusyAi(true)
    try {
      const { askLocalModel } = await import('@/services/localai')
      const text = await askLocalModel(question, sheetContext(sheet, undefined, wb))
      setLog((l) => l.map((x, j) => (j === i ? { q: x.q, a: { text: text || 'The model had no answer.' } } : x)))
    } catch (e) { notify.error('On-device AI', errorMessage(e)) } finally { setBusyAi(false) }
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div>
        <form className="panel flex items-center gap-2 p-2 pl-4" onSubmit={(e) => { e.preventDefault(); ask(q) }}>
          <Sparkles className="size-4 text-accent" />
          <input className="h-10 flex-1 bg-transparent text-[16px] outline-none" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Ask about “${sheet.name}”`} aria-label="Ask a question" />
          <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" type="submit">Ask</GlassButton>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">{examples.map((e) => <button key={e} className="rounded-full bg-fg/6 px-3 py-1.5 text-[13px] hover:bg-primary/10" onClick={() => ask(e)}>{e}</button>)}</div>
        <div className="mt-5 space-y-3">
          {log.map((l, i) => (
            <div key={i} className="panel rise-in p-4">
              <p className="text-[13px] text-muted">{l.q}</p>
              <p className="mt-1 text-[16px] font-medium whitespace-pre-wrap">{l.a.text}</p>
              {l.a.unknown && (
                <button className="btn-plain mt-2 border border-line" disabled={busyAi} onClick={() => void askAi(i, l.q)}>
                  <Sparkles className="size-4" /> {busyAi ? 'Thinking on this device…' : 'Ask the on-device AI model'}
                </button>
              )}
              {l.a.table && (
                <table className="mt-3 w-full text-[14px]"><tbody className="divide-y divide-line">{l.a.table.map((r) => <tr key={r.label}><td className="py-1.5">{r.label}</td><td className="py-1.5 text-right font-medium tabular-nums">{r.value}</td></tr>)}</tbody></table>
              )}
            </div>
          ))}
        </div>
      </div>
      <aside className="space-y-2">
        <p className="font-semibold">Smart insights</p>
        {insights.map((s, i) => (
          <div key={i} className={cn('panel p-3.5', s.tone === 'warn' && 'border-warning/40', s.tone === 'good' && 'border-success/40')}>
            <p className="text-[14px] font-medium">{s.title}</p>
            <p className="text-[13px] text-muted">{s.detail}</p>
          </div>
        ))}
      </aside>
    </div>
  )
}

function CreateSheet() {
  const nav = useNavigate()
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<ReturnType<typeof sheetFromDescription> | null>(null)
  const create = async () => {
    if (!draft) return
    const wb = await createWorkbook(draft.name, [newSheet(draft.name.slice(0, 30), draft.columns)], { templateId: draft.template, emoji: '✨' })
    await logActivity('Created from description', draft.name, wb.id)
    nav(`/app/w/${wb.id}`)
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="panel p-5">
        <label className="text-[14px] font-medium" htmlFor="desc">Describe the sheet you need</label>
        <textarea id="desc" rows={4} className="field mt-2 !h-auto py-3 text-[15px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="Track bakery orders with date, customer, phone, item, quantity, price, payment mode and status" />
        <div className="mt-3 flex justify-end">
          <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Table2 />} disabled={!text.trim()} onClick={() => setDraft(sheetFromDescription(text))}>Design it</GlassButton>
        </div>
      </div>
      {draft && (
        <div className="panel rise-in p-5">
          <input className="font-display w-full bg-transparent text-[20px] font-bold outline-none" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="Workbook name" />
          {draft.template && <p className="mt-1 text-[13px] text-accent">Matched the “{draft.name}” template.</p>}
          <ul className="mt-4 divide-y divide-line">
            {draft.columns.map((c, i) => (
              <li key={c.id} className="flex items-center gap-2 py-2">
                <input className="field !h-9 flex-1" value={c.name} onChange={(e) => setDraft({ ...draft, columns: draft.columns.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} aria-label="Column name" />
                <select className="field !h-9 !w-36" value={c.type} onChange={(e) => setDraft({ ...draft, columns: draft.columns.map((x, k) => (k === i ? { ...x, type: e.target.value as Column['type'] } : x)) })} aria-label="Column type">
                  {FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <button className="btn-plain !h-9 !px-2" aria-label="Remove column" onClick={() => setDraft({ ...draft, columns: draft.columns.filter((_, k) => k !== i) })}><X className="size-4" /></button>
              </li>
            ))}
          </ul>
          {draft.columns.some((c) => c.type === 'formula') && <p className="mt-2 text-[13px] text-muted">Calculated: {draft.columns.filter((c) => c.type === 'formula').map((c) => `${c.name} ${c.formula}`).join(', ')}</p>}
          <div className="mt-4 flex justify-end"><GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Check />} onClick={create}>Create workbook</GlassButton></div>
          <p className="mt-2 text-[12px] text-faint">{formatValue(draft.columns.length)} columns · you can change everything later.</p>
        </div>
      )}
    </div>
  )
}
