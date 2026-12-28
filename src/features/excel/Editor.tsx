import { AlertTriangle, ArrowDownAZ, ArrowLeft, ArrowRight, ArrowUpAZ, CheckCheck, FileUp, ReceiptText, ChevronDown, Columns3, Copy, FormInput, History, LayoutList, MonitorPlay, PanelRight, Pencil, Plus, Rows3, Search, Sigma, Sparkles, Stethoscope, Table2, Trash2, X, Filter } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useMedia } from '@/hooks/useMedia'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import { Checkbox } from '@/components/shared/Controls'
import { blankRow, useEditor } from '@/store/editor'
import { newColumn, newSheet, logActivity } from '@/database/repo'
import { computeSheet, formatValue, typedNumber } from '@/engines/formula'
import { parseEntry } from '@/engines/command'
import { sortSheet } from '@/services/workflows'
import type { CellValue, Column, Row } from '@/types'
import { Grid, selOf, type CellPos, type Sel } from './Grid'
import { Ribbon, type DialogKind } from './Ribbon'
import { SheetDialogs } from './SheetDialogs'
import { ChartsPanel } from './Charts'
import { PageSetupDialog, PrintPreview } from './PageLayout'
import { ContextMenu, FormulaBar, QuickPrompts } from './EditorParts'
import * as ops from './ops'
import { duplicateSheet, moveSheet, styleKey } from '@/engines/sheetformat'
import { downloadExport } from './ExportMenu'
import type { CellStyle } from '@/types'
import { ColumnEditor } from './ColumnEditor'
import { PhotoManager } from './PhotoManager'
import { MobileBar } from './MobileBar'
import { ImportRows, pickRowsFile, type RowsFile } from './ImportRows'
import { billRows } from '@/engines/invoice'
import { ExportMenu } from './ExportMenu'
import { EditorAssistant } from './EditorAssistant'
import { RecordCards } from './RecordCards'
import { confirm } from '@/components/shared/Confirm'
import { prompt } from '@/components/shared/Prompt'
import { errorMessage, notify } from '@/components/shared/notify'
import { Pill } from '@/components/shared/ui'
import { colLetter, cn, letterIndex } from '@/utils/id'
import { resolvedTheme, useUI } from '@/store/ui'

type Panel = { kind: 'column'; colId: string } | { kind: 'record'; rowId: string } | { kind: 'photo'; rowId: string; colId: string } | null
type FilterRule = { colId: string; op: 'contains' | 'equals' | 'empty' | 'notempty' | 'gt' | 'lt'; value: string }

