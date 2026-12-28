// Super Admin dashboard. Everything here reads and writes through /api/admin/*, which checks the
// admin role on the server for every request; hiding this screen is not the security boundary.
import { Brain, Copy, KeyRound, LogIn, HeartPulse, CheckCircle2, HelpCircle, FlaskConical, Star, Image as ImageIcon, Plus, Activity, AlertTriangle, Ban, Database, Flag, LogOut, Megaphone, MessageSquareWarning, RefreshCw, ScrollText, Search, ShieldCheck, Trash2, Users, Wrench } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { GlassButton } from '@/components/liquid-glass'
import { Switch } from '@/components/shared/Controls'
import { GlassInput } from '@/components/shared/Input'
import { GlassSelect } from '@/components/shared/Select'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { prompt } from '@/components/shared/Prompt'
import { Empty, PageHeader, Pill, Skeleton, Stat } from '@/components/shared/ui'
import { api, ApiError, apiSend, setReauthHandler } from '@/services/api'
import { passwordSignIn, useAccount } from '@/services/account'
import { resolvedTheme, useUI } from '@/store/ui'
import { localDay } from '@/database/repo'
import { cn, formatBytes, timeAgo } from '@/utils/id'
import { AiStudio } from './AiStudio'

type Tab = 'overview' | 'ai' | 'users' | 'features' | 'announcements' | 'feedback' | 'beta' | 'templates' | 'ideas' | 'audit' | 'resources' | 'health'
const TABS: { value: Tab; label: string; icon: ReactNode }[] = [
  { value: 'overview', label: 'Overview', icon: <Activity /> },
  { value: 'ai', label: 'AI Control Centre', icon: <Brain /> },
  { value: 'users', label: 'Users', icon: <Users /> },
  { value: 'features', label: 'Features', icon: <Flag /> },
  { value: 'announcements', label: 'News', icon: <Megaphone /> },
  { value: 'feedback', label: 'Bugs & feedback', icon: <MessageSquareWarning /> },
  { value: 'beta', label: 'Beta notes', icon: <FlaskConical /> },
  { value: 'templates', label: 'Templates', icon: <ScrollText /> },
  { value: 'ideas', label: 'Ideas', icon: <Flag /> },
  { value: 'audit', label: 'Audit log', icon: <ShieldCheck /> },
  { value: 'resources', label: 'Resources', icon: <Database /> },
  { value: 'health', label: 'Platform health', icon: <HeartPulse /> },
]

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try { setError(null); setData(await api<T>(path)) } catch (e) { setError((e as Error).message) }
  }, [path])
  useEffect(() => void load(), [load])
  return { data, error, reload: load }
}

const when = (v: string | number | null | undefined) => (v ? timeAgo(typeof v === 'number' ? v : Date.parse(v)) : '—')

/** What a visitor who isn't a Super Admin sees at /app/admin: how to sign in, and the one-time
 *  owner set-up while no Super Admin exists yet. Nothing here grants access by itself. */
