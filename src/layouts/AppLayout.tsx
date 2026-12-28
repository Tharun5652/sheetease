import { Bell, ChevronDown, ChevronsLeft, ChevronsRight, Cloud, FilePlus2, Home, LayoutGrid, Menu as MenuIcon, Plus, Search, Shield, Sparkles, Upload, Camera, LayoutTemplate, MessageSquareText, X, ClipboardList, FileBarChart } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useOutlet, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { GlassButton } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassPopover, GlassPopoverClose, GlassPopoverContent, GlassPopoverDescription, GlassPopoverTitle, GlassPopoverTrigger } from '@/components/liquid-glass/glass-popover'
import { Wordmark, LogoMark } from '@/components/shared/Logo'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { db, storageEstimate } from '@/database/db'
import { useUI } from '@/store/ui'
import { cn, formatBytes, timeAgo } from '@/utils/id'
import { NAV_GROUPS, type NavItem } from './nav'
import { GUEST_LIMIT_EVENT, useAccount } from '@/services/account'
import { setConsent, startTelemetry, telemetryState } from '@/services/telemetry'
import { confirm } from '@/components/shared/Confirm'
import { PublishTemplateHost } from '@/features/community/PublishTemplate'
import { SyncDialogHost } from '@/features/sync/SyncDialog'
import { startSyncLoop } from '@/services/sync'
import { AnnouncementBar } from './AnnouncementBar'
import { CommandCentre } from './CommandCentre'
import { quickCreate } from './quickCreate'
import { BottomSheet } from '@/components/shared/ui'

function useStorage() {
  const [s, setS] = useState({ usage: 0, quota: 0, persisted: false })
  useEffect(() => {
    const tick = () => void storageEstimate().then(setS)
    tick()
    const id = setInterval(tick, 30000)
    return () => clearInterval(id)
  }, [])
  return s
}

/** The sidebar's one quiet button style: folding headings and the collapse control. */
const QUIET = 'press h-9 rounded-xl px-3 text-muted hover:bg-fg/5 hover:text-fg'

