import { AlertTriangle, ArrowDownAZ, ArrowLeft, ArrowUpAZ, CheckCheck, ChevronDown, Columns3, Copy, FormInput, History, LayoutList, MonitorPlay, PanelRight, Pencil, Plus, Redo2, Rows3, Search, Sigma, Sparkles, Stethoscope, Table2, Trash2, Undo2, X, Filter } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox'
import { blankRow, useEditor } from '@/store/editor'
import { newColumn, newSheet, logActivity } from '@/database/repo'
import { computeSheet, formatValue } from '@/engines/formula'
import { parseEntry } from '@/engines/command'
import { sortSheet } from '@/services/workflows'
import type { CellValue, Column, Row } from '@/types'
import { Grid, type CellPos } from './Grid'
import { ColumnEditor } from './ColumnEditor'
import { PhotoManager } from './PhotoManager'
import { ExportMenu } from './ExportMenu'
import { RecordCards } from './RecordCards'
import { confirm } from '@/components/shared/Confirm'
import { prompt } from '@/components/shared/Prompt'
import { notify } from '@/components/shared/notify'
import { Pill } from '@/components/shared/ui'
import { colLetter, cn } from '@/utils/id'
import { resolvedTheme, useUI } from '@/store/ui'

type Panel = { kind: 'column'; colId: string } | { kind: 'record'; rowId: string } | { kind: 'photo'; rowId: string; colId: string } | null
type FilterRule = { colId: string; op: 'contains' | 'equals' | 'empty' | 'notempty' | 'gt' | 'lt'; value: string }

