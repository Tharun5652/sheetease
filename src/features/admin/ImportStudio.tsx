// AI Training Studio → Import: bring knowledge in from files, public GitHub repositories, web
// pages and typed notes or demonstrations. Every source is read in this browser (web pages
// through a guarded server fetch), split into pieces, checked for secrets, personal data and
// instructions aimed at the assistant, and shown for review. Only the pieces the admin keeps are
// stored, as drafts tied to their source. Nothing goes live until it is marked ready and a
// knowledge version is published. Progress shown here is the real count of files read.
import { AlertTriangle, FileUp, GitBranch, Globe, PenLine, RefreshCw, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { GlassSelect } from '@/components/shared/Select'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { Empty, Pill, Skeleton } from '@/components/shared/ui'
import { api, apiSend } from '@/services/api'
import { toPieces, type Piece, type Section } from '@/ai/ingest/chunk'
import { ACCEPT, extractFile, MAX_FILE_MB } from '@/ai/ingest/extract'
import { fetchRepoFiles, loadRepo, MAX_FILES, parseRepoUrl, type RepoInfo } from '@/ai/ingest/github'
import { redactPersonal, scanText } from '@/ai/ingest/scan'
import { cn, timeAgo } from '@/utils/id'

type Mode = 'files' | 'github' | 'website' | 'manual'
type Kind = 'file' | 'github' | 'website' | 'manual' | 'correction' | 'workbook' | 'image' | 'audio' | 'video'
interface Draft { key: string; kind: Kind; title: string; origin: string; detail: string; licence: string; bytes: number; pieces: Piece[]; notes: string[]; replace?: boolean }
interface SourceRow { id: string; kind: Kind; title: string; origin: string; detail: string | null; licence: string | null; bytes: number; chunks: number; flagged: number; status: 'review' | 'approved' | 'removed'; knowledgeVersion: number | null; importedAt: string; importedBy: string | null }
interface QueueItem { file: File; state: 'waiting' | 'reading' | 'ready' | 'failed' | 'cancelled'; progress: number; status: string; error?: string }

const LICENCES = ['Our own work', 'MIT', 'Apache-2.0', 'BSD-3-Clause', 'CC BY 4.0', 'CC BY-SA 4.0', 'CC0 / public domain', 'Used with permission', 'Unknown']
const KIND_LABEL: Record<Kind, string> = { file: 'File', workbook: 'Excel', image: 'Image (OCR)', audio: 'Audio', video: 'Video', github: 'GitHub', website: 'Web page', manual: 'Typed', correction: 'Correction' }
const flagLabel = (f: string) => ({ secret: 'secret', 'personal-data': 'personal data', instructions: 'instructions to the AI' })[f] ?? f

export function ImportStudio() {
  const [mode, setMode] = useState<Mode>('files')
  const [prefill, setPrefill] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [list, setList] = useState<SourceRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => { try { setError(null); setList((await api<{ items: SourceRow[] }>('/admin/ai/sources')).items) } catch (e) { setError((e as Error).message) } }, [])
  useEffect(() => void reload(), [reload])
  const addDraft = (d: Draft) => setDrafts((all) => [...all.filter((x) => x.key !== d.key), d])
  return (
    <div className="space-y-4" data-testid="ai-import">
      <section className="panel p-4 text-[13.5px] text-muted">
        <p className="mb-1 font-semibold text-fg">Import knowledge</p>
        Files are read on this device. Public GitHub repositories are read without a token, pinned to one commit, and no code is ever run. Web pages are fetched once by the server, with private addresses blocked and robots.txt respected. Everything is checked and shown to you before it is stored, and stays a draft until you publish a version.
      </section>
      <AdaptiveTabs<Mode> aria-label="Import from" size="sm" value={mode} onValueChange={setMode} options={[
        { value: 'files', label: 'Files', icon: <FileUp /> }, { value: 'github', label: 'GitHub', icon: <GitBranch /> },
        { value: 'website', label: 'Web page', icon: <Globe /> }, { value: 'manual', label: 'Type or teach', icon: <PenLine /> },
      ]} />
      {mode === 'files' && <FilesImport onDraft={addDraft} />}
      {mode === 'github' && <GithubImport key={prefill} initial={prefill} onDraft={addDraft} />}
      {mode === 'website' && <WebsiteImport key={prefill} initial={prefill} onDraft={addDraft} />}
      {mode === 'manual' && <ManualImport onDraft={addDraft} />}
      {drafts.map((d) => <Review key={d.key} draft={d} onChange={addDraft} onDone={() => { setDrafts((all) => all.filter((x) => x.key !== d.key)); void reload() }} />)}
      <Sources list={list} error={error} reload={reload} onRefresh={(s) => { setPrefill(s.origin); setMode(s.kind === 'github' ? 'github' : 'website'); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
    </div>
  )
}

// ── Files (bulk) ─────────────────────────────────────────────────────────────
function FilesImport({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [licence, setLicence] = useState('Our own work')
  const abort = useRef<AbortController | null>(null)
  const running = queue.some((q) => q.state === 'reading')
  const set = (i: number, patch: Partial<QueueItem>) => setQueue((q) => q.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const run = async (items: QueueItem[], offset: number) => {
    const ctl = new AbortController(); abort.current = ctl
    for (let k = 0; k < items.length; k++) {
      const i = offset + k
      if (ctl.signal.aborted) { set(i, { state: 'cancelled', status: 'Cancelled' }); continue }
      set(i, { state: 'reading', progress: 0.02, status: 'Reading', error: undefined })
      try {
        const f = items[k].file
        const x = await extractFile(f, (p, s) => set(i, { progress: p, status: s }), ctl.signal)
        const pieces = toPieces(f.name.replace(/\.[^.]+$/, ''), x.sections)
        if (!pieces.length) throw new Error('No readable text was found.')
        onDraft({ key: `file:${f.name}:${f.size}:${f.lastModified}`, kind: x.kind, title: f.name, origin: f.name, detail: x.detail, licence, bytes: f.size, pieces, notes: x.notes })
        set(i, { state: 'ready', progress: 1, status: `${pieces.length} pieces ready for review below` })
      } catch (e) {
        if ((e as Error).name === 'AbortError') set(i, { state: 'cancelled', status: 'Cancelled' })
        else set(i, { state: 'failed', status: 'Failed', error: (e as Error).message })
      }
    }
  }
  const pick = () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: ACCEPT, multiple: true })
    input.onchange = () => {
      const files = [...(input.files ?? [])].slice(0, 50)
      if (!files.length) return
      const items = files.map((file): QueueItem => ({ file, state: 'waiting', progress: 0, status: 'Waiting' }))
      setQueue((q) => { void run(items, q.length); return [...q, ...items] })
    }
    input.click()
  }
  return (
    <section className="panel space-y-3 p-4 text-[14px]">
      <div className="flex flex-wrap items-end gap-2">
        <GlassButton size="sm" icon={<FileUp />} disabled={running} onClick={pick}>Choose files</GlassButton>
        <GlassSelect label="Licence or permission" className="w-full sm:w-56" value={licence} onValueChange={(v) => v && setLicence(v)} options={LICENCES.map((l) => ({ value: l, label: l }))} />
        {running && <button className="btn-plain border border-line !h-9 text-[13px]" onClick={() => abort.current?.abort()}><X className="size-4" /> Cancel</button>}
      </div>
      <p className="text-[12.5px] text-muted">Up to 50 files at a time, {MAX_FILE_MB} MB each: text, Markdown, CSV, JSON and JSONL, PDF, Word, PowerPoint, Excel (formulas and names are read; macros are never read or run), images (read with OCR on this device) and audio or video (transcribed on this device with Whisper after you allow the model download; nothing is uploaded).</p>
      {queue.length > 0 && (
        <ul className="space-y-1.5" aria-label="Files being read">{queue.map((q, i) => (
          <li key={i} className="rounded-xl border border-line p-2.5 text-[13px]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">{q.file.name}</span>
              <Pill tone={q.state === 'ready' ? 'good' : q.state === 'failed' ? 'bad' : 'neutral'}>{q.state}</Pill>
              {(q.state === 'failed' || q.state === 'cancelled') && !running && <button className="btn-plain !h-7 text-[12.5px]" onClick={() => void run([q], i)}><RefreshCw className="size-3.5" /> Retry</button>}
            </div>
            {q.state === 'reading' && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg/10" role="progressbar" aria-valuenow={Math.round(q.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Reading ${q.file.name}`}><div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(q.progress * 100)}%` }} /></div>}
            <p className={cn('mt-1 text-[12.5px]', q.state === 'failed' ? 'text-danger' : 'text-muted')}>{q.error ?? q.status}</p>
          </li>))}</ul>
      )}
    </section>
  )
}

// ── GitHub ───────────────────────────────────────────────────────────────────
function GithubImport({ onDraft, initial }: { onDraft: (d: Draft) => void; initial: string }) {
  const [url, setUrl] = useState(initial)
  const [info, setInfo] = useState<RepoInfo | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const load = async () => {
    const ref = parseRepoUrl(url)
    if (!ref) { notify.error('Not a GitHub address', 'Paste a link like https://github.com/owner/repository'); return }
    setBusy('Reading the file list'); setInfo(null)
    try {
      const r = await loadRepo(ref)
      setInfo(r)
      setChosen(new Set(r.files.filter((f) => !f.blocked && f.kind === 'doc').slice(0, MAX_FILES).map((f) => f.path)))
    } catch (e) { notify.error('Could not read the repository', (e as Error).message) } finally { setBusy(null) }
  }
  const fetchChosen = async () => {
    if (!info) return
    const ctl = new AbortController(); abort.current = ctl
    try {
      const r = await fetchRepoFiles(info, [...chosen], (d, t) => setBusy(`Read ${d} of ${t} files`), ctl.signal)
      const pieces = toPieces(`${info.owner}/${info.repo}`, r.sections)
      if (r.failed.length) notify.warning(`${r.failed.length} files could not be read`, r.failed.slice(0, 3).join(', '))
      if (!pieces.length) { notify.info('Nothing to import', 'The chosen files had no readable text.'); return }
      onDraft({ key: `gh:${info.owner}/${info.repo}`, kind: 'github', title: `${info.owner}/${info.repo}${info.path ? `/${info.path}` : ''}`, origin: `https://github.com/${info.owner}/${info.repo}`, detail: `${info.branch}@${info.commit.slice(0, 12)} · ${chosen.size} files`, licence: info.licence ?? 'Unknown', bytes: r.bytes, pieces, notes: info.licence ? [] : ['This repository declares no licence. Only import it if you have permission.'], replace: true })
    } catch (e) { if ((e as Error).name !== 'AbortError') notify.error('Import stopped', (e as Error).message) } finally { setBusy(null) }
  }
  const toggle = (p: string) => setChosen((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else if (n.size < MAX_FILES) n.add(p); return n })
  return (
    <section className="panel space-y-3 p-4 text-[14px]">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void load() }}>
        <input className="field min-w-0 flex-1" placeholder="https://github.com/owner/repository" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="GitHub repository address" inputMode="url" />
        <GlassButton size="sm" type="submit" disabled={!!busy || !url.trim()}>List files</GlassButton>
      </form>
      <p className="text-[12.5px] text-muted">Public repositories only. A link to a branch or folder (…/tree/branch/folder) narrows it. From code, only comments, doc comments and exported names are kept. Files that may hold secrets (.env, keys, certificates, credentials) are never fetched.</p>
      {busy && <p className="flex items-center gap-2 text-[13px] text-muted" role="status">{busy}{busy.startsWith('Read ') && <button className="btn-plain !h-7 text-[12.5px]" onClick={() => abort.current?.abort()}>Cancel</button>}</p>}
      {info && (
        <div className="space-y-2">
          <p className="text-[13px]"><b>{info.owner}/{info.repo}</b> · branch {info.branch} · commit <code>{info.commit.slice(0, 12)}</code> · licence {info.licence ?? <span className="text-warning">none declared</span>}{info.truncated ? ' · GitHub shortened the list (very large repository)' : ''}</p>
          <div className="flex flex-wrap gap-2 text-[12.5px]">
            <button className="btn-plain border border-line !h-8" onClick={() => setChosen(new Set(info.files.filter((f) => !f.blocked && f.kind === 'doc').slice(0, MAX_FILES).map((f) => f.path)))}>Docs only</button>
            <button className="btn-plain border border-line !h-8" onClick={() => setChosen(new Set(info.files.filter((f) => !f.blocked).slice(0, MAX_FILES).map((f) => f.path)))}>Everything allowed</button>
            <button className="btn-plain border border-line !h-8" onClick={() => setChosen(new Set())}>None</button>
            <span className="self-center text-muted">{chosen.size} of {info.files.filter((f) => !f.blocked).length} chosen (at most {MAX_FILES})</span>
          </div>
          <ul className="max-h-72 overflow-y-auto rounded-xl border border-line p-1 text-[13px]">{info.files.map((f) => (
            <li key={f.path}><label className={cn('flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5', f.blocked ? 'opacity-60' : 'cursor-pointer hover:bg-fg/5')}>
              <input type="checkbox" className="size-4 shrink-0 accent-[#790B13]" disabled={!!f.blocked} checked={chosen.has(f.path)} onChange={() => toggle(f.path)} />
              <span className="min-w-0 flex-1 truncate">{f.path}</span>
              <span className="shrink-0 text-[12px] text-muted">{f.blocked ?? `${f.kind} · ${Math.ceil(f.size / 1024)} KB`}</span>
            </label></li>))}</ul>
          <GlassButton size="sm" disabled={!!busy || !chosen.size} onClick={() => void fetchChosen()}>Read {chosen.size} files</GlassButton>
        </div>
      )}
    </section>
  )
}