function Sidebar() {
  const { t } = useTranslation()
  const collapsed = useUI((s) => s.sidebarCollapsed)
  const navClosed = useUI((s) => s.navClosed)
  const set = useUI((s) => s.set)
  const lastBackupAt = useUI((s) => s.lastBackupAt)
  const storage = useStorage()
  const loc = useLocation()
  const inboxCount = useLiveQuery(() => db.inbox.where('status').equals('new').count(), [], 0)
  const account = useAccount()
  const isAdmin = account.user?.role === 'admin'
  const backupOld = !lastBackupAt || Date.now() - lastBackupAt > 7 * 86400000
  return (
    <aside className={cn('no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface/70 transition-[width] duration-300 ease-out wide:flex', collapsed ? 'w-[76px]' : 'w-[264px]')}>
      <div className={cn('flex h-16 items-center px-4', collapsed ? 'justify-center' : 'justify-between')}>
        <NavLink to="/app" aria-label="SheetEase home">{collapsed ? <LogoMark size={32} /> : <Wordmark />}</NavLink>
        {!collapsed && (
          <button className={cn(QUIET, 'grid place-items-center')} aria-label="Collapse sidebar" onClick={() => set({ sidebarCollapsed: true })}>
            <ChevronsLeft className="size-4" />
          </button>
        )}
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-3" aria-label="Main">
        {NAV_GROUPS.map((g, gi) => {
          // Folded groups keep the current page's link, so people always see where they are.
          // The narrow icon rail has no headings to unfold with, so it shows every link.
          const open = collapsed || !navClosed.includes(g.id)
          const isActive = (item: NavItem) => (item.end ? loc.pathname === item.to : loc.pathname.startsWith(item.to))
          return (
          <div key={g.id} className="mb-2">
            {collapsed ? (gi ? <div className="mx-3 my-2 h-px bg-line" /> : null) : (
              <button type="button" aria-expanded={open} aria-controls={'nav-' + g.id} onClick={() => set({ navClosed: open ? [...navClosed, g.id] : navClosed.filter((id) => id !== g.id) })} className={cn(QUIET, 'flex w-full items-center justify-between gap-2 text-left')}>
                <span className="eyebrow truncate !tracking-[0.08em] !text-inherit">{t('navGroup.' + g.id)}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {!open && g.items.some((i) => i.key === 'inbox') && inboxCount ? <span className="rounded-full bg-primary px-1.5 text-[12px] font-semibold text-primary-ink">{inboxCount}</span> : null}
                  <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-200', !open && '-rotate-90')} />
                </span>
              </button>
            )}
            <div id={'nav-' + g.id}>
            {g.items.filter((item) => (!item.adminOnly || isAdmin) && (open || isActive(item))).map((item) => {
              const active = isActive(item)
              return (
                <NavLink key={item.to} to={item.to} end={item.end} title={collapsed ? t('nav.' + item.key) : undefined} className={cn('press relative flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium', active ? 'text-primary' : 'text-muted hover:bg-fg/5 hover:text-fg', collapsed && 'justify-center px-0')}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-primary/10" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                  <item.icon className="relative size-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                  {!collapsed && <span className="relative truncate">{t('nav.' + item.key)}</span>}
                  {!collapsed && item.key === 'inbox' && inboxCount ? <span className="relative ml-auto rounded-full bg-primary px-1.5 text-[12px] font-semibold text-primary-ink">{inboxCount}</span> : null}
                </NavLink>
              )
            })}
            </div>
          </div>
          )
        })}
      </nav>
      <div className={cn('border-t border-line p-4 text-[12px]', collapsed && 'flex flex-col items-center gap-2')}>
        {collapsed ? (
          <button className={cn(QUIET, 'grid place-items-center')} aria-label="Expand sidebar" onClick={() => set({ sidebarCollapsed: false })}>
            <ChevronsRight className="size-4" />
          </button>
        ) : (
          <div className="flex flex-col gap-4">
            {account.hasBackend && (
              <NavLink to="/app/account" className="press -mx-1 flex items-center gap-3 rounded-xl px-1 hover:bg-fg/5">
                {account.user?.image ? <img src={account.user.image} alt="" className="size-7 rounded-full object-cover" referrerPolicy="no-referrer" /> : <span className="grid size-7 place-items-center rounded-full bg-primary text-[12px] font-bold text-primary-ink">{account.user ? account.user.name.slice(0, 1).toUpperCase() : 'G'}</span>}
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-fg">{account.user ? account.user.name : 'Guest'}</span><span className="block truncate text-faint">{account.user ? (isAdmin ? 'Super Admin' : 'Free account') : 'Sign in — it’s free'}</span></span>
              </NavLink>
            )}
            <div>
              <div className="mb-2 flex justify-between text-muted"><span>On-device storage</span><span className="tabular-nums">{formatBytes(storage.usage)}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-fg/8"><div className="h-full rounded-full bg-accent" style={{ width: `${storage.quota ? Math.max(2, (storage.usage / storage.quota) * 100) : 2}%` }} /></div>
            </div>
            <NavLink to="/app/backups" className={cn('flex items-center gap-2', backupOld ? 'text-warning' : 'text-success')}>
              <Cloud className="size-3.5" />
              {lastBackupAt ? `Backed up ${timeAgo(lastBackupAt)}` : 'No backup yet'}
            </NavLink>
          </div>
        )}
      </div>
    </aside>
  )
}

function Notifications() {
  const items = useLiveQuery(() => db.activity.orderBy('at').reverse().limit(8).toArray(), [], [])
  const nav = useNavigate()
  return (
    <GlassPopover>
      <GlassPopoverTrigger aria-label="Recent activity" className="w-12 !px-0">
        <Bell />
      </GlassPopoverTrigger>
      <GlassPopoverContent align="end">
        <GlassPopoverTitle>Recent activity</GlassPopoverTitle>
        <GlassPopoverDescription>Everything here happened on this device.</GlassPopoverDescription>
        <ul className="flex max-h-72 w-72 flex-col gap-1 overflow-y-auto">
          {items.length === 0 && <li className="py-3 text-sm opacity-70">Nothing yet. Create or import a workbook to begin.</li>}
          {items.map((a) => (
            <li key={a.id} className="rounded-xl px-2 py-1.5 text-sm">
              <div className="font-medium">{a.action}</div>
              <div className="truncate text-xs opacity-70">{a.detail} · {timeAgo(a.at)}</div>
            </li>
          ))}
        </ul>
        <GlassPopoverClose className="w-full" onClick={() => nav('/app/history')}>Open Version History</GlassPopoverClose>
      </GlassPopoverContent>
    </GlassPopover>
  )
}

