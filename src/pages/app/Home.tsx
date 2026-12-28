import { AlertTriangle, ArrowRight, Bot, CalendarClock, Camera, CheckCircle2, ClipboardList, FilePlus2, FileSpreadsheet, Inbox, LayoutTemplate, PackageOpen, Pin, Sparkles, Stethoscope, Upload, Workflow } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMemo, useState } from 'react'
import { GlassCard } from '@/components/liquid-glass'
import { db } from '@/database/db'
import { TEMPLATES } from '@/engines/templates'
import { alertsFor, alertText } from '@/engines/alerts'
import { diagnose } from '@/engines/doctor'
import { Pill, Section, Stat, Skeleton } from '@/components/shared/ui'
import { quickCreate } from '@/layouts/quickCreate'
import { timeAgo } from '@/utils/id'
import { useUI } from '@/store/ui'
import { WorkbookCard } from './Files'
import { Onboarding } from './Onboarding'

export default function Home() {
  const { t } = useTranslation()
  const nav = useNavigate()
  const ui = useUI()
  const workbooks = useLiveQuery(() => db.workbooks.orderBy('updatedAt').reverse().filter((w) => !w.deletedAt).toArray(), [])
  const inboxNew = useLiveQuery(() => db.inbox.where('status').equals('new').count(), [], 0)
  const drafts = useLiveQuery(() => db.drafts.toArray(), [], [])
  const runs = useLiveQuery(() => db.recipeRuns.orderBy('at').reverse().limit(4).toArray(), [], [])
  const recipes = useLiveQuery(() => db.recipes.toArray(), [], [])
  const photos = useLiveQuery(() => db.attachments.where('kind').equals('photo').count(), [], 0)

  const hour = new Date().getHours()
  const greeting = t(hour < 12 ? 'home.greeting_morning' : hour < 17 ? 'home.greeting_afternoon' : 'home.greeting_evening')
  const stats = useMemo(() => {
    if (!workbooks) return null
    const records = workbooks.reduce((n, w) => n + w.sheets.reduce((m, s) => m + s.rows.length, 0), 0)
    const unverified = workbooks.reduce((n, w) => n + w.sheets.reduce((m, s) => m + s.rows.filter((r) => r.unverified?.length).length, 0), 0)
    const problems = workbooks.slice(0, 12).map((w) => ({ w, n: w.sheets.reduce((m, s) => m + diagnose(s, w).filter((i) => i.severity === 'error').length, 0) })).filter((x) => x.n > 0)
    const alerts = workbooks.slice(0, 12).flatMap((w) => w.sheets.flatMap((s) => alertsFor(s, w).map((a) => ({ w, a }))))
      .sort((x, y) => ['overdue', 'stock', 'soon'].indexOf(x.a.kind) - ['overdue', 'stock', 'soon'].indexOf(y.a.kind))
    const usedTemplates = [...new Set(workbooks.map((w) => w.templateId).filter(Boolean))].map((id) => TEMPLATES.find((t) => t.id === id)).filter(Boolean).slice(0, 4)
    return { records, unverified, problems, alerts, usedTemplates }
  }, [workbooks])

  const pinned = workbooks?.filter((w) => w.pinned) ?? []
  const recent = workbooks?.slice(0, 6) ?? []
  const lastOpen = workbooks?.find((w) => w.id === ui.lastWorkbookId)
  const backupOld = !ui.lastBackupAt || Date.now() - ui.lastBackupAt > 7 * 86400000

  const actions = [
    { label: t('home.newReport'), icon: <FilePlus2 />, onClick: () => quickCreate(nav, 'blank'), sub: 'Blank workbook' },
    { label: t('home.scan'), icon: <Camera />, onClick: () => nav('/app/capture'), sub: 'Photo, barcode, document' },
    { label: t('home.import'), icon: <Upload />, onClick: () => quickCreate(nav, 'import'), sub: '.xlsx or .csv' },
    { label: t('home.templates'), icon: <LayoutTemplate />, onClick: () => nav('/app/templates'), sub: `${TEMPLATES.length} ready to use` },
  ]

  return (
    <div>
      {!ui.onboarded && <Onboarding />}
      <section className="rise-in relative mb-8 overflow-hidden rounded-[28px] bg-[#790B13] p-6 text-[#FFF0DC] md:p-9">
        <div aria-hidden className="drift absolute -top-24 -right-16 size-80 rounded-full bg-[#A83B43]/60 blur-3xl" />
        <div aria-hidden className="absolute -bottom-28 left-1/3 size-72 rounded-full bg-[#450609] blur-3xl" />
        <div aria-hidden className="absolute top-6 right-8 h-24 w-40 rounded-2xl border border-[#FFF0DC]/15" />
        <div aria-hidden className="absolute top-12 right-20 h-24 w-40 rounded-2xl border border-[#D4B58C]/25" />
        <div className="relative">
          <p className="text-[13px] font-semibold tracking-[0.14em] text-[#D4B58C] uppercase">{greeting}</p>
          <h1 className="font-display mt-2 text-[30px] leading-[1.1] font-bold tracking-[-0.03em] md:text-[44px]">{t('home.question')}</h1>
          {lastOpen && (
            <Link to={`/app/w/${lastOpen.id}`} className="press mt-4 inline-flex items-center gap-2 rounded-full bg-[#FFF0DC]/12 px-4 py-2 text-[14px] font-medium hover:bg-[#FFF0DC]/18">
              Continue “{lastOpen.name}” <ArrowRight className="size-4" />
            </Link>
          )}
          <MakeBox />
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {actions.map((a, i) => (
              <GlassCard key={a.label} className="rise-in" style={{ animationDelay: `${80 + i * 50}ms` }}>
                <button onClick={a.onClick} className="press flex w-full flex-col items-start gap-3 p-4 text-left text-[#FFF0DC] md:p-5">
                  <span className="grid size-10 place-items-center rounded-xl bg-[#790B13] text-[#FFF0DC] [&_svg]:size-5">{a.icon}</span>
                  <span>
                    <span className="block text-[15px] font-semibold">{a.label}</span>
                    <span className="block text-[12px] opacity-70">{a.sub}</span>
                  </span>
                </button>
              </GlassCard>
            ))}
          </div>
        </div>
      </section>

      <Section title={t('home.stats')}>
        {stats ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Workbooks" value={workbooks!.length} icon={<FileSpreadsheet />} />
            <Stat label="Records" value={stats.records.toLocaleString('en-IN')} icon={<ClipboardList />} />
            <Stat label="Photos attached" value={photos} icon={<Camera />} />
            <Stat label="Automations" value={recipes.length} icon={<Workflow />} hint={runs[0] ? `Last run ${timeAgo(runs[0].at)}` : 'None run yet'} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[104px]" />)}</div>
        )}
      </Section>

      <div className="grid gap-x-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          {pinned.length > 0 && (
            <Section title={<span className="inline-flex items-center gap-2"><Pin className="size-4 text-accent" /> {t('home.pinned')}</span>}>
              <div className="grid gap-3 sm:grid-cols-2">{pinned.map((w) => <WorkbookCard key={w.id} wb={w} />)}</div>
            </Section>
          )}
          <Section title={t('home.recent')} action={<Link to="/app/files" className="text-[13px] font-medium text-accent">See all</Link>}>
            {!workbooks ? (
              <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-32" />)}</div>
            ) : recent.length ? (
              <div className="grid gap-3 sm:grid-cols-2">{recent.map((w) => <WorkbookCard key={w.id} wb={w} />)}</div>
            ) : (
              <div className="panel p-6">
                <p className="font-display text-lg font-semibold">Your first spreadsheet takes about a minute.</p>
                <p className="mt-1 text-[14px] text-muted">Pick a template like the damaged-stock report, or import an Excel file you already use. Everything stays on this device.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to="/app/templates" className="btn-plain bg-primary !text-primary-ink hover:!bg-primary/90">Browse templates</Link>
                  <button className="btn-plain border border-line" onClick={() => quickCreate(nav, 'import')}>Import a file</button>
                </div>
              </div>
            )}
          </Section>
          {stats && stats.usedTemplates.length > 0 && (
            <Section title="Recently used templates">
              <div className="flex flex-wrap gap-2">
                {stats.usedTemplates.map((tp) => (
                  <Link key={tp!.id} to={`/app/templates?use=${tp!.id}`} className="press panel flex items-center gap-2 !rounded-full px-4 py-2 text-[14px] font-medium">
                    <span>{tp!.emoji}</span> {tp!.name}
                  </Link>
                ))}
              </div>
            </Section>
          )}
        </div>

        <aside>
          <Section title={t('home.pending')}>
            <ul className="panel divide-y divide-line overflow-hidden">
              {stats?.alerts.slice(0, 5).map(({ w, a }) => <PendingItem key={`${a.sheetId}:${a.kind}:${a.column}`} to={`/app/w/${w.id}?sheet=${a.sheetId}&row=${a.rowId}`} icon={a.kind === 'stock' ? <PackageOpen /> : <CalendarClock />} tone={a.kind === 'overdue' ? 'bad' : 'warn'} title={alertText(a)} sub={`${a.names.join(', ')}${a.count > a.names.length ? ` and ${a.count - a.names.length} more` : ''} · ${w.name}`} />)}
              {stats && stats.unverified > 0 && <PendingItem to="/app/files" icon={<AlertTriangle />} tone="warn" title={`${stats.unverified} record${stats.unverified > 1 ? 's' : ''} to confirm`} sub="Read from photos, voice or sentences" />}
              {inboxNew > 0 && <PendingItem to="/app/inbox" icon={<Inbox />} tone="brand" title={`${inboxNew} item${inboxNew > 1 ? 's' : ''} in your inbox`} sub="Files, photos and notes to sort" />}
              {drafts.length > 0 && <PendingItem to="/app/forms" icon={<ClipboardList />} tone="brand" title={`${drafts.length} unfinished draft${drafts.length > 1 ? 's' : ''}`} sub="Saved automatically" />}
              {stats?.problems.map(({ w, n }) => <PendingItem key={w.id} to={`/app/doctor?w=${w.id}`} icon={<Stethoscope />} tone="bad" title={`${n} problem${n > 1 ? 's' : ''} in “${w.name}”`} sub="Excel Doctor can help" />)}
              {backupOld && <PendingItem to="/app/backups" icon={<AlertTriangle />} tone="warn" title={ui.lastBackupAt ? 'Backup is over a week old' : 'You haven’t made a backup yet'} sub="Your data lives only on this device" />}
              {stats && !stats.alerts.length && !stats.unverified && !inboxNew && !drafts.length && !stats.problems.length && !backupOld && <PendingItem to="/app" icon={<CheckCircle2 />} tone="good" title="All caught up" sub="Nothing is waiting for you" />}
            </ul>
          </Section>
          <Section title={t('home.suggestions')}>
            <div className="panel space-y-3 p-4 text-[14px]">
              <Suggestion icon={<Bot />} to="/app/assistant" text="Type a record the way you’d say it — “3 notebooks at 45 for Ravi” — and SheetEase fills the columns." />
              <Suggestion icon={<Workflow />} to="/app/automations" text="Teach Once: turn the exports you repeat every evening into a one-tap Daily Closing." />
              <Suggestion icon={<Sparkles />} to="/app/settings" text="Hindi and Kannada menus are available in Settings → Language." />
            </div>
          </Section>
          <Section title={t('home.automationHistory')}>
            <ul className="panel divide-y divide-line text-[14px]">
              {runs.length === 0 && <li className="p-4 text-muted">No automations have run yet.</li>}
              {runs.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 p-3.5">
                  <span className="truncate">{recipes.find((x) => x.id === r.recipeId)?.name ?? 'Recipe'}</span>
                  <Pill tone={r.ok ? 'good' : 'bad'}>{r.ok ? 'Done' : 'Stopped'} · {timeAgo(r.at)}</Pill>
                </li>
              ))}
            </ul>
          </Section>
        </aside>
      </div>
    </div>
  )
}

