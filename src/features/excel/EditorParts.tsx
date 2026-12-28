// Pieces of the spreadsheet editor: the formula bar with its name box, the right-click menu,
// and the small prompts for row height, column width, notes and links.
import { ClipboardPaste, Columns3, Copy, Eraser, Link2, Merge, MessageSquarePlus, Minus, Plus, Rows3, Scissors, Settings2, Sigma } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Sheet, Workbook } from '@/types'
import { useEditor } from '@/store/editor'
import { prompt } from '@/components/shared/Prompt'
import { notify } from '@/components/shared/notify'
import { styleKey } from '@/engines/sheetformat'
import { colWidth } from './Grid'
import { FormulaSuggest, useFormulaSuggest } from './FormulaSuggest'
import type { DialogKind } from './Ribbon'
import * as ops from './ops'

export function FormulaBar({ address, initial, disabled, placeholder, sheet, onGo, onCommit, inputRef }: { address: string; initial: string; disabled: boolean; placeholder: string; sheet: Sheet; onGo: (ref: string) => void; onCommit: (text: string) => void; inputRef: RefObject<HTMLInputElement | null> }) {
  const [value, setValue] = useState(initial)
  const [box, setBox] = useState(address)
  const suggest = useFormulaSuggest(value, inputRef, setValue, sheet)
  return (
    <div className="no-print flex items-center gap-2 border-b border-line px-4 py-1.5 text-[13px] md:px-5">
      <form onSubmit={(e) => { e.preventDefault(); onGo(box) }}>
        <input aria-label="Name box: cell address or range name" value={box} onChange={(e) => setBox(e.target.value)} onFocus={(e) => e.currentTarget.select()} className="h-8 w-16 shrink-0 rounded-md wide:w-24 bg-fg/5 px-2 text-center font-mono text-[12px] text-muted outline-none focus:bg-fg/8 focus:text-fg" />
      </form>
      <Sigma className="size-4 shrink-0 text-gold" />
      <input
        ref={inputRef}
        className="h-8 min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none disabled:opacity-60"
        aria-label="Cell value or formula"
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyUp={suggest.onCaret}
        onClick={suggest.onCaret}
        onKeyDown={(e) => {
          if (suggest.onKeyDown(e)) return
          if (e.key === 'Enter') { e.preventDefault(); onCommit(value) }
          if (e.key === 'Escape') { setValue(initial); e.currentTarget.blur() }
        }}
      />
      <FormulaSuggest {...suggest} anchor={inputRef} />
    </div>
  )
}

