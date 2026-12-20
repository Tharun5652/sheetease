// The spreadsheet grid: virtualised rows, range selection, inline editing with formula
// autocomplete, cell formatting, merges, frozen rows and columns, resizable rows and columns,
// the fill handle and a right-click menu. Plain, crisp surfaces only: no glass on the cells.
import { useVirtualizer } from '@tanstack/react-virtual'
import { AlertTriangle, ArrowDown, ArrowUp, Camera, Link2, Lock, Settings2, Sigma } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as RMouseEvent } from 'react'
import type { CellStyle, CellValue, Column, Row, Sheet, Workbook } from '@/types'
import { computeSheet, formatValue, isError, isFormula, type Computed, type FValue } from '@/engines/formula'
import { conditionalStyles, formatWithNumFmt, headerKey, mergeBounds, styleKey } from '@/engines/sheetformat'
import { ERROR_HELP } from '@/engines/functionInfo'
import { attachmentIds } from '@/database/repo'
import { colLetter, cn } from '@/utils/id'
import { PhotoThumb } from './PhotoThumb'
import { FormulaSuggest, useFormulaSuggest } from './FormulaSuggest'
import { useUI } from '@/store/ui'

export interface CellPos { r: number; c: number }
/** A selected block in display coordinates (rows as shown, columns in sheet order). */
export interface Sel { r1: number; c1: number; r2: number; c2: number }
export const selOf = (a: CellPos, b: CellPos): Sel => ({ r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) })

const ROW_H = 40
const PHOTO_ROW_H = 56
const NUM_W = 64

export function colWidth(c: Column) {
  if (c.width) return c.width
  return { checkbox: 96, number: 120, currency: 136, date: 140, photo: 150, select: 160, formula: 140, barcode: 150, longtext: 240, phone: 140, email: 200, text: 180 }[c.type] ?? 160
}

export interface GridProps {
  sheet: Sheet
  wb?: Workbook
  rows: Row[] // after filter/sort/hidden, in display order
  selected: Set<string>
  onToggleSelect: (id: string, range?: boolean) => void
  onToggleAll: () => void
  active: CellPos | null
  extent: CellPos | null
  onSelect: (active: CellPos | null, extent?: CellPos | null) => void
  onEdit: (rowId: string, colId: string, v: CellValue) => void
  onPaste: (start: CellPos, data: string[][]) => void
  onClipboard: (kind: 'copy' | 'cut' | 'paste', text?: string) => boolean
  onAddRow: () => void
  onColumnSettings: (colId: string) => void
  onPhotoClick: (rowId: string, colId: string) => void
  onFill: (from: Sel, to: Sel) => void
  onResizeColumn: (colId: string, width: number) => void
  onResizeRow: (rowId: string | null, height: number) => void
  onAutoFit: (colId: string) => void
  onContextMenu: (x: number, y: number) => void
  onFormatPaint?: () => void
  isLocked?: (rowId: string, colId: string) => boolean
  showFormulas?: boolean
  sort: { colId: string; dir: 'asc' | 'desc' } | null
  highlight?: string
  /** Display order equals sheet order (no sort or filter), so merges can be drawn. */
  natural: boolean
}

function parseInput(raw: string, col: Column): CellValue {
  const t = raw.trim()
  if (t === '') return null
  if (t.startsWith('=')) return t
  if (col.type === 'number' || col.type === 'currency') {
    const n = Number(t.replace(/[,₹\s]/g, '').replace(/^rs\.?/i, ''))
    return Number.isNaN(n) ? t : n
  }
  if (col.type === 'checkbox') return /^(1|true|yes|y|✓|x)$/i.test(t)
  if (col.type === 'text' || col.type === 'longtext') {
    // A plain number typed into a text column stays a number, as in Excel.
    if (/^-?\d+(\.\d+)?$/.test(t) && !/^0\d/.test(t)) return Number(t)
    if (/^-?\d+(\.\d+)?%$/.test(t)) return Number(t.slice(0, -1)) / 100
  }
  return raw
}

const BORDER_W: Record<string, string> = { thin: '1px solid', medium: '2px solid', thick: '3px solid', dashed: '1px dashed', dotted: '1px dotted', double: '3px double' }