export default function Editor() {
  const { id } = useParams()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { wb, sheetId, load, setSheet, updateSheet, setCell, addRows, deleteRows, updateColumn, undo, redo, apply, past, future, dirty } = useEditor()
  const theme = resolvedTheme(useUI((s) => s.theme))
  const setUI = useUI((s) => s.set)
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState<CellPos | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [panel, setPanel] = useState<Panel>(null)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<FilterRule[]>([])
  const [sort, setSort] = useState<{ colId: string; dir: 'asc' | 'desc' } | null>(null)
  const [view, setView] = useState<'grid' | 'cards'>(() => (matchMedia('(max-width: 767px)').matches ? 'cards' : 'grid'))
  const [sentence, setSentence] = useState('')
  const [highlight, setHighlight] = useState<string>()
  const [showWarnings, setShowWarnings] = useState(true)

  useEffect(() => {
    if (!id) return
    setLoading(true)
    void load(id).then((w) => {
      setLoading(false)
      if (!w) return
      setUI({ lastWorkbookId: w.id })
      const s = params.get('sheet')
      if (s && w.sheets.some((x) => x.id === s)) setSheet(s)
    })
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const sheet = wb?.sheets.find((s) => s.id === sheetId) ?? wb?.sheets[0]

  // Smart Context Switching: remember filters per sheet for this session.
  useEffect(() => {
    if (!sheet) return
    const saved = sessionStorage.getItem(`ctx:${sheet.id}`)
    if (saved) {
      const c = JSON.parse(saved)
      setQuery(c.query ?? ''); setFilters(c.filters ?? []); setSort(c.sort ?? null)
    } else { setQuery(''); setFilters([]); setSort(null) }
    setSelected(new Set())
    setActive(null)
  }, [sheet?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (sheet) sessionStorage.setItem(`ctx:${sheet.id}`, JSON.stringify({ query, filters, sort }))
  }, [query, filters, sort, sheet?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const computed = useMemo(() => (sheet ? computeSheet(sheet) : null), [sheet])
  const rows = useMemo<Row[]>(() => {
    if (!sheet || !computed) return []
    let list = sheet.rows.map((r, i) => ({ r, vals: computed.values[i] }))
    const q = query.trim().toLowerCase()
    if (q) list = list.filter(({ vals }) => vals.some((v, ci) => formatValue(v, sheet.columns[ci]).toLowerCase().includes(q)))
    for (const f of filters) {
      const ci = sheet.columns.findIndex((c) => c.id === f.colId)
      if (ci < 0) continue
      list = list.filter(({ vals }) => {
        const v = vals[ci]
        const s = formatValue(v, sheet.columns[ci]).toLowerCase()
        switch (f.op) {
          case 'contains': return s.includes(f.value.toLowerCase())
          case 'equals': return s === f.value.toLowerCase() || String(v).toLowerCase() === f.value.toLowerCase()
          case 'empty': return v === null || v === ''
          case 'notempty': return !(v === null || v === '')
          case 'gt': return typeof v === 'number' && v > Number(f.value)
          case 'lt': return typeof v === 'number' && v < Number(f.value)
        }
      })
    }
    let out = list.map((x) => x.r)
    if (sort) out = sortSheet({ ...sheet, rows: out }, sort.colId, sort.dir).rows
    return out
  }, [sheet, computed, query, filters, sort])

  // Deep link to a record from search.
  useEffect(() => {
    const rid = params.get('row')
    if (!rid || !sheet) return
    const r = rows.findIndex((x) => x.id === rid)
    if (r >= 0) {
      setActive({ r, c: 0 })
      setHighlight(rid)
      setPanel({ kind: 'record', rowId: rid })
      setTimeout(() => setHighlight(undefined), 2400)
      params.delete('row')
      setParams(params, { replace: true })
    }
  }, [params, rows.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts for undo/redo anywhere in the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  const onToggleSelect = useCallback((rid: string) => setSelected((s) => { const n = new Set(s); if (n.has(rid)) n.delete(rid); else n.add(rid); return n }), [])
  const onToggleAll = useCallback(() => setSelected((s) => (rows.length && rows.every((r) => s.has(r.id)) ? new Set() : new Set(rows.map((r) => r.id)))), [rows])
  const onEdit = useCallback((rowId: string, colId: string, v: CellValue) => setCell(rowId, colId, v), [setCell])
  const onPaste = useCallback((start: CellPos, data: string[][]) => {
    if (!sheet) return
    updateSheet((s) => {
      const rowsCopy = [...s.rows]
      const visible = rows.map((r) => r.id)
      for (let i = 0; i < data.length; i++) {
        let rid = visible[start.r + i]
        if (!rid) {
          const nr = blankRow(s.columns)
          rowsCopy.push(nr)
          rid = nr.id
        }
        const idx = rowsCopy.findIndex((r) => r.id === rid)
        const cells = { ...rowsCopy[idx].cells }
        data[i].forEach((raw, j) => {
          const col = s.columns[start.c + j]
          if (!col || col.type === 'formula' || col.type === 'photo') return
          const t = raw.trim()
          // Pasted text that looks like a formula stays text, so a copied web page can't inject one.
          cells[col.id] = t === '' ? null : (col.type === 'number' || col.type === 'currency') && !Number.isNaN(Number(t.replace(/[,₹\s]/g, ''))) ? Number(t.replace(/[,₹\s]/g, '')) : t.startsWith('=') ? "'" + t : t
        })
        rowsCopy[idx] = { ...rowsCopy[idx], cells, updatedAt: Date.now() }
      }
      return { ...s, rows: rowsCopy }
    }, 'Paste')
    notify.success(`Pasted ${data.length} row${data.length > 1 ? 's' : ''}`, undefined, { label: 'Undo', onAction: undo })
  }, [sheet, rows, updateSheet, undo])

  if (loading) return <div className="p-8"><div className="skeleton h-10 w-72" /><div className="skeleton mt-6 h-[60dvh]" /></div>
  if (!wb || !sheet) return (
    <div className="p-8 text-center">
      <p className="font-display text-xl font-semibold">This workbook isn’t here.</p>
      <p className="mt-1 text-muted">It may have been deleted. Check Recently Deleted in Excel Files.</p>
      <Link to="/app/files" className="btn-plain mt-4 border border-line">Go to Excel Files</Link>
    </div>
  )

  const addRecord = () => {
    const r = blankRow(sheet.columns)
    addRows([r], 'Add record')
    setTimeout(() => setActive({ r: rows.length, c: 0 }), 0)
  }
  const addColumn = async () => {
    const name = await prompt({ title: 'New Column', label: 'Column name', confirmLabel: 'Add' })
    if (!name) return
    const c = newColumn(name)
    updateSheet((s) => ({ ...s, columns: [...s.columns, c] }), 'Add column')
    setPanel({ kind: 'column', colId: c.id })
  }
  const deleteSelected = async () => {
    const ids = [...selected]
    deleteRows(ids)
    setSelected(new Set())
    void logActivity('Deleted records', `${ids.length} · ${wb.name}`, wb.id)
    notify.success(`Deleted ${ids.length} record${ids.length > 1 ? 's' : ''}`, undefined, { label: 'Undo', onAction: undo })
  }
  const bulkSet = async () => {
    const colName = await prompt({ title: 'Edit Selected Records', message: `Type a column name, then you’ll enter the new value for ${selected.size} records.`, label: 'Column name', value: sheet.columns.find((c) => c.type !== 'formula' && c.type !== 'photo')?.name })
    const col = sheet.columns.find((c) => c.name.toLowerCase() === colName?.toLowerCase())
    if (!col) return colName && notify.warning('No column with that name')
    const value = await prompt({ title: `Set “${col.name}”`, label: 'New value', confirmLabel: 'Apply' })
    if (value === null) return
    const v: CellValue = col.type === 'number' || col.type === 'currency' ? Number(value) : col.type === 'checkbox' ? /^(yes|true|1)$/i.test(value) : value
    updateSheet((s) => ({ ...s, rows: s.rows.map((r) => (selected.has(r.id) ? { ...r, cells: { ...r.cells, [col.id]: v }, updatedAt: Date.now() } : r)) }), 'Bulk edit')
    notify.success(`Updated ${selected.size} records`, undefined, { label: 'Undo', onAction: undo })
  }
  const verifySelected = () => {
    updateSheet((s) => ({ ...s, rows: s.rows.map((r) => (selected.has(r.id) ? { ...r, unverified: [] } : r)) }), 'Confirm values')
    notify.success('Marked as checked')
  }
  const duplicateSelected = () => {
    const copies = sheet.rows.filter((r) => selected.has(r.id)).map((r) => ({ ...blankRow([]), cells: { ...r.cells } }))
    addRows(copies, 'Duplicate records')
  }
  const addSheet = async () => {
    const name = await prompt({ title: 'New Sheet', label: 'Sheet name', value: `Sheet ${wb.sheets.length + 1}`, confirmLabel: 'Add' })
    if (!name) return
    const s = newSheet(name, sheet.columns.map((c) => ({ ...c, id: newColumn(c.name).id })))
    // Keep formulas pointing at names; ids are new.
    apply((w) => ({ ...w, sheets: [...w.sheets, { ...s, columns: s.columns.map((c, i) => ({ ...sheet.columns[i], id: c.id })) }] }), 'Add sheet')
    setSheet(s.id)
  }
  const renameSheet = async () => {
    const name = await prompt({ title: 'Rename Sheet', label: 'Sheet name', value: sheet.name })
    if (name) updateSheet((s) => ({ ...s, name }), 'Rename sheet')
  }
  const deleteSheet = async () => {
    if (wb.sheets.length < 2) return notify.info('A workbook needs at least one sheet')
    if (!(await confirm({ title: `Delete the sheet “${sheet.name}”?`, message: `${sheet.rows.length} records will be removed. You can undo, or restore it from Version History.`, confirmLabel: 'Delete Sheet' }))) return
    const rest = wb.sheets.filter((s) => s.id !== sheet.id)
    apply((w) => ({ ...w, sheets: rest }), 'Delete sheet')
    setSheet(rest[0].id)
  }
  const rename = async () => {
    const name = await prompt({ title: 'Rename Workbook', label: 'Workbook name', value: wb.name })
    if (name) apply((w) => ({ ...w, name }), 'Rename')
  }
  const quickAdd = () => {
    if (!sentence.trim()) return
    const parsed = parseEntry(sentence, sheet.columns)
    if (!Object.keys(parsed.cells).length) return notify.warning('Couldn’t find any values', 'Try “5 notebooks at 45” or “Quantity: 5, Price: 45”.')
    const r = blankRow(sheet.columns)
    r.cells = { ...r.cells, ...parsed.cells }
    r.source = 'command'
    r.unverified = Object.keys(parsed.cells)
    addRows([r], 'Add from sentence')
    setSentence('')
    const filled = parsed.explain.map((e) => `${sheet.columns.find((c) => c.id === e.columnId)?.name}: ${formatValue(parsed.cells[e.columnId], sheet.columns.find((c) => c.id === e.columnId))}`).join(' · ')
    notify.success('Record added — please check it', filled, { label: 'Undo', onAction: undo })
  }

  const activeCol = active ? sheet.columns[active.c] : null
  const activeRow = active ? rows[active.r] : null
  const rawActive = activeRow && activeCol ? (activeCol.type === 'formula' ? activeCol.formula : activeRow.cells[activeCol.id]) : null
  const panelCol = panel?.kind === 'column' ? sheet.columns.find((c) => c.id === panel.colId) : null
  const panelRow = panel && panel.kind !== 'column' ? sheet.rows.find((r) => r.id === panel.rowId) : null
  const unverifiedCount = sheet.rows.filter((r) => r.unverified?.length).length

  return (
    <div className="flex h-[calc(100dvh-64px)] flex-col md:h-[calc(100dvh-72px)]">
      {/* Header */}
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-line bg-bg/70 px-3 py-2.5 md:px-5">
        <GlassButton size="md" aria-label="Back to files" className="w-10 !px-0" icon={<ArrowLeft />} onClick={() => nav('/app/files')} />
        <button onClick={rename} className="group flex min-w-0 items-center gap-2 rounded-xl px-2 py-1 hover:bg-fg/5">
          <span className="text-xl">{wb.emoji ?? '📄'}</span>
          <span className="font-display truncate text-[17px] font-bold tracking-tight md:text-[19px]">{wb.name}</span>
          <Pencil className="size-3.5 opacity-0 transition group-hover:opacity-50" />
        </button>
        <span className="hidden text-[12px] text-faint sm:inline" aria-live="polite">{dirty ? 'Saving…' : 'Saved on this device'}</span>
        {unverifiedCount > 0 && <Pill tone="warn"><AlertTriangle className="size-3" /> {unverifiedCount} to check</Pill>}
        <div className="ml-auto flex items-center gap-2">
          <GlassButton size="md" icon={<FormInput />} iconPosition="start" onClick={() => nav(`/app/w/${wb.id}/form?sheet=${sheet.id}`)} className="hidden sm:inline-flex">Form</GlassButton>
          <GlassButton size="md" aria-label="Form entry" icon={<FormInput />} className="w-10 !px-0 sm:hidden" onClick={() => nav(`/app/w/${wb.id}/form?sheet=${sheet.id}`)} />
          <GlassDropdownMenu>
            <GlassDropdownMenuTrigger aria-label="More actions" className="h-10 w-10 !px-0"><ChevronDown className="size-4" /></GlassDropdownMenuTrigger>
            <GlassDropdownMenuContent>
              <GlassDropdownMenuItem onSelect={() => nav(`/app/doctor?w=${wb.id}`)}><Stethoscope /> Check with Excel Doctor</GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => nav(`/app/analytics?w=${wb.id}`)}><Sparkles /> Analytics & insights</GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => nav(`/app/history?w=${wb.id}`)}><History /> Version history</GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => nav(`/present/${wb.id}?sheet=${sheet.id}`)}><MonitorPlay /> Presentation mode</GlassDropdownMenuItem>
              <GlassDropdownMenuSeparator />
              <GlassDropdownMenuItem onSelect={() => updateSheet((s) => ({ ...s, showTotals: !s.showTotals }), 'Totals')}><Sigma /> {sheet.showTotals ? 'Hide' : 'Show'} totals row</GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => updateSheet((s) => ({ ...s, frozenColumns: s.frozenColumns ? 0 : 1 }), 'Freeze')}><Columns3 /> {sheet.frozenColumns ? 'Unfreeze' : 'Freeze'} first column in Excel</GlassDropdownMenuItem>
            </GlassDropdownMenuContent>
          </GlassDropdownMenu>
          <ExportMenu wb={wb} sheet={sheet} />
        </div>
      </div>

      {wb.importWarnings?.length && showWarnings ? (
        <div className="no-print flex items-start gap-3 border-b border-warning/30 bg-warning/8 px-4 py-2.5 text-[13px] md:px-5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer font-medium">Imported with {wb.importWarnings.length} note{wb.importWarnings.length > 1 ? 's' : ''}. Your original file is kept unchanged.</summary>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-muted">{wb.importWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
          <button className="btn-plain !h-7 !px-1.5" aria-label="Hide notes" onClick={() => setShowWarnings(false)}><X className="size-4" /></button>
        </div>
      ) : null}

      {/* Toolbar */}
      <div className="no-print flex items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 no-scrollbar md:px-5">
        <GlassButtonGroup aria-label="Edit" size="md" className="bg-[#FFFAF3]/80 text-[#28090C] dark:bg-[#2f070b]/80 dark:text-[#FFF0DC]">
          <GlassButtonGroupItem aria-label="Undo" disabled={!past.length} onClick={undo}><Undo2 /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Redo" disabled={!future.length} onClick={redo}><Redo2 /></GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem aria-label="Add record" onClick={addRecord}><Rows3 /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Add column" onClick={addColumn}><Columns3 /></GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem aria-label="Sort A to Z by the selected column" disabled={!activeCol} onClick={() => activeCol && setSort({ colId: activeCol.id, dir: 'asc' })}><ArrowDownAZ /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Sort Z to A by the selected column" disabled={!activeCol} onClick={() => activeCol && setSort({ colId: activeCol.id, dir: 'desc' })}><ArrowUpAZ /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Filter by the selected cell’s value" disabled={!activeCol || !activeRow} onClick={() => activeCol && activeRow && setFilters([...filters, { colId: activeCol.id, op: 'equals', value: formatValue(computed!.values[sheet.rows.indexOf(activeRow)][active!.c], activeCol) }])}><Filter /></GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem aria-label="Toggle the side panel" onClick={() => setPanel(panel ? null : activeRow ? { kind: 'record', rowId: activeRow.id } : { kind: 'column', colId: (activeCol ?? sheet.columns[0]).id })}><PanelRight /></GlassButtonGroupItem>
        </GlassButtonGroup>
        <div className="relative ml-1 min-w-[160px] flex-1 md:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this sheet" aria-label="Search this sheet" className="field !h-10 !rounded-full pl-9" />
        </div>
        <GlassTabs<'grid' | 'cards'> aria-label="View" size="md" value={view} onValueChange={setView} options={[{ value: 'grid', label: 'Grid', icon: <Table2 /> }, { value: 'cards', label: 'Cards', icon: <LayoutList /> }]} className="ml-auto shrink-0" />
      </div>

      {/* Active filters + selection bar */}
      {(filters.length > 0 || sort || selected.size > 0) && (
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-line bg-surface-2/60 px-4 py-2 text-[13px] md:px-5">
          {sort && <button className="rounded-full bg-primary/10 px-3 py-1 text-primary" onClick={() => setSort(null)}>Sorted by {sheet.columns.find((c) => c.id === sort.colId)?.name} {sort.dir === 'asc' ? '↑' : '↓'} ✕</button>}
          {filters.map((f, i) => (
            <button key={i} className="rounded-full bg-primary/10 px-3 py-1 text-primary" onClick={() => setFilters(filters.filter((_, k) => k !== i))}>
              {sheet.columns.find((c) => c.id === f.colId)?.name} {f.op === 'equals' ? '=' : f.op} “{f.value}” ✕
            </button>
          ))}
          {(filters.length > 0 || query) && <span className="text-muted">{rows.length} of {sheet.rows.length} records</span>}
          {selected.size > 0 && (
            <div className="ml-auto flex flex-wrap items-center gap-1">
              <Checkbox theme={theme} size="sm" checked={rows.length > 0 && rows.every((r) => selected.has(r.id))} onChange={onToggleAll} label={`${selected.size} selected`} color="#790B13" />
              <button className="btn-plain !h-8" onClick={bulkSet}><Pencil className="size-3.5" /> Edit</button>
              <button className="btn-plain !h-8" onClick={verifySelected}><CheckCheck className="size-3.5" /> Mark checked</button>
              <button className="btn-plain !h-8" onClick={duplicateSelected}><Copy className="size-3.5" /> Duplicate</button>
              <button className="btn-plain !h-8 text-danger" onClick={deleteSelected}><Trash2 className="size-3.5" /> Delete</button>
            </div>
          )}
        </div>
      )}

      {/* Formula bar */}
      {view === 'grid' && (
        <div className="no-print hidden items-center gap-2 border-b border-line px-4 py-1.5 text-[13px] md:flex md:px-5">
          <span className="w-16 shrink-0 rounded-md bg-fg/5 px-2 py-1 text-center font-mono text-[12px] text-muted">{active && activeCol ? `${colLetter(active.c)}${active.r + 2}` : '—'}</span>
          <Sigma className="size-4 shrink-0 text-gold" />
          <input
            key={`${active?.r}:${active?.c}:${String(rawActive)}`}
            className="h-8 min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none disabled:opacity-60"
            aria-label="Cell value or formula"
            disabled={!activeRow || !activeCol || activeCol.type === 'photo'}
            defaultValue={rawActive === null || rawActive === undefined ? '' : String(rawActive)}
            placeholder={activeCol?.type === 'formula' ? 'Calculation column: edit it in column settings' : 'Select a cell. Start with = for a formula, e.g. =SUM(D2:D20)'}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !activeRow || !activeCol) return
              const t = e.currentTarget.value
              if (activeCol.type === 'formula') updateColumn(activeCol.id, { formula: t })
              else setCell(activeRow.id, activeCol.id, t === '' ? null : t.startsWith('=') ? t : activeCol.type === 'number' || activeCol.type === 'currency' ? (Number.isNaN(Number(t)) ? t : Number(t)) : t)
            }}
          />
        </div>
      )}

      {/* Body */}
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {view === 'grid' ? (
            <Grid
              sheet={sheet}
              rows={rows}
              selected={selected}
              onToggleSelect={onToggleSelect}
              onToggleAll={onToggleAll}
              active={active}
              onActive={setActive}
              onEdit={onEdit}
              onPaste={onPaste}
              onAddRow={addRecord}
              onColumnClick={(colId) => setPanel({ kind: 'column', colId })}
              onPhotoClick={(rowId, colId) => setPanel({ kind: 'photo', rowId, colId })}
              sort={sort}
              highlight={highlight}
            />
          ) : (
            <RecordCards sheet={sheet} rows={rows} onOpen={(rowId) => setPanel({ kind: 'record', rowId })} onNew={() => nav(`/app/w/${wb.id}/form?sheet=${sheet.id}`)} selected={selected} onToggleSelect={onToggleSelect} />
          )}
        </div>
        {panel && (
          <aside className="no-print fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-[28px] border-t border-line bg-surface p-5 pb-[calc(20px+var(--safe-bottom))] shadow-lift sheet-up md:static md:z-auto md:max-h-none md:w-[360px] md:shrink-0 md:rounded-none md:border-t-0 md:border-l md:shadow-none md:[animation:none]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-[17px] font-semibold">{panel.kind === 'column' ? 'Column settings' : panel.kind === 'photo' ? 'Photos' : 'Record'}</h2>
              <button className="btn-plain !h-8 !px-2" aria-label="Close panel" onClick={() => setPanel(null)}><X className="size-4" /></button>
            </div>
            {panel.kind === 'column' && panelCol && (
              <ColumnEditor
                key={panelCol.id}
                sheet={sheet}
                col={panelCol}
                onChange={(p) => updateColumn(panelCol.id, p)}
                onMove={(dir) => updateSheet((s) => {
                  const i = s.columns.findIndex((c) => c.id === panelCol.id)
                  const j = i + dir
                  if (j < 0 || j >= s.columns.length) return s
                  const cols = [...s.columns]
                  ;[cols[i], cols[j]] = [cols[j], cols[i]]
                  return { ...s, columns: cols }
                }, 'Move column')}
                onDelete={async () => {
                  if (!(await confirm({ title: `Delete the column “${panelCol.name}”?`, message: 'Its values in every record will be removed. You can undo this.', confirmLabel: 'Delete Column' }))) return
                  updateSheet((s) => ({ ...s, columns: s.columns.filter((c) => c.id !== panelCol.id) }), 'Delete column')
                  setPanel(null)
                }}
              />
            )}
            {panel.kind === 'photo' && panelRow && (
              <PhotoManager workbookId={wb.id} rowId={panelRow.id} value={panelRow.cells[panel.colId] ?? null} onChange={(v) => setCell(panelRow.id, panel.colId, v)} />
            )}
            {panel.kind === 'record' && panelRow && (
              <RecordDetails sheetColumns={sheet.columns} row={panelRow} values={computed!.values[sheet.rows.indexOf(panelRow)] ?? []} onPhotos={(colId) => setPanel({ kind: 'photo', rowId: panelRow.id, colId })} onVerify={() => updateSheet((s) => ({ ...s, rows: s.rows.map((r) => (r.id === panelRow.id ? { ...r, unverified: [] } : r)) }), 'Confirm values')} onEdit={(colId, v) => setCell(panelRow.id, colId, v)} onDelete={() => { deleteRows([panelRow.id]); setPanel(null); notify.success('Record deleted', undefined, { label: 'Undo', onAction: undo }) }} />
            )}
          </aside>
        )}
      </div>

      {/* Sheet tabs + quick add */}
      <div className="no-print border-t border-line bg-bg/80 pb-[calc(84px+var(--safe-bottom))] md:pb-0">
        <form className="flex items-center gap-2 px-3 py-2 md:px-5" onSubmit={(e) => { e.preventDefault(); quickAdd() }}>
          <Sparkles className="size-4 shrink-0 text-accent" />
          <input value={sentence} onChange={(e) => setSentence(e.target.value)} className="h-9 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint" placeholder={`Type a record in plain words, e.g. “${exampleFor(sheet.columns)}”`} aria-label="Add a record in plain words" />
          <GlassButton size="sm" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" type="submit" disabled={!sentence.trim()}>Add</GlassButton>
        </form>
        <div className="flex items-center gap-1 overflow-x-auto border-t border-line px-3 py-1.5 no-scrollbar md:px-5">
          {wb.sheets.map((s) => (
            <button key={s.id} onClick={() => setSheet(s.id)} onDoubleClick={renameSheet} className={cn('press relative h-8 shrink-0 rounded-lg px-3 text-[13px] font-medium', s.id === sheet.id ? 'bg-primary text-primary-ink' : 'text-muted hover:bg-fg/5')}>
              {s.name} <span className="opacity-60">· {s.rows.length}</span>
            </button>
          ))}
          <button className="btn-plain !h-8 shrink-0 !px-2" aria-label="Add sheet" onClick={addSheet}><Plus className="size-4" /></button>
          <GlassDropdownMenu>
            <GlassDropdownMenuTrigger aria-label="Sheet actions" className="h-8 w-8 shrink-0 !px-0"><ChevronDown className="size-3.5" /></GlassDropdownMenuTrigger>
            <GlassDropdownMenuContent>
              <GlassDropdownMenuItem onSelect={renameSheet}><Pencil /> Rename sheet</GlassDropdownMenuItem>
              <GlassDropdownMenuItem destructive onSelect={deleteSheet}><Trash2 /> Delete sheet</GlassDropdownMenuItem>
            </GlassDropdownMenuContent>
          </GlassDropdownMenu>
        </div>
      </div>
    </div>
  )
}