// ── Web page ─────────────────────────────────────────────────────────────────
function WebsiteImport({ onDraft, initial }: { onDraft: (d: Draft) => void; initial: string }) {
  const [url, setUrl] = useState(initial)
  const [licence, setLicence] = useState('Unknown')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const r = await apiSend<{ url: string; title: string; bytes: number; type: string; sections: Section[] }>('/admin/ai/fetch-url', 'POST', { url })
      const pieces = toPieces(r.title, r.sections)
      if (!pieces.length) { notify.info('No readable text on that page'); return }
      onDraft({ key: `web:${r.url}`, kind: 'website', title: r.title, origin: r.url, detail: r.type, licence, bytes: r.bytes, pieces, notes: licence === 'Unknown' ? ['Check the site’s terms before importing its text.'] : [], replace: true })
    } catch (e) { notify.error('Could not read the page', (e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="panel space-y-3 p-4 text-[14px]">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void go() }}>
        <input className="field min-w-0 flex-1" placeholder="https://example.com/help/page" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Web page address" inputMode="url" />
        <GlassSelect label="Licence or permission" className="w-full sm:w-56" value={licence} onValueChange={(v) => v && setLicence(v)} options={LICENCES.map((l) => ({ value: l, label: l }))} />
        <GlassButton size="sm" type="submit" disabled={busy || !url.trim()}>{busy ? 'Reading…' : 'Read page'}</GlassButton>
      </form>
      <p className="text-[12.5px] text-muted">One public https page at a time, up to 2 MB. Addresses on private networks, IP addresses and redirects to them are refused. Pages behind a sign-in or paywall can’t be read, and pages whose robots.txt asks tools to stay away are skipped. Menus, scripts and forms are dropped; headings, text, lists and tables are kept.</p>
    </section>
  )
}

