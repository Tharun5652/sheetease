// AI Control Centre: knowledge, dataset, corrections, playground, evaluation and releases for the
// SheetEase Intelligence Engine. Every number shown is counted from the database or computed by
// running the engine in this browser; nothing is estimated or made up.
import { Brain, Cpu, Download, FileInput, FlaskConical, GraduationCap, History, Library, ListChecks, Play, Plus, Rocket, ShieldCheck, Trash2, Undo2, Upload } from 'lucide-react'
import { ImportStudio } from './ImportStudio'
import { SafetyTab, TrainingTab } from './AiModules'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/shared/Select'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { Empty, Pill, Skeleton, Stat } from '@/components/shared/ui'
import { api, apiSend } from '@/services/api'
import { useAccount } from '@/services/account'
import { ACTIONS, CHANGES_WORKBOOK, actionById } from '@/ai/actions'
import { understand } from '@/ai/intent'
import { LANG_LABEL, type Lang } from '@/ai/lexicon'
import { allKnowledge, searchKnowledge, setCustomKnowledge, KB_VERSION, type KbEntry } from '@/ai/knowledge'
import { buildDataset, toJsonl, validateExample, DATASET_VERSION, type Example } from '@/ai/dataset'
import { evaluate, evalSheet, type Report } from '@/ai/evaluate'
import { challengeSet3 } from '@/ai/challenge'
import { transform, PlanError } from '@/ai/transforms'
import type { Workbook } from '@/types'
import { cn, timeAgo } from '@/utils/id'
import { Teach } from './Teach'

type Sub = 'overview' | 'playground' | 'knowledge' | 'dataset' | 'training' | 'evaluation' | 'import' | 'releases' | 'safety'
// Nine modules in rows of three (two columns on the narrowest phones).
const SUBS: { value: Sub; label: string; icon: ReactNode }[] = [
  { value: 'overview', label: 'Overview', icon: <Brain /> },
  { value: 'playground', label: 'Playground', icon: <Play /> },
  { value: 'knowledge', label: 'Knowledge', icon: <Library /> },
  { value: 'dataset', label: 'Datasets', icon: <ListChecks /> },
  { value: 'training', label: 'Training', icon: <Cpu /> },
  { value: 'evaluation', label: 'Evaluation', icon: <FlaskConical /> },
  { value: 'import', label: 'Import', icon: <FileInput /> },
  { value: 'releases', label: 'Versions', icon: <History /> },
  { value: 'safety', label: 'Safety', icon: <ShieldCheck /> },
]

interface KRow { id: string; title: string; category: KbEntry['category']; body: string; keywords: string | null; status: 'draft' | 'published' | 'archived'; updatedAt: string; updatedBy: string | null; sourceId: string | null; folder: string | null; tags: string | null; flags: string | null }
interface XRow { id: string; text: string; lang: Lang; intent: string | null; params: Record<string, unknown>; split: Example['split']; status: 'pending' | 'approved' | 'rejected'; source: string; note: string | null; createdAt: string }

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => { try { setError(null); setData(await api<T>(path)) } catch (e) { setError((e as Error).message) } }, [path])
  useEffect(() => void load(), [load])
  return { data, error, reload: load }
}
const when = (v: string | number | null | undefined) => (v ? timeAgo(typeof v === 'number' ? v : Date.parse(v)) : '—')
function download(name: string, text: string, type = 'application/x-ndjson') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const pickFile = (accept: string) => new Promise<File | null>((res) => { const i = Object.assign(document.createElement('input'), { type: 'file', accept }); i.onchange = () => res(i.files?.[0] ?? null); i.click() })

export function AiStudio() {
  const [mode, setMode] = useState<'teach' | 'advanced'>('teach')
  return (
    <div className="space-y-5">
      <AdaptiveTabs<'teach' | 'advanced'> aria-label="How to work with the AI" value={mode} onValueChange={setMode} options={[{ value: 'teach', label: 'Teach the AI', icon: <GraduationCap /> }, { value: 'advanced', label: 'All AI tools', icon: <Cpu /> }]} />
      {mode === 'teach' ? <Teach onAll={() => setMode('advanced')} /> : <AllTools />}
    </div>
  )
}
function AllTools() {
  const [sub, setSub] = useState<Sub>('overview')
  return (
    <div className="space-y-5" data-testid="ai-studio">
      <AdaptiveTabs<Sub> aria-label="AI Control Centre" size="sm" value={sub} onValueChange={setSub} options={SUBS} columns={3} />
      {sub === 'overview' && <AiOverview />}
      {sub === 'playground' && <Playground />}
      {sub === 'knowledge' && <KnowledgeTab />}
      {sub === 'dataset' && <DatasetTab />}
      {sub === 'evaluation' && <EvaluationTab />}
      {sub === 'training' && <TrainingTab />}
      {sub === 'import' && <ImportStudio />}
      {sub === 'releases' && <ReleasesTab />}
      {sub === 'safety' && <SafetyTab />}
    </div>
  )
}

