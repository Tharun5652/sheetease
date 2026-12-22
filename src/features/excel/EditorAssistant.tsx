// Ask SheetEase inside the editor: a floating button that opens the assistant as a bottom sheet
// on phones and a side panel on wider screens, working on the sheet that is open. Same engine and
// safety as the Assistant page: one preview (also for several steps), Apply, a saved version, Undo.
import { Brain, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/database/db'
import { clientFeatureBlocked, useAccount } from '@/services/account'
import type { Workbook } from '@/types'
import { cn } from '@/utils/id'

const Command = lazy(() => import('@/features/ai/Command').then((m) => ({ default: m.Command })))

export function EditorAssistant({ wb, sheetId }: { wb: Workbook; sheetId: string }) {
  const [open, setOpen] = useState(false)
  useAccount((s) => s.config)
  const blocked = clientFeatureBlocked('ai-assistant')
  const workbooks = useLiveQuery(() => (open ? db.workbooks.filter((w) => !w.deletedAt).toArray() : Promise.resolve([] as Workbook[])), [open], [] as Workbook[])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])
  if (blocked) return null
  return (
    <>
      <button type="button" data-testid="editor-ask" aria-label="Ask SheetEase" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className={cn('no-print press fixed right-4 z-40 flex h-12 items-center gap-2 rounded-full bg-[#790B13] px-4 text-[14px] font-semibold text-[#FFF0DC] shadow-[0_8px_24px_rgb(69_6_9/.35)]',
          // Above the bottom bar, the sheet tabs and the sentence box, so it never covers a control;
          // in phone landscape (no bottom bar) a small round button beside the sheet tabs.
          'bottom-[calc(196px+var(--safe-bottom))] wide:right-6 wide:bottom-[128px] short:bottom-[calc(8px+var(--safe-bottom))] short:h-11 short:w-11 short:justify-center short:px-0', open && 'narrow:hidden')}>
        <Brain className="size-5" /> <span className="max-[359px]:sr-only short:sr-only">Ask</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40 bg-black/25 wide:hidden" onClick={() => setOpen(false)} aria-hidden />
          <section role="dialog" aria-label="Ask SheetEase" data-testid="editor-assistant"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col rounded-t-[28px] border border-line bg-bg pb-[var(--safe-bottom)] shadow-2xl wide:inset-x-auto wide:top-[72px] wide:right-0 wide:bottom-0 wide:max-h-none wide:w-[420px] wide:rounded-none wide:rounded-l-[24px]">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <Brain className="size-5 text-accent" />
              <p className="min-w-0 flex-1 truncate font-semibold">Ask SheetEase <span className="font-normal text-muted">· {wb.name}</span></p>
              <button type="button" className="btn-plain !h-9 !px-2" aria-label="Close" onClick={() => setOpen(false)}><X className="size-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
              <Suspense fallback={<p className="text-muted">Loading…</p>}><Command compact wb={wb} sheetId={sheetId} workbooks={workbooks.length ? workbooks : [wb]} /></Suspense>
              <p className="mt-4 text-[12px] text-muted">Runs on this device. Say several steps at once with “then”. Nothing changes until you press Apply, and a version is saved first.</p>
            </div>
          </section>
        </>
      )}
    </>
  )
}
