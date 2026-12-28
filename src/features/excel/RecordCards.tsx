import { AlertTriangle, Plus } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useMemo, useRef } from 'react'
import type { Column, Row, Sheet, Workbook } from '@/types'
import { computeSheet, formatValue } from '@/engines/formula'
import { attachmentIds } from '@/database/repo'
import { PhotoThumb } from './PhotoThumb'
import { useUI } from '@/store/ui'
import { cn } from '@/utils/id'

/** Mobile-friendly record list: one card per record, swipe-free and thumb-reachable. */
export function RecordCards({ sheet, wb, rows, onOpen, onNew, selected, onToggleSelect }: { sheet: Sheet; wb: Workbook; rows: Row[]; onOpen: (id: string) => void; onNew: () => void; selected: Set<string>; onToggleSelect: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const computed = useMemo(() => computeSheet(sheet, wb), [sheet, wb])
  const idx = useMemo(() => new Map(sheet.rows.map((r, i) => [r.id, i])), [sheet.rows])
  const shield = useUI((s) => s.privacyShield)
  const photoCol = sheet.columns.find((c) => c.type === 'photo')
  // The heading of a card: the text column every record must have (item, customer, …), else the first text column.
  const texts = sheet.columns.filter((c) => c.type === 'text')
  const usual = texts.find((c) => c.required) ?? texts[0] ?? sheet.columns[0]
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => ref.current, estimateSize: () => 112, overscan: 6 })
  return (
    <div ref={ref} className="scrollbar-thin h-full overflow-y-auto px-3 py-3 md:px-5">
      <button onClick={onNew} className="press mb-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong py-3.5 text-[14px] font-medium text-accent">
        <Plus className="size-4" /> New record
      </button>
      {rows.length === 0 && <p className="py-10 text-center text-muted">No records{sheet.rows.length ? ' match' : ' yet'}.</p>}
      <div style={{ height: v.getTotalSize() }} className="relative">
        {v.getVirtualItems().map((it) => {
          const r = rows[it.index]
          const vals = computed.values[idx.get(r.id)!] ?? []
          const photo = photoCol ? attachmentIds(r.cells[photoCol.id])[0] : undefined
          const filled = (c?: Column) => !!c && !['', null, undefined].includes(vals[sheet.columns.indexOf(c)] as string | null | undefined)
          const title = filled(usual) ? usual : texts.find(filled) ?? usual
          const shown = sheet.columns.filter((c) => c.id !== title?.id && c.type !== 'photo').slice(0, 4)
          return (
            <div key={r.id} ref={v.measureElement} data-index={it.index} className="absolute inset-x-0 pb-2.5" style={{ transform: `translateY(${it.start}px)` }}>
              <div className={cn('panel flex gap-3 p-3.5', selected.has(r.id) && 'ring-2 ring-accent')}>
                <input type="checkbox" aria-label="Select record" className="mt-1 size-4 shrink-0 accent-[#790B13]" checked={selected.has(r.id)} onChange={() => onToggleSelect(r.id)} />
                <button className="flex min-w-0 flex-1 gap-3 text-left" onClick={() => onOpen(r.id)}>
                  {photo && <PhotoThumb id={photo} className="size-16 rounded-xl" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <span className="truncate">{title ? formatValue(vals[sheet.columns.indexOf(title)], title) || 'Untitled' : 'Record'}</span>
                      {r.unverified?.length ? <AlertTriangle className="size-3.5 shrink-0 text-warning" /> : null}
                    </span>
                    <span className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12.5px]">
                      {shown.map((c) => (
                        <span key={c.id} className="min-w-0 truncate" data-confidential={c.confidential && shield ? 'true' : undefined}>
                          <span className="text-faint">{c.name}: </span>
                          <span className="text-muted">{formatValue(vals[sheet.columns.indexOf(c)], c) || '—'}</span>
                        </span>
                      ))}
                    </span>
                  </span>
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