export default function Editor() {
  const narrow = useMedia('(max-width: 639px)')
  // The same rule as the `wide:` variant: phones in either direction get the compact tools.
  const compact = !useMedia('(min-width: 48rem) and (min-height: 32rem)')
  const [ranging, setRanging] = useState(false)
  const [fullTools, setFullTools] = useState(false)
  const [rowsFile, setRowsFile] = useState<RowsFile | null>(null)
  const { id } = useParams()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { wb, sheetId, load, setSheet, updateSheet, setCell, addRows, deleteRows, updateColumn, undo, redo, apply, past, future, dirty } = useEditor()
  const theme = resolvedTheme(useUI((s) => s.theme))
  const setUI = useUI((s) => s.set)
  const [loading, setLoading] = useState(true)
  const [active, setActiveRaw] = useState<CellPos | null>(null)
  const [extent, setExtent] = useState<CellPos | null>(null)
  const setActive = useCallback((a: CellPos | null) => { setActiveRaw(a); setExtent(a) }, [])
  const onSelect = useCallback((a: CellPos | null, e?: CellPos | null) => { setActiveRaw(a); setExtent(e === undefined ? a : e) }, [])
  const bill = (ids: string[]) => nav(`/app/w/${id}/bill?sheet=${sheetId ?? ''}&rows=${ids.join(',')}`)
  const addFromFile = async () => { try { setRowsFile(await pickRowsFile()) } catch (e) { notify.error('That file could not be read', errorMessage(e)) } }
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const [painter, setPainter] = useState<CellStyle | null>(null)
  const [showFormulas, setShowFormulas] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const formulaRef = useRef<HTMLInputElement>(null)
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

  const computed = useMemo(() => (sheet && wb ? computeSheet(sheet, wb) : null), [sheet, wb])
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
    const hidden = new Set([...(sheet.hiddenRows ?? []), ...(sheet.groups ?? []).filter((g) => g.collapsed).flatMap((g) => g.rowIds)])
    if (hidden.size) out = out.filter((r) => !hidden.has(r.id))
    if (sort) out = sortSheet({ ...sheet, rows: out }, sort.colId, sort.dir, wb ?? undefined).rows
    return out
  }, [sheet, wb, computed, query, filters, sort])

  const sel: Sel | null = active ? selOf(active, extent ?? active) : null
  const ctx: ops.Ctx | null = sheet ? { sheet, rows, sel, active } : null
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  const natural = !query.trim() && !filters.length && !sort && !(sheet?.hiddenRows?.length) && !(sheet?.groups ?? []).some((g) => g.collapsed)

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
      const k = e.key.toLowerCase()
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      if (k === 'y') { e.preventDefault(); redo() }
      if (k === 'f') { e.preventDefault(); setDialog('find') }
      if (k === 'h') { e.preventDefault(); setDialog('replace') }
      const c = ctxRef.current
      if (c?.sel && !e.shiftKey && !e.altKey) {
        if (k === 'b') { e.preventDefault(); ops.toggle(c, 'bold') }
        if (k === 'i') { e.preventDefault(); ops.toggle(c, 'italic') }
        if (k === 'u') { e.preventDefault(); ops.toggle(c, 'underline') }
        if (k === '5') { e.preventDefault(); ops.toggle(c, 'strike') }
      }
      if (c?.sel && e.shiftKey && (k === '%' || e.code === 'Digit5')) { e.preventDefault(); ops.format(c, { numFmt: '0%' }, 'Percent') }
      if (c?.sel && e.shiftKey && (k === '$' || e.code === 'Digit4')) { e.preventDefault(); ops.format(c, { numFmt: '"₹"#,##0.00' }, 'Currency') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  const onToggleSelect = useCallback((rid: string) => setSelected((s) => { const n = new Set(s); if (n.has(rid)) n.delete(rid); else n.add(rid); return n }), [])
  const onToggleAll = useCallback(() => setSelected((s) => (rows.length && rows.every((r) => s.has(r.id)) ? new Set() : new Set(rows.map((r) => r.id)))), [rows])
  const onEdit = useCallback((rowId: string, colId: string, v: CellValue) => setCell(rowId, colId, v), [setCell])
  const onPaste = useCallback((start: CellPos, data: string[][]) => {
    if (!sheet) return
    const across = Math.max(1, ...data.map((d) => d.length))
    if (ops.blocked(sheet, rows.slice(start.r, start.r + data.length).map((r) => r.id), sheet.columns.slice(start.c, start.c + across).map((c) => c.id))) return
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
          cells[col.id] = t === '' ? null : (col.type === 'number' || col.type === 'currency') && typedNumber(t) !== null ? typedNumber(t) : t.startsWith('=') ? "'" + t : t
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
    if (ops.blocked(sheet, ids)) return
    deleteRows(ids)
    setSelected(new Set())
    void logActivity('Deleted records', `${ids.length} · ${wb.name}`, wb.id)
    notify.success(`Deleted ${ids.length} record${ids.length > 1 ? 's' : ''}`, undefined, { label: 'Undo', onAction: undo })
  }
  const bulkSet = async () => {
    const colName = await prompt({ title: 'Edit Selected Records', message: `Type a column name, then you’ll enter the new value for ${selected.size} records.`, label: 'Column name', value: sheet.columns.find((c) => c.type !== 'formula' && c.type !== 'photo')?.name })
    const col = sheet.columns.find((c) => c.name.toLowerCase() === colName?.toLowerCase())
    if (!col) return colName && notify.warning('No column with that name')
    if (col.type === 'formula' || col.type === 'photo') return notify.info(`“${col.name}” can’t be filled this way`, col.type === 'formula' ? 'It is calculated. Change its formula in the column settings.' : 'Add photos from each record.')
    if (ops.blocked(sheet, [...selected], [col.id])) return
    const value = await prompt({ title: `Set “${col.name}”`, label: 'New value', confirmLabel: 'Apply' })
    if (value === null) return
    const numeric = col.type === 'number' || col.type === 'currency'
    if (numeric && value.trim() && typedNumber(value) === null) return notify.warning(`“${value}” is not a number`, `“${col.name}” holds numbers, for example 1,250 or 49.50.`)
    const v: CellValue = !value.trim() ? null : numeric ? typedNumber(value) : col.type === 'checkbox' ? /^(yes|true|1)$/i.test(value) : value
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
  const duplicateThisSheet = () => {
    const names = new Set(wb.sheets.map((s) => s.name.toLowerCase()))
    let name = `${sheet.name} (copy)`, k = 2
    while (names.has(name.toLowerCase())) name = `${sheet.name} (copy ${k++})`
    const d = duplicateSheet(sheet, name)
    apply((w) => { const i = w.sheets.findIndex((s) => s.id === sheet.id); const sheets = [...w.sheets]; sheets.splice(i + 1, 0, d); return { ...w, sheets } }, 'Duplicate sheet')
    setSheet(d.id)
  }
  const moveThisSheet = (by: -1 | 1) => apply((w) => moveSheet(w, sheet.id, by), by < 0 ? 'Move sheet left' : 'Move sheet right')
  const setTabColor = (c?: string) => updateSheet((s) => ({ ...s, tabColor: c }), 'Sheet tab colour')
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
  const addr = (r: number, c: number) => { const id = rows[r]?.id; const i = id ? sheet.rows.findIndex((x) => x.id === id) : r; return `${colLetter(c)}${i + 2}` }
  /** Protected sheets block edits to locked cells (all cells unless unlocked). */
  const locked = (rowId: string, colId: string) => {
    if (!sheet.protection?.on) return false
    if (sheet.styles?.[styleKey(rowId, colId)]?.locked === false) return false
    notify.info('This cell is protected', 'Unprotect the sheet in Review → Protect sheet to change it.')
    return true
  }
  const goTo = (text: string) => {
    const t = text.trim()
    const name = wb.names?.find((n) => n.name.toLowerCase() === t.toLowerCase())
    const ref = (name ? name.ref.replace(/^.*!/, '') : t).replace(/\$/g, '').toUpperCase()
    const m = /^([A-Z]{1,3})(\d+)(?::([A-Z]{1,3})(\d+))?$/.exec(ref)
    if (!m) return notify.warning('Type a cell like D12, a range like A2:C9, or a name')
    const toPos = (L: string, n: string): CellPos | null => {
      const c = letterIndex(L); const rid = sheet.rows[Number(n) - 2]?.id
      const r = rid ? rows.findIndex((x) => x.id === rid) : -1
      return c >= 0 && c < sheet.columns.length && r >= 0 ? { r, c } : null
    }
    const a = toPos(m[1], m[2]); const b = m[3] ? toPos(m[3], m[4]) : a
    if (!a || !b) return notify.warning('That cell is outside this sheet (or hidden by a filter)')
    onSelect(a, b)
  }
  const confirmDelete = async (what: 'rows' | 'columns') => {
    if (!ctx?.sel) return
    if (sheet.protection?.on) return void ops.blocked(sheet, [])
    const n = what === 'rows' ? sel!.r2 - sel!.r1 + 1 : sel!.c2 - sel!.c1 + 1
    if (what === 'columns' && n >= sheet.columns.filter((c) => !c.hidden).length) return notify.info('A sheet needs at least one column')
    if (!(await confirm({ title: `Delete ${n} ${what === 'rows' ? 'row' : 'column'}${n > 1 ? 's' : ''}?`, message: 'Formulas that pointed at them show #REF!. You can undo this.', confirmLabel: 'Delete' }))) return
    if (what === 'rows') ops.deleteSelectedRows(ctx); else ops.deleteSelectedColumns(ctx)
    onSelect(null)
  }
  const doMerge = async (center: boolean) => {
    if (!ctx) return
    const a = ops.areaOf(ctx)
    if (!a) return
    if (!natural) return notify.info('Clear the sort and filters first', 'Merged cells follow the original order of records.')
    const lost = (await import('@/engines/sheetformat')).valuesLostByMerge(sheet, a)
    if (lost && !(await confirm({ title: 'Merge cells?', message: `Only the top-left value is kept; ${lost} other value${lost > 1 ? 's' : ''} will be removed. You can undo this.`, confirmLabel: 'Merge' }))) return
    ops.doMerge(ctx, center)
  }
  const saveCopy = async () => {
    const { duplicateWorkbook } = await import('@/database/repo')
    try {
      const copy = await duplicateWorkbook(wb)
      notify.success('Copy saved', copy.name, { label: 'Open', onAction: () => nav(`/app/w/${copy.id}`) })
    } catch (e) { notify.warning('Could not save a copy', (e as Error).message) }
  }

  return (
    <div className="flex h-[calc(100dvh-64px)] flex-col md:h-[calc(100dvh-72px)] short:h-dvh!">
      {/* Header */}
      <div className="no-print flex items-center gap-2 border-b border-line bg-bg/70 px-3 py-2.5 max-sm:gap-1.5 md:px-5">
        <GlassButton size="md" aria-label="Back to files" className="w-10 !px-0" icon={<ArrowLeft />} onClick={() => nav('/app/files')} />
        <button onClick={rename} className="group flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1 text-left hover:bg-fg/5 sm:flex-initial">
          <span className="text-xl">{wb.emoji ?? '📄'}</span>
          <span className="font-display truncate text-[17px] font-bold tracking-tight md:text-[19px]">{wb.name}</span>
          <Pencil className="size-3.5 opacity-0 transition group-hover:opacity-50" />
        </button>
        <span className="hidden text-[12px] text-faint sm:inline" aria-live="polite">{dirty ? 'Saving…' : 'Saved on this device'}</span>
        {unverifiedCount > 0 && <Pill tone="warn"><AlertTriangle className="size-3" /> {unverifiedCount} to check</Pill>}
        <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:gap-1.5">
          {!narrow && <GlassButton size="md" icon={<FormInput />} iconPosition="start" onClick={() => nav(`/app/w/${wb.id}/form?sheet=${sheet.id}`)}>Form</GlassButton>}
          <GlassDropdownMenu>
            <GlassDropdownMenuTrigger aria-label="More actions" className="h-10 w-10 !px-0"><ChevronDown className="size-4" /></GlassDropdownMenuTrigger>
            <GlassDropdownMenuContent>
              {narrow && <GlassDropdownMenuItem onSelect={() => nav(`/app/w/${wb.id}/form?sheet=${sheet.id}`)}><FormInput /> Form entry</GlassDropdownMenuItem>}
              <GlassDropdownMenuItem onSelect={() => void addFromFile()}><FileUp /> Add records from a file</GlassDropdownMenuItem>
              <GlassDropdownMenuItem disabled={!activeRow && !selected.size} onSelect={() => bill(selected.size ? [...selected] : [activeRow!.id])}><ReceiptText /> Make a bill (GST, UPI QR)</GlassDropdownMenuItem>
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
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 md:flex-nowrap md:px-5">
        <GlassButtonGroup aria-label="Edit" size="md" className="bg-[#FFFAF3]/80 text-[#28090C] dark:bg-[#2f070b]/80 dark:text-[#FFF0DC]">
          <GlassButtonGroupItem aria-label="Add record" onClick={addRecord}><Rows3 /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Add column" onClick={addColumn}><Columns3 /></GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem aria-label="Sort A to Z by the selected column" disabled={!activeCol} onClick={() => activeCol && setSort({ colId: activeCol.id, dir: 'asc' })}><ArrowDownAZ /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Sort Z to A by the selected column" disabled={!activeCol} onClick={() => activeCol && setSort({ colId: activeCol.id, dir: 'desc' })}><ArrowUpAZ /></GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Filter by the selected cell’s value" disabled={!activeCol || !activeRow} onClick={() => activeCol && activeRow && setFilters([...filters, { colId: activeCol.id, op: 'equals', value: formatValue(computed!.values[sheet.rows.indexOf(activeRow)][active!.c], activeCol) }])}><Filter /></GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem aria-label="Toggle the side panel" onClick={() => setPanel(panel ? null : activeRow ? { kind: 'record', rowId: activeRow.id } : { kind: 'column', colId: (activeCol ?? sheet.columns[0]).id })}><PanelRight /></GlassButtonGroupItem>
        </GlassButtonGroup>
        <div className="flex min-w-0 basis-full items-center gap-2 md:ml-1 md:basis-auto md:flex-1 short:basis-0 short:flex-1">
          <div className="relative min-w-0 flex-1 md:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this sheet" aria-label="Search this sheet" className="field !h-10 !rounded-full pl-9" />
          </div>
          <AdaptiveTabs<'grid' | 'cards'> aria-label="View" size="md" value={view} onValueChange={setView} options={[{ value: 'grid', label: narrow ? '' : 'Grid', 'aria-label': 'Grid', icon: <Table2 /> }, { value: 'cards', label: narrow ? '' : 'Cards', 'aria-label': 'Cards', icon: <LayoutList /> }]} className="ml-auto w-auto shrink-0" />
        </div>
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
              <button className="btn-plain !h-8" onClick={() => bill([...selected])}><ReceiptText className="size-3.5" /> Make a bill</button>
              <button className="btn-plain !h-8" onClick={bulkSet}><Pencil className="size-3.5" /> Edit</button>
              <button className="btn-plain !h-8" onClick={verifySelected}><CheckCheck className="size-3.5" /> Mark checked</button>
              <button className="btn-plain !h-8" onClick={duplicateSelected}><Copy className="size-3.5" /> Duplicate</button>
              <button className="btn-plain !h-8 text-danger" onClick={deleteSelected}><Trash2 className="size-3.5" /> Delete</button>
            </div>
          )}
        </div>
      )}

      {/* Ribbon + formula bar */}
      {view === 'grid' && ctx && (
        <div>
          {compact && <MobileBar ctx={ctx} wb={wb} canUndo={past.length > 0} canRedo={future.length > 0} undo={undo} redo={redo} ranging={ranging} setRanging={setRanging} onDeleteRows={() => void confirmDelete('rows')} full={fullTools} setFull={setFullTools} />}
          {(!compact || fullTools) && <Ribbon
            wb={wb}
            ctx={ctx}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            undo={undo}
            redo={redo}
            open={setDialog}
            painter={!!painter}
            setPainter={(on) => setPainter(on ? ops.styleAtActive(ctx) : null)}
            showFormulas={showFormulas}
            setShowFormulas={setShowFormulas}
            onExport={(k) => void downloadExport(wb, sheet, k)}
            onSaveCopy={saveCopy}
            onHistory={() => nav(`/app/history?w=${wb.id}`)}
            onDoctor={() => nav(`/app/doctor?w=${wb.id}`)}
            onPresent={() => nav(`/present/${wb.id}?sheet=${sheet.id}`)}
            onFocus={() => setUI({ focusMode: true } as never)}
            onConfirmDelete={confirmDelete}
            onMerge={doMerge}
            onPaste={() => { if (!ops.pasteInternal(ctx)) void navigator.clipboard?.readText().then((t) => t && active && onPaste(active, t.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t')))).catch(() => notify.info('Press Ctrl+V to paste from other apps')) }}
            onValidation={() => activeCol && setPanel({ kind: 'column', colId: activeCol.id })}
          />}
          <FormulaBar
            key={`${sheet.id}:${active?.r}:${active?.c}:${String(rawActive)}`}
            address={sel ? (sel.r1 === sel.r2 && sel.c1 === sel.c2 ? addr(sel.r1, sel.c1) : `${addr(sel.r1, sel.c1)}:${addr(sel.r2, sel.c2)}`) : ''}
            initial={rawActive === null || rawActive === undefined ? '' : String(rawActive)}
            disabled={!activeRow || !activeCol || activeCol.type === 'photo'}
            placeholder={activeCol?.type === 'formula' ? 'Calculation column: edit it in column settings' : 'Select a cell. Start with = for a formula, e.g. =SUM(D2:D20)'}
            sheet={sheet}
            onGo={goTo}
            onCommit={(t) => {
              if (!activeRow || !activeCol) return
              if (activeCol.type === 'formula') updateColumn(activeCol.id, { formula: t })
              else if (!locked(activeRow.id, activeCol.id)) setCell(activeRow.id, activeCol.id, t === '' ? null : t.startsWith('=') ? t : activeCol.type === 'number' || activeCol.type === 'currency' ? typedNumber(t) ?? t : t)
            }}
            inputRef={formulaRef}
          />
        </div>
      )}
      {(sheet.groups?.length ?? 0) > 0 && view === 'grid' && (
        <div className="no-print flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5 text-[12.5px] md:px-5">
          <span className="text-muted">Groups:</span>
          {sheet.groups!.map((g, i) => (
            <button key={g.id} type="button" className="rounded-full border border-line px-2.5 py-0.5 hover:bg-primary/8" aria-expanded={!g.collapsed} onClick={() => updateSheet((s) => ({ ...s, groups: (s.groups ?? []).map((x) => (x.id === g.id ? { ...x, collapsed: !x.collapsed } : x)) }), g.collapsed ? 'Expand group' : 'Collapse group')}>
              {g.collapsed ? '▸' : '▾'} Group {i + 1} · {g.rowIds.length} rows
            </button>
          ))}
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
              wb={wb}
              active={active}
              extent={extent}
              onSelect={(a, e) => { if (ranging && active && a) { setExtent(a); setRanging(false) } else onSelect(a, e) }}
              onEdit={(rid, cid, v) => { if (!locked(rid, cid)) onEdit(rid, cid, v) }}
              onPaste={onPaste}
              onClipboard={(kind, text) => {
                if (!ctx) return false
                if (kind === 'paste') return ops.pasteInternal(ctx, 'all', text)
                return ops.copy(ctx, kind === 'cut', wb) !== null
              }}
              onAddRow={addRecord}
              onColumnSettings={(colId) => setPanel({ kind: 'column', colId })}
              onPhotoClick={(rowId, colId) => setPanel({ kind: 'photo', rowId, colId })}
              onFill={(from, to) => ctx && ops.fill(ctx, from, to)}
              onResizeColumn={(colId, w) => ops.setWidth([colId], w)}
              onResizeRow={(rowId, h) => ops.setHeight([rowId], h)}
              onAutoFit={(colId) => ops.autoFitColumns(sheet, [colId], wb)}
              onContextMenu={(x, y) => setMenu({ x, y })}
              onFormatPaint={painter ? () => { const c = ctxRef.current; if (c) ops.format(c, (p) => ({ ...p, ...painter, locked: p.locked }), 'Format Painter'); setPainter(null) } : undefined}
              isLocked={locked}
              showFormulas={showFormulas}
              natural={natural}
              sort={sort}
              highlight={highlight}
            />
          ) : (
            <RecordCards sheet={sheet} wb={wb} rows={rows} onOpen={(rowId) => setPanel({ kind: 'record', rowId })} onNew={() => nav(`/app/w/${wb.id}/form?sheet=${sheet.id}`)} selected={selected} onToggleSelect={onToggleSelect} />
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
                  if (ops.blocked(sheet, sheet.rows.map((r) => r.id), [panelCol.id])) return
                  if (!(await confirm({ title: `Delete the column “${panelCol.name}”?`, message: 'Its values in every record will be removed. You can undo this.', confirmLabel: 'Delete Column' }))) return
                  updateSheet((s) => ({ ...s, columns: s.columns.filter((c) => c.id !== panelCol.id) }), 'Delete column')
                  setPanel(null)
                }}
              />
            )}
            {panel.kind === 'photo' && panelRow && (
              <PhotoManager workbookId={wb.id} rowId={panelRow.id} value={panelRow.cells[panel.colId] ?? null} onChange={(v) => { if (!locked(panelRow.id, panel.colId)) setCell(panelRow.id, panel.colId, v) }} />
            )}
            {panel.kind === 'record' && panelRow && (
              <RecordDetails sheetColumns={sheet.columns} row={panelRow} values={computed!.values[sheet.rows.indexOf(panelRow)] ?? []} onPhotos={(colId) => setPanel({ kind: 'photo', rowId: panelRow.id, colId })} onVerify={() => updateSheet((s) => ({ ...s, rows: s.rows.map((r) => (r.id === panelRow.id ? { ...r, unverified: [] } : r)) }), 'Confirm values')} onEdit={(colId, v) => { if (!locked(panelRow.id, colId)) setCell(panelRow.id, colId, v) }} onBill={() => bill(billRows(sheet, [panelRow.id]).map((r) => r.id))} onDelete={() => { if (ops.blocked(sheet, [panelRow.id])) return; deleteRows([panelRow.id]); setPanel(null); notify.success('Record deleted', undefined, { label: 'Undo', onAction: undo }) }} />
            )}
          </aside>
        )}
      </div>

      {view === 'grid' && <ChartsPanel sheet={sheet} wb={wb} />}
      {ctx && (
        <SheetDialogs
          kind={dialog}
          close={() => setDialog(null)}
          wb={wb}
          ctx={ctx}
          onFilter={(f) => setFilters([...filters, f])}
          onSelectCell={(rowId, colId) => { const r = rows.findIndex((x) => x.id === rowId); const c = sheet.columns.findIndex((x) => x.id === colId); if (r >= 0 && c >= 0) setActive({ r, c }) }}
          onUseFormula={(f) => {
            if (!activeRow || !activeCol) return notify.info('Select a cell first')
            if (activeCol.type === 'formula') updateColumn(activeCol.id, { formula: f.replace(/^=/, '=') })
            else if (activeCol.type === 'photo') notify.info('Choose a cell that isn’t a photo column')
            else if (!locked(activeRow.id, activeCol.id)) setCell(activeRow.id, activeCol.id, f)
          }}
        />
      )}
      {dialog === 'page' && <PageSetupDialog wb={wb} sheet={sheet} close={() => setDialog(null)} onPreview={() => setDialog('preview')} />}
      {dialog === 'preview' && <PrintPreview wb={wb} sheet={sheet} close={() => setDialog(null)} onSetup={() => setDialog('page')} />}
      {(dialog === 'width' || dialog === 'height' || dialog === 'note' || dialog === 'link') && ctx && <QuickPrompts kind={dialog} ctx={ctx} close={() => setDialog(null)} />}
      {menu && ctx && <ContextMenu x={menu.x} y={menu.y} ctx={ctx} wb={wb} close={() => setMenu(null)} open={setDialog} onDelete={confirmDelete} onMerge={doMerge} onColumn={() => activeCol && setPanel({ kind: 'column', colId: activeCol.id })} />}

      {/* Sheet tabs + quick add */}
      <div className="no-print border-t border-line bg-bg/80 pb-[calc(84px+var(--safe-bottom))] md:pb-0 short:pb-[var(--safe-bottom)]!">
        <form className="flex items-center gap-2 px-3 py-2 md:px-5 short:hidden" onSubmit={(e) => { e.preventDefault(); quickAdd() }}>
          <Sparkles className="size-4 shrink-0 text-accent" />
          <input value={sentence} onChange={(e) => setSentence(e.target.value)} className="h-9 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint" placeholder={`Type a record in plain words, e.g. “${exampleFor(sheet.columns)}”`} aria-label="Add a record in plain words" />
          <GlassButton size="sm" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" type="submit" disabled={!sentence.trim()}>Add</GlassButton>
        </form>
        <div className="flex items-center gap-1 overflow-x-auto border-t border-line px-3 py-1.5 no-scrollbar md:px-5">
          {wb.sheets.map((s) => (
            <button key={s.id} data-testid="sheet-tab" onClick={() => setSheet(s.id)} onDoubleClick={renameSheet} className={cn('press relative h-8 shrink-0 rounded-lg px-3 text-[13px] font-medium', s.id === sheet.id ? 'bg-primary text-primary-ink' : 'text-muted hover:bg-fg/5')}>
              {s.name} <span className="opacity-60">· {s.rows.length}</span>
              {s.tabColor && <span aria-hidden className="absolute inset-x-2 bottom-0.5 h-[3px] rounded-full" style={{ background: s.tabColor }} />}
            </button>
          ))}
          <button className="btn-plain !h-8 shrink-0 !px-2" aria-label="Add sheet" onClick={addSheet}><Plus className="size-4" /></button>
          <GlassDropdownMenu>
            <GlassDropdownMenuTrigger aria-label="Sheet actions" className="h-8 w-8 shrink-0 !px-0"><ChevronDown className="size-3.5" /></GlassDropdownMenuTrigger>
            <GlassDropdownMenuContent>
              <GlassDropdownMenuItem onSelect={renameSheet}><Pencil /> Rename sheet</GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={duplicateThisSheet}><Copy /> Duplicate sheet</GlassDropdownMenuItem>
              <GlassDropdownMenuItem disabled={wb.sheets[0]?.id === sheet.id} onSelect={() => moveThisSheet(-1)}><ArrowLeft /> Move left</GlassDropdownMenuItem>
              <GlassDropdownMenuItem disabled={wb.sheets[wb.sheets.length - 1]?.id === sheet.id} onSelect={() => moveThisSheet(1)}><ArrowRight /> Move right</GlassDropdownMenuItem>
              <GlassDropdownMenuSeparator />
              <div className="flex items-center gap-1.5 px-2 py-1.5" role="group" aria-label="Tab colour">
                {['#790B13', '#C9A26B', '#3D5A80', '#6B8F71', '#A83B43'].map((c) => <button key={c} type="button" aria-label={`Tab colour ${c}`} className="size-5 rounded-full ring-1 ring-line" style={{ background: c }} onClick={() => setTabColor(c)} />)}
                <button type="button" className="text-[12px] text-muted underline" onClick={() => setTabColor(undefined)}>None</button>
              </div>
              <GlassDropdownMenuSeparator />
              <GlassDropdownMenuItem destructive onSelect={deleteSheet}><Trash2 /> Delete sheet</GlassDropdownMenuItem>
            </GlassDropdownMenuContent>
          </GlassDropdownMenu>
        </div>
      </div>
      {rowsFile && <ImportRows file={rowsFile} target={sheet} close={() => setRowsFile(null)} />}
      <EditorAssistant wb={wb} sheetId={sheet.id} />
    </div>
  )
}

