// "Ask SheetEase": say what you want in English, Kannada, Hindi or a mix. The assistant shows what
// it understood and exactly what will change, and nothing happens until Apply. Runs on this device.
import { Brain, Check, Download, Mic, PencilLine, Send, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { confirm } from '@/components/shared/Confirm'
import { notify, errorMessage } from '@/components/shared/notify'
import { Pill } from '@/components/shared/ui'
import { understand, type Plan } from '@/ai/intent'
import { prepare, prepareSequence, splitSteps, type Outcome } from '@/ai/execute'
import { PlanError, type Preview } from '@/ai/transforms'
import { LANG_LABEL, say } from '@/ai/lexicon'
import { clearMemory, exportMemory, readMemory, recordTurn, setMemoryEnabled, subscribeMemory } from '@/ai/memory'
import { startDictation, dictationSupported } from '@/features/voice/dictation'
import { loadPublishedKnowledge } from '@/ai/published'
import { clientFeatureBlocked, useAccount } from '@/services/account'
import type { Workbook } from '@/types'
import { cn } from '@/utils/id'

interface Turn { id: number; text: string; plan: Plan; steps?: number; preview?: Preview; outcome?: Outcome; error?: string; state: 'pending' | 'applied' | 'answered' | 'cancelled' | 'asked' | 'failed'; run?: () => Promise<Outcome> }

const COMPACT_EXAMPLES = ['Total calculate madu', 'Add 18% GST to Rate', 'Sort by amount, largest first, then total it']
const EXAMPLES = ['Create an Excel for the damage report with serial number, product, photo', 'How do I use VLOOKUP?', 'Yella products ge GST haki', 'Total calculate madu', 'Mujhe monthly sales report chahiye', 'Sort by amount, largest first', 'Formula error yake bartide?', 'Nan assignment ge margin set madu', 'ಒಟ್ಟು ಲೆಕ್ಕ ಮಾಡು', 'Undo']

export function Command({ wb, sheetId, workbooks, compact = false }: { wb?: Workbook; sheetId?: string; workbooks: Workbook[]; compact?: boolean }) {
  const nav = useNavigate()
  const [text, setText] = useState(() => (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('ask') ?? '' : '').slice(0, 300))
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const memory = useSyncExternalStore(subscribeMemory, readMemory)
  const sheet = wb?.sheets.find((s) => s.id === sheetId) ?? wb?.sheets[0]
  useEffect(() => { void loadPublishedKnowledge() }, [])
  useAccount((s) => s.config)
  const blocked = clientFeatureBlocked('ai-assistant')
  const update = (id: number, patch: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  const submit = (raw: string) => {
    const input = raw.trim().slice(0, 500)
    if (!input || blocked) return
    setText('')
    const list = workbooks.map((w) => ({ id: w.id, name: w.name, createdAt: w.createdAt, updatedAt: w.updatedAt }))
    const plan = understand(input, { sheet, workbooks: list })
    const id = Date.now()
    const turn: Turn = { id, text: input, plan, state: 'pending' }
    // Several steps ("add GST, then sort by amount"): one preview and one Apply for all of them.
    let seqError: string | undefined
    if (wb && sheet && splitSteps(input).length >= 2) {
      try {
        const seq = prepareSequence(input, (step, sh) => understand(step, { sheet: sh, workbooks: list }), { wb, sheetId: sheet.id, workbooks })
        Object.assign(turn, { plan: seq.steps[0].plan, steps: seq.steps.length, preview: seq.preview, run: seq.run })
        recordTurn({ at: Date.now(), text: input, lang: turn.plan.lang, action: 'sequence', outcome: 'asked' })
        setTurns((t) => [turn, ...t].slice(0, 30))
        return
      } catch (e) { seqError = e instanceof PlanError ? e.message : undefined }
    }
    if (!plan.action || plan.missing.length) {
      turn.state = 'asked'
      turn.error = plan.question ?? say(plan.action ? 'clarify' : 'unknown', plan.lang)
    } else {
      try {
        const prepared = prepare(plan, { wb, sheetId: sheet?.id, workbooks })
        if (prepared.instant) {
          turn.state = 'answered'
          void prepared.run().then((o) => { update(id, { outcome: o }); if (o.navigate && plan.action?.category === 'navigate') nav(o.navigate) })
        } else turn.preview = prepared.preview
        turn.run = prepared.run
      } catch (e) {
        turn.state = e instanceof PlanError ? 'asked' : 'failed'
        turn.error = errorMessage(e)
      }
    }
    if (seqError && (turn.state === 'asked' || turn.state === 'failed') && seqError !== 'That is one step.') turn.error = seqError
    recordTurn({ at: Date.now(), text: input, lang: plan.lang, action: plan.action?.id ?? null, outcome: turn.state === 'pending' ? 'asked' : turn.state === 'answered' ? 'answered' : turn.state === 'failed' ? 'failed' : 'asked' })
    setTurns((t) => [turn, ...t].slice(0, 30))
  }

  const apply = async (t: Turn) => {
    if (!t.run || busy) return
    if (t.preview?.danger && !(await confirm({ title: t.preview.title, message: `${t.preview.danger} ${say('confirmDanger', t.plan.lang)} A version is saved first, so you can undo.`, confirmLabel: 'Yes, do it', slide: true }))) return
    setBusy(true)
    try {
      const o = await t.run()
      update(t.id, { state: 'applied', outcome: o })
      recordTurn({ at: Date.now(), text: t.text, lang: t.plan.lang, action: t.plan.action?.id ?? null, outcome: 'applied' })
      notify.success(o.message)
      if (o.navigate) nav(o.navigate)
    } catch (e) {
      update(t.id, { state: 'failed', error: errorMessage(e) })
    } finally { setBusy(false) }
  }

  const voice = async () => {
    setListening(true)
    try { const said = await startDictation(undefined); if (said) submit(said) } catch (e) { notify.error('Voice input', errorMessage(e)) } finally { setListening(false) }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportMemory()], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'sheetease-ai-memory.json' })
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className={cn('grid gap-6', !compact && 'lg:grid-cols-[minmax(0,1fr)_340px]')}>
      <div className="min-w-0">
        {blocked && <p className="panel mb-3 border-warning/40 p-4 text-[14px]" role="status" data-testid="ai-blocked">{blocked}</p>}
        <form className="panel flex items-center gap-2 p-2 pl-4" onSubmit={(e) => { e.preventDefault(); submit(text) }}>
          <Brain className="size-4 shrink-0 text-accent" />
          <input data-testid="ai-command" data-workbook={wb?.id ?? ""} className="h-10 min-w-0 flex-1 bg-transparent text-[16px] outline-none" value={text} onChange={(e) => setText(e.target.value)} placeholder={sheet ? `Tell me what to do with “${wb?.name}”` : 'Tell me what you need'} aria-label="Tell SheetEase what to do" enterKeyHint="send" disabled={!!blocked} />
          {dictationSupported() && <button type="button" className={cn('btn-plain !h-10 !px-2.5', listening && 'text-accent')} aria-label="Speak" onClick={() => void voice()} disabled={listening}><Mic className="size-4" /></button>}
          <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" type="submit" icon={<Send />} aria-label="Send">Go</GlassButton>
        </form>
        <div className={cn('mt-3 flex flex-wrap gap-2', compact && turns.length > 0 && 'hidden')}>{(compact ? COMPACT_EXAMPLES : EXAMPLES).map((e) => <button key={e} type="button" className="rounded-full bg-fg/6 px-3 py-1.5 text-[13px] hover:bg-primary/10" onClick={() => submit(e)}>{e}</button>)}</div>
        <div className="mt-5 space-y-3" aria-live="polite">
          {turns.map((t) => <TurnCard key={t.id} t={t} busy={busy} onApply={() => void apply(t)} onCancel={() => { update(t.id, { state: 'cancelled' }); recordTurn({ at: Date.now(), text: t.text, lang: t.plan.lang, action: t.plan.action?.id ?? null, outcome: 'cancelled' }) }} onUndo={() => submit('undo')} />)}
        </div>
      </div>
      {!compact && <aside className="space-y-3">
        <div className="panel p-4 text-[14px]">
          <p className="mb-2 font-semibold">How it works</p>
          <ul className="space-y-1.5 text-muted">
            <li>• Understands English, ಕನ್ನಡ, हिन्दी, and Kannada or Hindi typed in English letters.</li>
            <li>• Shows what it understood and what will change. Nothing happens until you press Apply.</li>
            <li>• Deleting needs a second confirmation. A version is saved before every change, so Undo always works.</li>
            <li>• Calculations use the same formula engine as the sheet. It runs on this device and works offline.</li>
          </ul>
        </div>
        <div className="panel p-4 text-[14px]" data-testid="ai-memory">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">Assistant memory</p>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={memory.enabled} onChange={(e) => setMemoryEnabled(e.target.checked)} /> Remember</label>
          </div>
          <p className="mt-1 text-[13px] text-muted">Kept only on this device, never uploaded. {memory.turns.length} requests and {memory.changes.length} changes remembered.</p>
          {memory.turns.length > 0 && <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[12.5px] text-muted">{memory.turns.slice(0, 10).map((m) => <li key={m.at} className="truncate">{new Date(m.at).toLocaleTimeString()} · {m.text}</li>)}</ul>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-plain border border-line !h-9 text-[13px]" onClick={download}><Download className="size-4" /> Export</button>
            <button type="button" className="btn-plain border border-line !h-9 text-[13px]" onClick={() => { clearMemory(); notify.success('Assistant memory cleared') }}><Trash2 className="size-4" /> Clear</button>
          </div>
        </div>
      </aside>}
    </div>
  )
}

