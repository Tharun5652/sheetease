// The spreadsheet grid: virtualised rows, keyboard navigation, inline editing, copy/paste,
// sticky header and row numbers. Plain, crisp surfaces only: no glass on the cells.
import { useVirtualizer } from '@tanstack/react-virtual'
import { AlertTriangle, ArrowDown, ArrowUp, Camera, Lock, Sigma } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { CellValue, Column, Row, Sheet } from '@/types'
import { computeSheet, formatValue, isError, isFormula, type FValue } from '@/engines/formula'
import { attachmentIds } from '@/database/repo'
import { colLetter, cn } from '@/utils/id'
import { PhotoThumb } from './PhotoThumb'
import { useUI } from '@/store/ui'

export interface CellPos { r: number; c: number }

const ROW_H = 40
const PHOTO_ROW_H = 56
const NUM_W = 56

export function colWidth(c: Column) {
  if (c.width) return c.width
  return { checkbox: 96, number: 120, currency: 136, date: 140, photo: 150, select: 160, formula: 140, barcode: 150, longtext: 240, phone: 140, email: 200, text: 180 }[c.type] ?? 160
}

export interface GridProps {
  sheet: Sheet
  rows: Row[] // after filter/sort, in display order
  selected: Set<string>
  onToggleSelect: (id: string, range?: boolean) => void
  onToggleAll: () => void
  active: CellPos | null
  onActive: (p: CellPos | null) => void
  onEdit: (rowId: string, colId: string, v: CellValue) => void
  onPaste: (start: CellPos, data: string[][]) => void
  onAddRow: () => void
  onColumnClick: (colId: string) => void
  onPhotoClick: (rowId: string, colId: string) => void
  sort: { colId: string; dir: 'asc' | 'desc' } | null
  highlight?: string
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
  return raw
}