function AdminGate({ signedIn }: { signedIn: boolean }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState<boolean | null>(null)
  const [eligible, setEligible] = useState(false)
  const [claim, setClaim] = useState<{ code: string; expiresAt: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api<{ open: boolean; eligible: boolean }>('/admin-setup').then((r) => { setOpen(r.open); setEligible(r.eligible) }, () => setOpen(false)) }, [])
  const getCode = async () => {
    setBusy(true)
    try { setClaim(await apiSend<{ code: string; expiresAt: string }>('/admin-setup/code', 'POST')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-6" data-testid="admin-gate">
      <PageHeader eyebrow="Super Admin" title="SheetEase control room" subtitle="Only Super Admin accounts can open this area. Every admin action is also checked on the server." />
      {!signedIn ? (
        <Empty icon={<LogIn />} title="Sign in with your Super Admin account" action={<GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<LogIn />} onClick={() => navigate('/app/account')}>Sign in</GlassButton>}>
          Sign in first. If your account is a Super Admin, the control room opens here straight away.
        </Empty>
      ) : (
        <Empty icon={<ShieldCheck />} title="This account isn’t a Super Admin">
          You’re signed in, but this account doesn’t have admin access. If you need it, ask an existing Super Admin to make you an admin from the Users section.
        </Empty>
      )}
      {signedIn && open && eligible && (
        <section className="panel space-y-3 p-5" aria-labelledby="owner-setup">
          <div className="flex items-center gap-2"><KeyRound className="size-5 text-primary" /><h2 id="owner-setup" className="font-display text-lg font-semibold">Owner set-up</h2><Pill tone="warn">No Super Admin yet</Pill></div>
          <p className="text-[14px] text-muted">If you own this SheetEase server, get a one-time set-up code and give it to the person who runs the server. Once they confirm it, this account becomes the Super Admin. The code does nothing by itself, it expires in 30 minutes, and this option closes for good once a Super Admin exists.</p>
          {claim ? (
            <div className="flex flex-wrap items-center gap-3">
              <code data-testid="admin-claim-code" className="rounded-xl bg-primary/10 px-4 py-2 font-mono text-xl font-semibold tracking-[0.2em] text-primary">{claim.code}</code>
              <button className="btn-plain border border-line !h-9" onClick={() => navigator.clipboard.writeText(claim.code).then(() => notify.success('Code copied'), () => notify.error('Couldn’t copy. Select the code instead.'))}><Copy className="size-4" /> Copy</button>
              <span className="text-[13px] text-muted">Valid until {new Date(claim.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          ) : (
            <GlassButton size="md" icon={<KeyRound />} disabled={busy} onClick={getCode}>{busy ? 'Getting a code…' : 'Get a set-up code'}</GlassButton>
          )}
        </section>
      )}
    </div>
  )
}

export default function Admin() {
  const user = useAccount((s) => s.user)
  const status = useAccount((s) => s.status)
  const [tab, setTab] = useState<Tab>('overview')
  // Sensitive actions (roles, suspensions, switches, releases) need a sign-in from the last 30 minutes.
  useEffect(() => {
    if (user?.role !== 'admin') return
    setReauthHandler(async () => {
      const pw = await prompt({ title: 'Confirm it’s you', label: `Password for ${user.email}`, value: '', type: 'password', confirmLabel: 'Confirm' })
      if (!pw) return false
      const r = await passwordSignIn(user.email, pw, () => prompt({ title: 'Enter the code from your authenticator app', label: '6-digit code (or a backup code)', value: '', confirmLabel: 'Confirm' }))
      if (!r.ok) { notify.error('Not confirmed', r.error ?? ''); return false }
      await useAccount.getState().refresh()
      return true
    })
    // Any admin request that fails without its own message still tells the admin why.
    const onReject = (e: PromiseRejectionEvent) => { if (e.reason instanceof ApiError) { e.preventDefault(); notify.error('That didn’t go through', e.reason.message) } }
    window.addEventListener('unhandledrejection', onReject)
    return () => { setReauthHandler(null); window.removeEventListener('unhandledrejection', onReject) }
  }, [user?.role, user?.email])
  if (status === 'loading') return <div className="space-y-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40" /></div>
  if (user?.role !== 'admin') return <AdminGate signedIn={!!user} />
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Super Admin" title="SheetEase control room" subtitle="Accounts, usage and settings for everyone. Private workbooks never reach this screen." />
      <AdaptiveTabs<Tab> aria-label="Admin sections" size="md" value={tab} onValueChange={setTab} options={TABS} />
      {tab === 'overview' && <Overview />}
      {tab === 'ai' && <AiStudio />}
      {tab === 'users' && <UsersTab />}
      {tab === 'features' && <FeaturesTab />}
      {tab === 'announcements' && <Announcements />}
      {tab === 'feedback' && <FeedbackTab />}
      {tab === 'beta' && <BetaNotesTab />}
      {tab === 'health' && <HealthTab />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'ideas' && <IdeasTab />}
      {tab === 'audit' && <AuditTab />}
      {tab === 'resources' && <Resources />}
    </div>
  )
}

const EVENT_LABEL: Record<string, string> = {
  open: 'App opens', install: 'Installs', workbook_created: 'Projects created', record_added: 'Records added', import: 'Imports', export_xlsx: 'Excel exports', export_pdf: 'PDF exports', export_csv: 'CSV exports',
  backup: 'Backups', restore: 'Restores', ocr: 'Text from photos', voice: 'Voice (browser)', voice_local: 'Voice (on-device)', ai_local: 'On-device AI', assistant: 'Assistant', doctor: 'Excel Doctor fixes',
  recipe_run: 'Recipes run', template_used: 'Built-in templates used', community_template_installed: 'Community templates used', template_published: 'Templates shared', remote_session: 'Phone remote sessions',
  translate: 'Translations', photo_match: 'Photo matches', sync: 'Syncs', feedback: 'Feedback sent', print: 'Prints',
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel p-4"><h3 className="mb-3 text-[14px] font-semibold">{title}</h3><div className="h-56">{children}</div></section>
}

function Overview() {
  const ov = useLoad<{ counts: Record<string, number>; usage30d: { event: string; total: number }[]; platforms: { platform: string; total: number }[] }>('/admin/overview')
  const ts = useLoad<{ series: { day: string; active: number; exports: number; newInstallations: number; signups: number }[] }>('/admin/timeseries?days=30')
  const dark = resolvedTheme(useUI((s) => s.theme)) === 'dark'
  const ink = dark ? '#FFF0DC' : '#28090C'
  const bar = dark ? '#E08A8F' : '#790B13'
  const tip = { background: dark ? '#2f070b' : '#FFFAF3', border: '1px solid rgba(121,11,19,.15)', borderRadius: 12, color: ink }
  const axis = { tick: { fill: ink, fillOpacity: 0.6, fontSize: 11 }, axisLine: false, tickLine: false }
  if (ov.error) return <p className="panel p-5 text-danger">{ov.error}</p>
  const c = ov.data?.counts
  const usage = (ov.data?.usage30d ?? []).filter((u) => u.event !== 'open').slice(0, 10).map((u) => ({ name: EVENT_LABEL[u.event] ?? u.event, value: u.total }))
  const exportCsv = async () => {
    const r = await api<{ series: { day: string; active: number; exports: number; newInstallations: number; signups: number }[] }>('/admin/timeseries?days=90')
    const lines = ['day,active_installations,exports,new_installations,signups', ...r.series.map((x) => [x.day, x.active, x.exports, x.newInstallations, x.signups].join(','))]
    const { deliver } = await import('@/services/files')
    await deliver(new Blob([lines.join('\r\n')], { type: 'text/csv' }), `sheetease-analytics-${localDay()}.csv`)
  }
  return (
    <div className="space-y-5">
      <div className="flex justify-end"><button type="button" className="btn-plain border border-line" onClick={() => void exportCsv().catch((e) => notify.error((e as Error).message))}>Export 90 days as CSV</button></div>
      {!c ? <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Daily active" value={c.dau} hint="installations today" />
          <Stat label="Weekly active" value={c.wau} hint="last 7 days" />
          <Stat label="Monthly active" value={c.mau} hint={`${c.registeredMau} signed in`} />
          <Stat label="Registered users" value={c.users} hint={`+${c.newUsers7d} this week · ${c.suspended} suspended`} />
          <Stat label="Installations" value={c.installations} hint={`${c.installed} installed as an app · ${c.guestInstallations} guests`} />
          <Stat label="Projects" value={c.projects} hint="on devices sharing statistics" />
          <Stat label="Synced workbooks" value={c.syncedWorkbooks} />
          <Stat label="Waiting for you" value={c.openFeedback + c.pendingTemplates + c.pendingIdeas} hint={`${c.openFeedback} feedback · ${c.pendingTemplates} templates · ${c.pendingIdeas} ideas`} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Active installations per day (30 days)">
          {ts.data ? (
            <ResponsiveContainer><LineChart data={ts.data.series} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={ink} strokeOpacity={0.08} />
              <XAxis dataKey="day" {...axis} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
              <YAxis {...axis} width={36} allowDecimals={false} />
              <Tooltip contentStyle={tip} />
              <Line type="monotone" dataKey="active" name="Active" stroke={bar} strokeWidth={2} dot={false} />
            </LineChart></ResponsiveContainer>
          ) : <Skeleton className="h-full" />}
        </ChartCard>
        <ChartCard title="Feature usage (30 days)">
          {usage.length ? (
            <ResponsiveContainer><BarChart data={usage} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
              <XAxis type="number" {...axis} allowDecimals={false} />
              <YAxis type="category" dataKey="name" {...axis} width={140} />
              <Tooltip contentStyle={tip} cursor={{ fill: ink, fillOpacity: 0.05 }} />
              <Bar dataKey="value" name="Times used" fill={bar} radius={[0, 4, 4, 0]} barSize={14} />
            </BarChart></ResponsiveContainer>
          ) : <p className="text-[13px] text-muted">No usage reported yet. Only installations that agreed to share statistics are counted.</p>}
        </ChartCard>
        <ChartCard title="New installations and sign-ups per day">
          {ts.data ? (
            <ResponsiveContainer><BarChart data={ts.data.series} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={ink} strokeOpacity={0.08} />
              <XAxis dataKey="day" {...axis} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
              <YAxis {...axis} width={36} allowDecimals={false} />
              <Tooltip contentStyle={tip} cursor={{ fill: ink, fillOpacity: 0.05 }} />
              <Bar dataKey="newInstallations" name="New installations" fill={bar} radius={[4, 4, 0, 0]} />
              <Bar dataKey="signups" name="Sign-ups" fill="#D4B58C" radius={[4, 4, 0, 0]} />
            </BarChart></ResponsiveContainer>
          ) : <Skeleton className="h-full" />}
        </ChartCard>
        <section className="panel p-4">
          <h3 className="mb-3 text-[14px] font-semibold">Exports and devices</h3>
          <table className="w-full text-[13px]"><tbody>
            {(['export_xlsx', 'export_pdf', 'export_csv'] as const).map((k) => <tr key={k} className="border-b border-line/60"><td className="py-1.5">{EVENT_LABEL[k]}</td><td className="text-right tabular-nums">{ov.data?.usage30d.find((u) => u.event === k)?.total ?? 0}</td></tr>)}
            {(ov.data?.platforms ?? []).map((p) => <tr key={p.platform} className="border-b border-line/60"><td className="py-1.5 text-muted">{p.platform}</td><td className="text-right tabular-nums">{p.total}</td></tr>)}
          </tbody></table>
          <p className="mt-3 text-[12px] text-faint">Counts come only from people who turned on usage statistics. They never include file names, records, photos or typed text.</p>
        </section>
      </div>
    </div>
  )
}

interface AdminUser { id: string; name: string; email: string; emailVerified: boolean; image: string | null; role: string | null; banned: boolean | null; banReason: string | null; banExpires: string | null; createdAt: string; lastSeenAt: string | null; providers: string[]; projects: number; synced: number }

function UsersTab() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<{ total: number; items: AdminUser[] } | null>(null)
  const me = useAccount((s) => s.user)
  const load = useCallback(async () => setData(await api(`/admin/users?q=${encodeURIComponent(q)}&status=${status}&page=${page}`)), [q, status, page])
  useEffect(() => { const t = setTimeout(() => void load().catch((e) => notify.error('Could not load users', e.message)), 250); return () => clearTimeout(t) }, [load])
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); notify.success(done); await load() } catch (e) { notify.error('Not done', (e as Error).message) } }
  const [suspending, setSuspending] = useState<AdminUser | null>(null)
  const suspend = (u: AdminUser) => setSuspending(u)
  return (
    <div className="space-y-3">
      {suspending && <SuspendDialog user={suspending} onClose={() => setSuspending(null)} onDone={(reason, days) => act(() => apiSend(`/admin/users/${suspending.id}/suspend`, 'POST', { reason, days }), 'User suspended')} />}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:max-w-sm"><GlassInput size="lg" start={<Search className="size-4" />} placeholder="Search name or email" value={q} onValueChange={(v: string) => { setQ(v); setPage(0) }} aria-label="Search users" /></div>
        <AdaptiveTabs<string> aria-label="Filter" size="sm" value={status} onValueChange={(v) => { setStatus(v); setPage(0) }} options={[{ value: 'all', label: 'All' }, { value: 'suspended', label: 'Suspended' }, { value: 'admins', label: 'Admins' }]} />
        <span className="ml-auto text-[13px] text-muted">{data?.total ?? '…'} users</span>
      </div>
      {!data ? <Skeleton className="h-64" /> : data.items.length === 0 ? <Empty icon={<Users />} title="No users found" /> : (
        <div className="panel md:overflow-x-auto" data-hscroll>
          <table className="w-full text-[13px] max-md:block md:min-w-[820px]">
            <thead className="bg-fg/[0.03] text-left text-[12px] text-muted max-md:hidden"><tr><th className="p-3">User</th><th>Sign-in</th><th>Projects</th><th>Joined</th><th>Last seen</th><th>Status</th><th className="p-3 text-right">Actions</th></tr></thead>
            <tbody className="max-md:block max-md:space-y-2 max-md:p-2">
              {data.items.map((u) => (
                <tr key={u.id} className="border-t border-line/60 align-top max-md:grid max-md:grid-cols-2 max-md:gap-x-3 max-md:gap-y-1.5 max-md:rounded-2xl max-md:border max-md:border-line max-md:p-3">
                  <td className="p-3 max-md:col-span-2 max-md:p-0"><p className="font-medium">{u.name}</p><p className="text-faint">{u.email}{u.emailVerified ? ' ✓' : ''}</p></td>
                  <td data-label="Sign-in" className="max-md:block max-md:py-0 max-md:before:block max-md:before:text-[11px] max-md:before:text-faint max-md:before:content-[attr(data-label)] py-3">{u.providers.map((p) => (p === 'credential' ? 'email' : p)).join(', ') || '—'}</td>
                  <td data-label="Projects" className="max-md:block max-md:py-0 max-md:before:block max-md:before:text-[11px] max-md:before:text-faint max-md:before:content-[attr(data-label)] py-3 tabular-nums">{u.projects}{u.synced ? ` · ${u.synced} synced` : ''}</td>
                  <td data-label="Joined" className="max-md:block max-md:py-0 max-md:before:block max-md:before:text-[11px] max-md:before:text-faint max-md:before:content-[attr(data-label)] py-3">{when(u.createdAt)}</td>
                  <td data-label="Last seen" className="max-md:block max-md:py-0 max-md:before:block max-md:before:text-[11px] max-md:before:text-faint max-md:before:content-[attr(data-label)] py-3">{when(u.lastSeenAt)}</td>
                  <td className="py-3 max-md:col-span-2 max-md:py-0">
                    {u.banned ? <Pill tone="bad">Suspended</Pill> : <Pill tone="good">Active</Pill>} {u.role === 'admin' && <Pill tone="brand">Admin</Pill>}
                    {u.banned && u.banReason && <p className="mt-1 max-w-48 text-[12px] text-faint">{u.banReason}{u.banExpires ? ` · until ${new Date(u.banExpires).toLocaleDateString()}` : ''}</p>}
                  </td>
                  <td className="p-3 max-md:col-span-2 max-md:p-0 max-md:pt-1">
                    {u.id !== me?.id && (
                      <div className="flex flex-wrap gap-1.5 md:justify-end">
                        {u.banned ? <button className="btn-plain border border-line !h-8" onClick={() => act(() => apiSend(`/admin/users/${u.id}/reactivate`, 'POST', {}), 'User reactivated')}><RefreshCw className="size-3.5" /> Reactivate</button>
                          : <button className="btn-plain border border-line !h-8" onClick={() => suspend(u)}><Ban className="size-3.5" /> Suspend</button>}
                        <button className="btn-plain border border-line !h-8" onClick={() => act(() => apiSend(`/admin/users/${u.id}/sign-out`, 'POST', {}), 'Signed out everywhere')}><LogOut className="size-3.5" /> Sign out</button>
                        <button className="btn-plain border border-line !h-8" onClick={async () => { if (await confirm({ title: u.role === 'admin' ? `Remove admin from ${u.email}?` : `Make ${u.email} a Super Admin?`, message: 'Super Admins can see and change everything on this screen.', confirmLabel: 'Confirm' })) await act(() => apiSend(`/admin/users/${u.id}/role`, 'POST', { role: u.role === 'admin' ? 'user' : 'admin' }), 'Role changed') }}><ShieldCheck className="size-3.5" /> {u.role === 'admin' ? 'Remove admin' : 'Make admin'}</button>
                        <button className="btn-plain !h-8 text-danger" aria-label="Delete user" onClick={async () => { if (await confirm({ title: `Delete ${u.email}?`, message: 'Their account and synced copies are deleted from the server. This can’t be undone.', confirmLabel: 'Delete user', slide: true })) await act(() => apiSend(`/admin/users/${u.id}`, 'DELETE'), 'User deleted') }}><Trash2 className="size-3.5" /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.total > 50 && (
        <div className="flex items-center justify-end gap-2 text-[13px]">
          <button className="btn-plain border border-line" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page + 1} of {Math.ceil(data.total / 50)}</span>
          <button className="btn-plain border border-line" disabled={(page + 1) * 50 >= data.total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  )
}

function FeaturesTab() {
  const { data, reload } = useLoad<{ items: { key: string; label: string; enabled: boolean; audience: string; message: string | null; updatedAt: string | null }[] }>('/admin/flags')
  const theme = resolvedTheme(useUI((s) => s.theme))
  const save = async (key: string, v: { enabled: boolean; audience: string; message: string | null }) => {
    try { await apiSend(`/admin/flags/${key}`, 'PUT', v); await reload(); await useAccount.getState().refresh() } catch (e) { notify.error('Not saved', (e as Error).message) }
  }
  if (!data) return <Skeleton className="h-64" />
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {data.items.map((f) => (
        <div key={f.key} className="panel space-y-3 p-4">
          <Switch theme={theme} label={f.label} description={f.enabled ? 'On' : 'Off for everyone except Super Admins'} checked={f.enabled} onChange={(v) => save(f.key, { enabled: v, audience: f.audience, message: f.message })} color="#790B13" />
          <GlassSelect label="Who can use it" className="w-full" value={f.audience} onValueChange={(v) => v && save(f.key, { enabled: f.enabled, audience: v, message: f.message })} options={[{ value: 'everyone', label: 'Everyone, guests included' }, { value: 'registered', label: 'Signed-in users' }, { value: 'admins', label: 'Super Admins only' }]} />
          <button className="text-[12px] text-accent" onClick={async () => { const m = await prompt({ title: `Message when “${f.label}” is unavailable`, label: 'Message', value: f.message ?? '' }); if (m !== null) await save(f.key, { enabled: f.enabled, audience: f.audience, message: m || null }) }}>{f.message ? `Message: “${f.message}”` : 'Add a message for users'}</button>
        </div>
      ))}
    </div>
  )
}

interface Ann { id: string; title: string; body: string; tone: string; audience: string; active: boolean; endsAt: string | null; createdAt: string }
function Announcements() {
  const { data, reload } = useLoad<{ items: Ann[] }>('/admin/announcements')
  const [form, setForm] = useState({ title: '', body: '', tone: 'info', audience: 'everyone', endsAt: '' })
  const create = async () => {
    try {
      await apiSend('/admin/announcements', 'POST', { ...form, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null })
      setForm({ title: '', body: '', tone: 'info', audience: 'everyone', endsAt: '' })
      notify.success('Announcement published')
      await reload()
      await useAccount.getState().refresh()
    } catch (e) { notify.error('Not published', (e as Error).message) }
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-2">
        {!data ? <Skeleton className="h-40" /> : data.items.length === 0 ? <Empty icon={<Megaphone />} title="No announcements" /> : data.items.map((a) => (
          <div key={a.id} className="panel flex items-start gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{a.title} <Pill tone={a.tone === 'warning' ? 'warn' : a.tone === 'success' ? 'good' : 'neutral'}>{a.tone}</Pill> {!a.active && <Pill>Hidden</Pill>}</p>
              <p className="text-[13px] text-muted">{a.body}</p>
              <p className="mt-1 text-[12px] text-faint">{a.audience} · {when(a.createdAt)}{a.endsAt ? ` · ends ${new Date(a.endsAt).toLocaleString()}` : ''}</p>
            </div>
            <button className="btn-plain border border-line !h-8" onClick={async () => { await apiSend(`/admin/announcements/${a.id}`, 'PATCH', { active: !a.active }); await reload() }}>{a.active ? 'Hide' : 'Show'}</button>
            <button className="btn-plain !h-8 text-danger" aria-label="Delete" onClick={async () => { await apiSend(`/admin/announcements/${a.id}`, 'DELETE'); await reload() }}><Trash2 className="size-4" /></button>
          </div>
        ))}
      </div>
      <form className="panel h-fit space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <h3 className="font-semibold">New announcement</h3>
        <input className="field" placeholder="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Title" />
        <textarea className="field !h-24 py-2" placeholder="Message" required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} aria-label="Message" />
        <div className="grid grid-cols-2 gap-2">
          <GlassSelect label="Style" value={form.tone} onValueChange={(v) => v && setForm({ ...form, tone: v })} options={[{ value: 'info', label: 'Information' }, { value: 'success', label: 'Good news' }, { value: 'warning', label: 'Warning' }]} />
          <GlassSelect label="Shown to" value={form.audience} onValueChange={(v) => v && setForm({ ...form, audience: v })} options={[{ value: 'everyone', label: 'Everyone' }, { value: 'registered', label: 'Signed-in users' }, { value: 'admins', label: 'Admins' }]} />
        </div>
        <label className="block text-[13px]">Hide after (optional)<input className="field mt-1" type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></label>
        <GlassButton type="submit" size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Megaphone />}>Publish</GlassButton>
      </form>
    </div>
  )
}

interface Fb { id: string; kind: string; title: string | null; message: string; steps: string | null; expected: string | null; actual: string | null; severity: string | null; rating: number | null; device: string | null; hasScreenshot: boolean; contactEmail: string | null; page: string | null; appVersion: string | null; platform: string | null; status: string; priority: string | null; adminNote: string | null; createdAt: string }
const STATUSES = [['new', 'New'], ['investigating', 'Investigating'], ['in-progress', 'In progress'], ['fixed', 'Fixed'], ['retest', 'Ready for retesting'], ['closed', 'Closed']] as const
function FeedbackTab() {
  const [status, setStatus] = useState('open')
  const [kind, setKind] = useState('all')
  const [shot, setShot] = useState<string | null>(null)
  const { data, reload } = useLoad<{ items: Fb[] }>(`/admin/feedback?status=${status}&kind=${kind}`)
  const patch = async (id: string, v: Partial<Fb>) => { await apiSend(`/admin/feedback/${id}`, 'PATCH', v); await reload() }
  const ratings = data?.items.filter((f) => f.rating) ?? []
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <AdaptiveTabs<string> aria-label="Status" size="sm" value={status} onValueChange={setStatus} options={[{ value: 'open', label: 'Open' }, { value: 'fixed', label: 'Fixed' }, { value: 'retest', label: 'Retesting' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'All' }]} />
        <AdaptiveTabs<string> aria-label="Type" size="sm" value={kind} onValueChange={setKind} options={[{ value: 'all', label: 'All types' }, { value: 'bug', label: 'Bugs' }, { value: 'idea', label: 'Ideas' }, { value: 'rating', label: 'Ratings' }, { value: 'praise', label: 'Praise' }, { value: 'other', label: 'Other' }]} />
      </div>
      {ratings.length > 0 && <p className="text-[13px] text-muted">Average rating in this list: <b>{(ratings.reduce((a, f) => a + (f.rating ?? 0), 0) / ratings.length).toFixed(1)}</b> of 5 from {ratings.length} rating{ratings.length > 1 ? 's' : ''}.</p>}
      {!data ? <Skeleton className="h-40" /> : data.items.length === 0 ? <Empty icon={<MessageSquareWarning />} title="Nothing here" /> : data.items.map((f) => (
        <div key={f.id} className="panel space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-faint">
            <Pill tone={f.kind === 'bug' ? 'bad' : f.kind === 'praise' ? 'good' : 'neutral'}>{f.kind}</Pill>
            {f.severity && <Pill tone={f.severity === 'critical' || f.severity === 'high' ? 'bad' : 'warn'}>{f.severity}</Pill>}
            {f.rating && <span className="inline-flex items-center gap-0.5" aria-label={`${f.rating} of 5`}>{Array.from({ length: f.rating }, (_, i) => <Star key={i} className="size-3.5 fill-[#D4B58C] text-[#C9A26B]" />)}</span>}
            {f.priority && f.priority !== 'normal' && <Pill tone="warn">{f.priority}</Pill>}
            <span>{when(f.createdAt)}</span>{f.platform && <span>· {f.platform}</span>}{f.appVersion && <span>· v{f.appVersion}</span>}{f.page && <span>· {f.page}</span>}{f.contactEmail && <span>· {f.contactEmail}</span>}
          </div>
          {f.title && <b className="block text-[15px]">{f.title}</b>}
          <p className="whitespace-pre-wrap text-[14px]">{f.message}</p>
          {(f.steps || f.expected || f.actual) && (
            <dl className="grid gap-2 text-[13px] md:grid-cols-3">
              {f.steps && <div><dt className="font-semibold">Steps</dt><dd className="whitespace-pre-wrap text-muted">{f.steps}</dd></div>}
              {f.expected && <div><dt className="font-semibold">Expected</dt><dd className="whitespace-pre-wrap text-muted">{f.expected}</dd></div>}
              {f.actual && <div><dt className="font-semibold">Actual</dt><dd className="whitespace-pre-wrap text-muted">{f.actual}</dd></div>}
            </dl>
          )}
          {f.device && <details className="text-[12px] text-muted"><summary className="cursor-pointer">Device details (shared with consent)</summary><pre className="mt-1 overflow-x-auto rounded-lg bg-fg/5 p-2">{(() => { try { return JSON.stringify(JSON.parse(f.device), null, 1) } catch { return f.device } })()}</pre></details>}
          {f.adminNote && <p className="rounded-lg bg-fg/5 p-2 text-[13px] text-muted">Note: {f.adminNote}</p>}
          <div className="flex flex-wrap gap-2">
            <GlassSelect label="Status" className="w-48" value={f.status} onValueChange={(v) => v && patch(f.id, { status: v })} options={STATUSES.map(([value, label]) => ({ value, label }))} />
            <GlassSelect label="Priority" className="w-36" value={f.priority ?? 'normal'} onValueChange={(v) => v && patch(f.id, { priority: v })} options={['low', 'normal', 'high', 'urgent'].map((s) => ({ value: s, label: s }))} />
            {f.hasScreenshot && <button className="btn-plain border border-line" onClick={async () => setShot((await api<{ screenshot: string }>(`/admin/feedback/${f.id}/screenshot`)).screenshot)}><ImageIcon className="size-4" /> Screenshot</button>}
            <button className="btn-plain border border-line" onClick={async () => { const n = await prompt({ title: 'Internal note', label: 'Note', value: f.adminNote ?? '' }); if (n !== null) await patch(f.id, { adminNote: n || null }) }}>Note</button>
            <button className="btn-plain text-danger" aria-label="Delete" onClick={async () => { if (await confirm({ title: 'Delete this feedback?', confirmLabel: 'Delete' })) { await apiSend(`/admin/feedback/${f.id}`, 'DELETE'); await reload() } }}><Trash2 className="size-4" /></button>
          </div>
        </div>
      ))}
      <GlassDialog open={!!shot} onOpenChange={(o) => !o && setShot(null)}>
        <GlassDialogContent className="max-w-3xl">
          <GlassDialogTitle>Screenshot</GlassDialogTitle>
          <GlassDialogDescription>Attached by the tester.</GlassDialogDescription>
          {shot && /^data:image\/(jpeg|png|webp);base64,/.test(shot) && <img src={shot} alt="Tester screenshot" className="max-h-[70vh] w-full rounded-lg object-contain" />}
          <GlassDialogFooter><GlassDialogClose>Close</GlassDialogClose></GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}

interface Health { checkedAt: string; database: { ok: boolean; latencyMs: number }; costShield: { writes: number; cap: number; paused: boolean; reason?: string; history: { day: string; n: number }[] }; lastCronRun: string | null; configuration: Record<string, boolean>; unavailable: string[] }
const CONFIG_LABELS: Record<string, string> = { googleSignIn: 'Google sign-in', githubSignIn: 'GitHub sign-in', emailDelivery: 'Email delivery (password reset)', botCheck: 'Bot check (Turnstile)', superAdminListSet: 'Super Admin list', httpsOrigin: 'HTTPS app address' }
function HealthTab() {
  const { data, error, reload } = useLoad<Health>('/admin/health')
  if (error) return <p className="panel p-5 text-[14px] text-danger">Platform health is unavailable: {error}</p>
  if (!data) return <Skeleton className="h-64" />
  const pct = Math.min(100, (data.costShield.writes / data.costShield.cap) * 100)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel space-y-2 p-4">
        <div className="flex items-center justify-between"><h3 className="font-semibold">Live checks</h3><button className="btn-plain border border-line" onClick={() => void reload()}><RefreshCw className="size-4" /> Refresh</button></div>
        <p className="text-[14px]">{data.database.ok ? <CheckCircle2 className="mr-1 inline size-4 text-success" /> : <AlertTriangle className="mr-1 inline size-4 text-danger" />}Database {data.database.ok ? `answered in ${data.database.latencyMs} ms` : 'did not answer'}</p>
        <p className="text-[14px]">{data.lastCronRun ? <>Daily clean-up last ran {when(data.lastCronRun)}</> : <><HelpCircle className="mr-1 inline size-4 text-faint" />Daily clean-up has not reported a run yet</>}</p>
        <p className="text-[12px] text-faint">Checked {when(data.checkedAt)}</p>
      </section>
      <section className="panel space-y-2 p-4">
        <h3 className="font-semibold">Cost Shield</h3>
        <p className="text-[14px]">{data.costShield.writes.toLocaleString()} of {data.costShield.cap.toLocaleString()} cloud writes today{data.costShield.paused ? ' — cloud saves are paused until tomorrow' : ''}</p>
        <div className="h-2 overflow-hidden rounded-full bg-fg/10"><div className={cn('h-full rounded-full', pct > 80 ? 'bg-danger' : 'bg-primary')} style={{ width: `${Math.max(pct, 0.5)}%` }} /></div>
        <p className="text-[12.5px] text-muted">The cap stays well under Cloudflare’s free 100,000 database writes a day. When it is reached, sync, sharing and posting pause with a clear message; nothing is billed. Change it with the COST_SHIELD_DAILY_WRITES setting.</p>
        {data.costShield.history.length > 0 && <div className="h-28"><ResponsiveContainer><BarChart data={data.costShield.history}><XAxis dataKey="day" tick={{ fontSize: 10 }} tickFormatter={(d: string) => d.slice(5)} /><YAxis tick={{ fontSize: 10 }} width={40} /><Tooltip /><Bar dataKey="n" name="Writes" fill="#790B13" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>}
      </section>
      <section className="panel space-y-2 p-4">
        <h3 className="font-semibold">Configuration</h3>
        <ul className="space-y-1 text-[14px]">{Object.entries(data.configuration).map(([k, v]) => <li key={k} className="flex items-center gap-2">{v ? <CheckCircle2 className="size-4 text-success" /> : <AlertTriangle className="size-4 text-warning" />}{CONFIG_LABELS[k] ?? k}: {v ? 'set up' : 'not set up'}</li>)}</ul>
        <p className="text-[12px] text-faint">Only whether a setting exists is shown, never its value.</p>
      </section>
      <section className="panel space-y-2 p-4">
        <h3 className="font-semibold">Not measured here</h3>
        <ul className="list-disc space-y-1 pl-5 text-[13.5px] text-muted">{data.unavailable.map((u) => <li key={u}>{u}</li>)}</ul>
        <p className="text-[12px] text-faint">These numbers are not available to the app, so they are not estimated.</p>
      </section>
    </div>
  )
}

interface BetaNote { id: string; kind: 'changelog' | 'known-issue' | 'roadmap'; title: string; body: string | null; version: string | null; status: string | null; published: boolean; createdAt: string }
function BetaNotesTab() {
  const [kind, setKind] = useState<BetaNote['kind']>('changelog')
  const { data, reload } = useLoad<{ items: BetaNote[] }>('/admin/beta-notes')
  const [draft, setDraft] = useState({ title: '', body: '', version: '', status: '' })
  const statuses = kind === 'roadmap' ? ['planned', 'building', 'shipped'] : kind === 'known-issue' ? ['open', 'fixed'] : []
  const add = async () => {
    if (draft.title.trim().length < 2) return notify.error('Give the note a title')
    await apiSend('/admin/beta-notes', 'POST', { kind, title: draft.title.trim(), body: draft.body.trim() || null, version: draft.version.trim() || null, status: draft.status || null })
    setDraft({ title: '', body: '', version: '', status: '' }); await reload(); notify.success('Posted to the Beta page')
  }
  const items = data?.items.filter((n) => n.kind === kind) ?? []
  return (
    <div className="space-y-3">
      <AdaptiveTabs<BetaNote['kind']> aria-label="Note type" size="sm" value={kind} onValueChange={(k) => { setKind(k); setDraft((d) => ({ ...d, status: '' })) }} options={[{ value: 'changelog', label: 'Changelog' }, { value: 'known-issue', label: 'Known issues' }, { value: 'roadmap', label: 'Roadmap' }]} />
      <form className="panel grid gap-3 p-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void add() }}>
        <label className="block text-[14px] font-medium">Title<GlassInput aria-label="Title" className="mt-1.5" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        {kind === 'changelog' ? <label className="block text-[14px] font-medium">Version<GlassInput aria-label="Version" className="mt-1.5" value={draft.version} onChange={(e) => setDraft({ ...draft, version: e.target.value })} placeholder="3.0.0-beta.2" /></label>
          : <GlassSelect label="Status" value={draft.status || statuses[0]} onValueChange={(v) => v && setDraft({ ...draft, status: v })} options={statuses.map((v) => ({ value: v, label: v }))} />}
        <label className="block text-[14px] font-medium md:col-span-2">Details<textarea className="field mt-1.5 !h-24 py-2.5" maxLength={4000} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></label>
        <div className="md:col-span-2"><GlassButton type="submit" size="sm"><Plus /> Post</GlassButton></div>
      </form>
      {!data ? <Skeleton className="h-24" /> : items.length === 0 ? <Empty icon={<FlaskConical />} title="No notes of this kind yet">The Beta page shows the notes that ship with the app until you post your own.</Empty> : items.map((n) => (
        <div key={n.id} className="panel flex flex-wrap items-start gap-3 p-4">
          <div className="min-w-0 flex-1"><b className="text-[14px]">{n.title}</b> {n.version && <Pill>v{n.version}</Pill>} {n.status && <Pill tone="brand">{n.status}</Pill>} {!n.published && <Pill tone="warn">hidden</Pill>}<p className="text-[13px] whitespace-pre-line text-muted">{n.body}</p></div>
          {statuses.length > 0 && <GlassSelect label="Status" className="w-36" value={n.status ?? statuses[0]} onValueChange={async (v) => { if (v) { await apiSend(`/admin/beta-notes/${n.id}`, 'PATCH', { status: v }); await reload() } }} options={statuses.map((v) => ({ value: v, label: v }))} />}
          <button className="btn-plain border border-line" onClick={async () => { await apiSend(`/admin/beta-notes/${n.id}`, 'PATCH', { published: !n.published }); await reload() }}>{n.published ? 'Hide' : 'Show'}</button>
          <button className="btn-plain text-danger" aria-label="Delete note" onClick={async () => { if (await confirm({ title: 'Delete this note?', confirmLabel: 'Delete' })) { await apiSend(`/admin/beta-notes/${n.id}`, 'DELETE'); await reload() } }}><Trash2 className="size-4" /></button>
        </div>
      ))}
    </div>
  )
}

interface ATemplate { id: string; name: string; description: string; category: string; authorName: string | null; status: string; votes: number; installs: number; createdAt: string; definition: { sheets: { name: string; columns: { name: string; type: string; formula?: string }[] }[] } }
function TemplatesTab() {
  const [status, setStatus] = useState('pending')
  const { data, reload } = useLoad<{ items: ATemplate[] }>(`/admin/templates?status=${status}`)
  const review = async (id: string, s: string) => {
    const reason = s === 'rejected' ? await prompt({ title: 'Why is it not approved?', label: 'Reason shown to the author', value: '' }) : undefined
    if (s === 'rejected' && reason === null) return
    await apiSend(`/admin/templates/${id}/review`, 'POST', { status: s, reason: reason || undefined })
    await reload()
  }
  return (
    <div className="space-y-3">
      <AdaptiveTabs<string> aria-label="Status" size="sm" value={status} onValueChange={setStatus} options={[{ value: 'pending', label: 'Waiting for review' }, { value: 'approved', label: 'Live' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} />
      {!data ? <Skeleton className="h-40" /> : data.items.length === 0 ? <Empty icon={<ScrollText />} title="Nothing to review" /> : data.items.map((t) => (
        <div key={t.id} className="panel space-y-2 p-4">
          <p className="font-medium">{t.name} <span className="text-[12px] font-normal text-faint">· {t.category} · by {t.authorName ?? 'deleted user'} · {when(t.createdAt)} · {t.votes} votes · {t.installs} uses</span></p>
          {t.description && <p className="text-[13px] text-muted">{t.description}</p>}
          {t.definition.sheets.map((s, i) => <p key={i} className="text-[12px]"><b>{s.name}:</b> {s.columns.map((c) => `${c.name} (${c.type}${c.formula ? ` ${c.formula}` : ''})`).join(', ')}</p>)}
          <div className="flex gap-2">
            {t.status !== 'approved' && <button className="btn-plain bg-primary !text-primary-ink" onClick={() => review(t.id, 'approved')}>Approve</button>}
            {t.status !== 'rejected' && <button className="btn-plain border border-line" onClick={() => review(t.id, 'rejected')}>Reject</button>}
            <button className="btn-plain text-danger" aria-label="Delete" onClick={async () => { await apiSend(`/admin/templates/${t.id}`, 'DELETE'); await reload() }}><Trash2 className="size-4" /></button>
          </div>
        </div>
      ))}
    </div>
  )
}

function IdeasTab() {
  const { data, reload } = useLoad<{ items: { id: string; title: string; description: string | null; status: string; votes: number; createdAt: string }[] }>('/admin/feature-requests')
  const add = async () => { const t = await prompt({ title: 'Add an idea to the board', label: 'Title', value: '' }); if (t) { await apiSend('/admin/feature-requests', 'POST', { title: t }); await reload() } }
  return (
    <div className="space-y-2">
      <button className="btn-plain border border-line" onClick={add}>Add idea</button>
      {!data ? <Skeleton className="h-40" /> : data.items.map((i) => (
        <div key={i.id} className="panel flex flex-wrap items-center gap-3 p-3">
          <span className="w-10 text-center font-semibold tabular-nums">{i.votes}</span>
          <div className="min-w-0 flex-1"><p className="font-medium">{i.title}</p>{i.description && <p className="text-[12px] text-muted">{i.description}</p>}</div>
          <GlassSelect label="Status" className="w-40" value={i.status} onValueChange={async (v) => { if (v) { await apiSend(`/admin/feature-requests/${i.id}`, 'PATCH', { status: v }); await reload() } }} options={[{ value: 'pending', label: 'Waiting for review' }, { value: 'open', label: 'Open' }, { value: 'planned', label: 'Planned' }, { value: 'building', label: 'Being built' }, { value: 'done', label: 'Done' }, { value: 'declined', label: 'Not planned' }]} />
          <button className="btn-plain text-danger" aria-label="Delete" onClick={async () => { await apiSend(`/admin/feature-requests/${i.id}`, 'DELETE'); await reload() }}><Trash2 className="size-4" /></button>
        </div>
      ))}
    </div>
  )
}

function AuditTab() {
  const [page, setPage] = useState(0)
  const { data } = useLoad<{ items: { id: string; actorEmail: string | null; action: string; target: string | null; detail: string | null; ip: string | null; at: string }[] }>(`/admin/audit?page=${page}`)
  return (
    <div className="space-y-3">
      {!data ? <Skeleton className="h-64" /> : data.items.length === 0 ? <Empty icon={<ShieldCheck />} title="No admin actions yet" /> : (
        <div className="panel overflow-x-auto" data-hscroll>
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="text-left text-[12px] text-muted"><tr><th className="p-3">When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
            <tbody>{data.items.map((a) => <tr key={a.id} className="border-t border-line/60 align-top"><td className="p-3 whitespace-nowrap">{new Date(a.at).toLocaleString()}</td><td className="py-3">{a.actorEmail ?? 'system'}</td><td className="py-3 font-medium">{a.action}</td><td className="py-3">{a.target ?? ''}</td><td className="max-w-80 truncate py-3 text-faint" title={a.detail ?? ''}>{a.detail ?? ''}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button className="btn-plain border border-line" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Newer</button>
        <button className="btn-plain border border-line" disabled={(data?.items.length ?? 0) < 100} onClick={() => setPage((p) => p + 1)}>Older</button>
      </div>
    </div>
  )
}

function Resources() {
  const { data, reload } = useLoad<{ database: { sizeBytes: number | null; tables: { table: string; rows: number }[]; syncedBytes: number; usageRowsToday: number }; freeTier: { d1StorageBytes: number; d1RowsReadPerDay: number; d1RowsWrittenPerDay: number; workerRequestsPerDay: number; note: string } }>('/admin/resources')
  const pct = useMemo(() => (data?.database.sizeBytes ? Math.min(100, (data.database.sizeBytes / data.freeTier.d1StorageBytes) * 100) : 0), [data])
  if (!data) return <Skeleton className="h-64" />
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel space-y-3 p-4">
        <h3 className="font-semibold">Database (Cloudflare D1)</h3>
        <p className="text-[14px]">{data.database.sizeBytes !== null ? `${formatBytes(data.database.sizeBytes)} of ${formatBytes(data.freeTier.d1StorageBytes)} free storage` : 'Size not reported by this database'}</p>
        <div className="h-2 overflow-hidden rounded-full bg-fg/10"><div className={cn('h-full rounded-full', pct > 80 ? 'bg-danger' : 'bg-primary')} style={{ width: `${Math.max(pct, 0.5)}%` }} /></div>
        <p className="text-[13px] text-muted">Synced workbooks use {formatBytes(data.database.syncedBytes)}. {data.database.usageRowsToday} usage rows written today.</p>
        {pct > 80 && <p className="flex items-center gap-2 text-[13px] text-danger"><AlertTriangle className="size-4" /> Storage is nearly full. Lower sync limits or clear old usage rows.</p>}
        <div className="flex gap-2">
          <button className="btn-plain border border-line" onClick={async () => { const r = await apiSend<Record<string, number>>('/admin/maintenance', 'POST', {}); notify.success('Clean-up finished', Object.entries(r).map(([k, v]) => `${v} ${k}`).join(' · ')); await reload() }}><Wrench className="size-4" /> Run clean-up now</button>
        </div>
      </section>
      <section className="panel p-4">
        <h3 className="mb-2 font-semibold">Rows per table</h3>
        <table className="w-full text-[13px]"><tbody>{data.database.tables.map((t) => <tr key={t.table} className="border-b border-line/60"><td className="py-1.5 font-mono text-[12px]">{t.table}</td><td className="text-right tabular-nums">{t.rows.toLocaleString()}</td></tr>)}</tbody></table>
      </section>
      <section className="panel p-4 lg:col-span-2">
        <h3 className="mb-2 font-semibold">Free-plan limits</h3>
        <ul className="grid gap-2 text-[13px] sm:grid-cols-2">
          <li>Workers requests: {data.freeTier.workerRequestsPerDay.toLocaleString()} per day</li>
          <li>D1 rows read: {data.freeTier.d1RowsReadPerDay.toLocaleString()} per day</li>
          <li>D1 rows written: {data.freeTier.d1RowsWrittenPerDay.toLocaleString()} per day</li>
          <li>D1 storage: {formatBytes(data.freeTier.d1StorageBytes)}</li>
        </ul>
        <p className="mt-2 text-[12px] text-faint">{data.freeTier.note}</p>
      </section>
    </div>
  )
}

function SuspendDialog({ user, onClose, onDone }: { user: AdminUser; onClose: () => void; onDone: (reason: string, days?: number) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [days, setDays] = useState('0')
  return (
    <GlassDialog open onOpenChange={(o) => !o && onClose()}>
      <GlassDialogContent>
        <GlassDialogTitle>Suspend {user.email}?</GlassDialogTitle>
        <GlassDialogDescription>They are signed out everywhere and cannot sign in. Projects on their devices are not affected.</GlassDialogDescription>
        <div className="space-y-3 px-1">
          <label className="block text-[14px] font-medium">Reason (kept in the audit log)<input className="field mt-1.5" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></label>
          <GlassSelect label="For how long" value={days} onValueChange={(v) => v && setDays(v)} options={[{ value: '0', label: 'Until reactivated' }, { value: '1', label: '1 day' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }]} />
        </div>
        <GlassDialogFooter>
          <GlassDialogClose onClick={onClose}>Cancel</GlassDialogClose>
          <GlassDialogClose variant="solid" className="!bg-[#790B13] !text-[#FFF0DC]" disabled={reason.trim().length < 3} onClick={() => { void onDone(reason.trim(), Number(days) || undefined); onClose() }}>Suspend</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
