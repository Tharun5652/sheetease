// Beta programme: welcome and onboarding, bug reports with the fields testers need, ratings,
// known issues, changelog, roadmap, and the tester's own reports with their status.
import { Bug, CheckCircle2, ImagePlus, ListChecks, Map, Megaphone, Send, Star, X } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { GlassActionButton } from '@/components/liquid-glass'
import { notify } from '@/components/shared/notify'
import { Turnstile } from '@/components/shared/Turnstile'
import { PageHeader, Pill } from '@/components/shared/ui'
import { apiGet, apiSend } from '@/services/api'
import { featureState, useAccount } from '@/services/account'
import { APP_VERSION, platformName, telemetryState, track } from '@/services/telemetry'
import { BUILT_IN_NOTES, type BetaEntry } from '@/content/beta'

type Tab = 'welcome' | 'bug' | 'rate' | 'issues' | 'changelog' | 'roadmap' | 'mine'
type Severity = 'low' | 'medium' | 'high' | 'critical'
export const BUG_STATUS: Record<string, string> = { new: 'New', investigating: 'Investigating', 'in-progress': 'In progress', fixed: 'Fixed', retest: 'Ready for retesting', closed: 'Closed' }

/** Browser and screen details; only sent when the tester ticks the box. */
export function deviceDetails() {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string } }
  return JSON.stringify({
    app: APP_VERSION, platform: platformName(), browser: navigator.userAgent.slice(0, 220), language: navigator.language,
    screen: `${screen.width}×${screen.height}@${devicePixelRatio}`, viewport: `${innerWidth}×${innerHeight}`,
    memoryGB: n.deviceMemory ?? null, cores: navigator.hardwareConcurrency ?? null, network: n.connection?.effectiveType ?? null,
    online: navigator.onLine, standalone: matchMedia('(display-mode: standalone)').matches,
  })
}

/** Shrink a picture to a JPEG of at most ~300 KB so it fits a bug report. */
async function compressShot(file: File): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Choose a picture (PNG or JPEG).')
  const bmp = await createImageBitmap(file)
  for (const max of [1600, 1200, 900, 700]) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    for (const q of [0.8, 0.65, 0.5]) {
      const url = c.toDataURL('image/jpeg', q)
      if (url.length <= 400_000) return url
    }
  }
  throw new Error('This picture is too detailed to attach. Try a smaller screenshot.')
}

export default function Beta() {
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') as Tab) || 'welcome')
  const user = useAccount((s) => s.user)
  const [notes, setNotes] = useState<BetaEntry[]>(BUILT_IN_NOTES)
  const [online, setOnline] = useState<boolean | null>(null)
  useEffect(() => {
    apiGet<{ items: BetaEntry[] }>('/beta').then((r) => { setNotes([...r.items, ...BUILT_IN_NOTES]); setOnline(true) }).catch(() => setOnline(false))
  }, [])
  const tabs: { value: Tab; label: string }[] = [
    { value: 'welcome', label: 'Welcome' }, { value: 'bug', label: 'Report a bug' }, { value: 'rate', label: 'Rate' },
    { value: 'issues', label: 'Known issues' }, { value: 'changelog', label: 'Changelog' }, { value: 'roadmap', label: 'Roadmap' },
    ...(user ? [{ value: 'mine' as Tab, label: 'My reports' }] : []),
  ]
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader eyebrow={`Public beta · v${APP_VERSION}`} title="SheetEase Beta Programme" subtitle="Thank you for testing. Tell us what breaks and what you need; every report is read." />
      <AdaptiveTabs<Tab> aria-label="Beta sections" size="sm" value={tab} onValueChange={setTab} options={tabs} />
      {online === false && tab !== 'welcome' && tab !== 'bug' && tab !== 'rate' && <p className="text-[12.5px] text-faint">Showing the notes that came with this version (the server could not be reached).</p>}
      {tab === 'welcome' && <Welcome go={setTab} />}
      {tab === 'bug' && <BugForm />}
      {tab === 'rate' && <RateForm />}
      {tab === 'issues' && <NoteList items={notes.filter((n) => n.kind === 'known-issue')} empty="No known issues right now." />}
      {tab === 'changelog' && <NoteList items={notes.filter((n) => n.kind === 'changelog')} empty="No changes posted yet." />}
      {tab === 'roadmap' && <NoteList items={notes.filter((n) => n.kind === 'roadmap')} empty="Nothing on the roadmap yet." footer={<p className="text-[13px] text-muted">Want something else? <Link className="text-accent underline" to="/app/community">Suggest a feature and vote</Link>.</p>} />}
      {tab === 'mine' && user && <MyReports />}
    </div>
  )
}