export function cellCss(st: CellStyle | undefined, zoom: number): CSSProperties {
  if (!st) return {}
  return {
    fontFamily: st.font ? `${st.font}, system-ui, sans-serif` : undefined,
    fontSize: st.size ? `${(st.size * 4) / 3 * zoom}px` : undefined,
    fontWeight: st.bold ? 700 : undefined,
    fontStyle: st.italic ? 'italic' : undefined,
    textDecoration: [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
    color: st.color,
    backgroundColor: st.fill,
  }
}

const justify = (h?: CellStyle['h']) => (h === 'center' ? 'center' : h === 'right' ? 'flex-end' : h === 'left' || h === 'justify' ? 'flex-start' : undefined)
const align = (v?: CellStyle['v']) => (v === 'top' ? 'flex-start' : v === 'bottom' ? 'flex-end' : v === 'middle' ? 'center' : undefined)

export const Grid = memo(function Grid(p: GridProps) {
  const { sheet, rows } = p
  const scroller = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<{ pos: CellPos; value: string } | null>(null)
  const [dragging, setDragging] = useState<'select' | 'fill' | null>(null)
  const [fillTo, setFillTo] = useState<CellPos | null>(null)
  const [liveWidth, setLiveWidth] = useState<{ colId: string; w: number } | null>(null)
  const [liveHeight, setLiveHeight] = useState<{ rowId: string | null; h: number } | null>(null)
  const shield = useUI((s) => s.privacyShield)
  const currency = useUI((s) => s.currency)
  const zoom = (sheet.zoom ?? 100) / 100
  const gridlines = sheet.showGridlines !== false
  const hasPhotos = sheet.columns.some((c) => c.type === 'photo')
  const baseRowH = (hasPhotos ? PHOTO_ROW_H : ROW_H) * zoom
  const headH = (liveHeight?.rowId === null ? liveHeight.h : sheet.headerHeight ?? ROW_H) * zoom
  const computed: Computed = useMemo(() => computeSheet(sheet, p.wb), [sheet, p.wb])
  const cond = useMemo(() => (sheet.conditional?.length ? conditionalStyles(sheet, computed.values) : null), [sheet, computed])
  const indexById = useMemo(() => new Map(sheet.rows.map((r, i) => [r.id, i])), [sheet.rows])
  const widthOf = (c: Column) => (liveWidth?.colId === c.id ? liveWidth.w : colWidth(c)) * zoom
  const visible = useMemo(() => sheet.columns.map((c, i) => ({ c, i })).filter(({ c }) => !c.hidden), [sheet.columns])
  const widths = sheet.columns.map((c) => (c.hidden ? 0 : widthOf(c)))
  const lefts: number[] = []
  widths.reduce((acc, w, i) => { lefts[i] = acc; return acc + w }, NUM_W)
  const total = NUM_W + widths.reduce((a, b) => a + b, 0)
  const frozenCols = new Set(visible.slice(0, sheet.frozenColumns ?? 0).map((x) => x.i))
  const frozenRows = Math.min(sheet.frozenRows ?? 0, rows.length)
  const rowH = useCallback((row: Row) => (liveHeight?.rowId === row.id ? liveHeight.h : sheet.rowHeights?.[row.id] ?? (hasPhotos ? PHOTO_ROW_H : ROW_H)) * zoom, [liveHeight, sheet.rowHeights, hasPhotos, zoom])
  const body = rows.slice(frozenRows)
  const frozenHeight = rows.slice(0, frozenRows).reduce((s, r) => s + rowH(r), 0)

  const v = useVirtualizer({ count: body.length + 1, getScrollElement: () => scroller.current, estimateSize: (i) => (i < body.length ? rowH(body[i]) : baseRowH), overscan: 12, getItemKey: (i) => body[i]?.id ?? 'add' })
  useEffect(() => { v.measure() }, [sheet.rowHeights, liveHeight, zoom, frozenRows, hasPhotos]) // eslint-disable-line react-hooks/exhaustive-deps

  const sel = p.active ? selOf(p.active, p.extent ?? p.active) : null
  const inSel = (r: number, c: number) => !!sel && r >= sel.r1 && r <= sel.r2 && c >= sel.c1 && c <= sel.c2
  const fillSel = sel && fillTo && dragging === 'fill' ? fillTarget(sel, fillTo) : null

  // Merges: drawn only when records are in their natural order.
  const merges = useMemo(() => {
    const m = new Map<string, { rows: number; cols: number } | 'covered'>()
    if (!p.natural) return m
    for (const mr of sheet.merges ?? []) {
      const b = mergeBounds(sheet, mr)
      if (!b) continue
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) m.set(styleKey(sheet.rows[r].id, sheet.columns[c].id), r === b.r1 && c === b.c1 ? { rows: b.r2 - b.r1 + 1, cols: b.c2 - b.c1 + 1 } : 'covered')
    }
    return m
  }, [sheet, p.natural])

  const valueAt = useCallback((r: number, c: number): FValue => {
    const row = rows[r]
    if (!row) return null
    const i = indexById.get(row.id)
    return i === undefined ? null : computed.values[i][c]
  }, [rows, indexById, computed])

  const startEdit = (pos: CellPos, initial?: string) => {
    const col = sheet.columns[pos.c]
    const row = rows[pos.r]
    if (!col || !row || col.type === 'formula' || col.type === 'photo') return
    if (p.isLocked?.(row.id, col.id)) return
    if (col.type === 'checkbox') return p.onEdit(row.id, col.id, !(row.cells[col.id] === true))
    const raw = row.cells[col.id]
    setEditing({ pos, value: initial ?? (raw === null || raw === undefined ? '' : String(raw)) })
  }
  const commit = (move?: 'down' | 'right' | 'left' | 'up') => {
    if (!editing) return
    const col = sheet.columns[editing.pos.c]
    const row = rows[editing.pos.r]
    if (col && row) {
      const next = parseInput(editing.value, col)
      if (next !== (row.cells[col.id] ?? null)) p.onEdit(row.id, col.id, next)
    }
    const pos = editing.pos
    setEditing(null)
    if (move) moveTo(pos, move)
    scroller.current?.focus({ preventScroll: true })
  }
  const nextVisible = (c: number, dir: 1 | -1) => {
    let n = c + dir
    while (n >= 0 && n < sheet.columns.length && sheet.columns[n].hidden) n += dir
    return n < 0 || n >= sheet.columns.length ? c : n
  }
  const clampPos = (r: number, c: number): CellPos => ({ r: Math.max(0, Math.min(rows.length - 1, r)), c: Math.max(0, Math.min(sheet.columns.length - 1, c)) })
  const scrollToCell = (pos: CellPos) => {
    if (pos.r >= frozenRows) v.scrollToIndex(pos.r - frozenRows, { align: 'auto' })
    const el = scroller.current
    if (el && !frozenCols.has(pos.c)) {
      const fw = [...frozenCols].reduce((s, i) => s + widths[i], 0)
      const left = lefts[pos.c]
      if (left < el.scrollLeft + NUM_W + fw) el.scrollLeft = left - NUM_W - fw
      else if (left + widths[pos.c] > el.scrollLeft + el.clientWidth) el.scrollLeft = left + widths[pos.c] - el.clientWidth
    }
  }
  const step = (from: CellPos, dir: 'down' | 'right' | 'left' | 'up', jump = false): CellPos => {
    if (jump) {
      if (dir === 'down') return clampPos(rows.length - 1, from.c)
      if (dir === 'up') return clampPos(0, from.c)
      if (dir === 'right') return clampPos(from.r, visible[visible.length - 1]?.i ?? 0)
      return clampPos(from.r, visible[0]?.i ?? 0)
    }
    if (dir === 'right' || dir === 'left') return clampPos(from.r, nextVisible(from.c, dir === 'right' ? 1 : -1))
    return clampPos(from.r + (dir === 'down' ? 1 : -1), from.c)
  }
  const moveTo = (from: CellPos, dir: 'down' | 'right' | 'left' | 'up') => {
    const to = step(from, dir)
    p.onSelect(to, to)
    scrollToCell(to)
  }

  useEffect(() => {
    if (p.active && p.highlight) v.scrollToIndex(Math.max(0, p.active.r - frozenRows), { align: 'center' })
  }, [p.highlight]) // eslint-disable-line react-hooks/exhaustive-deps

  // Finish a drag anywhere on the page.
  useEffect(() => {
    if (!dragging) return
    const up = () => {
      if (dragging === 'fill' && sel && fillTo) {
        const t = fillTarget(sel, fillTo)
        if (t) p.onFill(sel, t)
      }
      setDragging(null)
      setFillTo(null)
    }
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [dragging, sel, fillTo]) // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing || !p.active) return
    const a = p.active
    const ext = p.extent ?? a
    const mod = e.metaKey || e.ctrlKey
    const col = sheet.columns[a.c]
    const row = rows[a.r]
    const arrows: Record<string, 'down' | 'up' | 'left' | 'right'> = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' }
    if (arrows[e.key]) {
      e.preventDefault()
      if (e.shiftKey) { const to = step(ext, arrows[e.key], mod); p.onSelect(a, to); scrollToCell(to) }
      else { const to = step(a, arrows[e.key], mod); p.onSelect(to, to); scrollToCell(to) }
    } else if (e.key === 'Tab') { e.preventDefault(); moveTo(a, e.shiftKey ? 'left' : 'right') }
    else if (e.key === 'Home') { e.preventDefault(); const to = mod ? clampPos(0, visible[0]?.i ?? 0) : clampPos(a.r, visible[0]?.i ?? 0); p.onSelect(to, to); scrollToCell(to) }
    else if (e.key === 'End') { e.preventDefault(); const to = mod ? clampPos(rows.length - 1, visible[visible.length - 1]?.i ?? 0) : clampPos(a.r, visible[visible.length - 1]?.i ?? 0); p.onSelect(to, to); scrollToCell(to) }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const to = clampPos(a.r + (e.key === 'PageDown' ? 15 : -15), a.c); p.onSelect(to, to); scrollToCell(to) }
    else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); p.onSelect({ r: 0, c: 0 }, { r: rows.length - 1, c: sheet.columns.length - 1 }) }
    else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); if (col?.type === 'photo' && row) p.onPhotoClick(row.id, col.id); else if (e.key === 'Enter' && e.shiftKey) moveTo(a, 'up'); else startEdit(a) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && row && col) {
      e.preventDefault()
      const s = selOf(a, ext)
      for (let r = s.r1; r <= s.r2; r++) for (let c = s.c1; c <= s.c2; c++) {
        const cc = sheet.columns[c], rr = rows[r]
        if (cc && rr && cc.type !== 'formula' && cc.type !== 'photo' && !cc.hidden && !p.isLocked?.(rr.id, cc.id) && rr.cells[cc.id] !== null && rr.cells[cc.id] !== undefined) p.onEdit(rr.id, cc.id, null)
      }
    } else if (e.key === ' ' && col?.type === 'checkbox' && row) { e.preventDefault(); p.onEdit(row.id, col.id, !(row.cells[col.id] === true)) }
    else if (mod && ['c', 'x'].includes(e.key.toLowerCase())) { if (p.onClipboard(e.key.toLowerCase() === 'c' ? 'copy' : 'cut')) e.preventDefault() }
    else if (mod && e.key.toLowerCase() === 'd' && sel && sel.r2 > sel.r1) { e.preventDefault(); p.onFill({ ...sel, r2: sel.r1 }, { ...sel, r1: sel.r1 + 1 }) }
    else if (mod && e.key.toLowerCase() === 'r' && sel && sel.c2 > sel.c1) { e.preventDefault(); p.onFill({ ...sel, c2: sel.c1 }, { ...sel, c1: sel.c1 + 1 }) }
    else if (e.key === 'Escape') p.onSelect(null)
    else if (!mod && !e.altKey && e.key.length === 1 && col && col.type !== 'formula' && col.type !== 'photo' && col.type !== 'checkbox') { e.preventDefault(); startEdit(a, e.key) }
  }
  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !p.active) return
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    // Our own copy keeps formats and formulas; other text comes from the system clipboard.
    if (p.onClipboard('paste', text)) return
    if (!text) return
    const data = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
    p.onPaste(p.active, data)
  }

  const allSelected = rows.length > 0 && rows.every((r) => p.selected.has(r.id))
  const items = v.getVirtualItems()

  const startColResize = (e: RMouseEvent, c: Column) => {
    e.preventDefault(); e.stopPropagation()
    const x0 = e.clientX, w0 = colWidth(c)
    const move = (ev: MouseEvent) => setLiveWidth({ colId: c.id, w: Math.max(36, Math.round(w0 + (ev.clientX - x0) / zoom)) })
    const up = (ev: MouseEvent) => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); setLiveWidth(null); p.onResizeColumn(c.id, Math.max(36, Math.round(w0 + (ev.clientX - x0) / zoom))) }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
  }
  const startRowResize = (e: RMouseEvent, row: Row | null) => {
    e.preventDefault(); e.stopPropagation()
    const y0 = e.clientY, h0 = row ? sheet.rowHeights?.[row.id] ?? (hasPhotos ? PHOTO_ROW_H : ROW_H) : sheet.headerHeight ?? ROW_H
    const id = row?.id ?? null
    const move = (ev: MouseEvent) => setLiveHeight({ rowId: id, h: Math.max(20, Math.round(h0 + (ev.clientY - y0) / zoom)) })
    const up = (ev: MouseEvent) => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); setLiveHeight(null); p.onResizeRow(id, Math.max(20, Math.round(h0 + (ev.clientY - y0) / zoom))) }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
  }

  const renderRow = (row: Row, ri: number, top: number | null) => {
    const sel_ = p.selected.has(row.id)
    const h = rowH(row)
    const rowSelected = sel && sel.c1 === 0 && sel.c2 === sheet.columns.length - 1 && ri >= sel.r1 && ri <= sel.r2
    const sheetIndex = indexById.get(row.id) ?? ri
    return (
      <div key={row.id} role="row" aria-rowindex={ri + 2} className={cn('flex', top !== null && 'absolute left-0', sel_ && 'bg-[var(--selection)]', p.highlight === row.id && 'animate-pulse')} style={{ top: top ?? undefined, height: h, width: total, fontSize: 13.5 * zoom }}>
        <div className={cn('grid-cell group/rn sticky left-0 z-10 flex items-center justify-between gap-1 bg-surface px-1.5 text-[11px] text-faint tabular-nums', (sel_ || rowSelected) && 'bg-[color-mix(in_srgb,var(--surface),var(--accent)_10%)]', sel && ri >= sel.r1 && ri <= sel.r2 && 'text-primary')} style={{ width: NUM_W }}>
          <input type="checkbox" aria-label={`Select row ${ri + 1}`} className="size-3.5 accent-[#790B13]" checked={sel_} onChange={(e) => p.onToggleSelect(row.id, (e.nativeEvent as MouseEvent).shiftKey)} />
          <button type="button" tabIndex={-1} className="flex items-center gap-0.5 rounded px-0.5 hover:bg-primary/10" title={`Select row ${sheetIndex + 2}`} onClick={(e) => { const r = { r: ri, c: 0 }; const end = { r: ri, c: sheet.columns.length - 1 }; if (e.shiftKey && p.active) p.onSelect({ r: p.active.r, c: 0 }, end); else p.onSelect(r, end); scroller.current?.focus({ preventScroll: true }) }}>
            {row.unverified?.length ? <AlertTriangle className="size-3 text-warning" aria-label="Needs review" /> : null}{sheetIndex + 2}
          </button>
          <span className="absolute inset-x-0 -bottom-[3px] z-20 h-[6px] cursor-row-resize" onMouseDown={(e) => startRowResize(e, row)} aria-hidden />
        </div>
        {visible.map(({ c, i: ci }) => {
          const key = styleKey(row.id, c.id)
          const mg = merges.get(key)
          if (mg === 'covered') {
            // Covered by a merge: the same row's covered cells are under the anchor's width.
            const anchorInRow = sheet.merges?.some((m) => { const b = mergeBounds(sheet, m); return b && b.r1 === indexById.get(row.id) && ci > b.c1 && ci <= b.c2 })
            if (anchorInRow) return null
            return <div key={c.id} style={{ width: widths[ci] }} className={cn(frozenCols.has(ci) && 'sticky z-[4]')} />
          }
          const isActive = p.active?.r === ri && p.active?.c === ci
          const isEditing = editing?.pos.r === ri && editing?.pos.c === ci
          const val = valueAt(ri, ci)
          const unverified = row.unverified?.includes(c.id)
          const raw = row.cells[c.id]
          const st = sheet.styles?.[key]
          const cf = cond?.get(key)
          const span = mg && typeof mg === 'object' ? mg : null
          const spanW = span ? sheet.columns.slice(ci, ci + span.cols).reduce((s, cc) => s + (cc.hidden ? 0 : widthOf(cc)), 0) : widths[ci]
          const spanH = span ? rows.slice(ri, ri + span.rows).reduce((s, rr) => s + rowH(rr), 0) : h
          const numeric = typeof val === 'number' || c.type === 'number' || c.type === 'currency'
          const text = p.showFormulas && isFormula(c.type === 'formula' ? c.formula : raw) ? String(c.type === 'formula' ? c.formula : raw) : st?.numFmt ? formatWithNumFmt(val, st.numFmt) : formatValue(val, c, currency)
          const note = sheet.notes?.[key]
          const link = sheet.links?.[key]
          const selected = inSel(ri, ci)
          const inFill = fillSel && ri >= fillSel.r1 && ri <= fillSel.r2 && ci >= fillSel.c1 && ci <= fillSel.c2
          const isSpilled = computed.spilled?.has(`${ci}:${sheetIndex}`)
          const b = st?.border
          return (
            <div
              key={c.id}
              role="gridcell"
              aria-selected={isActive || selected}
              data-cell={`${colLetter(ci)}${sheetIndex + 2}`}
              data-confidential={c.confidential && shield ? 'true' : undefined}
              onMouseDown={(e) => {
                if (e.button === 2) { if (!inSel(ri, ci)) p.onSelect({ r: ri, c: ci }, { r: ri, c: ci }); return }
                if (p.onFormatPaint) { p.onSelect({ r: ri, c: ci }, { r: ri, c: ci }); setDragging('select'); return }
                if (e.shiftKey && p.active) p.onSelect(p.active, { r: ri, c: ci })
                else { p.onSelect({ r: ri, c: ci }, { r: ri, c: ci }); setDragging('select') }
              }}
              onMouseEnter={() => {
                if (dragging === 'select' && p.active) p.onSelect(p.active, { r: ri, c: ci })
                else if (dragging === 'fill') setFillTo({ r: ri, c: ci })
              }}
              onMouseUp={() => { if (p.onFormatPaint && dragging === 'select') { setDragging(null); p.onFormatPaint() } }}
              onContextMenu={(e) => { e.preventDefault(); p.onContextMenu(e.clientX, e.clientY) }}
              onDoubleClick={() => (c.type === 'photo' ? p.onPhotoClick(row.id, c.id) : startEdit({ r: ri, c: ci }))}
              onClick={(e) => { if (link && (e.ctrlKey || e.metaKey)) window.open(link, '_blank', 'noopener,noreferrer') }}
              title={isError(val) ? `${val} — ${ERROR_HELP[val as string] ?? ''}` : note ? `Note: ${note.text}` : link ? `${link} (Ctrl/⌘+click to open)` : isFormula(raw) ? String(raw) : undefined}
              className={cn(
                'relative flex overflow-hidden px-2.5',
                gridlines ? 'grid-cell' : 'border-r border-b border-transparent',
                frozenCols.has(ci) && 'sticky z-[4] bg-surface',
                !st?.v && 'items-center',
                !st?.h && numeric && c.type !== 'checkbox' && 'justify-end',
                numeric && 'tabular-nums',
                c.type === 'formula' && !st?.fill && 'bg-[color-mix(in_srgb,var(--surface),var(--gold-accent)_7%)]',
                isSpilled && !st?.fill && 'bg-[color-mix(in_srgb,var(--surface),var(--accent)_5%)]',
                unverified && 'bg-warning/8',
                span && 'z-[3] bg-surface',
                isActive && 'z-[5] outline-2 -outline-offset-2 outline-[var(--accent)]',
              )}
              style={{
                width: spanW,
                height: span ? spanH : undefined,
                alignSelf: span ? 'flex-start' : undefined,
                left: frozenCols.has(ci) ? lefts[ci] : undefined,
                ...cellCss(st, zoom),
                ...(cf?.scale ? { backgroundColor: cf.scale } : {}),
                ...(cf?.style ? { backgroundColor: cf.style.fill ?? undefined, color: cf.style.color ?? undefined, fontWeight: cf.style.bold ? 700 : undefined, fontStyle: cf.style.italic ? 'italic' : undefined } : {}),
                justifyContent: justify(st?.h),
                alignItems: align(st?.v) ?? (st?.wrap ? 'center' : undefined),
                paddingLeft: st?.indent ? 10 + st.indent * 12 : undefined,
                textAlign: st?.h,
              }}
            >
              {cf?.bar !== undefined && <span aria-hidden className="pointer-events-none absolute inset-y-1.5 left-0.5 rounded-r-sm bg-[#A83B43]/25" style={{ width: `${Math.max(2, cf.bar * 100)}%` }} />}
              {(selected && !isActive) && <span aria-hidden className="pointer-events-none absolute inset-0 bg-[var(--accent)]/10" />}
              {inFill && <span aria-hidden className="pointer-events-none absolute inset-0 border border-dashed border-[var(--accent)]" />}
              {b && <span aria-hidden className="pointer-events-none absolute inset-0 z-[1]" style={{ borderTop: b.top ? `${BORDER_W[b.top.style]} ${b.top.color}` : undefined, borderBottom: b.bottom ? `${BORDER_W[b.bottom.style]} ${b.bottom.color}` : undefined, borderLeft: b.left ? `${BORDER_W[b.left.style]} ${b.left.color}` : undefined, borderRight: b.right ? `${BORDER_W[b.right.style]} ${b.right.color}` : undefined }} />}
              {note && <span aria-label="Has a note" className="absolute top-0 right-0 size-0 border-t-[7px] border-l-[7px] border-t-[#A83B43] border-l-transparent" />}
              {isEditing ? (
                <CellEditor col={c} value={editing!.value} onChange={(value) => setEditing({ ...editing!, value })} onCommit={commit} onCancel={() => { setEditing(null); scroller.current?.focus() }} sheet={sheet} />
              ) : c.type === 'photo' ? (
                <PhotoCellView raw={raw} onClick={() => p.onPhotoClick(row.id, c.id)} />
              ) : c.type === 'checkbox' ? (
                <input type="checkbox" tabIndex={-1} aria-label={c.name} className="size-4 accent-[#790B13]" checked={val === true || val === 'TRUE'} onChange={() => p.onEdit(row.id, c.id, !(raw === true))} />
              ) : (
                <span
                  className={cn('relative min-w-0', st?.wrap ? 'whitespace-pre-wrap break-words' : 'truncate', isError(val) && 'font-medium text-danger', isFormula(raw) && c.type !== 'formula' && !st?.color && 'text-primary', link && 'underline decoration-[#A83B43]/50 underline-offset-2')}
                  style={st?.rotate ? { transform: `rotate(${-st.rotate}deg)`, display: 'inline-block', whiteSpace: 'nowrap' } : undefined}
                >
                  {link && <Link2 className="mr-1 inline size-3 opacity-60" />}
                  {c.type === 'select' && val && !st ? <span className="rounded-md bg-primary/8 px-1.5 py-0.5 text-[12.5px] text-primary">{text}</span> : text}
                </span>
              )}
              {isActive && sel && sel.r2 === ri && sel.c2 === ci && !isEditing && <FillHandle onStart={() => { setDragging('fill'); setFillTo({ r: ri, c: ci }) }} />}
              {!isActive && sel && sel.r2 === ri && sel.c2 === ci && <FillHandle onStart={() => { setDragging('fill'); setFillTo({ r: ri, c: ci }) }} />}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div
      ref={scroller}
      tabIndex={0}
      role="grid"
      aria-label={`${sheet.name} grid`}
      aria-rowcount={rows.length + 1}
      aria-colcount={visible.length}
      aria-multiselectable="true"
      onKeyDown={onKey}
      onPaste={onPaste}
      onCopy={(e) => { if (!editing && p.onClipboard('copy')) e.preventDefault() }}
      onCut={(e) => { if (!editing && p.onClipboard('cut')) e.preventDefault() }}
      className={cn('scrollbar-thin relative h-full overflow-auto bg-surface outline-none select-none focus-visible:outline-none', p.onFormatPaint && 'cursor-copy', dragging && 'cursor-cell')}
    >
      <div style={{ width: total, height: v.getTotalSize() + headH + frozenHeight + (sheet.showTotals ? ROW_H : 0) }} className="relative">
        <div className="sticky top-0 z-20" style={{ width: total }}>
          {/* Heading row (row 1) */}
          <div role="row" className="flex bg-[var(--grid-header)] text-fg" style={{ height: headH, width: total, fontSize: 12 * zoom }}>
            <div className="grid-cell sticky left-0 z-10 flex items-center justify-between bg-[var(--grid-header)] px-1.5" style={{ width: NUM_W }}>
              <input type="checkbox" aria-label="Select all records" className="size-4 accent-[#790B13]" checked={allSelected} onChange={p.onToggleAll} />
              <button type="button" tabIndex={-1} className="rounded px-1 text-[11px] text-faint hover:bg-primary/10" title="Select everything (Ctrl/⌘+A)" onClick={() => { p.onSelect({ r: 0, c: 0 }, { r: rows.length - 1, c: sheet.columns.length - 1 }); scroller.current?.focus({ preventScroll: true }) }}>1</button>
              <span className="absolute inset-x-0 -bottom-[3px] z-20 h-[6px] cursor-row-resize" onMouseDown={(e) => startRowResize(e, null)} aria-hidden />
            </div>
            {visible.map(({ c, i: ci }) => {
              const hs = sheet.styles?.[headerKey(c.id)]
              const colSelected = sel && sel.r1 === 0 && sel.r2 === rows.length - 1 && ci >= sel.c1 && ci <= sel.c2
              return (
                <div
                  key={c.id}
                  role="columnheader"
                  aria-label={c.name}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return
                    const end = { r: Math.max(0, rows.length - 1), c: ci }
                    if (e.shiftKey && p.active) p.onSelect({ r: 0, c: p.active.c }, end)
                    else p.onSelect({ r: 0, c: ci }, end)
                    scroller.current?.focus({ preventScroll: true })
                  }}
                  onDoubleClick={() => p.onColumnSettings(c.id)}
                  onContextMenu={(e) => { e.preventDefault(); if (!colSelected) p.onSelect({ r: 0, c: ci }, { r: Math.max(0, rows.length - 1), c: ci }); p.onContextMenu(e.clientX, e.clientY) }}
                  className={cn('grid-cell group relative flex cursor-default items-center gap-1.5 px-2.5 text-left font-semibold hover:bg-primary/8', (p.active?.c === ci || colSelected) && 'bg-primary/10 text-primary', frozenCols.has(ci) && 'sticky z-[6] bg-[var(--grid-header)]')}
                  style={{ width: widths[ci], left: frozenCols.has(ci) ? lefts[ci] : undefined, ...cellCss(hs, zoom), justifyContent: justify(hs?.h) }}
                  title={`${colLetter(ci)} · ${c.name} (${c.type}). Click to select the column, double-click for column settings`}
                >
                  <span className="text-[10px] font-medium text-faint">{colLetter(ci)}</span>
                  <span className={cn(hs?.wrap ? 'whitespace-normal' : 'truncate')}>{c.name}</span>
                  {c.required && <span className="text-accent" aria-label="required">*</span>}
                  {c.type === 'formula' && <Sigma className="size-3 shrink-0 text-gold" />}
                  {c.confidential && <Lock className="size-3 shrink-0 text-gold" />}
                  {p.sort?.colId === c.id && (p.sort.dir === 'asc' ? <ArrowUp className="size-3 shrink-0" /> : <ArrowDown className="size-3 shrink-0" />)}
                  <button type="button" aria-label={`Column settings for ${c.name}`} className="ml-auto shrink-0 rounded p-0.5 opacity-0 transition group-hover:opacity-70 focus-visible:opacity-100" onMouseDown={(e) => e.stopPropagation()} onClick={() => p.onColumnSettings(c.id)}><Settings2 className="size-3.5" /></button>
                  <span className="absolute top-0 -right-[3px] z-20 h-full w-[6px] cursor-col-resize" title="Drag to resize; double-click to fit" onMouseDown={(e) => startColResize(e, c)} onDoubleClick={(e) => { e.stopPropagation(); p.onAutoFit(c.id) }} aria-hidden />
                </div>
              )
            })}
          </div>
          {/* Frozen records */}
          {frozenRows > 0 && <div className="border-b-2 border-[var(--accent)]/40 bg-surface">{rows.slice(0, frozenRows).map((r, i) => renderRow(r, i, null))}</div>}
        </div>
        {/* Body */}
        {items.map((it) => {
          const bi = it.index
          if (bi === body.length) {
            return (
              <button key="add" onClick={p.onAddRow} className="absolute left-0 flex items-center gap-2 px-4 text-[13px] font-medium text-accent hover:bg-primary/6" style={{ top: it.start + headH + frozenHeight, height: baseRowH, width: total }}>
                + New record
              </button>
            )
          }
          return renderRow(body[bi], bi + frozenRows, it.start + headH + frozenHeight)
        })}
        {sheet.showTotals && rows.length > 0 && (
          <div className="sticky bottom-0 z-20 flex border-t-2 border-primary/40 bg-[var(--grid-header)] text-[13px] font-semibold" style={{ top: v.getTotalSize() + headH + frozenHeight, height: ROW_H, width: total, position: 'absolute' }}>
            <div className="grid-cell sticky left-0 flex items-center bg-[var(--grid-header)] px-2 text-[11px] text-muted" style={{ width: NUM_W }}>Total</div>
            {visible.map(({ c, i: ci }) => {
              const vis = rows.map((r) => indexById.get(r.id)!).filter((i) => i !== undefined)
              const isNum = computed.totals[ci] !== null
              const sum = isNum ? vis.reduce((s, i) => s + (typeof computed.values[i][ci] === 'number' ? (computed.values[i][ci] as number) : 0), 0) : null
              return (
                <div key={c.id} className="grid-cell flex items-center justify-end px-3 tabular-nums" style={{ width: widths[ci] }} data-confidential={c.confidential && shield ? 'true' : undefined}>
                  {sum !== null ? formatValue(Math.round(sum * 100) / 100, c, currency) : ''}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
})

/** Where a fill drag lands: straight down/up or across from the selection, never diagonal. */
export function fillTarget(sel: Sel, to: CellPos): Sel | null {
  const down = to.r - sel.r2, up = sel.r1 - to.r, right = to.c - sel.c2, left = sel.c1 - to.c
  const best = Math.max(down, up, right, left)
  if (best <= 0) return null
  if (best === down) return { r1: sel.r2 + 1, r2: to.r, c1: sel.c1, c2: sel.c2 }
  if (best === up) return { r1: to.r, r2: sel.r1 - 1, c1: sel.c1, c2: sel.c2 }
  if (best === right) return { r1: sel.r1, r2: sel.r2, c1: sel.c2 + 1, c2: to.c }
  return { r1: sel.r1, r2: sel.r2, c1: to.c, c2: sel.c1 - 1 }
}

function FillHandle({ onStart }: { onStart: () => void }) {
  return <span aria-label="Fill handle" role="presentation" data-testid="fill-handle" className="absolute right-0 bottom-0 z-[6] size-2 translate-x-[1px] translate-y-[1px] cursor-crosshair border border-surface bg-[var(--accent)]" onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onStart() }} />
}

function CellEditor({ col, value, onChange, onCommit, onCancel, sheet }: { col: Column; value: string; onChange: (v: string) => void; onCommit: (move?: 'down' | 'right' | 'left' | 'up') => void; onCancel: () => void; sheet: Sheet }) {
  const ref = useRef<HTMLInputElement & HTMLSelectElement>(null)
  const suggest = useFormulaSuggest(value, ref, onChange, sheet)
  useEffect(() => {
    ref.current?.focus()
    if (ref.current && 'setSelectionRange' in ref.current && col.type !== 'date' && col.type !== 'select') {
      try { ref.current.setSelectionRange(value.length, value.length) } catch { /* not a text input */ }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation()
    if (suggest.onKeyDown(e)) return
    if (e.key === 'Enter') { e.preventDefault(); onCommit(e.shiftKey ? 'up' : 'down') }
    else if (e.key === 'Tab') { e.preventDefault(); onCommit(e.shiftKey ? 'left' : 'right') }
    else if (e.key === 'Escape') { e.preventDefault(); onCancel() }
  }
  const cls = 'absolute inset-0 h-full w-full bg-warm-white px-2.5 text-[13.5px] text-ink outline-2 -outline-offset-2 outline-[var(--accent)] dark:bg-[#3a0a0f] dark:text-[#FFF0DC]'
  if (col.type === 'select' && col.options?.length && !value.startsWith('=')) {
    return (
      <select ref={ref} className={cls} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={keys} onBlur={() => onCommit()} aria-label={col.name}>
        <option value="">—</option>
        {col.options.map((o) => <option key={o} value={o}>{o}</option>)}
        {value && !col.options.includes(value) ? <option value={value}>{value}</option> : null}
      </select>
    )
  }
  return (
    <>
      <input
        ref={ref}
        aria-label={col.name}
        className={cls}
        type={col.type === 'date' && !value.startsWith('=') ? 'date' : 'text'}
        inputMode={col.type === 'number' || col.type === 'currency' ? 'decimal' : col.type === 'phone' ? 'tel' : col.type === 'email' ? 'email' : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={keys}
        onKeyUp={suggest.onCaret}
        onClick={suggest.onCaret}
        onBlur={() => onCommit()}
      />
      <FormulaSuggest {...suggest} anchor={ref} />
    </>
  )
}

function PhotoCellView({ raw, onClick }: { raw: CellValue; onClick: () => void }) {
  const ids = attachmentIds(raw)
  if (!ids.length) {
    return (
      <button type="button" onClick={onClick} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-faint hover:bg-primary/8 hover:text-primary">
        <Camera className="size-3.5" /> Add photo
      </button>
    )
  }
  return (
    <span className="flex items-center gap-1">
      {ids.slice(0, 3).map((id) => <PhotoThumb key={id} id={id} className="size-10" onClick={onClick} />)}
      {ids.length > 3 && <span className="text-[11px] text-muted">+{ids.length - 3}</span>}
    </span>
  )
}