function QuickCreateMenu({ size = 'lg' }: { size?: 'md' | 'lg' }) {
  const nav = useNavigate()
  return (
    <GlassDropdownMenu>
      {/* data-glass-fill: the kit paints the glass in the button's own background, as GlassButton's tinted material does. */}
      <GlassDropdownMenuTrigger data-glass-fill="" className={cn('!border-0 !bg-[#790B13] !px-5 !text-[#FFF0DC]', size === 'lg' && '!h-12')}>
        <Plus className="size-[18px]" />
        New
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent>
        <GlassDropdownMenuItem onSelect={() => quickCreate(nav, 'blank')}><FilePlus2 /> Blank workbook</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => quickCreate(nav, 'template')}><LayoutTemplate /> From a template</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => quickCreate(nav, 'import')}><Upload /> Import Excel / CSV</GlassDropdownMenuItem>
        <GlassDropdownMenuSeparator />
        <GlassDropdownMenuItem onSelect={() => quickCreate(nav, 'capture')}><Camera /> Scan & capture</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => quickCreate(nav, 'sentence')}><MessageSquareText /> Type it in plain words</GlassDropdownMenuItem>
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}

function TopBar() {
  const shield = useUI((s) => s.privacyShield)
  const set = useUI((s) => s.set)
  return (
    <header className="no-print sticky top-0 z-30 hidden h-[72px] items-center gap-3 border-b border-line bg-bg/80 px-6 backdrop-blur-xl wide:flex">
      <div className="max-w-[560px] min-w-0 flex-1">
        <CommandCentre />
      </div>
      <div className="ml-auto flex items-center gap-2">
        <GlassButton size="lg" aria-label={shield ? 'Turn Privacy Shield off' : 'Turn Privacy Shield on'} aria-pressed={shield} className={cn('w-12 !px-0', shield && 'text-[#A83B43]')} icon={<Shield />} onClick={() => set({ privacyShield: !shield })} />
        <Notifications />
        <ThemeToggle size="lg" />
        <QuickCreateMenu />
      </div>
    </header>
  )
}

function MobileHeader({ onSearch, editor }: { onSearch: () => void; editor: boolean }) {
  // In phone landscape the editor needs every row of height for the grid; it has its own back button.
  return (
    <header className={cn('no-print sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/85 px-4 pt-[calc(10px+var(--safe-top))] pb-2.5 backdrop-blur-xl wide:hidden', editor && 'short:hidden')}>
      <NavLink to="/app" aria-label="Home"><Wordmark /></NavLink>
      <div className="flex items-center gap-2">
        <GlassButton size="md" aria-label="Search" className="w-10 !px-0" icon={<Search />} onClick={onSearch} />
        <ThemeToggle size="md" />
      </div>
    </header>
  )
}