function Welcome({ go }: { go: (t: Tab) => void }) {
  const steps = [
    { icon: <ListChecks />, title: 'Use it for real work', body: 'Make a sheet, import an Excel file, export a PDF. Real tasks find real problems.' },
    { icon: <Bug />, title: 'Report what breaks', body: 'Say what you did, what you expected and what happened. Add a screenshot if it helps — never one with private data.' },
    { icon: <Megaphone />, title: 'Watch the changelog', body: 'Fixed bugs move to “Ready for retesting”. Check them again and tell us if they are really fixed.' },
  ]
  return (
    <div className="space-y-4">
      <div className="panel space-y-3 p-5 text-[14px] leading-relaxed">
        <p><b>Welcome to the SheetEase beta.</b> Features marked <Pill tone="warn">Experimental</Pill> are new and may change. Your workbooks stay on your device unless you turn on sync; reports you send here include only what you type and choose to attach.</p>
        <p className="text-muted">The beta is free. Nothing here asks for payment.</p>
      </div>
      <ol className="grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => <li key={i} className="panel space-y-1.5 p-4"><span className="inline-flex size-8 items-center justify-center rounded-full bg-primary/10 text-accent [&_svg]:size-4">{s.icon}</span><b className="block text-[14px]">{i + 1}. {s.title}</b><p className="text-[13px] text-muted">{s.body}</p></li>)}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-plain border border-line" onClick={() => go('bug')}><Bug className="size-4" /> Report a bug</button>
        <Link className="btn-plain border border-line" to="/app/community"><Map className="size-4" /> Suggest a feature</Link>
        <button type="button" className="btn-plain border border-line" onClick={() => go('rate')}><Star className="size-4" /> Rate SheetEase</button>
      </div>
    </div>
  )
}

function useSender() {
  const user = useAccount((s) => s.user)
  const siteKey = useAccount((s) => s.config?.auth.turnstileSiteKey ?? null)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const send = async (body: Record<string, unknown>) => {
    if (!user && siteKey && !token) throw new Error('Please wait for the security check.')
    await apiSend('/feedback', 'POST', { ...body, installationId: telemetryState().installationId, appVersion: APP_VERSION, platform: platformName(), turnstileToken: token ?? undefined, page: 'beta' })
      .finally(() => setResetKey((k) => k + 1))
    track('feedback')
  }
  const check = !user && siteKey ? <Turnstile siteKey={siteKey} onToken={setToken} action="feedback" resetKey={resetKey} /> : null
  return { send, check, user }
}

function BugForm() {
  const avail = featureState('feedback')
  const { send, check, user } = useSender()
  const blank = { title: '', message: '', steps: '', expected: '', actual: '', severity: 'medium' as Severity, email: '' }
  const [f, setF] = useState(blank)
  const [withDevice, setWithDevice] = useState(false)
  const [shot, setShot] = useState<string | null>(null)
  const set = (p: Partial<typeof blank>) => setF((x) => ({ ...x, ...p }))
  if (!avail.allowed) return <p className="panel p-5 text-[14px] text-muted">{avail.reason}</p>
  const submit = async () => {
    if (f.title.trim().length < 4) throw new Error('Give the bug a short title.')
    if (f.message.trim().length < 5) throw new Error('Describe the bug in a few words.')
    await send({
      kind: 'bug', title: f.title.trim(), message: f.message.trim(), steps: f.steps.trim() || undefined, expected: f.expected.trim() || undefined, actual: f.actual.trim() || undefined,
      severity: f.severity, device: withDevice ? deviceDetails() : undefined, screenshot: shot ?? undefined, contactEmail: user ? undefined : f.email.trim() || undefined,
    })
    setF(blank); setShot(null); setWithDevice(false)
    notify.success('Bug reported', user ? 'Follow its status under “My reports”.' : 'Thank you — the team will look into it.')
  }
  const field = (label: string, key: keyof typeof blank, area = false, placeholder = '') => (
    <label className="block text-[14px] font-medium">{label}
      {area ? <textarea className="field mt-1.5 !h-24 py-2.5" maxLength={4000} value={f[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} />
        : <input className="field mt-1.5" maxLength={160} value={f[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} />}
    </label>
  )
  return (
    <form className="panel space-y-4 p-5" onSubmit={(e) => e.preventDefault()} aria-label="Bug report">
      {field('Title', 'title', false, 'Export to PDF cuts off the last column')}
      {field('What went wrong?', 'message', true)}
      {field('Steps to reproduce', 'steps', true, '1. Open a sheet with 12 columns\n2. Page Layout → Landscape\n3. Export → PDF')}
      <div className="grid gap-4 md:grid-cols-2">{field('What did you expect?', 'expected', true)}{field('What happened instead?', 'actual', true)}</div>
      <fieldset><legend className="text-[14px] font-medium">How bad is it?</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">{(['low', 'medium', 'high', 'critical'] as Severity[]).map((s) => (
          <label key={s} className={`press cursor-pointer rounded-full border px-3 py-1.5 text-[13px] ${f.severity === s ? 'border-[#790B13] bg-primary/10 font-semibold' : 'border-line'}`}><input type="radio" name="severity" className="sr-only" checked={f.severity === s} onChange={() => set({ severity: s })} />{{ low: 'Low — cosmetic', medium: 'Medium — annoying', high: 'High — blocks a task', critical: 'Critical — data lost' }[s]}</label>
        ))}</div>
      </fieldset>
      <div className="space-y-2">
        <span className="text-[14px] font-medium">Screenshot (optional)</span>
        {shot ? <div className="relative w-fit"><img src={shot} alt="Attached screenshot" className="max-h-40 rounded-lg border border-line" /><button type="button" aria-label="Remove screenshot" className="absolute -top-2 -right-2 rounded-full bg-surface p-1 shadow" onClick={() => setShot(null)}><X className="size-3.5" /></button></div>
          : <label className="btn-plain w-fit cursor-pointer border border-line"><ImagePlus className="size-4" /> Attach a screenshot<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setShot(await compressShot(file)) } catch (err) { notify.error((err as Error).message) } }} /></label>}
        <p className="text-[12px] text-warning">Check the picture first: don’t attach anything with private data, passwords or customer details.</p>
      </div>
      <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" className="mt-0.5 size-4 accent-[#790B13]" checked={withDevice} onChange={(e) => setWithDevice(e.target.checked)} /><span>Include device details (browser, screen size, memory, app version). <span className="text-muted">Off unless you tick it.</span></span></label>
      {!user && <label className="block text-[14px] font-medium">Email for a reply (optional)<input className="field mt-1.5" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} autoComplete="email" /></label>}
      <p className="text-[12px] text-faint">Sent with app version {APP_VERSION} and device type ({platformName()}). Never your workbooks or photos.</p>
      {check}
      <GlassActionButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Send />} pendingLabel="Sending" successLabel="Sent" resetAfter={2000} onAction={submit}>Send bug report</GlassActionButton>
    </form>
  )
}

