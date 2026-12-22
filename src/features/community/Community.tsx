import { ArrowUp, Download, Lightbulb, Search, Send, Trash2, Users } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/shared/Input'
import { notify } from '@/components/shared/notify'
import { Empty, PageHeader, Pill, Skeleton } from '@/components/shared/ui'
import { api, apiSend } from '@/services/api'
import { featureState, useAccount } from '@/services/account'
import { deleteMyTemplate, installTemplate, listTemplates, myTemplates, voteTemplate, type CommunityTemplate } from '@/services/community'
import { cn } from '@/utils/id'

type Tab = 'templates' | 'ideas' | 'mine'

export default function Community() {
  const [tab, setTab] = useState<Tab>((new URLSearchParams(location.search).get('tab') as Tab) || 'templates')
  const user = useAccount((s) => s.user)
  useAccount((s) => s.config)
  const community = featureState('community')
  const voting = featureState('voting')
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Community" title="Made by people like you" subtitle="Free templates shared by other SheetEase users, and a board to vote on what we build next. Templates contain columns and rules only — never anyone’s records." />
      <AdaptiveTabs<Tab> aria-label="Community" size="md" value={tab} onValueChange={setTab} options={[{ value: 'templates', label: 'Templates' }, { value: 'ideas', label: 'Ideas & voting' }, ...(user ? [{ value: 'mine' as Tab, label: 'My submissions' }] : [])]} />
      {tab === 'templates' && (community.allowed ? <TemplateGallery signedIn={!!user} /> : <Unavailable reason={community.reason} />)}
      {tab === 'ideas' && (voting.allowed ? <Ideas signedIn={!!user} /> : <Unavailable reason={voting.reason} />)}
      {tab === 'mine' && user && <Mine />}
    </div>
  )
}

function Unavailable({ reason }: { reason: string | null }) {
  return <div className="panel p-6 text-[14px] text-muted">{reason ?? 'Not available right now.'}</div>
}

function TemplateGallery({ signedIn }: { signedIn: boolean }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'top' | 'new'>('top')
  const [items, setItems] = useState<CommunityTemplate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const nav = useNavigate()
  const load = useCallback(async () => {
    try { setError(null); setItems((await listTemplates(q, sort)).items) } catch (e) { setError((e as Error).message); setItems([]) }
  }, [q, sort])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  const vote = async (t: CommunityTemplate) => {
    if (!signedIn) { notify.info('Create a free account to vote', 'It takes a few seconds and keeps your projects.'); return }
    const r = await voteTemplate(t.id)
    setItems((l) => l?.map((x) => (x.id === t.id ? { ...x, voted: r.voted, votes: r.votes } : x)) ?? null)
  }
  const use = async (t: CommunityTemplate) => {
    try {
      const wb = await installTemplate(t)
      notify.success('Template added', wb.name)
      nav(`/app/w/${wb.id}`)
    } catch (e) { notify.error('Could not add the template', (e as Error).message) }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full max-w-sm"><GlassInput size="lg" start={<Search className="size-4" />} placeholder="Search templates" value={q} onValueChange={(v: string) => setQ(v)} aria-label="Search community templates" /></div>
        <AdaptiveTabs<'top' | 'new'> aria-label="Sort" size="sm" value={sort} onValueChange={setSort} options={[{ value: 'top', label: 'Most voted' }, { value: 'new', label: 'Newest' }]} />
        <span className="ml-auto text-[13px] text-muted">Share your own from <Link to="/app/files" className="text-accent">Excel Files</Link> → ⋯ → Share as template</span>
      </div>
      {error && <p className="panel p-4 text-[14px] text-danger">{error}</p>}
      {items === null ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div>
        : items.length === 0 ? <Empty icon={<Users />} title="No community templates yet">Be the first to share one. Your records are never included.</Empty>
        : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((t) => (
              <article key={t.id} className="panel flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <span className="text-[26px] leading-none">{t.emoji ?? '🌐'}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">{t.name}</h3>
                    <p className="text-[12px] text-faint">{t.category}{t.authorName ? ` · by ${t.authorName}` : ''} · {t.installs} uses</p>
                  </div>
                  <button aria-pressed={t.voted} aria-label={t.voted ? 'Remove your vote' : 'Vote for this template'} onClick={() => vote(t)} className={cn('press flex min-w-12 flex-col items-center rounded-xl border px-2 py-1 text-[12px] font-semibold', t.voted ? 'border-primary bg-primary text-primary-ink' : 'border-line hover:bg-fg/5')}>
                    <ArrowUp className="size-4" />{t.votes}
                  </button>
                </div>
                {t.description && <p className="text-[13px] text-muted">{t.description}</p>}
                <div className="flex flex-wrap gap-1">
                  {t.definition.sheets.flatMap((s) => s.columns).slice(0, 7).map((c, i) => <span key={i} className="rounded-md bg-fg/5 px-1.5 py-0.5 text-[11px]">{c.name}</span>)}
                </div>
                <GlassButton size="md" material="tinted" className="mt-auto w-full bg-[#790B13] text-[#FFF0DC]" icon={<Download />} onClick={() => use(t)}>Use template</GlassButton>
              </article>
            ))}
          </div>
        )}
    </div>
  )
}