function exampleFor(cols: Column[]) {
  const names = cols.map((c) => c.name.toLowerCase())
  if (names.some((n) => n.includes('damage'))) return '5 teddy bears at 499, packaging damaged'
  if (names.some((n) => n.includes('student'))) return 'Asha, maths 78, science 81'
  if (names.some((n) => n.includes('amount'))) return 'Lunch with client 640 today'
  return '3 notebooks at 45'
}

function RecordDetails({ sheetColumns, row, values, onEdit, onPhotos, onVerify, onDelete }: { sheetColumns: Column[]; row: Row; values: unknown[]; onEdit: (colId: string, v: CellValue) => void; onPhotos: (colId: string) => void; onVerify: () => void; onDelete: () => void }) {
  const shield = useUI((s) => s.privacyShield)
  const source = { manual: 'Typed by hand', import: 'Imported from a file', ocr: 'Read from a photo (OCR)', voice: 'Spoken (voice)', command: 'From a sentence', barcode: 'Scanned barcode', remote: 'Sent from a paired phone' }[row.source ?? 'manual']
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <Pill>{source}</Pill>
        {row.unverified?.length ? <Pill tone="warn">{row.unverified.length} value{row.unverified.length > 1 ? 's' : ''} to check</Pill> : <Pill tone="good">Confirmed</Pill>}
        <span className="text-faint">Edited {new Date(row.updatedAt).toLocaleString()}</span>
      </div>
      {sheetColumns.map((c, i) => (
        <label key={c.id} className="block text-[13px]" data-confidential={c.confidential && shield ? 'true' : undefined}>
          <span className="mb-1 flex items-center gap-1.5 text-muted">{c.name}{row.unverified?.includes(c.id) && <AlertTriangle className="size-3 text-warning" aria-label="Needs checking" />}</span>
          {c.type === 'photo' ? (
            <button className="btn-plain w-full justify-start border border-line" onClick={() => onPhotos(c.id)}>Manage photos</button>
          ) : c.type === 'formula' ? (
            <div className="rounded-xl bg-fg/5 px-3 py-2.5 tabular-nums">{formatValue(values[i] as never, undefined)}</div>
          ) : c.type === 'select' ? (
            <select className="field" value={String(row.cells[c.id] ?? '')} onChange={(e) => onEdit(c.id, e.target.value || null)}>
              <option value="">—</option>
              {c.options?.map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : c.type === 'checkbox' ? (
            <input type="checkbox" className="size-5 accent-[#790B13]" checked={row.cells[c.id] === true} onChange={(e) => onEdit(c.id, e.target.checked)} />
          ) : (
            <input className="field" type={c.type === 'date' ? 'date' : 'text'} inputMode={c.type === 'number' || c.type === 'currency' ? 'decimal' : undefined} defaultValue={row.cells[c.id] === null || row.cells[c.id] === undefined ? '' : String(row.cells[c.id])} onBlur={(e) => {
              const t = e.target.value
              const v = t === '' ? null : (c.type === 'number' || c.type === 'currency') && !Number.isNaN(Number(t)) ? Number(t) : t
              if (v !== (row.cells[c.id] ?? null)) onEdit(c.id, v)
            }} />
          )}
        </label>
      ))}
      <div className="flex gap-2 pt-2">
        {row.unverified?.length ? <button className="btn-plain flex-1 justify-center bg-primary !text-primary-ink" onClick={onVerify}><CheckCheck className="size-4" /> Everything is correct</button> : null}
        <button className="btn-plain text-danger" onClick={onDelete}><Trash2 className="size-4" /> Delete</button>
      </div>
    </div>
  )
}
