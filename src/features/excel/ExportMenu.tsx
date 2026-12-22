import { Download, FileSpreadsheet, FileText, Printer, Share2, Table2, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuLabel, GlassMenuGroup, GlassMenuSeparator, GlassMenuSub, GlassMenuSubContent, GlassMenuSubTrigger, GlassMenuTrigger } from '@/components/liquid-glass/glass-menu'
import { db } from '@/database/db'
import type { ExportProfile, Sheet, Workbook } from '@/types'
import { exportCsv, exportPdf, exportXlsx } from '@/services/workflows'
import { canShareFiles } from '@/services/files'
import { notify, errorMessage } from '@/components/shared/notify'
import { Progress } from '@/components/shared/ui'

export function ExportMenu({ wb, sheet }: { wb: Workbook; sheet: Sheet }) {
  const profiles = useLiveQuery(() => db.profiles.toArray(), [], [])
  const [progress, setProgress] = useState<number | null>(null)
  const abort = useRef<AbortController | null>(null)
  const share = canShareFiles()
  const xlsx = async (profile?: ExportProfile, how: 'download' | 'share' = 'download') => {
    abort.current = new AbortController()
    setProgress(0)
    try {
      await exportXlsx(wb, { profile, how, signal: abort.current.signal, onProgress: (d, t) => setProgress(t ? d / t : 1) })
      notify.success('Excel file ready', `${wb.name}.xlsx${profile ? ` · ${profile.name}` : ''}`)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify.error('Export failed', errorMessage(e))
      else notify.info('Export cancelled')
    } finally {
      setProgress(null)
    }
  }
  const pdf = (profile?: ExportProfile, how: 'download' | 'share' = 'download') => notify.promise(exportPdf(wb, { profile, how }), { loading: 'Building PDF report…', success: 'PDF ready' })
  return (
    <>
      <GlassMenu>
        <GlassMenuTrigger aria-label="Export" className="h-10 shrink-0 px-3 text-sm bg-[#790B13] text-[#FFF0DC] min-[400px]:px-4">
          <Download className="size-4" /> <span className="max-[399px]:sr-only">Export</span>
        </GlassMenuTrigger>
        <GlassMenuContent side="bottom" align="end">
          <GlassMenuItem onSelect={() => xlsx()}><FileSpreadsheet /> Excel workbook (.xlsx)</GlassMenuItem>
          <GlassMenuItem onSelect={() => pdf()}><FileText /> PDF report</GlassMenuItem>
          <GlassMenuItem onSelect={() => exportCsv(wb, sheet)}><Table2 /> CSV of “{sheet.name}”</GlassMenuItem>
          <GlassMenuItem onSelect={() => window.print()}><Printer /> Print</GlassMenuItem>
          {share && (
            <GlassMenuSub>
              <GlassMenuSubTrigger><Share2 /> Share</GlassMenuSubTrigger>
              <GlassMenuSubContent>
                <GlassMenuItem onSelect={() => xlsx(undefined, 'share')}>Share Excel file</GlassMenuItem>
                <GlassMenuItem onSelect={() => pdf(undefined, 'share')}>Share PDF</GlassMenuItem>
              </GlassMenuSubContent>
            </GlassMenuSub>
          )}
          {profiles.length > 0 && (
            <>
              <GlassMenuSeparator />
              <GlassMenuGroup>
                <GlassMenuLabel>Export profiles</GlassMenuLabel>
                {profiles.map((p) => (
                  <GlassMenuSub key={p.id}>
                    <GlassMenuSubTrigger>{p.name}</GlassMenuSubTrigger>
                    <GlassMenuSubContent>
                      <GlassMenuItem onSelect={() => xlsx(p)}>Excel</GlassMenuItem>
                      <GlassMenuItem onSelect={() => pdf(p)}>PDF</GlassMenuItem>
                    </GlassMenuSubContent>
                  </GlassMenuSub>
                ))}
              </GlassMenuGroup>
            </>
          )}
        </GlassMenuContent>
      </GlassMenu>
      {progress !== null && (
        <div className="fixed right-6 bottom-24 z-50 w-72 rounded-2xl border border-line bg-surface p-4 shadow-lift wide:bottom-6" role="status">
          <div className="mb-2 flex items-center justify-between text-[14px] font-medium">
            <span>Building Excel file… {Math.round(progress * 100)}%</span>
            <button className="btn-plain !h-7 !px-1.5" aria-label="Cancel export" onClick={() => abort.current?.abort()}><X className="size-4" /></button>
          </div>
          <Progress value={progress} label="Export progress" />
        </div>
      )}
    </>
  )
}

/** Exports started from the ribbon's File tab. */
export async function downloadExport(wb: Workbook, sheet: Sheet, kind: 'xlsx' | 'pdf' | 'csv') {
  try {
    if (kind === 'xlsx') { await notify.promise(exportXlsx(wb, {}), { loading: 'Building Excel file…', success: 'Excel file ready' }) }
    else if (kind === 'pdf') await notify.promise(exportPdf(wb, {}), { loading: 'Building PDF…', success: 'PDF ready' })
    else await exportCsv(wb, sheet)
  } catch (e) {
    notify.error('Export failed', errorMessage(e))
  }
}