export const Grid = memo(function Grid(p: GridProps) {
  const { sheet, rows } = p
  const scroller = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<{ pos: CellPos; value: string } | null>(null)
  const shield = useUI((s) => s.privacyShield)
  const currency = useUI((s) => s.currency)
  const hasPhotos = sheet.columns.some((c) => c.type === 'photo')
  const rowH = hasPhotos ? PHOTO_ROW_H : ROW_H
  const computed = useMemo(() => computeSheet(sheet), [sheet])
  const indexById = useMemo(() => new Map(sheet.rows.map((r, i) => [r.id, i])), [sheet.rows])
  const widths = sheet.columns.map(colWidth)
  const total = NUM_W + widths.reduce((a, b) => a + b, 0)

  const v = useVirtualizer({ count: rows.length + 1, getScrollElement: () => scroller.current, estimateSize: () => rowH, overscan: 12 })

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
  const moveTo = (from: CellPos, dir: 'down' | 'right' | 'left' | 'up') => {
    const r = Math.max(0, Math.min(rows.length - 1, from.r + (dir === 'down' ? 1 : dir === 'up' ? -1 : 0)))
    const c = Math.max(0, Math.min(sheet.columns.length - 1, from.c + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0)))
    p.onActive({ r, c })
    v.scrollToIndex(r, { align: 'auto' })
    const left = NUM_W + widths.slice(0, c).reduce((a, b) => a + b, 0)
    const el = scroller.current
    if (el) {
      if (left < el.scrollLeft + NUM_W) el.scrollLeft = left - NUM_W
      else if (left + widths[c] > el.scrollLeft + el.clientWidth) el.scrollLeft = left + widths[c] - el.clientWidth
    }
  }

  useEffect(() => {
    if (p.active && p.highlight) v.scrollToIndex(p.active.r, { align: 'center' })
  }, [p.highlight]) // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing || !p.active) return
    const a = p.active
    const mod = e.metaKey || e.ctrlKey
    const col = sheet.columns[a.c]
    const row = rows[a.r]
    if (e.key === 'ArrowDown') { e.preventDefault(); moveTo(a, 'down') }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveTo(a, 'up') }
    else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); moveTo(a, 'right') }
    else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); moveTo(a, 'left') }
    else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); if (col?.type === 'photo' && row) p.onPhotoClick(row.id, col.id); else startEdit(a) }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && row && col && col.type !== 'formula' && col.type !== 'photo') { e.preventDefault(); p.onEdit(row.id, col.id, null) }
    else if (e.key === ' ' && col?.type === 'checkbox' && row) { e.preventDefault(); p.onEdit(row.id, col.id, !(row.cells[col.id] === true)) }
    else if (mod && e.key.toLowerCase() === 'c' && row && col) {
      e.preventDefault()
      void navigator.clipboard?.writeText(formatValue(valueAt(a.r, a.c), col, currency))
    } else if (e.key === 'Escape') p.onActive(null)
    else if (!mod && !e.altKey && e.key.length === 1 && col && col.type !== 'formula' && col.type !== 'photo' && col.type !== 'checkbox') { e.preventDefault(); startEdit(a, e.key) }
  }
  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !p.active) return
    const text = e.clipboardData.getData('text/plain')
    if (!text) return
    e.preventDefault()
    const data = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'))
    p.onPaste(p.active, data)
  }

  const allSelected = rows.length > 0 && rows.every((r) => p.selected.has(r.id))
  const items = v.getVirtualItems()

  return (
    <div
      ref={scroller}
      tabIndex={0}
      role="grid"
      aria-label={`${sheet.name} grid`}
      aria-rowcount={rows.length + 1}
      aria-colcount={sheet.columns.length}
      onKeyDown={onKey}
      onPaste={onPaste}
      className="scrollbar-thin relative h-full overflow-auto bg-surface outline-none focus-visible:outline-none"
    >
      <div style={{ width: total, height: v.getTotalSize() + ROW_H + (sheet.showTotals ? ROW_H : 0) }} className="relative">
        {/* Header */}
        <div role="row" className="sticky top-0 z-20 flex bg-[var(--grid-header)] text-[12px] font-semibold text-fg" style={{ height: ROW_H, width: total }}>
          <div className="grid-cell sticky left-0 z-10 flex items-center justify-center bg-[var(--grid-header)]" style={{ width: NUM_W }}>
            <input type="checkbox" aria-label="Select all records" className="size-4 accent-[#790B13]" checked={allSelected} onChange={p.onToggleAll} />
          </div>
          {sheet.columns.map((c, ci) => (
            <button
              key={c.id}
              role="columnheader"
              onClick={() => p.onColumnClick(c.id)}
              className={cn('grid-cell group flex items-center gap-1.5 px-3 text-left hover:bg-primary/8', p.active?.c === ci && 'bg-primary/10 text-primary')}
              style={{ width: widths[ci] }}
              title={`${colLetter(ci)} · ${c.name} (${c.type}) — click for column settings`}
            >
              <span className="text-[10px] font-medium text-faint">{colLetter(ci)}</span>
              <span className="truncate">{c.name}</span>
              {c.required && <span className="text-accent" aria-label="required">*</span>}
              {c.type === 'formula' && <Sigma className="size-3 shrink-0 text-gold" />}
              {c.confidential && <Lock className="size-3 shrink-0 text-gold" />}
              {p.sort?.colId === c.id && (p.sort.dir === 'asc' ? <ArrowUp className="ml-auto size-3 shrink-0" /> : <ArrowDown className="ml-auto size-3 shrink-0" />)}
            </button>
          ))}
        </div>
        {/* Body */}
        {items.map((it) => {
          const ri = it.index
          if (ri === rows.length) {
            return (
              <button key="add" onClick={p.onAddRow} className="absolute left-0 flex items-center gap-2 px-4 text-[13px] font-medium text-accent hover:bg-primary/6" style={{ top: it.start + ROW_H, height: ROW_H, width: total }}>
                + New record
              </button>
            )
          }
          const row = rows[ri]
          const sel = p.selected.has(row.id)
          return (
            <div key={row.id} role="row" aria-rowindex={ri + 2} className={cn('absolute left-0 flex text-[13.5px]', sel && 'bg-[var(--selection)]', p.highlight === row.id && 'animate-pulse')} style={{ top: it.start + ROW_H, height: rowH, width: total }}>
              <div className={cn('grid-cell sticky left-0 z-10 flex items-center justify-between gap-1 bg-surface px-2 text-[11px] text-faint tabular-nums', sel && 'bg-[color-mix(in_srgb,var(--surface),var(--accent)_10%)]')} style={{ width: NUM_W }}>
                <input type="checkbox" aria-label={`Select row ${ri + 1}`} className="size-3.5 accent-[#790B13]" checked={sel} onChange={(e) => p.onToggleSelect(row.id, (e.nativeEvent as MouseEvent).shiftKey)} />
                <span className="flex items-center gap-0.5">{row.unverified?.length ? <AlertTriangle className="size-3 text-warning" aria-label="Needs review" /> : null}{ri + 1}</span>
              </div>
              {sheet.columns.map((c, ci) => {
                const isActive = p.active?.r === ri && p.active?.c === ci
                const isEditing = editing?.pos.r === ri && editing?.pos.c === ci
                const val = valueAt(ri, ci)
                const unverified = row.unverified?.includes(c.id)
                const raw = row.cells[c.id]
                return (
                  <div
                    key={c.id}
                    role="gridcell"
                    aria-selected={isActive}
                    data-confidential={c.confidential && shield ? 'true' : undefined}
                    onMouseDown={() => p.onActive({ r: ri, c: ci })}
                    onDoubleClick={() => (c.type === 'photo' ? p.onPhotoClick(row.id, c.id) : startEdit({ r: ri, c: ci }))}
                    className={cn(
                      'grid-cell relative flex items-center overflow-hidden px-3',
                      (c.type === 'number' || c.type === 'currency' || (c.type === 'formula' && typeof val === 'number')) && 'justify-end tabular-nums',
                      c.type === 'formula' && 'bg-[color-mix(in_srgb,var(--surface),var(--gold-accent)_7%)]',
                      unverified && 'bg-warning/8',
                      isActive && 'z-[5] outline-2 -outline-offset-2 outline-[var(--accent)]',
                    )}
                    style={{ width: widths[ci] }}
                  >
                    {isEditing ? (
                      <CellEditor col={c} value={editing!.value} onChange={(value) => setEditing({ ...editing!, value })} onCommit={commit} onCancel={() => { setEditing(null); scroller.current?.focus() }} />
                    ) : c.type === 'photo' ? (
                      <PhotoCellView raw={raw} onClick={() => p.onPhotoClick(row.id, c.id)} />
                    ) : c.type === 'checkbox' ? (
                      <input type="checkbox" tabIndex={-1} aria-label={c.name} className="size-4 accent-[#790B13]" checked={val === true || val === 'TRUE'} onChange={() => p.onEdit(row.id, c.id, !(raw === true))} />
                    ) : (
                      <span className={cn('truncate', isError(val) && 'font-medium text-danger', isFormula(raw) && c.type !== 'formula' && 'text-primary')} title={isFormula(raw) ? String(raw) : undefined}>
                        {c.type === 'select' && val ? <span className="rounded-md bg-primary/8 px-1.5 py-0.5 text-[12.5px] text-primary">{formatValue(val, c, currency)}</span> : formatValue(val, c, currency)}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
        {sheet.showTotals && rows.length > 0 && (
          <div className="sticky bottom-0 z-20 flex border-t-2 border-primary/40 bg-[var(--grid-header)] text-[13px] font-semibold" style={{ top: v.getTotalSize() + ROW_H, height: ROW_H, width: total, position: 'absolute' }}>
            <div className="grid-cell sticky left-0 flex items-center bg-[var(--grid-header)] px-2 text-[11px] text-muted" style={{ width: NUM_W }}>Total</div>
            {sheet.columns.map((c, ci) => {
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

function CellEditor({ col, value, onChange, onCommit, onCancel }: { col: Column; value: string; onChange: (v: string) => void; onCommit: (move?: 'down' | 'right' | 'left' | 'up') => void; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement & HTMLSelectElement>(null)
  useEffect(() => {
    ref.current?.focus()
    if (ref.current && 'setSelectionRange' in ref.current && col.type !== 'date' && col.type !== 'select') {
      try { ref.current.setSelectionRange(value.length, value.length) } catch { /* not a text input */ }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation()
    if (e.key === 'Enter') { e.preventDefault(); onCommit(e.shiftKey ? 'up' : 'down') }
    else if (e.key === 'Tab') { e.preventDefault(); onCommit(e.shiftKey ? 'left' : 'right') }
    else if (e.key === 'Escape') { e.preventDefault(); onCancel() }
  }
  const cls = 'absolute inset-0 h-full w-full bg-warm-white px-3 text-[13.5px] text-ink outline-2 -outline-offset-2 outline-[var(--accent)] dark:bg-[#3a0a0f] dark:text-[#FFF0DC]'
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
    <input
      ref={ref}
      aria-label={col.name}
      className={cls}
      type={col.type === 'date' && !value.startsWith('=') ? 'date' : 'text'}
      inputMode={col.type === 'number' || col.type === 'currency' ? 'decimal' : col.type === 'phone' ? 'tel' : col.type === 'email' ? 'email' : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={keys}
      onBlur={() => onCommit()}
    />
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