function RateForm() {
  const { send, check } = useSender()
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState('')
  const submit = async () => {
    if (!stars) throw new Error('Pick 1 to 5 stars.')
    await send({ kind: 'rating', rating: stars, message: comment.trim().length >= 5 ? comment.trim() : `Rated ${stars} of 5` })
    setStars(0); setComment('')
    notify.success('Thanks for rating SheetEase')
  }
  return (
    <form className="panel space-y-4 p-5" onSubmit={(e) => e.preventDefault()} aria-label="Rate SheetEase">
      <div role="radiogroup" aria-label="Rating" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setStars(n)} className="press p-1"><Star className={`size-8 ${n <= stars ? 'fill-[#D4B58C] text-[#C9A26B]' : 'text-faint'}`} /></button>)}
      </div>
      <label className="block text-[14px] font-medium">What would make it better? (optional)<textarea className="field mt-1.5 !h-24 py-2.5" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
      {check}
      <GlassActionButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Send />} pendingLabel="Sending" successLabel="Sent" resetAfter={2000} onAction={submit}>Send rating</GlassActionButton>
    </form>
  )
}

function NoteList({ items, empty, footer }: { items: BetaEntry[]; empty: string; footer?: ReactNode }) {
  return (
    <div className="space-y-3">
      {items.length === 0 ? <p className="panel p-5 text-[14px] text-muted">{empty}</p> : items.map((n, i) => (
        <article key={i} className="panel space-y-1 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-[14.5px]">{n.title}</b>
            {n.version && <Pill>v{n.version}</Pill>}
            {n.status && <Pill tone={n.status === 'fixed' || n.status === 'shipped' ? 'good' : n.status === 'open' ? 'warn' : 'brand'}>{n.status === 'open' ? 'Open' : n.status[0].toUpperCase() + n.status.slice(1)}</Pill>}
          </div>
          {n.body && <p className="text-[13.5px] whitespace-pre-line text-muted">{n.body}</p>}
        </article>
      ))}
      {footer}
    </div>
  )
}

function MyReports() {
  const [items, setItems] = useState<{ id: string; kind: string; title: string | null; message: string; status: string; severity: string | null; createdAt: number }[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { apiGet<{ items: NonNullable<typeof items> }>('/feedback/mine').then((r) => setItems(r.items)).catch((e) => setErr((e as Error).message)) }, [])
  if (err) return <p className="panel p-5 text-[14px] text-muted">{err}</p>
  if (!items) return <div className="skeleton h-24" />
  if (!items.length) return <p className="panel p-5 text-[14px] text-muted">You haven’t sent any reports yet.</p>
  return (
    <ul className="space-y-2">
      {items.map((r) => (
        <li key={r.id} className="panel flex items-start gap-3 p-4">
          {r.status === 'fixed' || r.status === 'closed' ? <CheckCircle2 className="mt-0.5 size-4 text-success" /> : <Bug className="mt-0.5 size-4 text-accent" />}
          <div className="min-w-0 flex-1"><b className="block truncate text-[14px]">{r.title || r.message.slice(0, 80)}</b><span className="text-[12px] text-faint">{new Date(r.createdAt).toLocaleDateString('en-IN')} · {r.kind}{r.severity ? ` · ${r.severity}` : ''}</span></div>
          <Pill tone={r.status === 'retest' ? 'warn' : r.status === 'fixed' || r.status === 'closed' ? 'good' : 'neutral'}>{BUG_STATUS[r.status] ?? r.status}</Pill>
        </li>
      ))}
    </ul>
  )
}