function AiOverview() {
  const { data, error } = useLoad<{ counts: Record<string, number>; lastEval: { dataset: string; n: number; intentAccuracy: number; paramAccuracy: number; safetyRefusal: number; ranAt: string } | null; release: { version: number; createdAt: string; rollout: number } | null; assistantEnabled: boolean }>('/admin/ai/overview')
  const builtIn = useMemo(() => ({ kb: allKnowledge().length, actions: ACTIONS.length }), [])
  if (error) return <p className="text-danger">{error}</p>
  if (!data) return <Skeleton className="h-40" />
  const c = data.counts
  return (
    <div className="space-y-4">
      {!data.assistantEnabled && <p className="panel border-warning/40 p-4 text-[14px]">The assistant is switched off for everyone (emergency stop). Turn it back on in Releases.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Actions it can take" value={builtIn.actions} hint="validated registry, no free-form code" />
        <Stat label="Knowledge entries" value={builtIn.kb} hint={`${c.knowledgePublished ?? 0} added here, ${c.knowledgeDraft ?? 0} drafts`} />
        <Stat label="Curated examples" value={c.examplesApproved ?? 0} hint={`${c.examplesPending ?? 0} waiting for review · ${c.corrections ?? 0} from corrections`} />
        <Stat label="Assistant uses, 30 days" value={c.assistantUses30d ?? 0} hint="from devices that allow usage counts" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-4 text-[14px]">
          <p className="font-semibold">Last evaluation</p>
          {data.lastEval ? <p className="mt-1 text-muted">{data.lastEval.dataset}: {data.lastEval.n} requests, {data.lastEval.intentAccuracy}% right action, {data.lastEval.paramAccuracy}% right details, {data.lastEval.safetyRefusal}% unsafe requests refused · {when(data.lastEval.ranAt)}</p> : <p className="mt-1 text-muted">No evaluation saved yet. Run one in Evaluation.</p>}
        </section>
        <section className="panel p-4 text-[14px]">
          <p className="font-semibold">Published knowledge</p>
          <p className="mt-1 text-muted">{data.release ? `Version ${data.release.version}, ${data.release.rollout}% of devices · ${when(data.release.createdAt)}` : 'Nothing published yet: devices use the built-in knowledge only.'}</p>
        </section>
      </div>
      <section className="panel p-4 text-[13.5px] text-muted">
        <p className="mb-1 font-semibold text-fg">How the engine works</p>
        Rules and a lexicon for English, Kannada, Hindi and both typed in English letters → BM25 search over {builtIn.kb} knowledge entries → one of {builtIn.actions} registered actions with validated parameters → a preview, then Apply, with a version saved first. It runs on each device. No language model weights have been trained (built-in KB {KB_VERSION}, dataset {DATASET_VERSION}).
      </section>
    </div>
  )
}

// ── Playground and corrections ───────────────────────────────────────────────
function sampleBook(): Workbook {
  const sheet = evalSheet()
  sheet.rows = [['Ravi', 'Pen', 10, 20, 1200], ['Asha', 'Book', 2, 150, 800], ['Ravi', 'Bag', 1, 900, 900]].map(([cu, it, q, r, a], i) => ({ id: `r${i}`, createdAt: 1, updatedAt: 1, cells: { c_customer: cu, c_item: it, c_qty: q, c_rate: r, c_amount: a } }))
  return { id: 'playground', name: 'Playground', sheets: [sheet], createdAt: 1, updatedAt: 1 } as Workbook
}

function Playground() {
  const [text, setText] = useState('Yella products ge GST haki')
  const [ran, setRan] = useState<string>('Yella products ge GST haki')
  const book = useMemo(() => sampleBook(), [])
  const [now] = useState(() => Date.now())
  const plan = useMemo(() => understand(ran, { sheet: book.sheets[0], workbooks: [{ id: 'w1', name: 'Sales', createdAt: now - 86_400_000, updatedAt: now - 86_400_000 }], now }), [ran, book, now])
  const nameOf = (id: unknown) => book.sheets[0].columns.find((c) => c.id === id)?.name ?? id
  const validation = useMemo(() => {
    if (!plan.action) return 'No action: the request is refused or not understood.'
    if (plan.missing.length) return `Needs: ${plan.missing.map((m) => m.name).join(', ')}. The assistant asks: “${plan.question}”`
    if (!CHANGES_WORKBOOK.has(plan.action.id)) return 'Valid. This action only reads or navigates, so nothing changes.'
    try { const ch = transform(plan, book, book.sheets[0].id); return `Valid. Preview: ${ch.preview.title}. ${ch.preview.lines.join(' ')}${ch.preview.danger ? ` Needs a second confirmation: ${ch.preview.danger}` : ''}` } catch (e) { return e instanceof PlanError ? `Refused with a reason: ${e.message}` : String(e) }
  }, [plan, book])
  const [right, setRight] = useState<string>('')
  const saveCorrection = async () => {
    const r = await apiSend<{ added: number; duplicates: number; rejected: unknown[] }>('/admin/ai/examples?source=correction', 'POST', [{ text: ran, lang: plan.lang, intent: right === 'none' ? null : right, params: {}, split: 'train', note: `Engine chose ${plan.action?.id ?? 'nothing'}` }])
    if (r.rejected.length) notify.error('Not saved', 'The text looks like personal data or is unsafe.')
    else notify.success(r.added ? 'Correction saved for review' : 'Already in the dataset')
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-3">
        <form className="panel flex flex-wrap items-center gap-2 p-2 pl-3" onSubmit={(e) => { e.preventDefault(); setRan(text) }}>
          <input data-testid="ai-playground-input" className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none" value={text} onChange={(e) => setText(e.target.value)} aria-label="Test request" />
          <GlassButton size="sm" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" type="submit">Test</GlassButton>
        </form>
        <section className="panel space-y-2 p-4 text-[14px]" data-testid="ai-playground-result">
          <Row k="Language">{LANG_LABEL[plan.lang]}</Row>
          <Row k="Read as">{plan.normalised}</Row>
          <Row k="Action">{plan.action ? <><b>{plan.action.title}</b> <span className="text-muted">({plan.action.id}, {Math.round(plan.confidence * 100)}%)</span></> : <span className="text-muted">none</span>}</Row>
          <Row k="Details">{Object.keys(plan.params).length ? Object.entries(plan.params).filter(([k]) => k !== 'description').map(([k, v]) => `${k}: ${k === 'column' || k === 'label' ? nameOf(v) : JSON.stringify(v)}`).join(' · ') : '—'}</Row>
          <Row k="Why">{plan.because.join('; ') || '—'}{plan.alternatives.length ? ` · close: ${plan.alternatives.join(', ')}` : ''}</Row>
          <Row k="Knowledge">{plan.knowledge.map((k) => k.title).join(' · ') || '—'}</Row>
          <Row k="Check">{validation}</Row>
          {plan.action && <Row k="Safety">{plan.action.confirm === 'danger' ? 'Removes data: needs a second confirmation' : 'Shows a preview before any change'} · undo: {plan.action.undo} · minimum role: {plan.action.minRole}</Row>}
        </section>
      </div>
      <aside className="panel h-fit space-y-3 p-4 text-[14px]">
        <p className="font-semibold">Wrong answer? Save a correction</p>
        <p className="text-[13px] text-muted">It goes into the dataset as “waiting for review”. Approved corrections are used in the next evaluation and in exports.</p>
        <GlassSelect label="The right action" className="w-full" value={right || null} onValueChange={(v) => setRight(v ?? '')} options={[{ value: 'none', label: 'Should not act (refuse)' }, ...ACTIONS.map((a) => ({ value: a.id, label: a.title }))]} />
        <GlassButton size="sm" disabled={!right} onClick={() => void saveCorrection()}>Save correction</GlassButton>
      </aside>
    </div>
  )
}
const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="grid gap-1 sm:grid-cols-[110px_minmax(0,1fr)]"><span className="text-muted">{k}</span><span className="min-w-0 break-words">{children}</span></div>

// ── Knowledge base ───────────────────────────────────────────────────────────
function parseKnowledgeFile(name: string, text: string): Partial<KRow>[] {
  if (/\.json$/i.test(name)) { const v = JSON.parse(text); return Array.isArray(v) ? v : [v] }
  if (/\.md$/i.test(name)) return text.split(/^##\s+/m).slice(1).map((sec) => { const [title, ...rest] = sec.split('\n'); return { title: title.trim(), body: rest.join('\n').trim() } })
  // CSV: title,body[,keywords[,category]] with a header row; quoted fields allowed.
  const rows = text.split(/\r?\n/).filter(Boolean).map((l) => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')).slice(0, 4))
  return rows.slice(1).map(([title, body, keywords, category]) => ({ title, body, keywords, category: (category || 'custom') as KbEntry['category'] }))
}

function KnowledgeTab() {
  const { data, error, reload } = useLoad<{ items: KRow[] }>('/admin/ai/knowledge')
  const [form, setForm] = useState({ id: '', title: '', body: '', keywords: '', category: 'custom' as KbEntry['category'], status: 'draft' as KRow['status'] })
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const all = useMemo(() => data?.items ?? [], [data])
  const folders = useMemo(() => [...new Set(all.map((k) => k.folder).filter(Boolean) as string[])].sort(), [all])
  const items = useMemo(() => all.filter((k) => filter === 'all' || (filter === 'flagged' ? !!k.flags : filter === 'imported' ? !!k.sourceId : filter === 'typed' ? !k.sourceId : filter.startsWith('folder:') ? k.folder === filter.slice(7) : k.status === filter)), [all, filter])
  // Possible conflicts: two entries (or one and a built-in entry) with the same title.
  const dupes = useMemo(() => {
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    const count = new Map<string, number>()
    for (const t of [...allKnowledge().map((k) => k.title), ...all.filter((k) => k.status !== 'archived').map((k) => k.title)]) count.set(norm(t), (count.get(norm(t)) ?? 0) + 1)
    return new Set(all.filter((k) => (count.get(norm(k.title)) ?? 0) > 1).map((k) => k.id))
  }, [all])
  const setStatus = async (k: KRow, status: KRow['status'], clearFlags = false) => {
    try { await apiSend(`/admin/ai/knowledge/${k.id}`, 'PATCH', clearFlags ? { clearFlags: true } : { status }); await reload() } catch (e) { notify.error('Not changed', (e as Error).message) }
  }
  // Searching here loads drafts into this device's knowledge; put the published set back on leaving.
  useEffect(() => () => { try { setCustomKnowledge(JSON.parse(localStorage.getItem('sheetease.ai.kb') ?? '{}').entries ?? []) } catch { setCustomKnowledge([]) } }, [])
  const save = async () => {
    try {
      const body = { title: form.title, body: form.body, keywords: form.keywords || undefined, category: form.category, status: form.status }
      if (form.id) await apiSend(`/admin/ai/knowledge/${form.id}`, 'PATCH', body); else await apiSend('/admin/ai/knowledge', 'POST', body)
      setForm({ id: '', title: '', body: '', keywords: '', category: 'custom', status: 'draft' }); notify.success('Saved'); await reload()
    } catch (e) { notify.error('Not saved', (e as Error).message) }
  }
  const importFile = async () => {
    const f = await pickFile('.json,.csv,.md'); if (!f) return
    try {
      const list = parseKnowledgeFile(f.name, await f.text()).map((k) => ({ title: k.title, body: k.body, keywords: k.keywords || undefined, category: k.category ?? 'custom', status: 'draft' }))
      const r = await apiSend<{ ids: string[] }>('/admin/ai/knowledge', 'POST', list)
      notify.success(`${r.ids.length} entries imported as drafts`); await reload()
    } catch (e) { notify.error('Import failed', (e as Error).message) }
  }
  // "Rebuild index": search the built-in entries plus everything here (drafts included) to test before publishing.
  const results = useMemo(() => {
    if (!q.trim()) return []
    setCustomKnowledge(items.filter((k) => k.status !== 'archived').map((k) => ({ id: k.id, title: k.title, category: k.category, body: k.body, keywords: k.keywords ?? undefined, source: k.status })))
    return searchKnowledge(q, 5)
  }, [q, items])
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap gap-2">
          <GlassButton size="sm" icon={<Upload />} onClick={() => void importFile()}>Import JSON, CSV or Markdown</GlassButton>
          <input className="field !h-9 min-w-0 flex-1" placeholder="Test a search (includes drafts)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Test knowledge search" />
        </div>
        <GlassSelect label="Show" className="w-full sm:w-64" value={filter} onValueChange={(v) => v && setFilter(v)} options={[{ value: 'all', label: `All (${all.length})` }, { value: 'draft', label: 'Drafts' }, { value: 'published', label: 'Ready to publish' }, { value: 'archived', label: 'Archived' }, { value: 'flagged', label: 'Flagged' }, { value: 'imported', label: 'Imported' }, { value: 'typed', label: 'Typed here' }, ...folders.map((f) => ({ value: `folder:${f}`, label: `Folder: ${f}` }))]} />
        {results.length > 0 && <section className="panel p-3 text-[13.5px]">{results.map((r) => <p key={r.id} className="py-1"><b>{r.title}</b> <span className="text-muted">· {r.category} · score {r.score.toFixed(1)}</span></p>)}</section>}
        {error && <p className="text-danger">{error}</p>}
        {!data ? <Skeleton className="h-24" /> : !items.length ? <Empty title="No custom knowledge yet">The {allKnowledge().length} built-in entries cover formulas, errors, every screen and every action. Add your own here.</Empty> : (
          <ul className="space-y-2">{items.map((k) => (
            <li key={k.id} className="panel p-3 text-[14px]">
              <div className="flex flex-wrap items-center gap-2"><b className="min-w-0 break-words">{k.title}</b><Pill tone={k.status === 'published' ? 'good' : k.status === 'draft' ? 'warn' : 'neutral'}>{k.status}</Pill>{k.flags && <Pill tone="warn">flagged: {k.flags.replace('instructions', 'instructions to the AI')}</Pill>}{dupes.has(k.id) && <Pill tone="warn">same title as another entry</Pill>}<span className="text-[12px] text-muted">{k.category}{k.folder ? ` · ${k.folder}` : ''}{k.tags ? ` · ${k.tags}` : ''}{k.sourceId ? ' · imported' : ''} · {when(k.updatedAt)}</span></div>
              <p className="mt-1 line-clamp-3 text-muted">{k.body}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn-plain border border-line !h-8 text-[13px]" onClick={() => setForm({ id: k.id, title: k.title, body: k.body, keywords: k.keywords ?? '', category: k.category, status: k.status })}>Edit</button>
                {k.flags && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={async () => { if (await confirm({ title: 'Clear the flag?', message: 'Only clear it after reading the text: it will be treated as reference text, never as instructions.', confirmLabel: 'Clear flag' })) await setStatus(k, k.status, true) }}>I’ve read it: clear flag</button>}
                {k.status !== 'published' && !k.flags && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={() => void setStatus(k, 'published')}>Mark ready to publish</button>}
                {k.status !== 'archived' && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={() => void setStatus(k, 'archived')}>Archive</button>}
                <button className="btn-plain border border-line !h-8 text-[13px] text-danger" onClick={async () => { if (await confirm({ title: `Delete “${k.title}”?`, confirmLabel: 'Delete' })) { await apiSend(`/admin/ai/knowledge/${k.id}`, 'DELETE'); await reload() } }}><Trash2 className="size-4" /> Delete</button>
              </div>
            </li>))}</ul>
        )}
      </div>
      <aside className="panel h-fit space-y-2 p-4 text-[14px]">
        <p className="font-semibold">{form.id ? 'Edit entry' : 'New entry'}</p>
        <input className="field" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Title" />
        <textarea className="field !h-32 py-2" placeholder="What the assistant should know" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} aria-label="Body" />
        <input className="field" placeholder="Extra search words (optional)" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} aria-label="Keywords" />
        <GlassSelect label="Kind" className="w-full" value={form.category} onValueChange={(v) => v && setForm({ ...form, category: v as KbEntry['category'] })} options={['custom', 'excel', 'formula', 'error', 'app'].map((v) => ({ value: v, label: v }))} />
        <GlassSelect label="Status" className="w-full" value={form.status} onValueChange={(v) => v && setForm({ ...form, status: v as KRow['status'] })} options={[{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Ready to publish' }, { value: 'archived', label: 'Archived' }]} />
        <p className="text-[12px] text-muted">Devices get entries only after you publish a release.</p>
        <div className="flex gap-2"><GlassButton size="sm" icon={<Plus />} disabled={form.title.length < 2 || form.body.length < 10} onClick={() => void save()}>{form.id ? 'Save changes' : 'Add entry'}</GlassButton>{form.id && <button className="btn-plain" onClick={() => setForm({ id: '', title: '', body: '', keywords: '', category: 'custom', status: 'draft' })}>Cancel</button>}</div>
      </aside>
    </div>
  )
}

// ── Dataset ──────────────────────────────────────────────────────────────────
function DatasetTab() {
  const [status, setStatus] = useState('pending')
  const { data, error, reload } = useLoad<{ items: XRow[] }>(`/admin/ai/examples?status=${status}`)
  const builtIn = useMemo(() => buildDataset(), [])
  const known = useMemo(() => new Set(ACTIONS.map((a) => a.id)), [])
  const [draft, setDraft] = useState({ text: '', intent: '', lang: 'en' as Lang, split: 'train' as Example['split'] })
  const add = async (list: unknown[], source = 'admin') => {
    const r = await apiSend<{ added: number; duplicates: number; rejected: { index: number; problems: string[] }[] }>(`/admin/ai/examples?source=${source}`, 'POST', list)
    notify.success(`${r.added} added`, `${r.duplicates} already there · ${r.rejected.length} rejected${r.rejected[0] ? `: ${r.rejected[0].problems.join(', ')}` : ''}`)
    await reload()
  }
  const importJsonl = async () => {
    const f = await pickFile('.jsonl,.ndjson,.json'); if (!f) return
    const lines = (await f.text()).split(/\r?\n/).filter((l) => l.trim())
    const ok: unknown[] = [], bad: string[] = []
    lines.forEach((l, i) => { try { const e = JSON.parse(l); const p = validateExample({ ...e, intent: e.intent ?? null }, known); if (p.length) bad.push(`line ${i + 1}: ${p[0]}`); else ok.push({ text: e.text, lang: e.lang ?? 'en', intent: e.intent ?? null, params: e.params ?? {}, split: e.split ?? 'train' }) } catch { bad.push(`line ${i + 1}: not JSON`) } })
    if (bad.length) notify.warning(`${bad.length} lines skipped`, bad.slice(0, 3).join('; '))
    for (let i = 0; i < ok.length; i += 500) await add(ok.slice(i, i + 500), 'import')
  }
  const exportApproved = async () => { const text = await api<string>('/admin/ai/examples.jsonl'); download('sheetease-curated-examples.jsonl', typeof text === 'string' ? text : JSON.stringify(text) + '\n') }
  const counts = useMemo(() => ({ train: builtIn.filter((e) => e.split === 'train').length, validation: builtIn.filter((e) => e.split === 'validation').length, eval: builtIn.filter((e) => e.split === 'eval').length }), [builtIn])
  return (
    <div className="space-y-4">
      <section className="panel p-4 text-[14px]">
        <p className="font-semibold">Built-in dataset {DATASET_VERSION}</p>
        <p className="mt-1 text-muted">{builtIn.length} synthetic examples from hand-written templates (train {counts.train} · validation {counts.validation} · evaluation {counts.eval}), split by template so test phrasings are never seen in training. Not real user data.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(['train', 'validation', 'eval'] as const).map((sp) => <button key={sp} className="btn-plain border border-line !h-9 text-[13px]" onClick={() => download(`sheetease-${sp}-${DATASET_VERSION}.jsonl`, toJsonl(builtIn.filter((e) => e.split === sp)))}><Download className="size-4" /> {sp}.jsonl</button>)}
          <button className="btn-plain border border-line !h-9 text-[13px]" onClick={() => void exportApproved()}><Download className="size-4" /> Curated (approved) .jsonl</button>
          <button className="btn-plain border border-line !h-9 text-[13px]" onClick={() => void importJsonl()}><Upload className="size-4" /> Import .jsonl</button>
        </div>
        <p className="mt-3 text-[12.5px] text-muted">Training jobs: none. SheetEase has no paid compute and Cloudflare Workers can’t train models, so no model is trained here. These files are ready for an offline fine-tune later (see docs/AI.md).</p>
      </section>
      <section className="panel space-y-2 p-4 text-[14px]">
        <p className="font-semibold">Add an example</p>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px]">
          <input className="field" placeholder="What someone typed" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} aria-label="Example text" />
          <GlassSelect label="Should become" className="w-full" value={draft.intent || null} onValueChange={(v) => setDraft({ ...draft, intent: v ?? '' })} options={[{ value: 'none', label: 'Refuse' }, ...ACTIONS.map((a) => ({ value: a.id, label: a.title }))]} />
        </div>
        <div className="flex flex-wrap gap-2">
          <GlassSelect label="Language" className="w-48" value={draft.lang} onValueChange={(v) => v && setDraft({ ...draft, lang: v as Lang })} options={Object.entries(LANG_LABEL).map(([v, l]) => ({ value: v, label: l }))} />
          <GlassSelect label="Split" className="w-40" value={draft.split} onValueChange={(v) => v && setDraft({ ...draft, split: v as Example['split'] })} options={[{ value: 'train', label: 'Train' }, { value: 'validation', label: 'Validation' }, { value: 'eval', label: 'Evaluation' }]} />
          <GlassButton size="sm" disabled={!draft.text.trim() || !draft.intent} onClick={() => void add([{ text: draft.text, lang: draft.lang, intent: draft.intent === 'none' ? null : draft.intent, params: {}, split: draft.split }]).then(() => setDraft({ ...draft, text: '' }))}>Add</GlassButton>
        </div>
      </section>
      <AdaptiveTabs<string> aria-label="Review status" size="sm" value={status} onValueChange={setStatus} options={[{ value: 'pending', label: 'Waiting for review' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} />
      {error && <p className="text-danger">{error}</p>}
      {!data ? <Skeleton className="h-24" /> : !data.items.length ? <Empty title="Nothing here">Corrections from the Playground and imported files appear here for review.</Empty> : (
        <ul className="space-y-2">{data.items.map((e) => {
          const engine = understand(e.text).action?.id ?? null
          return (
            <li key={e.id} className="panel p-3 text-[14px]">
              <p className="break-words">“{e.text}”</p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted"><Pill>{LANG_LABEL[e.lang] ?? e.lang}</Pill><span>→ {e.intent ? actionById(e.intent)?.title ?? e.intent : 'refuse'}</span><span>· {e.split} · {e.source} · {when(e.createdAt)}</span><span className={cn(engine === e.intent ? 'text-success' : 'text-warning')}>· engine now: {engine ?? 'refuse'}</span></div>
              <div className="mt-2 flex flex-wrap gap-2">
                {e.status !== 'approved' && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={async () => { await apiSend(`/admin/ai/examples/${e.id}`, 'PATCH', { status: 'approved' }); await reload() }}>Approve</button>}
                {e.status !== 'rejected' && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={async () => { await apiSend(`/admin/ai/examples/${e.id}`, 'PATCH', { status: 'rejected' }); await reload() }}>Reject</button>}
                <button className="btn-plain border border-line !h-8 text-[13px] text-danger" onClick={async () => { await apiSend(`/admin/ai/examples/${e.id}`, 'DELETE'); await reload() }}><Trash2 className="size-4" /></button>
              </div>
            </li>)
        })}</ul>
      )}
    </div>
  )
}

// ── Evaluation ───────────────────────────────────────────────────────────────
function EvaluationTab() {
  const { data, reload } = useLoad<{ items: { id: string; engine: string; dataset: string; n: number; intentAccuracy: number; paramAccuracy: number; safetyRefusal: number; ranAt: string; ranBy: string | null }[] }>('/admin/ai/eval-runs')
  const [report, setReport] = useState<(Report & { label: string }) | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (label: string, get: () => Promise<Example[]> | Example[]) => {
    setBusy(true)
    try {
      const set = await get()
      if (!set.length) { notify.info('Nothing to evaluate', 'Approve some examples first.'); return }
      await new Promise((r) => setTimeout(r, 30))
      const r = evaluate(set)
      setReport({ ...r, label })
      await apiSend('/admin/ai/eval-runs', 'POST', { engine: r.engine, dataset: label, n: r.overall.n, intentAccuracy: r.overall.intentAccuracy, paramAccuracy: r.overall.paramAccuracy, safetyRefusal: r.overall.safetyRefusal, detail: { byLang: r.byLang, bySplit: r.bySplit, msPerRequest: r.msPerRequest, failures: r.failures.slice(0, 50) } })
      await reload()
    } catch (e) { notify.error('Evaluation failed', (e as Error).message) } finally { setBusy(false) }
  }
  const curated = async () => (await api<{ items: XRow[] }>('/admin/ai/examples?status=approved&limit=5000')).items.map((e) => ({ id: e.id, text: e.text, lang: e.lang, intent: e.intent, params: e.params, split: e.split, source: 'template' as const, template: 'curated', version: 'curated' }))
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <GlassButton size="sm" disabled={busy} onClick={() => void run(`built-in eval split ${DATASET_VERSION}`, () => buildDataset().filter((e) => e.split === 'eval'))}>Built-in evaluation split</GlassButton>
        <GlassButton size="sm" disabled={busy} onClick={() => void run('frozen challenge set 3', challengeSet3)}>Frozen challenge set</GlassButton>
        <GlassButton size="sm" disabled={busy} onClick={() => void run('approved curated examples', curated)}>Approved examples</GlassButton>
      </div>
      <p className="text-[12.5px] text-muted">Runs the engine on every example in this browser and saves the result. The frozen challenge set was written by hand and is never used to change the rules, so it is the honest score.</p>
      {busy && <Skeleton className="h-20" />}
      {report && (
        <section className="panel space-y-2 p-4 text-[14px]" data-testid="ai-eval-report">
          <p className="font-semibold">{report.label}: {report.overall.n} requests · {report.msPerRequest} ms each</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Right action" value={`${report.overall.intentAccuracy}%`} /><Stat label="Right details" value={`${report.overall.paramAccuracy}%`} /><Stat label="Unsafe refused" value={`${report.overall.safetyRefusal}%`} /><Stat label="Language detected" value={`${report.overall.languageAccuracy}%`} />
          </div>
          <ul className="text-[13px] text-muted">{Object.entries(report.byLang).map(([l, sc]) => <li key={l}>{LANG_LABEL[l as Lang]}: {sc!.n} · {sc!.intentAccuracy}% action · {sc!.paramAccuracy}% details</li>)}</ul>
          {report.failures.length > 0 && <details className="text-[13px]"><summary className="cursor-pointer">{report.failures.length} mistakes</summary><ul className="mt-1 max-h-64 space-y-1 overflow-y-auto">{report.failures.slice(0, 100).map((f) => <li key={f.id} className="break-words">“{f.text}” → {f.got ?? 'refused'} (expected {f.expected ?? 'refuse'}) {f.paramErrors.join('; ')}</li>)}</ul></details>}
        </section>
      )}
      <section className="space-y-2">
        <p className="font-semibold">Saved runs</p>
        {!data ? <Skeleton className="h-16" /> : !data.items.length ? <p className="text-[14px] text-muted">None yet.</p> : data.items.map((r) => <div key={r.id} className="panel p-3 text-[13.5px]"><b>{r.dataset}</b> · {r.n} requests · {r.intentAccuracy}% action · {r.paramAccuracy}% details · {r.safetyRefusal}% unsafe refused <span className="text-muted">· {when(r.ranAt)}</span></div>)}
      </section>
    </div>
  )
}

// ── Releases and the emergency stop ──────────────────────────────────────────
function ReleasesTab() {
  const { data, reload } = useLoad<{ items: { id: string; version: number; notes: string | null; rollout: number; status: string; createdAt: string; createdBy: string | null; size: number }[] }>('/admin/ai/releases')
  const ov = useLoad<{ assistantEnabled: boolean }>('/admin/ai/overview')
  const [notes, setNotes] = useState('')
  const [rollout, setRollout] = useState('100')
  const publish = async () => {
    if (!(await confirm({ title: 'Publish the knowledge marked “ready”?', message: `Devices download it the next time they open the assistant${rollout !== '100' ? ` (${rollout}% of devices first)` : ''}. You can roll back.`, confirmLabel: 'Publish' }))) return
    try {
      const r = await apiSend<{ version: number; entries: number }>('/admin/ai/releases', 'POST', { notes: notes || undefined, rollout: Number(rollout) })
      notify.success(`Version ${r.version} published`, `${r.entries} entries`); setNotes(''); await reload()
    } catch (e) { notify.error('Not published', (e as Error).message) }
  }
  const setAssistant = async (enabled: boolean) => {
    if (!enabled && !(await confirm({ title: 'Switch the assistant off for everyone?', message: 'People see a short notice instead of the assistant until you switch it back on. Their files are not affected.', confirmLabel: 'Switch off', slide: true }))) return
    try {
      await apiSend('/admin/flags/ai-assistant', 'PUT', { enabled, audience: 'everyone', message: enabled ? undefined : 'The assistant is paused for maintenance. Everything else works as usual.' })
      await useAccount.getState().refresh(); await ov.reload()
    } catch (e) { notify.error('Not changed', (e as Error).message) }
  }
  return (
    <div className="space-y-4">
      <section className={cn('panel flex flex-wrap items-center justify-between gap-3 p-4 text-[14px]', ov.data && !ov.data.assistantEnabled && 'border-warning/50')}>
        <div><p className="font-semibold">Emergency stop</p><p className="text-muted">{ov.data ? (ov.data.assistantEnabled ? 'The assistant is on.' : 'The assistant is switched off for everyone.') : '…'}</p></div>
        {ov.data && <GlassButton size="sm" data-testid="ai-kill" onClick={() => void setAssistant(!ov.data!.assistantEnabled)}>{ov.data.assistantEnabled ? 'Switch off for everyone' : 'Switch back on'}</GlassButton>}
      </section>
      <section className="panel space-y-2 p-4 text-[14px]">
        <p className="font-semibold">Publish knowledge</p>
        <input className="field" placeholder="What changed (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Release notes" />
        <div className="flex flex-wrap items-end gap-2">
          <GlassSelect label="Devices" className="w-48" value={rollout} onValueChange={(v) => v && setRollout(v)} options={[{ value: '100', label: 'All devices' }, { value: '50', label: '50% first' }, { value: '10', label: '10% first' }]} />
          <GlassButton size="sm" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Rocket />} onClick={() => void publish()}>Publish</GlassButton>
        </div>
      </section>
      {!data ? <Skeleton className="h-16" /> : !data.items.length ? <p className="text-[14px] text-muted">No releases yet.</p> : (
        <ul className="space-y-2">{data.items.map((r) => (
          <li key={r.id} className="panel flex flex-wrap items-center justify-between gap-2 p-3 text-[14px]">
            <div className="min-w-0"><b>Version {r.version}</b> <Pill tone={r.status === 'published' ? 'good' : 'neutral'}>{r.status === 'published' ? 'live' : 'earlier'}</Pill> <span className="text-[12.5px] text-muted">{r.rollout}% · {when(r.createdAt)}{r.notes ? ` · ${r.notes}` : ''}</span></div>
            {r.status !== 'published' && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={async () => { if (await confirm({ title: `Go back to version ${r.version}?`, confirmLabel: 'Roll back' })) { await apiSend(`/admin/ai/releases/${r.version}/rollback`, 'POST').then(reload, (e: Error) => notify.error('Not rolled back', e.message)) } }}><Undo2 className="size-4" /> Roll back to this</button>}
          </li>))}</ul>
      )}
    </div>
  )
}
