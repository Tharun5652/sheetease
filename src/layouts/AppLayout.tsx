import { Bell, ChevronsLeft, ChevronsRight, Cloud, FilePlus2, Home, LayoutGrid, Menu as MenuIcon, Plus, Search, Shield, Sparkles, Upload, Camera, LayoutTemplate, MessageSquareText, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassPopover, GlassPopoverClose, GlassPopoverContent, GlassPopoverDescription, GlassPopoverTitle, GlassPopoverTrigger } from '@/components/liquid-glass/glass-popover'
import { Wordmark, LogoMark } from '@/components/shared/Logo'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { db, storageEstimate } from '@/database/db'
import { useUI } from '@/store/ui'
import { cn, formatBytes, timeAgo } from '@/utils/id'
import { NAV_GROUPS } from './nav'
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

function Sidebar() {
  const { t } = useTranslation()
  const collapsed = useUI((s) => s.sidebarCollapsed)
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
          <button className="btn-plain !h-8 !px-2 text-faint" aria-label="Collapse sidebar" onClick={() => set({ sidebarCollapsed: true })}>
            <ChevronsLeft className="size-4" />
          </button>
        )}
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-3" aria-label="Main">
        {NAV_GROUPS.map((g, gi) => (
          <div key={gi} className="mb-3">
            {g.label && !collapsed ? <p className="eyebrow px-3 pt-3 pb-1.5 !text-[10px] !text-faint">{g.label}</p> : gi ? <div className="mx-3 my-2 h-px bg-line" /> : null}
            {g.items.filter((item) => !item.adminOnly || isAdmin).map((item) => {
              const active = item.end ? loc.pathname === item.to : loc.pathname.startsWith(item.to)
              return (
                <NavLink key={item.to} to={item.to} end={item.end} title={collapsed ? t('nav.' + item.key) : undefined} className={cn('press relative flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium', active ? 'text-primary' : 'text-muted hover:bg-fg/5 hover:text-fg', collapsed && 'justify-center px-0')}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-primary/10" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                  <item.icon className="relative size-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                  {!collapsed && <span className="relative truncate">{t('nav.' + item.key)}</span>}
                  {!collapsed && item.key === 'inbox' && inboxCount ? <span className="relative ml-auto rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-ink">{inboxCount}</span> : null}
                </NavLink>
              )
            })}
          </div>
        ))}
      </nav>
      <div className={cn('border-t border-line p-3 text-[12px]', collapsed && 'flex flex-col items-center gap-2')}>
        {collapsed ? (
          <button className="btn-plain !h-8 !px-2 text-faint" aria-label="Expand sidebar" onClick={() => set({ sidebarCollapsed: false })}>
            <ChevronsRight className="size-4" />
          </button>
        ) : (
          <div className="space-y-2.5 px-1">
            {account.hasBackend && (
              <NavLink to="/app/account" className="press -mx-1 flex items-center gap-2 rounded-xl px-1 py-1 hover:bg-fg/5">
                {account.user?.image ? <img src={account.user.image} alt="" className="size-7 rounded-full object-cover" referrerPolicy="no-referrer" /> : <span className="grid size-7 place-items-center rounded-full bg-primary text-[12px] font-bold text-primary-ink">{account.user ? account.user.name.slice(0, 1).toUpperCase() : 'G'}</span>}
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-fg">{account.user ? account.user.name : 'Guest'}</span><span className="block truncate text-faint">{account.user ? (isAdmin ? 'Super Admin' : 'Free account') : 'Sign in — it’s free'}</span></span>
              </NavLink>
            )}
            <div>
              <div className="mb-1 flex justify-between text-muted"><span>On-device storage</span><span className="tabular-nums">{formatBytes(storage.usage)}</span></div>
              <div className="h-1 overflow-hidden rounded-full bg-fg/8"><div className="h-full rounded-full bg-accent" style={{ width: `${storage.quota ? Math.max(2, (storage.usage / storage.quota) * 100) : 2}%` }} /></div>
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
      <GlassDropdownMenuTrigger className={cn(size === 'lg' ? 'h-12 px-5 text-[15px]' : 'h-10 px-4 text-sm', 'bg-[#790B13] text-[#FFF0DC]')}>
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

function MobileHeader({ onSearch }: { onSearch: () => void }) {
  return (
    <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/85 px-4 pt-[calc(10px+var(--safe-top))] pb-2.5 backdrop-blur-xl wide:hidden">
      <NavLink to="/app" aria-label="Home"><Wordmark /></NavLink>
      <div className="flex items-center gap-2">
        <GlassButton size="md" aria-label="Search" className="w-10 !px-0" icon={<Search />} onClick={onSearch} />
        <ThemeToggle size="md" />
      </div>
    </header>
  )
}

function MobileNav({ onCreate }: { onCreate: () => void }) {
  const { t } = useTranslation()
  const loc = useLocation()
  const nav = useNavigate()
  const items = [
    { key: 'home', to: '/app', icon: <Home />, match: (p: string) => p === '/app' },
    { key: 'files', to: '/app/files', icon: <LayoutGrid />, match: (p: string) => p.startsWith('/app/files') || p.startsWith('/app/w/') },
    { key: 'create', to: '', icon: <Plus />, match: () => false },
    { key: 'ai', to: '/app/assistant', icon: <Sparkles />, match: (p: string) => p.startsWith('/app/assistant') },
    { key: 'more', to: '/app/more', icon: <MenuIcon />, match: (p: string) => !['/app', '/app/files', '/app/assistant'].includes(p) && !p.startsWith('/app/w/') && !p.startsWith('/app/files') },
  ]
  return (
    <nav aria-label="Main" className={cn('no-print fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(12px+var(--safe-bottom))] wide:hidden', loc.pathname.startsWith('/app/w/') && 'short:hidden')}>
      <GlassButtonGroup aria-label="Main navigation" size="lg" className="bg-[#FFFAF3]/80 text-[#28090C] shadow-lift dark:bg-[#2f070b]/80 dark:text-[#FFF0DC]">
        {items.map((it) => {
          const active = it.match(loc.pathname)
          return (
            <GlassButtonGroupItem
              key={it.key}
              aria-label={t('nav.' + it.key)}
              aria-current={active ? 'page' : undefined}
              onClick={() => (it.key === 'create' ? onCreate() : nav(it.to))}
              className={cn('flex !h-12 w-[62px] flex-col items-center justify-center gap-0.5 !px-0 text-[10px] font-semibold', active && 'text-[#A83B43]', it.key === 'create' && 'text-[#790B13] dark:text-[#E08A8F]')}
            >
              <span className={cn('[&_svg]:size-[20px]', active && 'scale-110 transition-transform')}>{it.icon}</span>
              <span>{it.key === 'files' ? t('nav.filesShort') : t('nav.' + it.key)}</span>
            </GlassButtonGroupItem>
          )
        })}
      </GlassButtonGroup>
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
  const go = (k: Parameters<typeof quickCreate>[1]) => { onClose(); void quickCreate(nav, k) }
  const opts: { k: Parameters<typeof quickCreate>[1]; icon: ReactNode; title: string; sub: string }[] = [
    { k: 'capture', icon: <Camera />, title: 'Scan & capture', sub: 'Photo, barcode or a document' },
    { k: 'sentence', icon: <MessageSquareText />, title: 'Say or type it', sub: '“5 teddy bears at 499, damaged”' },
    { k: 'template', icon: <LayoutTemplate />, title: 'From a template', sub: 'Stock, sales, expenses, attendance…' },
    { k: 'blank', icon: <FilePlus2 />, title: 'Blank workbook', sub: 'Start with your own columns' },
    { k: 'import', icon: <Upload />, title: 'Import Excel / CSV', sub: 'Your original file is kept unchanged' },
  ]
  return (
    <BottomSheet open={open} onClose={onClose} title="Create">
      <div className="grid gap-2 pb-2">
        {opts.map((o) => (
          <button key={o.k} onClick={() => go(o.k)} className="press flex items-center gap-4 rounded-2xl border border-line bg-bg/40 p-4 text-left">
            <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary [&_svg]:size-5">{o.icon}</span>
            <span><span className="block font-semibold">{o.title}</span><span className="block text-[13px] text-muted">{o.sub}</span></span>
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
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <MobileHeader onSearch={() => setSearch(true)} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            key={loc.pathname.split('/').slice(0, 4).join('/')}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn('min-w-0 flex-1', editor ? '' : 'mx-auto w-full max-w-[1280px] px-4 pt-6 pb-32 wide:px-8 wide:pt-8 wide:pb-12')}
          >
            {!editor && <AnnouncementBar />}
            <Outlet />
          </motion.main>
        </AnimatePresence>
      </div>
      <MobileNav onCreate={() => setCreate(true)} />
      <MobileSearch open={search} onClose={() => setSearch(false)} />
      <CreateSheet open={create} onClose={() => setCreate(false)} />
      {askConsent && <ConsentCard onDone={async (ok) => { setAskConsent(false); await setConsent(ok) }} />}
      <PublishTemplateHost />
      <SyncDialogHost />
    </div>
  )
}

function ConsentCard({ onDone }: { onDone: (ok: boolean) => void }) {
  return (
    <aside role="region" aria-label="Usage statistics" className="panel fixed right-4 bottom-24 z-40 max-w-sm p-4 shadow-lift wide:bottom-6">
      <p className="text-[14px] font-semibold">Help make SheetEase better?</p>
      <p className="mt-1 text-[13px] text-muted">Share anonymous usage counts, like how many Excel files were exported today. Never file names, records, photos or anything you type. Change this any time in Account.</p>
      <div className="mt-3 flex gap-2">
        <button className="btn-plain bg-primary !text-primary-ink" onClick={() => onDone(true)}>Share counts</button>
        <button className="btn-plain border border-line" onClick={() => onDone(false)}>No thanks</button>
      </div>
    </aside>
  )
}
