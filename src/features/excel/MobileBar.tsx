// Spreadsheet tools for phones: the everyday commands in one row that scrolls sideways, and a
// switch that opens the full ribbon under it.
import { Bold, ChevronDown, ChevronUp, Copy, ClipboardPaste, Eraser, IndianRupee, Maximize2, PaintBucket, Percent, Redo2, Rows3, Sigma, Trash2, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Workbook } from '@/types'
import { cn, colLetter } from '@/utils/id'
import { notify } from '@/components/shared/notify'
import { useEditor } from '@/store/editor'
import * as ops from './ops'

const FILLS = ['#FCEBC5', '#D7EBD0', '#F8D7D3', '#FFF0DC', '#D6E4F0', '#790B13']

function Tool({ label, icon, onClick, active, disabled }: { label: string; icon: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} title={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className={cn('press grid h-10 min-w-10 shrink-0 place-items-center rounded-xl hover:bg-primary/10 disabled:opacity-35 [&_svg]:size-[18px]', active && 'bg-primary/15 text-primary')}>{icon}</button>
  )
}

/** Put =SUM(…) in the first empty cell under the selected numbers (or under the column, from one cell). */
export function sumBelow(ctx: ops.Ctx) {
  const { sheet, rows, sel } = ctx
  if (!sel) return
  const one = sel.r1 === sel.r2
  const col = sheet.columns[sel.c1]
  if (!col || col.type === 'formula' || col.type === 'photo') return void notify.info('Choose a number column first', 'Calculated columns have their own total in the totals row.')
  const at = (r: number) => sheet.rows.findIndex((x) => x.id === rows[r]?.id)
  const filled = (r: number) => { const v = rows[r]?.cells[col.id]; return v !== null && v !== undefined && v !== '' }
  let from = sel.r1, to = sel.r2, target = sel.r2 + 1
  if (one) { target = filled(sel.r1) ? sel.r1 + 1 : sel.r1; to = target - 1; from = to; while (from > 0 && filled(from - 1)) from-- }
  if (to < 0 || !filled(from)) return void notify.info('Select the numbers to add', 'Tap the first cell, then “Select a range”, then the last cell.')
  const a = at(from), b = at(to)
  if (b - a !== to - from) return void notify.info('Clear the sort and filters first', 'A sum needs its cells one below the other.')
  const formula = `=SUM(${colLetter(sel.c1)}${a + 2}:${colLetter(sel.c1)}${b + 2})`
  const row = rows[target]
  if (row && filled(target)) return void notify.info('The cell below is not empty', 'Clear it, or insert a row first.')
  if (ops.blocked(sheet, row ? [row.id] : [], [col.id])) return
  if (row) useEditor.getState().setCell(row.id, col.id, formula)
  else useEditor.getState().addRows([ops.rowWith({ [col.id]: formula })], 'Sum')
}

export function MobileBar({ ctx, wb, canUndo, canRedo, undo, redo, ranging, setRanging, onDeleteRows, full, setFull }: { ctx: ops.Ctx; wb: Workbook; canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void; ranging: boolean; setRanging: (on: boolean) => void; onDeleteRows: () => void; full: boolean; setFull: (on: boolean) => void }) {
  const [fills, setFills] = useState(false)
  const st = ops.styleAtActive(ctx)
  const none = !ctx.sel
  const money = '"₹"#,##0.00'
  return (
    <div className="no-print border-b border-line">
      <div className="flex items-center">
        <div role="toolbar" aria-label="Cell tools" data-hscroll className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-2 py-1">
          <Tool label="Undo" icon={<Undo2 />} onClick={undo} disabled={!canUndo} />
          <Tool label="Redo" icon={<Redo2 />} onClick={redo} disabled={!canRedo} />
          <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-line" />
          <Tool label="Select a range" icon={<Maximize2 />} active={ranging} disabled={none} onClick={() => { setRanging(!ranging); if (!ranging) notify.info('Tap the last cell of the range') }} />
          <Tool label="Bold" icon={<Bold />} active={!!st.bold} disabled={none} onClick={() => ops.toggle(ctx, 'bold')} />
          <Tool label="Cell colour" icon={<PaintBucket />} active={fills} disabled={none} onClick={() => setFills(!fills)} />
          <Tool label="Show as rupees" icon={<IndianRupee />} active={st.numFmt === money} disabled={none} onClick={() => ops.format(ctx, { numFmt: st.numFmt === money ? undefined : money }, 'Currency')} />
          <Tool label="Show as percent" icon={<Percent />} active={st.numFmt === '0%'} disabled={none} onClick={() => ops.format(ctx, { numFmt: st.numFmt === '0%' ? undefined : '0%' }, 'Percent')} />
          <Tool label="Sum" icon={<Sigma />} disabled={none} onClick={() => sumBelow(ctx)} />
          <Tool label="Insert row below" icon={<Rows3 />} disabled={none} onClick={() => ops.insertRowsAt(ctx, 'below')} />
          <Tool label="Delete row" icon={<Trash2 />} disabled={none} onClick={onDeleteRows} />
          <Tool label="Copy" icon={<Copy />} disabled={none} onClick={() => { if (ops.copy(ctx, false, wb) !== null) notify.success('Copied') }} />
          <Tool label="Paste" icon={<ClipboardPaste />} disabled={none} onClick={() => { if (!ops.pasteInternal(ctx)) notify.info('Copy some cells first') }} />
          <Tool label="Clear cells" icon={<Eraser />} disabled={none} onClick={() => ops.clearContents(ctx)} />
        </div>
        <button type="button" className="btn-plain mr-2 !h-9 shrink-0 border border-line !px-2.5 text-[12.5px]" aria-expanded={full} onClick={() => setFull(!full)}>{full ? 'Less' : 'All tools'}{full ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}</button>
      </div>
      {fills && (
        <div className="flex items-center gap-2 px-3 pb-2" role="group" aria-label="Cell colour">
          {FILLS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} className="size-9 rounded-lg border border-line-strong" style={{ background: c }} onClick={() => { ops.format(ctx, { fill: c, color: c === '#790B13' ? '#FFF0DC' : '#28090C' }, 'Cell colour'); setFills(false) }} />)}
          <button type="button" className="btn-plain !h-9" onClick={() => { ops.format(ctx, { fill: undefined, color: undefined }, 'No colour'); setFills(false) }}>None</button>
        </div>
      )}
    </div>
  )
}