function MobileNav({ onCreate, createOpen }: { onCreate: () => void; createOpen: boolean }) {
  const { t } = useTranslation()
  const loc = useLocation()
  // "/app/" is Home too.
  const path = loc.pathname.replace(/\/+$/, '')
  const nav = useNavigate()
  const items = [
    { key: 'home', to: '/app', icon: <Home />, match: (p: string) => p === '/app' },
    { key: 'files', to: '/app/files', icon: <LayoutGrid />, match: (p: string) => p.startsWith('/app/files') || p.startsWith('/app/w/') },
    { key: 'create', to: '', icon: <Plus />, match: () => false },
    { key: 'ai', to: '/app/assistant', icon: <Sparkles />, match: (p: string) => p.startsWith('/app/assistant') },
    { key: 'more', to: '/app/more', icon: <MenuIcon />, match: (p: string) => !['/app', '/app/files', '/app/assistant'].includes(p) && !p.startsWith('/app/w/') && !p.startsWith('/app/files') },
  ]
  const activeIndex = items.findIndex((it) => it.match(path))
  return (
    <nav aria-label="Main" className={cn('no-print fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(10px,var(--safe-bottom))] wide:hidden', loc.pathname.startsWith('/app/w/') && 'short:hidden')}>
      <div className="nav-glass relative grid w-full max-w-[440px] grid-cols-5 rounded-3xl p-1.5">
        {/* The selected-tab bead glides between tabs (a spring-like curve; still with reduced motion). */}
        {activeIndex >= 0 && (
          <span
            aria-hidden
            className="nav-bead pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 rounded-2xl motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[cubic-bezier(0.34,1.4,0.64,1)]"
            style={{ width: 'calc((100% - 12px) / 5)', transform: `translateX(${activeIndex * 100}%)` }}
          />
        )}
        {items.map((it) => {
          const active = it.match(path)
          const create = it.key === 'create'
          return (
            <button
              key={it.key}
              type="button"
              aria-label={t('nav.' + it.key)}
              aria-current={active ? 'page' : undefined}
              aria-expanded={create ? createOpen : undefined}
              aria-haspopup={create ? 'menu' : undefined}
              onClick={() => (create ? onCreate() : nav(it.to))}
              className={cn(
                'press relative z-10 flex h-[52px] min-w-0 flex-col items-center justify-center gap-[3px] rounded-2xl text-[10.5px] leading-none font-semibold tracking-[0.01em] transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#A83B43]',
                active ? 'text-[#790B13] dark:text-[#FFD9DC]' : 'text-[#28090C]/70 dark:text-[#FFF0DC]/75',
              )}
            >
              {create ? (
                <span className={cn('grid size-[30px] place-items-center rounded-full bg-[#790B13] text-[#FFF0DC] shadow-[0_4px_12px_-2px_rgba(121,11,19,0.55),inset_0_1px_0_rgba(255,255,255,0.35)] transition-transform duration-300 [&_svg]:size-[18px]', createOpen && 'rotate-45')}>{it.icon}</span>
              ) : (
                <span className={cn('grid h-[30px] place-items-center transition-transform duration-300 [&_svg]:size-[22px] [&_svg]:stroke-[1.9]', active && '-translate-y-px')}>{it.icon}</span>
              )}
              <span className="max-w-full truncate px-0.5">{it.key === 'files' ? t('nav.filesShort') : t('nav.' + it.key)}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

function MobileSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[70] bg-bg/92 px-4 pt-[calc(16px+var(--safe-top))] backdrop-blur-xl wide:hidden" role="dialog" aria-label="Search">
      <div className="mb-4 flex justify-end">
        <GlassButton size="md" aria-label="Close search" className="w-10 !px-0" icon={<X />} onClick={onClose} />
      </div>
      <CommandCentre arrive onDone={onClose} />
    </div>
  )
}

function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate()
  const run = (fn: () => void) => { onClose(); fn() }
  const opts: { id: string; icon: ReactNode; title: string; sub: string; go: () => void }[] = [
    { id: 'blank', icon: <FilePlus2 />, title: 'New spreadsheet', sub: 'Start with your own columns', go: () => void quickCreate(nav, 'blank') },
    { id: 'import', icon: <Upload />, title: 'Import Excel', sub: '.xlsx or .csv, original kept unchanged', go: () => void quickCreate(nav, 'import') },
    { id: 'scan', icon: <Camera />, title: 'Scan document', sub: 'Photo, barcode or a printed page', go: () => void quickCreate(nav, 'capture') },
    { id: 'form', icon: <ClipboardList />, title: 'Create form', sub: 'Collect records with a simple form', go: () => nav('/app/forms') },
    { id: 'ai', icon: <Sparkles />, title: 'Generate using AI', sub: 'Say what you need, in any language', go: () => nav('/app/assistant') },
    { id: 'report', icon: <FileBarChart />, title: 'Create report', sub: 'Ask SheetEase to set up a report', go: () => nav('/app/assistant?ask=' + encodeURIComponent('Create a monthly sales report')) },
    { id: 'template', icon: <LayoutTemplate />, title: 'Use template', sub: 'Stock, sales, expenses, attendance…', go: () => void quickCreate(nav, 'template') },
  ]
  return (
    <BottomSheet open={open} onClose={onClose} title="Create">
      <div role="menu" aria-label="Create" className="grid grid-cols-1 gap-2 pb-2 min-[400px]:grid-cols-2">
        {opts.map((o, i) => (
          <button
            key={o.id}
            role="menuitem"
            onClick={() => run(o.go)}
            style={{ animationDelay: `${i * 35}ms` }}
            className={cn('create-item press flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-bg/40 p-3.5 text-left', i === opts.length - 1 && 'min-[400px]:col-span-2')}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary [&_svg]:size-5">{o.icon}</span>
            <span className="min-w-0"><span className="block text-[15px] leading-tight font-semibold">{o.title}</span><span className="block text-[12.5px] leading-snug text-muted">{o.sub}</span></span>
          </button>
        ))}
      </div>
    </BottomSheet>
  )
}

export default function AppLayout() {
  const loc = useLocation()
  const nav = useNavigate()
  const [search, setSearch] = useState(false)
  const [create, setCreate] = useState(false)
  const reduce = useUI((s) => s.reduceMotion || s.lightweight)
  // Keyboard: ⌘/Ctrl+K search, ⌘/Ctrl+Shift+N quick create (Universal Quick Create).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        const input = document.querySelector<HTMLInputElement>('header input[role="combobox"], header input[type="search"], header input')
        if (input && getComputedStyle(input).visibility !== 'hidden' && input.offsetParent) input.focus()
        else setSearch(true)
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        void quickCreate(nav, 'blank')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nav])
  // Accounts, opt-in statistics and the guest project limit.
  const refreshAccount = useAccount((s) => s.refresh)
  const hasBackend = useAccount((s) => s.hasBackend)
  const onboarded = useUI((s) => s.onboarded)
  useEffect(() => {
    void refreshAccount().then(() => { startTelemetry(); startSyncLoop() })
    const onFocus = () => { if (document.visibilityState === 'visible') void refreshAccount() }
    document.addEventListener('visibilitychange', onFocus)
    const onLimit = async (e: Event) => {
      const { limit } = (e as CustomEvent<{ limit: number }>).detail
      const go = await confirm({ title: `Guests can keep ${limit} active projects`, message: 'Create a free account to unlock unlimited projects, sync and sharing. Everything you’ve made stays exactly where it is. Or move a project to Recently Deleted to make room.', confirmLabel: 'Create free account' })
      if (go) nav('/app/account')
    }
    window.addEventListener(GUEST_LIMIT_EVENT, onLimit)
    return () => { document.removeEventListener('visibilitychange', onFocus); window.removeEventListener(GUEST_LIMIT_EVENT, onLimit) }
  }, [refreshAccount, nav])
  // Usage statistics are off until the person says yes. Asked with a quiet card, never a pop-up over their work.
  const [askConsent, setAskConsent] = useState(false)
  useEffect(() => {
    if (!hasBackend || !onboarded || telemetryState().consent !== null) return
    const t = setTimeout(() => setAskConsent(telemetryState().consent === null), 6000)
    return () => clearTimeout(t)
  }, [hasBackend, onboarded])
  const editor = loc.pathname.startsWith('/app/w/')
  // The page itself, not <Outlet/>: while a page fades out, <Outlet/> already shows the next one, so
  // every page was opened twice and a link to one record lost the record on the way.
  const outlet = useOutlet()
  return (
    // overflow-x: clip only trims paint: each Liquid Glass control draws its refraction on a
    // canvas a little larger than itself, and near the screen edge that halo widened the page
    // (the sideways drift on iPhone). Layout overflow is tested separately (e2e/mobile-strict.mjs).
    <div data-app-root className="flex min-h-dvh [overflow-x:clip]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <MobileHeader onSearch={() => setSearch(true)} editor={loc.pathname.startsWith('/app/w/')} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            key={loc.pathname.split('/').slice(0, 4).join('/')}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn('min-w-0 flex-1', editor ? '' : 'mx-auto w-full max-w-[1280px] px-4 pt-6 pb-[calc(108px+var(--safe-bottom))] wide:px-8 wide:pt-8 wide:pb-12')}
          >
            {!editor && <AnnouncementBar />}
            {outlet}
          </motion.main>
        </AnimatePresence>
      </div>
      <MobileNav onCreate={() => setCreate((v) => !v)} createOpen={create} />
      <MobileSearch open={search} onClose={() => setSearch(false)} />
      <CreateSheet open={create} onClose={() => setCreate(false)} />
      {/* Only on Home: anywhere else it would cover the buttons of what the person is doing. */}
      {askConsent && /^\/app\/?$/.test(loc.pathname) && <ConsentCard onDone={async (ok) => { setAskConsent(false); await setConsent(ok) }} />}
      <PublishTemplateHost />
      <SyncDialogHost />
    </div>
  )
}

function ConsentCard({ onDone }: { onDone: (ok: boolean) => void }) {
  return (
    <aside role="region" aria-label="Usage statistics" className="panel fixed right-4 bottom-24 z-40 max-w-sm p-4 max-sm:left-4 shadow-lift wide:bottom-6">
      <p className="text-[14px] font-semibold">Help make SheetEase better?</p>
      <p className="mt-1 text-[13px] text-muted">Share anonymous usage counts, like how many Excel files were exported today. Never file names, records, photos or anything you type. Change this any time in Account.</p>
      <div className="mt-3 flex gap-2">
        <GlassButton material="tinted" className="bg-[#790B13] text-[#FFF0DC]" onClick={() => onDone(true)}>Share counts</GlassButton>
        <GlassButton onClick={() => onDone(false)}>No thanks</GlassButton>
      </div>
    </aside>
  )
}