export function QuickPrompts({ kind, ctx, close }: { kind: 'width' | 'height' | 'note' | 'link'; ctx: ops.Ctx; close: () => void }) {
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    void (async () => {
      const a = ops.areaOf(ctx)
      const row = ctx.active ? ctx.rows[ctx.active.r] : undefined
      const col = ctx.active ? ctx.sheet.columns[ctx.active.c] : undefined
      if (kind === 'width' && a) {
        const cur = ctx.sheet.columns.find((c) => c.id === a.colIds[0])
        const v = await prompt({ title: 'Column width', message: 'In pixels (about 7 pixels per character).', label: 'Width', value: String(cur ? colWidth(cur) : 160), confirmLabel: 'Set width' })
        if (v && Number(v) > 0) ops.setWidth(a.colIds, Number(v))
      } else if (kind === 'height' && a) {
        const v = await prompt({ title: 'Row height', message: 'In pixels. The standard height is 40.', label: 'Height', value: String(ctx.sheet.rowHeights?.[a.rowIds[0]] ?? 40), confirmLabel: 'Set height' })
        if (v && Number(v) > 0) ops.setHeight(a.rowIds, Number(v))
      } else if (kind === 'note' && row && col) {
        const key = styleKey(row.id, col.id)
        const cur = ctx.sheet.notes?.[key]?.text
        const v = await prompt({ title: cur ? 'Edit note' : 'New note', message: 'Notes are kept in the Excel file. Leave empty and save to remove the note.', label: 'Note', value: cur ?? '', confirmLabel: 'Save note' })
        if (v !== null) useEditor.getState().updateSheet((s) => { const notes = { ...(s.notes ?? {}) }; if (v.trim()) notes[key] = { text: v.trim().slice(0, 2000), at: Date.now() }; else delete notes[key]; return { ...s, notes } }, 'Note')
        else if (cur !== undefined) { /* cancelled */ }
      } else if (kind === 'link' && row && col) {
        const key = styleKey(row.id, col.id)
        const v = await prompt({ title: 'Insert link', message: 'A web address (https://…) or an email (mailto:…). Ctrl/⌘+click the cell to open it.', label: 'Address', value: ctx.sheet.links?.[key] ?? 'https://', confirmLabel: 'Save link' })
        if (v !== null) {
          const url = v.trim()
          if (url && !/^(https?:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i.test(url)) notify.warning('Only web (https://) and email (mailto:) links are allowed')
          else useEditor.getState().updateSheet((s) => { const links = { ...(s.links ?? {}) }; if (url && url !== 'https://') links[key] = url; else delete links[key]; return { ...s, links } }, 'Link')
        }
      }
      close()
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function Item({ icon, label, onClick, danger, hint }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean; hint?: string }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-primary/10 [&_svg]:size-4 [&_svg]:opacity-70 ${danger ? 'text-danger' : ''}`}>
      {icon}<span className="flex-1">{label}</span>{hint && <span className="text-[11px] text-faint">{hint}</span>}
    </button>
  )
}

export function ContextMenu({ x, y, ctx, wb, close, open, onDelete, onMerge, onColumn }: { x: number; y: number; ctx: ops.Ctx; wb: Workbook; close: () => void; open: (d: DialogKind) => void; onDelete: (w: 'rows' | 'columns') => void; onMerge: (center: boolean) => void; onColumn: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  useEffect(() => {
    const el = ref.current
    if (el) setPos({ x: Math.min(x, window.innerWidth - el.offsetWidth - 8), y: Math.min(y, window.innerHeight - el.offsetHeight - 8) })
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [x, y, close])
  const run = (fn: () => void) => () => { close(); fn() }
  return (
    <>
      <div className="fixed inset-0 z-[90]" onMouseDown={close} onContextMenu={(e) => { e.preventDefault(); close() }} />
      <div ref={ref} role="menu" aria-label="Cell actions" className="fixed z-[91] w-60 rounded-2xl border border-line bg-surface/95 p-1.5 shadow-lift backdrop-blur-xl" style={{ left: pos.x, top: pos.y }}>
        <Item icon={<Scissors />} label="Cut" hint="Ctrl+X" onClick={run(() => ops.copy(ctx, true, wb))} />
        <Item icon={<Copy />} label="Copy" hint="Ctrl+C" onClick={run(() => ops.copy(ctx, false, wb))} />
        <Item icon={<ClipboardPaste />} label="Paste" hint="Ctrl+V" onClick={run(() => { if (!ops.pasteInternal(ctx)) notify.info('Press Ctrl+V to paste from other apps') })} />
        <Item icon={<ClipboardPaste />} label="Paste special…" onClick={run(() => open('paste'))} />
        <div className="my-1 h-px bg-line" />
        <Item icon={<Plus />} label="Insert rows above" onClick={run(() => ops.insertRowsAt(ctx, 'above'))} />
        <Item icon={<Plus />} label="Insert rows below" onClick={run(() => ops.insertRowsAt(ctx, 'below'))} />
        <Item icon={<Plus />} label="Insert columns left" onClick={run(() => ops.insertColumnsAt(ctx, 'left'))} />
        <Item icon={<Plus />} label="Insert columns right" onClick={run(() => ops.insertColumnsAt(ctx, 'right'))} />
        <Item icon={<Minus />} label="Delete rows" danger onClick={run(() => onDelete('rows'))} />
        <Item icon={<Minus />} label="Delete columns" danger onClick={run(() => onDelete('columns'))} />
        <div className="my-1 h-px bg-line" />
        <Item icon={<Eraser />} label="Clear contents" hint="Del" onClick={run(() => ops.clearContents(ctx))} />
        <Item icon={<Eraser />} label="Clear formats" onClick={run(() => ops.clearFmt(ctx))} />
        <Item icon={<Merge />} label="Merge and centre" onClick={run(() => onMerge(true))} />
        <Item icon={<Rows3 />} label="Hide rows" onClick={run(() => ops.hideRows(ctx))} />
        <Item icon={<Columns3 />} label="Hide columns" onClick={run(() => ops.hideColumns(ctx))} />
        <div className="my-1 h-px bg-line" />
        <Item icon={<MessageSquarePlus />} label="Note…" onClick={run(() => open('note'))} />
        <Item icon={<Link2 />} label="Link…" onClick={run(() => open('link'))} />
        <Item icon={<Settings2 />} label="Column settings and validation" onClick={run(onColumn)} />
      </div>
    </>
  )
}
