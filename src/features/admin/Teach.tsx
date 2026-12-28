// "Teach the AI" in three stages: give it something (a link, a file or your own answer), check what it
// read and try a question, then make it live. It uses the same checks, storage and versions as the full
// studio, so everything taught here can be reviewed, removed or rolled back under "All AI tools".
import { Check, FileUp, Link2, PenLine, PlayCircle, Plus, Sparkles, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { Stages } from '@/components/shared/Stages'
import { errorMessage, notify } from '@/components/shared/notify'
import { apiSend } from '@/services/api'
import { bestAnswer, excerpt } from '@/ai/knowledge'
import { toPieces, type Piece, type Section } from '@/ai/ingest/chunk'
import { ACCEPT, extractFile, MAX_FILE_MB } from '@/ai/ingest/extract'
import { fetchRepoFiles, loadRepo, MAX_FILES, parseRepoUrl } from '@/ai/ingest/github'
import { redactPersonal, scanText } from '@/ai/ingest/scan'
import { linkKind, transcriptSections } from '@/ai/ingest/teach'
import { pickFiles } from '@/services/files'
import { cn } from '@/utils/id'

const PRIMARY = 'bg-[#790B13] text-[#FFF0DC]'
type Way = 'link' | 'file' | 'type'
interface Batch { kind: string; title: string; origin: string; detail: string; bytes: number; pieces: Piece[]; own: boolean; replace: boolean }
interface Done { version: number; learned: number; waiting: number; ask: string }

export function Teach({ onAll }: { onAll: () => void }) {
  const [way, setWay] = useState<Way>('link')
  const [batch, setBatch] = useState<Batch | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  return (
    <div className="mx-auto max-w-3xl" data-testid="ai-teach">
      <Stages stage={done ? 3 : batch ? 2 : 1} labels={['Give it', 'Check it', 'It’s live']} />
      {done ? (
        <div className="panel rise-in p-6 text-center" data-testid="teach-done">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
          <h2 className="font-display mt-4 text-[22px] font-bold">The AI has learned it</h2>
          <p className="mt-1 text-[14px] text-muted">{done.learned} new piece{done.learned === 1 ? '' : 's'}, live as version {done.version}. Phones and computers get it the next time they open the AI.</p>
          {done.waiting > 0 && <p className="mt-2 text-[14px] text-warning">{done.waiting} piece{done.waiting === 1 ? '' : 's'} read like instructions to the AI, so they are waiting for you in All AI tools, under Knowledge.</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-plain border border-line" onClick={() => { setBatch(null); setDone(null) }}><Plus className="size-4" /> Teach something else</button>
            <Link className="btn-plain border border-line" to={`/app/assistant?ask=${encodeURIComponent(done.ask)}`}><Sparkles className="size-4" /> Ask the AI</Link>
            <button type="button" className="btn-plain border border-line" onClick={onAll}>See everything it was taught</button>
          </div>
        </div>
      ) : batch ? <CheckIt batch={batch} onBack={() => setBatch(null)} onChange={setBatch} onDone={setDone} /> : (
        <div className="panel rise-in p-5 md:p-7">
          <h2 className="font-display text-[20px] font-semibold">What should the AI learn?</h2>
          <p className="mt-1 text-[14px] text-muted">It reads what you give it and uses it to answer questions. You see everything before it goes live.</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label="How do you want to teach it?">
            <Choice on={way === 'link'} icon={<Link2 />} title="A link" sub="Website, YouTube or GitHub" onClick={() => setWay('link')} />
            <Choice on={way === 'file'} icon={<FileUp />} title="A file" sub="PDF, Word, Excel or photo" onClick={() => setWay('file')} />
            <Choice on={way === 'type'} icon={<PenLine />} title="My own answer" sub="Type a question and answer" onClick={() => setWay('type')} />
          </div>
          <div className="mt-5">{way === 'link' ? <FromLink onBatch={setBatch} /> : way === 'file' ? <FromFile onBatch={setBatch} /> : <FromAnswer onBatch={setBatch} />}</div>
        </div>
      )}
    </div>
  )
}

const Choice = ({ on, icon, title, sub, onClick }: { on: boolean; icon: ReactNode; title: string; sub: string; onClick: () => void }) => (
  <button type="button" aria-pressed={on} className={cn('press flex items-center gap-3 rounded-2xl border-2 p-3 text-left', on ? 'border-primary bg-primary/10' : 'border-line')} onClick={onClick}>
    <span className="text-accent [&_svg]:size-6">{icon}</span><span><span className="block font-semibold">{title}</span><span className="block text-[13px] text-muted">{sub}</span></span>
  </button>
)
const Status = ({ children }: { children: ReactNode }) => <p className="mt-2 min-h-5 text-[13px] text-muted" role="status">{children}</p>

function FromLink({ onBatch }: { onBatch: (b: Batch) => void }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState('')
  const [video, setVideo] = useState<{ url: string; title: string; author: string } | null>(null)
  const [words, setWords] = useState('')
  const link = useMemo(() => linkKind(url), [url])
  const read = async () => {
    if (!link) return notify.warning('That does not look like a link', 'Paste an address like https://example.com/page')
    setVideo(null)
    try {
      if (link.kind === 'video') {
        setBusy('Finding the video')
        const v = await apiSend<{ url: string; title: string; author: string }>('/admin/ai/video-info', 'POST', { id: link.id }).catch((e: Error) => { notify.warning('No details from YouTube', e.message); return { url: link.url, title: '', author: '' } })
        setVideo(v)
      } else if (link.kind === 'github') {
        setBusy('Reading the file list')
        const info = await loadRepo(parseRepoUrl(link.url)!)
        const docs = info.files.filter((f) => !f.blocked && f.kind === 'doc').slice(0, MAX_FILES)
        if (!docs.length) throw new Error('This repository has no guides or notes to read.')
        const r = await fetchRepoFiles(info, docs.map((f) => f.path), (d, t) => setBusy(`Read ${d} of ${t} files`))
        give('github', `${info.owner}/${info.repo}`, `https://github.com/${info.owner}/${info.repo}`, `${docs.length} files, commit ${info.commit.slice(0, 12)}`, r.bytes, r.sections)
      } else {
        setBusy('Reading the page')
        const r = await apiSend<{ url: string; title: string; bytes: number; type: string; sections: Section[] }>('/admin/ai/fetch-url', 'POST', { url: link.url })
        give('website', r.title || r.url, r.url, r.type, r.bytes, r.sections)
      }
    } catch (e) { notify.error('Could not read it', errorMessage(e)) } finally { setBusy('') }
  }
  const give = (kind: string, title: string, origin: string, detail: string, bytes: number, sections: Section[]) => {
    const pieces = toPieces(title, sections)
    if (!pieces.length) throw new Error('No readable text was found there.')
    onBatch({ kind, title, origin, detail, bytes, pieces, own: false, replace: true })
  }
  const useVideo = () => {
    if (!video) return
    try { give('video', video.title.trim() || 'YouTube video', video.url, `YouTube${video.author ? `, ${video.author}` : ''}`, words.length, transcriptSections(words)) } catch (e) { notify.warning('Nothing to learn yet', errorMessage(e)) }
  }
  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); void read() }}>
        <label className="text-[14px] font-medium" htmlFor="teach-link">Paste the link</label>
        <div className="mt-1.5 flex gap-2 max-sm:flex-col">
          <input id="teach-link" className="field min-w-0 !text-[16px] sm:flex-1" value={url} onChange={(e) => { setUrl(e.target.value); setVideo(null) }} placeholder="https://" inputMode="url" autoCapitalize="none" autoComplete="off" />
          <GlassButton size="md" material="tinted" className={PRIMARY} type="submit" disabled={!!busy || !url.trim()}>{busy ? 'Reading…' : 'Read it'}</GlassButton>
        </div>
      </form>
      <Status>{busy ? `${busy}…` : link && !video ? { video: 'This is a YouTube video.', github: 'This is a GitHub project. Its guides and notes will be read.', website: 'This is a web page. One page is read at a time.' }[link.kind] : ''}</Status>
      {video && (
        <div className="mt-3 rounded-2xl border border-line p-4" data-testid="teach-video">
          <p className="flex items-start gap-2"><PlayCircle className="mt-0.5 size-5 shrink-0 text-accent" /><span className="min-w-0"><b className="break-words">{video.title || 'YouTube video'}</b>{video.author && <span className="block text-[13px] text-muted">{video.author}</span>}</span></p>
          {!video.title && <input className="field mt-2 !text-[16px]" placeholder="What is the video about?" aria-label="Video title" onBlur={(e) => setVideo({ ...video, title: e.target.value })} />}
          <p className="mt-3 text-[14px] font-medium">Now copy what is said in the video</p>
          <p className="text-[13.5px] text-muted">YouTube does not let apps read other people’s videos, so this step is done by you:</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-[14px] text-muted">
            <li>Open <a className="text-accent underline" href={video.url} target="_blank" rel="noreferrer">the video</a>, and open its description (tap “more”).</li>
            <li>Tap <b>Show transcript</b>. If there is no such button, the video has no transcript.</li>
            <li>Select all the text, copy it, and paste it here. A computer is easier for this.</li>
          </ol>
          <textarea className="field mt-3 !h-40 py-2 !text-[16px]" value={words} onChange={(e) => setWords(e.target.value)} placeholder="0:00 Hello and welcome…" aria-label="Transcript" />
          <div className="mt-2 flex justify-end"><GlassButton size="md" material="tinted" className={PRIMARY} disabled={words.trim().length < 40} onClick={useVideo}>Next</GlassButton></div>
        </div>
      )}
    </div>
  )
}

