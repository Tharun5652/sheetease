import { Cloud, Share2, Copy, Download, FileSpreadsheet, FileText, LayoutGrid, List, MoreHorizontal, Pencil, Pin, PinOff, RotateCcw, Star, StarOff, Trash2, Upload, FilePlus2 } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Fuse from 'fuse.js'
import { GlassButton } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import { GlassSelect } from '@/components/shared/Select'
import { GlassInput } from '@/components/shared/Input'
import { db } from '@/database/db'
import { duplicateWorkbook, moveToTrash, purgeWorkbook, restoreFromTrash } from '@/database/repo'
import type { Workbook } from '@/types'
import { Empty, PageHeader, Pill, Skeleton } from '@/components/shared/ui'
import { confirm } from '@/components/shared/Confirm'
import { prompt } from '@/components/shared/Prompt'
import { notify, errorMessage } from '@/components/shared/notify'
import { exportPdf, exportXlsx } from '@/services/workflows'
import { quickCreate } from '@/layouts/quickCreate'
import { timeAgo } from '@/utils/id'
import { openPublishTemplate } from '@/features/community/PublishTemplate'
import { openSyncDialog } from '@/features/sync/SyncDialog'
import { SharedWithYou } from '@/features/sync/SharedWithYou'

export function WorkbookMenu({ wb }: { wb: Workbook }) {
  const nav = useNavigate()
  const rename = async () => {
    const name = await prompt({ title: 'Rename Workbook', label: 'Workbook name', value: wb.name })
    if (name) await db.workbooks.update(wb.id, { name, updatedAt: Date.now() })
  }
  const del = async () => {
    await moveToTrash(wb.id)
    notify.success('Moved to Recently Deleted', wb.name, { label: 'Undo', onAction: () => restoreFromTrash(wb.id) })
  }
  return (
    <GlassDropdownMenu>
      <GlassDropdownMenuTrigger aria-label={`Actions for ${wb.name}`} className="w-10 !px-0" onClick={(e) => e.stopPropagation()}>
        <MoreHorizontal className="size-4" />
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent>
        <GlassDropdownMenuItem onSelect={() => nav(`/app/w/${wb.id}`)}><FileSpreadsheet /> Open</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={rename}><Pencil /> Rename</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => db.workbooks.update(wb.id, { pinned: !wb.pinned })}>{wb.pinned ? <PinOff /> : <Pin />} {wb.pinned ? 'Unpin' : 'Pin to Home'}</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => db.workbooks.update(wb.id, { favourite: !wb.favourite })}>{wb.favourite ? <StarOff /> : <Star />} {wb.favourite ? 'Remove favourite' : 'Add to favourites'}</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={async () => { const c = await duplicateWorkbook(wb); notify.success('Duplicated', c.name) }}><Copy /> Duplicate</GlassDropdownMenuItem>
        <GlassDropdownMenuSeparator />
        <GlassDropdownMenuItem onSelect={() => notify.promise(exportXlsx(wb), { loading: 'Building Excel file…', success: 'Excel file ready' })}><Download /> Export Excel</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => notify.promise(exportPdf(wb), { loading: 'Building PDF…', success: 'PDF ready' })}><FileText /> Export PDF</GlassDropdownMenuItem>
        <GlassDropdownMenuSeparator />
        <GlassDropdownMenuItem onSelect={() => openSyncDialog(wb.id)}><Cloud /> {wb.sync ? 'Sync and sharing…' : 'Sync or share…'}</GlassDropdownMenuItem>
        <GlassDropdownMenuItem onSelect={() => openPublishTemplate(wb)}><Share2 /> Share as community template</GlassDropdownMenuItem>
        <GlassDropdownMenuSeparator />
        <GlassDropdownMenuItem destructive onSelect={del}><Trash2 /> Move to Recently Deleted</GlassDropdownMenuItem>
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}