function exampleFor(cols: Column[]) {
  const names = cols.map((c) => c.name.toLowerCase())
  if (names.some((n) => n.includes('damage'))) return '5 teddy bears at 499, packaging damaged'
  if (names.some((n) => n.includes('student'))) return 'Asha, maths 78, science 81'
  if (names.some((n) => /qty|quantity/.test(n)) && names.some((n) => /rate|price/.test(n))) return names.some((n) => n.includes('customer')) ? '3 notebooks at 45 for Ravi' : '3 notebooks at 45'
  if (names.some((n) => n.includes('amount'))) return 'Lunch with client 640 today'
  return '3 notebooks at 45'
}

function RecordDetails({ sheetColumns, row, values, onEdit, onPhotos, onVerify, onDelete, onBill }: { onBill: () => void; sheetColumns: Column[]; row: Row; values: unknown[]; onEdit: (colId: string, v: CellValue) => void; onPhotos: (colId: string) => void; onVerify: () => void; onDelete: () => void }) {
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
            <div className="rounded-xl bg-fg/5 px-3 py-2.5 tabular-nums">{formatValue(values[i] as never, c)}</div>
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
              const v = t === '' ? null : (c.type === 'number' || c.type === 'currency') ? typedNumber(t) ?? t : t
              if (v !== (row.cells[c.id] ?? null)) onEdit(c.id, v)
            }} />
          )}
        </label>
      ))}
      <div className="flex flex-wrap gap-2 pt-2">
        <button className="btn-plain border border-line" onClick={onBill}><ReceiptText className="size-4" /> Make a bill</button>
        {row.unverified?.length ? <button className="btn-plain flex-1 justify-center bg-primary !text-primary-ink" onClick={onVerify}><CheckCheck className="size-4" /> Everything is correct</button> : null}
        <button className="btn-plain text-danger" onClick={onDelete}><Trash2 className="size-4" /> Delete</button>
      </div>
    </div>
  )
}