function PendingItem({ to, icon, title, sub, tone }: { to: string; icon: React.ReactNode; title: string; sub: string; tone: 'warn' | 'bad' | 'good' | 'brand' }) {
  const c = { warn: 'text-warning bg-warning/12', bad: 'text-danger bg-danger/10', good: 'text-success bg-success/12', brand: 'text-primary bg-primary/10' }[tone]
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 p-3.5 hover:bg-fg/4">
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px] ${c}`}>{icon}</span>
        <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{title}</span><span className="block truncate text-[12px] text-muted">{sub}</span></span>
      </Link>
    </li>
  )
}

function Suggestion({ icon, text, to }: { icon: React.ReactNode; text: string; to: string }) {
  return (
    <Link to={to} className="flex gap-3 rounded-xl p-1 hover:bg-fg/4">
      <span className="mt-0.5 text-accent [&_svg]:size-[18px]">{icon}</span>
      <span className="text-muted">{text}</span>
    </Link>
  )
}

/** Say what you need straight from Home: opens the sheet maker with the design already made. */
function MakeBox() {
  const nav = useNavigate()
  const [text, setText] = useState('')
  const go = (t: string) => nav(`/app/assistant?tab=create${t.trim() ? `&ask=${encodeURIComponent(t.trim())}` : ''}`)
  return (
    <form className="mt-5 max-w-2xl" onSubmit={(e) => { e.preventDefault(); go(text) }}>
      <label className="mb-1.5 block text-[14px] font-medium" htmlFor="make">Tell the AI what sheet you need</label>
      <div className="flex items-center gap-2 rounded-2xl bg-[#FFF0DC] p-1.5 pl-4 text-[#28090C] focus-within:ring-2 focus-within:ring-[#D4B58C]">
        <input id="make" data-testid="home-make" className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[#28090C]/60" value={text} onChange={(e) => setText(e.target.value)} placeholder="Damage report with product, photo" enterKeyHint="go" autoComplete="off" />
        <button type="submit" className="press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#790B13] px-4 text-[15px] font-semibold text-[#FFF0DC]"><Sparkles className="size-4" /> Make it</button>
      </div>
    </form>
  )
}