export function WorkbookCard({ wb }: { wb: Workbook }) {
  const records = wb.sheets.reduce((n, s) => n + s.rows.length, 0)
  const sheet = wb.sheets[0]
  return (
    <div className="panel group relative overflow-hidden p-4 transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lift">
      <Link to={`/app/w/${wb.id}`} className="absolute inset-0" aria-label={`Open ${wb.name}`} />
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-xl">{wb.emoji ?? '📄'}</span>
          <div className="min-w-0">
            <p className="truncate font-semibold">{wb.name}</p>
            <p className="text-[12px] text-muted">{records.toLocaleString('en-IN')} records · {wb.sheets.length} sheet{wb.sheets.length > 1 ? 's' : ''} · {timeAgo(wb.updatedAt)}</p>
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-1">
          {wb.sync && <Cloud className="size-4 text-primary" aria-label={wb.sync.role === 'owner' ? 'Synced' : 'Shared with you'} />}
          {wb.favourite && <Star className="size-4 fill-[#D4B58C] text-[#D4B58C]" aria-label="Favourite" />}
          <WorkbookMenu wb={wb} />
        </div>
      </div>
      {/* A miniature of the first sheet: its real column names. */}
      <div className="mt-4 overflow-hidden rounded-lg border border-line text-[12px]">
        <div className="flex bg-primary/8 font-semibold text-primary">
          {sheet?.columns.slice(0, 4).map((c) => <span key={c.id} className="flex-1 truncate border-r border-line px-2 py-1.5 last:border-0">{c.name}</span>)}
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="flex border-t border-line text-muted">
            {sheet?.columns.slice(0, 4).map((c) => {
              const v = sheet.rows[i]?.cells[c.id]
              return <span key={c.id} className="flex-1 truncate border-r border-line px-2 py-1.5 last:border-0">{v === null || v === undefined || String(v).startsWith('att:') || String(v).startsWith('=') ? '\u00a0' : String(v)}</span>
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

type Tab = 'all' | 'favourites' | 'pinned' | 'trash'
type Sort = 'updated' | 'name' | 'records' | 'created'

export default function Files({ mode }: { mode: 'files' | 'workspace' }) {
  const nav = useNavigate()
  const [tab, setTab] = useState<Tab>('all')
  const [view, setView] = useState<'grid' | 'list'>(mode === 'workspace' ? 'grid' : 'list')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('updated')
  const all = useLiveQuery(() => db.workbooks.toArray(), [])
  const list = useMemo(() => {
    if (!all) return null
    let l = all.filter((w) => (tab === 'trash' ? !!w.deletedAt : !w.deletedAt))
    if (tab === 'favourites') l = l.filter((w) => w.favourite)
    if (tab === 'pinned') l = l.filter((w) => w.pinned)
    if (q.trim()) l = new Fuse(l, { keys: ['name', 'sheets.name', 'sheets.columns.name'], threshold: 0.4 }).search(q).map((r) => r.item)
    else l.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'records' ? count(b) - count(a) : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt))
    return l
  }, [all, tab, q, sort])

  const emptyTrash = async () => {
    const trash = all?.filter((w) => w.deletedAt) ?? []
    if (!trash.length) return
    if (!(await confirm({ title: 'Delete these workbooks forever?', message: `${trash.length} workbook${trash.length > 1 ? 's' : ''} and their photos and history will be removed from this device. This can’t be undone.`, confirmLabel: 'Delete forever', slide: true }))) return
    try {
      for (const w of trash) await purgeWorkbook(w.id)
      notify.success('Recently Deleted is empty')
    } catch (e) {
      notify.error('Could not delete', errorMessage(e))
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={mode === 'workspace' ? 'My Workspace' : 'Excel Files'}
        title={mode === 'workspace' ? 'Everything you’re working on' : 'Your workbooks'}
        subtitle="Every workbook is stored on this device and exports as a real .xlsx file."
        actions={
          <>
            <GlassButton size="lg" className="!px-5" icon={<Upload />} iconPosition="start" onClick={() => quickCreate(nav, 'import')}>Import</GlassButton>
            <GlassButton size="lg" material="tinted" className="bg-[#790B13] !px-5 text-[#FFF0DC]" icon={<FilePlus2 />} iconPosition="start" onClick={() => quickCreate(nav, 'blank')}>New workbook</GlassButton>
          </>
        }
      />
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center">
        {/* The tabs size themselves to this box, so beside the filter it needs a width of its own. */}
        <div className="min-w-0 xl:w-[430px] xl:shrink-0">
          <AdaptiveTabs<Tab> aria-label="Filter workbooks" size="lg" value={tab} onValueChange={setTab} options={[{ value: 'all', label: 'All' }, { value: 'favourites', label: 'Favourites' }, { value: 'pinned', label: 'Pinned' }, { value: 'trash', label: 'Recently deleted' }]} />
        </div>
        <div className="flex flex-1 items-center gap-2 xl:justify-end">
          <div className="min-w-0 flex-1 xl:max-w-xs"><GlassInput size="lg" placeholder="Filter by name or column" value={q} onValueChange={(v: string) => setQ(v)} aria-label="Filter workbooks" clearLabel="Clear filter" /></div>
          <GlassSelect label="Sort" className="!hidden !w-auto shrink-0 !flex-row items-center sm:!flex [&_[data-glass-host]]:w-44" value={sort} onValueChange={(v) => setSort((v as Sort) ?? 'updated')} options={[{ value: 'updated', label: 'Last edited' }, { value: 'created', label: 'Date created' }, { value: 'name', label: 'Name' }, { value: 'records', label: 'Most records' }]} />
          <GlassButton size="lg" className="w-12 shrink-0 !px-0" aria-label={view === 'grid' ? 'Show as list' : 'Show as grid'} icon={view === 'grid' ? <List /> : <LayoutGrid />} onClick={() => setView(view === 'grid' ? 'list' : 'grid')} />
        </div>
      </div>
      {tab === 'all' && <SharedWithYou />}
      {tab === 'trash' && (list?.length ?? 0) > 0 && (
        <div className="panel mb-4 flex flex-wrap items-center justify-between gap-3 p-4 text-[14px]">
          <span className="text-muted">Workbooks here can be restored with their photos and history.</span>
          <button className="btn-plain text-danger" onClick={emptyTrash}><Trash2 className="size-4" /> Empty Recently Deleted</button>
        </div>
      )}
      {!list ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : list.length === 0 ? (
        <Empty icon={tab === 'trash' ? <Trash2 /> : <FileSpreadsheet />} title={tab === 'trash' ? 'Nothing recently deleted' : q ? 'No matches' : 'No workbooks yet'} action={tab === 'all' && !q ? <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" onClick={() => nav('/app/templates')}>Start from a template</GlassButton> : undefined}>
          {tab === 'trash' ? 'Deleted workbooks appear here and can be restored.' : q ? 'Try another word.' : 'Create one from a template or import an Excel file.'}
        </Empty>
      ) : tab === 'trash' ? (
        <ul className="panel divide-y divide-line">
          {list.map((w) => (
            <li key={w.id} className="flex items-center gap-3 p-4">
              <span className="text-xl">{w.emoji ?? '📄'}</span>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{w.name}</p><p className="text-[12px] text-muted">Deleted {timeAgo(w.deletedAt!)}</p></div>
              <button className="btn-plain" onClick={() => restoreFromTrash(w.id)}><RotateCcw className="size-4" /> Restore</button>
            </li>
          ))}
        </ul>
      ) : view === 'grid' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((w, i) => <div key={w.id} className="rise-in" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}><WorkbookCard wb={w} /></div>)}</div>
      ) : (
        <div className="panel overflow-hidden">
          <table className="w-full table-fixed text-[14px]">
            <thead className="bg-fg/4 text-left text-[12px] text-muted">
              <tr><th className="px-4 py-2.5 font-medium sm:w-1/2 lg:w-2/5">Name</th><th className="hidden px-4 py-2.5 font-medium sm:table-cell md:w-1/5">Records</th><th className="hidden px-4 py-2.5 font-medium md:table-cell">Edited</th><th className="w-14" /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((w) => (
                <tr key={w.id} className="cursor-pointer hover:bg-fg/3" onClick={() => nav(`/app/w/${w.id}`)}>
                  <td className="px-4 py-3"><span className="flex items-center gap-3"><span className="text-lg">{w.emoji ?? '📄'}</span><span className="min-w-0 truncate font-medium">{w.name}</span>{w.pinned && <Pill tone="brand">Pinned</Pill>}{w.favourite && <Star className="size-3.5 fill-[#D4B58C] text-[#D4B58C]" />}</span></td>
                  <td className="hidden px-4 py-3 text-muted tabular-nums sm:table-cell">{count(w).toLocaleString('en-IN')}</td>
                  <td className="hidden px-4 py-3 whitespace-nowrap text-muted md:table-cell">{timeAgo(w.updatedAt)}</td>
                  <td className="px-2 py-2 text-base" onClick={(e) => e.stopPropagation()}><WorkbookMenu wb={w} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

const count = (w: Workbook) => w.sheets.reduce((n, s) => n + s.rows.length, 0)