function FromFile({ onBatch }: { onBatch: (b: Batch) => void }) {
  const [busy, setBusy] = useState('')
  const read = async () => {
    const [f] = await pickFiles(ACCEPT)
    if (!f) return
    setBusy(`Reading ${f.name}`)
    try {
      const x = await extractFile(f, (_, s) => setBusy(s))
      const title = f.name.replace(/\.[^.]+$/, ''), pieces = toPieces(title, x.sections)
      if (!pieces.length) throw new Error('No readable text was found in this file.')
      onBatch({ kind: x.kind, title, origin: f.name, detail: x.detail, bytes: f.size, pieces, own: false, replace: false })
    } catch (e) { notify.error('Could not read the file', errorMessage(e)) } finally { setBusy('') }
  }
  return (
    <div>
      <p className="text-[14px] text-muted">PDF, Word, PowerPoint, Excel, text, a photo of a page, or a voice recording, up to {MAX_FILE_MB} MB. It is read on this device.</p>
      <GlassButton size="md" material="tinted" className={cn(PRIMARY, 'mt-3')} icon={<FileUp />} disabled={!!busy} onClick={() => void read()}>Choose a file</GlassButton>
      <Status>{busy && `${busy}…`}</Status>
    </div>
  )
}

function FromAnswer({ onBatch }: { onBatch: (b: Batch) => void }) {
  const [q, setQ] = useState(''), [a, setA] = useState('')
  const next = () => {
    const title = q.trim().slice(0, 120), body = a.trim(), r = scanText(`${title}\n${body}`)
    onBatch({ kind: 'manual', title, origin: 'Typed by an admin', detail: 'question and answer', bytes: body.length, own: true, replace: false, pieces: [{ title, body, flags: r.flags, reasons: r.reasons, include: !r.flags.some((f) => f !== 'instructions') }] })
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); next() }}>
      <label className="text-[14px] font-medium" htmlFor="teach-q">When someone asks</label>
      <input id="teach-q" className="field mt-1.5 !text-[16px]" value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} placeholder="What is our return policy?" />
      <label className="mt-3 block text-[14px] font-medium" htmlFor="teach-a">The AI should answer</label>
      <textarea id="teach-a" className="field mt-1.5 !h-28 py-2 !text-[16px]" value={a} maxLength={4000} onChange={(e) => setA(e.target.value)} placeholder="Damaged toys can be returned within 7 days with the bill." />
      <div className="mt-3 flex justify-end"><GlassButton size="md" material="tinted" className={PRIMARY} type="submit" disabled={q.trim().length < 2 || a.trim().length < 10}>Next</GlassButton></div>
    </form>
  )
}