interface Idea { id: string; title: string; description: string | null; status: string; votes: number; voted: boolean }
const STATUS: Record<string, string> = { open: 'Open', planned: 'Planned', building: 'Being built', done: 'Done', declined: 'Not planned' }

function Ideas({ signedIn }: { signedIn: boolean }) {
  const [items, setItems] = useState<Idea[] | null>(null)
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const load = useCallback(async () => setItems((await api<{ items: Idea[] }>('/feature-requests')).items), [])
  useEffect(() => void load().catch(() => setItems([])), [load])
  const vote = async (i: Idea) => {
    if (!signedIn) { notify.info('Create a free account to vote'); return }
    const r = await apiSend<{ voted: boolean; votes: number }>(`/feature-requests/${i.id}/vote`, 'POST', {})
    setItems((l) => l?.map((x) => (x.id === i.id ? { ...x, voted: r.voted, votes: r.votes } : x)).sort((a, b) => b.votes - a.votes) ?? null)
  }
  const suggest = async () => {
    try {
      await apiSend('/feature-requests', 'POST', { title, description: desc || undefined })
      setTitle(''); setDesc('')
      notify.success('Thanks for the idea', 'It will appear here after a quick review.')
    } catch (e) { notify.error('Idea not sent', (e as Error).message) }
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-2">
        {items === null ? <Skeleton className="h-40" /> : items.length === 0 ? <Empty icon={<Lightbulb />} title="No ideas yet">Suggest the first one.</Empty> : items.map((i) => (
          <div key={i.id} className="panel flex items-start gap-3 p-4">
            <button aria-pressed={i.voted} aria-label={i.voted ? 'Remove your vote' : 'Vote'} onClick={() => vote(i)} className={cn('press flex min-w-12 flex-col items-center rounded-xl border px-2 py-1 text-[13px] font-semibold', i.voted ? 'border-primary bg-primary text-primary-ink' : 'border-line hover:bg-fg/5')}>
              <ArrowUp className="size-4" />{i.votes}
            </button>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{i.title}</p>
              {i.description && <p className="mt-0.5 text-[13px] text-muted">{i.description}</p>}
            </div>
            <Pill tone={i.status === 'done' ? 'good' : i.status === 'building' || i.status === 'planned' ? 'brand' : 'neutral'}>{STATUS[i.status] ?? i.status}</Pill>
          </div>
        ))}
      </div>
      <form className="panel h-fit space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); void suggest() }}>
        <h3 className="font-semibold">Suggest a feature</h3>
        {!signedIn ? <p className="text-[13px] text-muted"><Link to="/app/account" className="text-accent">Create a free account</Link> to suggest and vote.</p> : <>
          <input className="field" placeholder="A short title" value={title} minLength={5} maxLength={120} required onChange={(e) => setTitle(e.target.value)} aria-label="Idea title" />
          <textarea className="field !h-24 py-2" placeholder="What would it help you do? (optional)" value={desc} maxLength={2000} onChange={(e) => setDesc(e.target.value)} aria-label="Idea details" />
          <GlassButton type="submit" size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Send />}>Send idea</GlassButton>
        </>}
      </form>
    </div>
  )
}

function Mine() {
  const [items, setItems] = useState<CommunityTemplate[] | null>(null)
  const load = useCallback(async () => setItems((await myTemplates()).items), [])
  useEffect(() => void load().catch(() => setItems([])), [load])
  return items === null ? <Skeleton className="h-40" /> : items.length === 0 ? <Empty icon={<Users />} title="You haven’t shared a template yet">Open Excel Files, choose ⋯ on a workbook, then “Share as template”.</Empty> : (
    <div className="space-y-2">
      {items.map((t) => (
        <div key={t.id} className="panel flex items-center gap-3 p-4">
          <span className="text-[22px]">{t.emoji ?? '🌐'}</span>
          <div className="min-w-0 flex-1"><p className="font-medium">{t.name}</p><p className="text-[12px] text-faint">{t.votes} votes · {t.installs} uses{t.rejectReason ? ` · ${t.rejectReason}` : ''}</p></div>
          <Pill tone={t.status === 'approved' ? 'good' : t.status === 'rejected' ? 'bad' : 'warn'}>{t.status === 'approved' ? 'Live' : t.status === 'rejected' ? 'Not approved' : 'In review'}</Pill>
          <button className="btn-plain text-danger" aria-label="Delete" onClick={async () => { await deleteMyTemplate(t.id); void load() }}><Trash2 className="size-4" /></button>
        </div>
      ))}
    </div>
  )
}