function TurnCard({ t, busy, onApply, onCancel, onUndo }: { t: Turn; busy: boolean; onApply: () => void; onCancel: () => void; onUndo: () => void }) {
  const p = t.plan
  return (
    <div className="panel rise-in p-4" data-testid="ai-turn" data-state={t.state}>
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <span className="min-w-0 break-words">“{t.text}”</span>
        <Pill>{LANG_LABEL[p.lang]}</Pill>
        {t.steps ? <Pill tone="brand">{t.steps} steps</Pill> : p.action && <Pill tone="brand">{p.action.title}</Pill>}
        {p.action && !t.steps && <span className="text-[12px]">{Math.round(p.confidence * 100)}% sure</span>}
      </div>
      {t.error && <p className={cn('mt-2 text-[15px]', t.state === 'failed' ? 'text-danger' : '')} data-testid="ai-question">{t.error}</p>}
      {t.preview && (
        <div className="mt-2">
          <p className="text-[16px] font-semibold">{t.preview.title}</p>
          <ul className="mt-1 space-y-0.5 text-[14px] text-muted">{t.preview.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          {t.preview.danger && <p className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-[13.5px] text-danger">{t.preview.danger}</p>}
          {t.preview.sample && t.preview.sample.rows.length > 0 && (
            <div className="mt-3 max-w-full overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-[12.5px]"><thead className="bg-fg/5"><tr>{t.preview.sample.headers.map((h) => <th key={h} className="px-2 py-1 text-left font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">{t.preview.sample.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1 whitespace-nowrap tabular-nums">{c}</td>)}</tr>)}</tbody></table>
            </div>
          )}
          {t.state === 'pending' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Check />} disabled={busy} onClick={onApply} data-testid="ai-apply">{say('apply', p.lang)}</GlassButton>
              {p.action?.id === 'create_workbook' && !t.steps && <Link className="btn-plain border border-line" to={`/app/assistant?tab=create&ask=${encodeURIComponent(t.text)}`}><PencilLine className="size-4" /> Change it first</Link>}
              <button type="button" className="btn-plain border border-line" onClick={onCancel}><X className="size-4" /> {say('cancel', p.lang)}</button>
            </div>
          )}
        </div>
      )}
      {t.outcome && (
        <div className="mt-2">
          <p className="text-[15px] font-medium whitespace-pre-wrap" data-testid="ai-answer">{t.outcome.message}</p>
          {t.outcome.table && <table className="mt-2 w-full text-[13.5px]"><tbody className="divide-y divide-line">{t.outcome.table.map((r) => <tr key={r.label}><td className="py-1 pr-2">{r.label}</td><td className="py-1 text-right">{r.value}</td></tr>)}</tbody></table>}
          {t.state === 'applied' && p.action?.undo !== 'none' && p.action?.id !== 'undo_ai' && <button type="button" className="btn-plain mt-2 border border-line !h-9 text-[13px]" onClick={onUndo}><Undo2 className="size-4" /> Undo</button>}
        </div>
      )}
      {t.state === 'cancelled' && <p className="mt-2 text-[13px] text-muted">Cancelled. Nothing changed.</p>}
      {p.action && p.because.length > 0 && t.state !== 'cancelled' && <p className="mt-2 text-[12px] text-faint">Why: {p.because.join('; ')}</p>}
      {p.action && p.knowledge[0] && !['explain_feature', 'formula_help', 'explain_error'].includes(p.action.id) && t.state !== 'cancelled' && (
        <details className="mt-1 text-[13px] text-muted"><summary className="cursor-pointer py-1">Learn: {p.knowledge[0].title}</summary><p className="pb-1 whitespace-pre-wrap">{p.knowledge[0].body}</p></details>
      )}
    </div>
  )
}