function CheckIt({ batch, onBack, onChange, onDone }: { batch: Batch; onBack: () => void; onChange: (b: Batch) => void; onDone: (d: Done) => void }) {
  const [allowed, setAllowed] = useState(batch.own)
  const [ask, setAsk] = useState(batch.own ? batch.title : '')
  const [tried, setTried] = useState<{ q: string; a: string } | null>(null)
  const [open, setOpen] = useState<number | null>(batch.pieces.length === 1 ? 0 : null)
  const [busy, setBusy] = useState(false)
  const kept = batch.pieces.filter((p) => p.include)
  const has = (f: string) => batch.pieces.filter((p) => p.flags.includes(f as never)).length
  const put = (i: number, patch: Partial<Piece>) => onChange({ ...batch, pieces: batch.pieces.map((p, k) => (k === i ? { ...p, ...patch } : p)) })
  const tryIt = () => { if (!ask.trim()) return; const hit = bestAnswer(kept, ask); setTried({ q: ask, a: hit ? excerpt(hit.body, ask) : '' }) }
  const hide = () => onChange({ ...batch, pieces: batch.pieces.map((p) => { if (!p.flags.includes('personal-data')) return p; const body = redactPersonal(p.body), title = redactPersonal(p.title), r = scanText(`${title}\n${body}`); return { ...p, title, body, flags: r.flags, reasons: r.reasons, include: !r.flags.some((f) => f !== 'instructions') } }) })
  const teach = async () => {
    setBusy(true)
    try {
      const saved = await apiSend<{ id: string; flagged: number }>('/admin/ai/sources', 'POST', { kind: batch.kind, title: batch.title.slice(0, 160), origin: batch.origin.slice(0, 500), detail: batch.detail.slice(0, 200), licence: batch.own ? 'Our own work' : 'Used with permission', bytes: Math.min(batch.bytes, 100_000_000), replace: batch.replace, pieces: kept.slice(0, 300).map((p) => ({ title: p.title, body: p.body, category: 'custom' })) })
      const ready = await apiSend<{ ready: number }>(`/admin/ai/sources/${saved.id}/ready`, 'POST')
      const live = await apiSend<{ version: number }>('/admin/ai/releases', 'POST', { notes: `Taught: ${batch.title}`.slice(0, 200), rollout: 100 })
      onDone({ version: live.version, learned: ready.ready, waiting: saved.flagged, ask: ask.trim() || kept[0].title })
    } catch (e) { notify.error('It is not live yet', `${errorMessage(e)} What was saved is under All AI tools.`) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4" data-testid="teach-check">
      <div className="panel rise-in p-5">
        <h2 className="font-display text-[20px] font-semibold break-words">{batch.title}</h2>
        <p className="text-[14px] text-muted">{kept.length === 1 ? 'One piece' : `${kept.length} pieces`} to learn. Tap to read it, and untick anything that is wrong.</p>
        {has('secret') > 0 && <p className="mt-2 text-[14px] text-warning">{has('secret')} piece{has('secret') > 1 ? 's have' : ' has'} what looks like a password or key, so {has('secret') > 1 ? 'they are' : 'it is'} left out.</p>}
        {has('personal-data') > 0 && <p className="mt-2 text-[14px] text-warning">{has('personal-data')} piece{has('personal-data') > 1 ? 's have' : ' has'} a phone number, email or ID, so {has('personal-data') > 1 ? 'they are' : 'it is'} left out. <button type="button" className="underline" onClick={hide}>Hide those details and include {has('personal-data') > 1 ? 'them' : 'it'}</button></p>}
        <ul className="mt-3 max-h-80 space-y-1.5 overflow-y-auto">{batch.pieces.map((p, i) => {
          const blocked = p.flags.some((f) => f !== 'instructions')
          return (
            <li key={i} className="rounded-xl border border-line px-3 text-[14px]">
              <div className="flex min-w-0 items-center gap-3">
                <input type="checkbox" className="size-5 shrink-0 accent-[#790B13]" checked={p.include} disabled={blocked} onChange={(e) => put(i, { include: e.target.checked })} aria-label={`Learn “${p.title}”`} />
                <button type="button" className={cn('min-h-11 min-w-0 flex-1 truncate text-left', blocked && 'text-muted')} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{p.title}</button>
              </div>
              {open === i && <p className="max-h-48 overflow-y-auto pb-3 text-[13.5px] break-words whitespace-pre-wrap text-muted">{p.body}</p>}
            </li>
          )
        })}</ul>
      </div>

      <div className="panel rise-in p-5">
        <label className="font-semibold" htmlFor="teach-try">Try a question</label>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); tryIt() }}>
          <input id="teach-try" className="field min-w-0 flex-1 !text-[16px]" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Ask something it should now know" enterKeyHint="send" />
          <GlassButton size="md" type="submit" disabled={!ask.trim()}>Try</GlassButton>
        </form>
        <div aria-live="polite">{tried && <div className="mt-3 rounded-xl bg-fg/5 p-3 text-[14px]" data-testid="teach-answer"><p className="text-[12.5px] text-muted">“{tried.q}”</p><p className="break-words whitespace-pre-wrap">{tried.a || 'This does not answer that question. Try other words, or teach it with “My own answer”.'}</p></div>}</div>
      </div>

      <div className="panel rise-in p-5">
        {!batch.own && <label className="flex items-start gap-3 text-[14px]"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[#790B13]" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} /> <span>This is mine, or I am allowed to use it. People who use SheetEase will see parts of it as answers.</span></label>}
        <div className={cn('flex flex-wrap items-center justify-between gap-2', !batch.own && 'mt-4')}>
          <button type="button" className="btn-plain border border-line" disabled={busy} onClick={onBack}><X className="size-4" /> Start over</button>
          <GlassButton size="lg" material="tinted" className={cn(PRIMARY, 'max-sm:w-full')} icon={<Sparkles />} disabled={busy || !allowed || !kept.length} onClick={() => void teach()}>{busy ? 'Teaching…' : 'Teach the AI'}</GlassButton>
        </div>
      </div>
    </div>
  )
}