// ── Typed notes and teach-by-demonstration ───────────────────────────────────
function ManualImport({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [kind, setKind] = useState<'notes' | 'steps'>('notes')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [steps, setSteps] = useState<string[]>(['', ''])
  const make = () => {
    const text = kind === 'notes' ? body : `How to ${title.replace(/^how to\s+/i, '')} in SheetEase:\n${steps.filter((s) => s.trim()).map((s, i) => `${i + 1}. ${s.trim()}`).join('\n')}`
    const pieces = toPieces(title, [{ heading: '', text }])
    if (!pieces.length) return
    onDraft({ key: `manual:${Date.now()}`, kind: 'manual', title, origin: kind === 'steps' ? 'Demonstration typed by an admin' : 'Typed by an admin', detail: kind, licence: 'Our own work', bytes: text.length, pieces: pieces.map((p) => ({ ...p, title: p.title.replace(`${title}: `, '') })), notes: [] })
    setTitle(''); setBody(''); setSteps(['', ''])
  }
  const ok = title.trim().length >= 2 && (kind === 'notes' ? body.trim().length >= 10 : steps.filter((s) => s.trim()).length >= 2)
  return (
    <section className="panel space-y-3 p-4 text-[14px]">
      <AdaptiveTabs<'notes' | 'steps'> aria-label="What to add" size="sm" value={kind} onValueChange={setKind} options={[{ value: 'notes', label: 'Notes' }, { value: 'steps', label: 'Teach steps' }]} />
      <input className="field" placeholder={kind === 'steps' ? 'What it does, e.g. “add GST to every price”' : 'Title'} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
      {kind === 'notes' ? <textarea className="field !h-32 py-2" placeholder="What the assistant should know" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Text" /> : (
        <ol className="space-y-2">{steps.map((s, i) => (
          <li key={i} className="flex items-center gap-2"><span className="w-5 shrink-0 text-right text-muted">{i + 1}.</span><input className="field min-w-0 flex-1" placeholder={i === 0 ? 'Open the sheet and tap the Price column' : 'Next step'} value={s} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Step ${i + 1}`} />{steps.length > 2 && <button className="btn-plain !h-9 shrink-0" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps(steps.filter((_, j) => j !== i))}><X className="size-4" /></button>}</li>))}
          {steps.length < 15 && <li><button className="btn-plain border border-line !h-8 text-[13px]" onClick={() => setSteps([...steps, ''])}>Add a step</button></li>}
        </ol>
      )}
      <p className="text-[12.5px] text-muted">{kind === 'steps' ? 'Steps teach the assistant how a task is done in SheetEase, so it can explain it. It still only acts through its checked actions.' : 'Knowledge about screens, actions and formulas is already generated from the app itself; add what it can’t know, like your own rules.'}</p>
      <GlassButton size="sm" disabled={!ok} onClick={make}>Review</GlassButton>
    </section>
  )
}

// ── Review before storing ────────────────────────────────────────────────────
function Review({ draft, onChange, onDone }: { draft: Draft; onChange: (d: Draft) => void; onDone: () => void }) {
  const [folder, setFolder] = useState('')
  const [tags, setTags] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const kept = draft.pieces.filter((p) => p.include)
  const personal = draft.pieces.filter((p) => p.flags.includes('personal-data')).length
  const secrets = draft.pieces.filter((p) => p.flags.includes('secret')).length
  const instr = draft.pieces.filter((p) => p.flags.includes('instructions')).length
  const setPiece = (i: number, patch: Partial<Piece>) => onChange({ ...draft, pieces: draft.pieces.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const redact = () => onChange({ ...draft, pieces: draft.pieces.map((p) => { if (!p.flags.includes('personal-data')) return p; const body = redactPersonal(p.body), title = redactPersonal(p.title); const r = scanText(`${title}\n${body}`); return { ...p, title, body, flags: r.flags, reasons: r.reasons, include: !r.flags.includes('secret') && !r.flags.includes('personal-data') } }) })
  const store = async () => {
    setBusy(true)
    try {
      const r = await apiSend<{ stored: number; flagged: number; refused: { title: string }[] }>('/admin/ai/sources', 'POST', { kind: draft.kind, title: draft.title.slice(0, 160), origin: draft.origin.slice(0, 500), detail: draft.detail.slice(0, 200), licence: draft.licence, bytes: draft.bytes, replace: !!draft.replace, pieces: kept.slice(0, 300).map((p) => ({ title: p.title, body: p.body, category: draft.kind === 'manual' && draft.detail === 'steps' ? 'app' : 'custom', folder: folder || undefined, tags: tags || undefined })) })
      notify.success(`${r.stored} pieces stored as drafts`, `${r.flagged ? `${r.flagged} flagged for a closer look. ` : ''}${r.refused.length ? `${r.refused.length} refused by the server check. ` : ''}Review them in Knowledge, then publish a version.`)
      onDone()
    } catch (e) { notify.error('Not stored', (e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="panel space-y-3 border-primary/30 p-4 text-[14px]" data-testid="ai-import-review">
      <div className="flex flex-wrap items-center gap-2">
        <b className="min-w-0 break-words">{draft.title}</b><Pill>{KIND_LABEL[draft.kind]}</Pill><span className="text-[12.5px] text-muted">{draft.detail} · {draft.licence} · {draft.pieces.length} pieces</span>
        <button className="btn-plain ml-auto !h-8 text-[13px]" onClick={onDone} aria-label="Discard this import"><X className="size-4" /> Discard</button>
      </div>
      {draft.notes.map((n) => <p key={n} className="text-[13px] text-warning">{n}</p>)}
      {draft.licence === 'Unknown' && <p className="text-[13px] text-warning">The licence is unknown. Only store it if you are allowed to use this text.</p>}
      {(secrets > 0 || personal > 0 || instr > 0) && (
        <div className="rounded-xl border border-warning/40 bg-warning/5 p-3 text-[13px]">
          <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-4" /> Checks found something</p>
          {secrets > 0 && <p>{secrets} pieces look like they contain a secret (key, token or password). They are left out and can’t be stored.</p>}
          {personal > 0 && <p>{personal} pieces contain personal data and are left out. <button className="underline" onClick={redact}>Replace it with placeholders</button></p>}
          {instr > 0 && <p>{instr} pieces contain text that tries to instruct the assistant. They are kept as plain reference text and can’t be published until you clear the flag in Knowledge.</p>}
        </div>
      )}
      <ul className="max-h-[420px] space-y-1.5 overflow-y-auto">{draft.pieces.map((p, i) => (
        <li key={i} className="rounded-xl border border-line p-2.5 text-[13px]">
          <div className="flex min-w-0 items-center gap-2">
            <input type="checkbox" className="size-4 shrink-0 accent-[#790B13]" checked={p.include} disabled={p.flags.includes('secret') || p.flags.includes('personal-data')} onChange={(e) => setPiece(i, { include: e.target.checked })} aria-label={`Keep “${p.title}”`} />
            <button className="min-w-0 flex-1 truncate text-left font-medium" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>{p.title}</button>
            {p.flags.map((f) => <Pill key={f} tone={f === 'instructions' ? 'warn' : 'bad'}>{flagLabel(f)}</Pill>)}
            <span className="shrink-0 text-[12px] text-muted">{p.body.length} chars</span>
          </div>
          {open === i && <div className="mt-2 space-y-1"><input className="field !h-9" value={p.title} maxLength={120} onChange={(e) => setPiece(i, { title: e.target.value })} aria-label="Piece title" /><pre className="max-h-48 overflow-auto rounded-lg bg-fg/5 p-2 text-[12.5px] whitespace-pre-wrap">{p.body}</pre>{p.reasons.length > 0 && <p className="text-warning">{p.reasons.join('; ')}</p>}</div>}
        </li>))}</ul>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="field" placeholder="Folder (optional)" value={folder} maxLength={60} onChange={(e) => setFolder(e.target.value)} aria-label="Folder" />
        <input className="field" placeholder="Tags, comma separated (optional)" value={tags} maxLength={200} onChange={(e) => setTags(e.target.value)} aria-label="Tags" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <GlassButton size="sm" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" disabled={busy || !kept.length} onClick={() => void store()}>{busy ? 'Storing…' : `Store ${Math.min(kept.length, 300)} as drafts`}</GlassButton>
        {kept.length > 300 && <span className="text-[12.5px] text-warning">Only the first 300 are stored at once.</span>}
      </div>
    </section>
  )
}

// ── Imported sources ─────────────────────────────────────────────────────────
function Sources({ list, error, reload, onRefresh }: { list: SourceRow[] | null; error: string | null; reload: () => Promise<void>; onRefresh: (s: SourceRow) => void }) {
  const [kind, setKind] = useState('all')
  const shown = useMemo(() => (list ?? []).filter((s) => s.status !== 'removed' && (kind === 'all' || s.kind === kind)), [list, kind])
  const remove = async (s: SourceRow) => {
    if (!(await confirm({ title: `Remove “${s.title}”?`, message: 'Its drafts are deleted. Anything already published is archived and leaves the next version; the live version keeps working until then.', confirmLabel: 'Remove' }))) return
    try { await apiSend(`/admin/ai/sources/${s.id}`, 'DELETE'); await reload() } catch (e) { notify.error('Not removed', (e as Error).message) }
  }
  return (
    <section className="space-y-2" aria-label="Imported sources">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Imported sources</p>
        <GlassSelect label="Show" className="w-full sm:w-48" value={kind} onValueChange={(v) => v && setKind(v)} options={[{ value: 'all', label: 'All kinds' }, ...Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))]} />
      </div>
      {error && <p className="text-danger">{error}</p>}
      {!list ? <Skeleton className="h-16" /> : !shown.length ? <Empty title="Nothing imported yet">Sources you import appear here with where they came from, their licence and which knowledge version first included them.</Empty> : (
        <ul className="space-y-2">{shown.map((s) => (
          <li key={s.id} className="panel p-3 text-[13.5px]">
            <div className="flex flex-wrap items-center gap-2"><b className="min-w-0 break-words">{s.title}</b><Pill>{KIND_LABEL[s.kind] ?? s.kind}</Pill><Pill tone={s.status === 'approved' ? 'good' : 'warn'}>{s.status === 'approved' ? `in version ${s.knowledgeVersion}` : 'in review'}</Pill>{s.flagged > 0 && <Pill tone="warn">{s.flagged} flagged</Pill>}</div>
            <p className="mt-1 break-all text-[12.5px] text-muted">{s.origin}{s.detail ? ` · ${s.detail}` : ''}</p>
            <p className="text-[12.5px] text-muted">{s.chunks} pieces · {Math.ceil(s.bytes / 1024)} KB · licence {s.licence ?? 'not given'} · {timeAgo(Date.parse(s.importedAt))}{s.importedBy ? ` by ${s.importedBy}` : ''}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(s.kind === 'github' || s.kind === 'website') && <button className="btn-plain border border-line !h-8 text-[13px]" onClick={() => { onRefresh(s); notify.info('Read it again above', 'Importing it again replaces its drafts; published pieces stay until you publish a new version.') }}><RefreshCw className="size-4" /> Refresh</button>}
              <button className="btn-plain border border-line !h-8 text-[13px] text-danger" onClick={() => void remove(s)}><Trash2 className="size-4" /> Remove</button>
            </div>
          </li>))}</ul>
      )}
    </section>
  )
}

