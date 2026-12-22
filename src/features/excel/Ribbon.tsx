// The ribbon: File, Home, Insert, Page Layout, Formulas, Data, Review and View, as in Excel.
// Every button runs a real, undoable change that is saved with the workbook and exported.
import {
  AlignCenter, AlignEndVertical, AlignJustify, AlignLeft, AlignRight, AlignStartVertical, AlignCenterVertical, ArrowDownAZ, ArrowUpAZ, BarChart3, Bold, BookMarked,
  Brush, Calculator, ChevronDown, ClipboardPaste, Columns3, Copy, Eraser, FileDown, FileSpreadsheet, Filter, FunctionSquare, Grid3x3, Group, Highlighter,
  History, IndentDecrease, IndentIncrease, Italic, Link2, Lock, Merge, MessageSquarePlus, Minus, PaintBucket, Percent, Plus, Printer, QrCode, Redo2, Rows3,
  Ruler, ScanLine, Scissors, Search, Sigma, SplitSquareHorizontal, Strikethrough, Table2, Target, Type, Underline, Undo2, Ungroup, WrapText, ZoomIn, Layers,
  SquareSplitHorizontal, Eye, EyeOff, Snowflake, Hash, Stethoscope, GitCompare, PenLine, Tags, TextCursorInput, CalendarDays, IndianRupee, Wand2,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { GlassTabs } from '@/components/liquid-glass'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu'
import type { BorderStyle, CellStyle, PageSetup, PaperSize, Workbook } from '@/types'
import { DEFAULT_PAGE, MARGINS } from './PageLayout'
import { NUMBER_FORMATS } from '@/engines/sheetformat'
import { cn } from '@/utils/id'
import * as ops from './ops'
import { useEditor } from '@/store/editor'

export type RibbonTab = 'file' | 'home' | 'insert' | 'page' | 'formulas' | 'data' | 'review' | 'view'
export type DialogKind =
  | 'find' | 'replace' | 'page' | 'preview' | 'sort' | 'filter' | 'cond' | 'names' | 'chart' | 'pivot' | 'goal' | 'compare' | 'functions'
  | 'protect' | 'dedupe' | 'textcols' | 'paste' | 'width' | 'height' | 'note' | 'link' | 'qrcode' | 'styles' | 'audit' | 'nlformula' | 'formulabuilder'

export interface RibbonProps {
  wb: Workbook
  ctx: ops.Ctx
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  open: (d: DialogKind) => void
  painter: boolean
  setPainter: (on: boolean) => void
  showFormulas: boolean
  setShowFormulas: (on: boolean) => void
  onExport: (kind: 'xlsx' | 'pdf' | 'csv') => void
  onSaveCopy: () => void
  onHistory: () => void
  onDoctor: () => void
  onPresent: () => void
  onFocus: () => void
  onConfirmDelete: (what: 'rows' | 'columns') => void
  onMerge: (center: boolean) => void
  onPaste: () => void
  onValidation: () => void
}

const FONTS = ['Calibri', 'Arial', 'Aptos', 'Cambria', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma', 'Segoe UI', 'Courier New', 'Noto Sans Devanagari', 'Noto Sans Kannada']
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48]
const SWATCHES = ['#28090C', '#790B13', '#A83B43', '#450609', '#D4B58C', '#FFF0DC', '#FFFAF3', '#FFFFFF', '#1E5C2B', '#D7EBD0', '#1D4E89', '#D6E4F5', '#7A5300', '#FCEBC5', '#8A1C1C', '#F8D7D3', '#595959', '#D9D9D9']

function Btn({ label, icon, onClick, active, disabled, wide, testId }: { label: string; icon: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; wide?: boolean; testId?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      data-testid={testId}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn('press inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-medium text-fg/85 transition hover:bg-primary/10 hover:text-primary disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4', wide ? 'px-2.5' : 'w-8', active && 'bg-primary/15 text-primary')}
    >
      {icon}
      {wide && <span className="whitespace-nowrap">{label}</span>}
    </button>
  )
}

function RGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex shrink-0 flex-col items-stretch border-r border-line/70 px-2 last:border-r-0">
      <div className="flex items-center gap-0.5">{children}</div>
      <span className="mt-0.5 text-center text-[10px] tracking-wide text-faint uppercase">{title}</span>
    </div>
  )
}

function Menu({ label, icon, children, testId }: { label: string; icon: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <GlassDropdownMenu>
      <GlassDropdownMenuTrigger aria-label={label} data-testid={testId} className="!h-8 shrink-0 gap-1 !rounded-lg !px-2 text-[12.5px] [&_svg]:size-4">{icon}<span className="hidden whitespace-nowrap xl:inline">{label}</span><ChevronDown className="!size-3 opacity-60" /></GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent>{children}</GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}

function ColorPick({ label, icon, value, onPick, testId }: { label: string; icon: ReactNode; value?: string; onPick: (c: string | undefined) => void; testId?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button type="button" aria-label={label} title={label} data-testid={testId} aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(!open)} className="press flex h-8 w-9 flex-col items-center justify-center rounded-lg hover:bg-primary/10 [&_svg]:size-4">
        {icon}
        <span className="mt-0.5 h-1 w-5 rounded-full border border-line" style={{ background: value ?? 'transparent' }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div className="absolute top-9 left-0 z-[61] w-[212px] rounded-2xl border border-line bg-surface/95 p-2.5 shadow-lift backdrop-blur-xl" role="dialog" aria-label={label}>
            <div className="grid grid-cols-6 gap-1.5">
              {SWATCHES.map((c) => <button key={c} type="button" aria-label={c} className="size-7 rounded-md border border-line/70 hover:scale-110" style={{ background: c }} onClick={() => { onPick(c); setOpen(false) }} />)}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <label className="flex flex-1 items-center gap-2 text-[12px] text-muted">More <input type="color" aria-label={`${label}: custom colour`} defaultValue={value ?? '#790B13'} onChange={(e) => onPick(e.target.value)} className="h-7 w-10 cursor-pointer rounded border border-line bg-transparent" /></label>
              <button type="button" className="btn-plain !h-7 !px-2 text-[12px]" onClick={() => { onPick(undefined); setOpen(false) }}>None</button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export function Ribbon(p: RibbonProps) {
  const [tab, setTab] = useState<RibbonTab>('home')
  const { ctx } = p
  const st: CellStyle = ops.styleAtActive(ctx)
  const has = !!ctx.sel
  const pg: PageSetup = { ...DEFAULT_PAGE, ...(ctx.sheet.page ?? {}) }
  const setPage = setPageOf
  const [borderStyle, setBorderStyle] = useState<BorderStyle>('thin')
  const [borderColor, setBorderColor] = useState('#28090C')
  const side = { style: borderStyle, color: borderColor }
  const a = ops.areaOf(ctx)
  const fmt = (patch: CellStyle, label?: string) => ops.format(ctx, patch, label)

  const tabs: { value: RibbonTab; label: string }[] = [
    { value: 'file', label: 'File' }, { value: 'home', label: 'Home' }, { value: 'insert', label: 'Insert' }, { value: 'page', label: 'Page Layout' },
    { value: 'formulas', label: 'Formulas' }, { value: 'data', label: 'Data' }, { value: 'review', label: 'Review' }, { value: 'view', label: 'View' },
  ]

  return (
    <div className="no-print border-b border-line bg-bg/70" data-testid="ribbon">
      <div className="flex items-center gap-2 overflow-x-auto px-3 pt-1.5 no-scrollbar md:px-5" data-hscroll>
        <GlassTabs<RibbonTab> aria-label="Ribbon" size="sm" value={tab} onValueChange={setTab} options={tabs} className="shrink-0" />
        <div className="sticky right-0 ml-auto flex shrink-0 items-center gap-0.5 rounded-full bg-bg/90 pl-1 backdrop-blur">
          <Btn label="Undo (Ctrl+Z)" icon={<Undo2 />} onClick={p.undo} disabled={!p.canUndo} />
          <Btn label="Redo (Ctrl+Y)" icon={<Redo2 />} onClick={p.redo} disabled={!p.canRedo} />
        </div>
      </div>
      <div className="flex min-h-[58px] items-stretch overflow-x-auto px-2 py-1.5 no-scrollbar md:px-4" data-hscroll role="toolbar" aria-label={`${tabs.find((t) => t.value === tab)?.label} tools`}>
        {tab === 'file' && (
          <>
            <RGroup title="Save as">
              <Btn wide label="Excel (.xlsx)" icon={<FileSpreadsheet />} onClick={() => p.onExport('xlsx')} />
              <Btn wide label="PDF" icon={<FileDown />} onClick={() => p.onExport('pdf')} />
              <Btn wide label="CSV" icon={<Table2 />} onClick={() => p.onExport('csv')} />
            </RGroup>
            <RGroup title="Workbook">
              <Btn wide label="Save a copy" icon={<Copy />} onClick={p.onSaveCopy} />
              <Btn wide label="Version history" icon={<History />} onClick={p.onHistory} />
              <Btn wide label="Compare workbooks" icon={<GitCompare />} onClick={() => p.open('compare')} />
            </RGroup>
            <RGroup title="Print">
              <Btn wide label="Print preview" icon={<Printer />} onClick={() => p.open('preview')} testId="rb-preview" />
              <Btn wide label="Page setup" icon={<Ruler />} onClick={() => p.open('page')} />
            </RGroup>
          </>
        )}
        {tab === 'home' && (
          <>
            <RGroup title="Clipboard">
              <Btn label="Paste (Ctrl+V)" icon={<ClipboardPaste />} onClick={p.onPaste} disabled={!has} />
              <Btn label="Cut (Ctrl+X)" icon={<Scissors />} onClick={() => ops.copy(ctx, true, p.wb)} disabled={!has} />
              <Btn label="Copy (Ctrl+C)" icon={<Copy />} onClick={() => ops.copy(ctx, false, p.wb)} disabled={!has} />
              <Btn label="Paste special…" icon={<Layers />} onClick={() => p.open('paste')} disabled={!has || !ops.hasClip()} />
              <Btn label="Format Painter" icon={<Brush />} onClick={() => p.setPainter(!p.painter)} active={p.painter} disabled={!has} testId="rb-painter" />
            </RGroup>
            <RGroup title="Font">
              <select aria-label="Font" className="field !h-8 !w-[118px] !rounded-lg !px-2 text-[12.5px]" disabled={!has} value={st.font ?? ''} onChange={(e) => fmt({ font: e.target.value || undefined }, 'Font')}>
                <option value="">Default font</option>
                {FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
              </select>
              <select aria-label="Font size" className="field !h-8 !w-[62px] !rounded-lg !px-1.5 text-[12.5px]" disabled={!has} value={st.size ?? ''} onChange={(e) => fmt({ size: e.target.value ? Number(e.target.value) : undefined }, 'Font size')}>
                <option value="">10</option>
                {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <Btn label="Bold (Ctrl+B)" icon={<Bold />} active={!!st.bold} onClick={() => ops.toggle(ctx, 'bold')} disabled={!has} testId="rb-bold" />
              <Btn label="Italic (Ctrl+I)" icon={<Italic />} active={!!st.italic} onClick={() => ops.toggle(ctx, 'italic')} disabled={!has} />
              <Btn label="Underline (Ctrl+U)" icon={<Underline />} active={!!st.underline} onClick={() => ops.toggle(ctx, 'underline')} disabled={!has} />
              <Btn label="Strikethrough" icon={<Strikethrough />} active={!!st.strike} onClick={() => ops.toggle(ctx, 'strike')} disabled={!has} />
              <ColorPick label="Text colour" icon={<Type />} value={st.color} onPick={(c) => fmt({ color: c }, 'Text colour')} testId="rb-color" />
              <ColorPick label="Fill colour" icon={<PaintBucket />} value={st.fill} onPick={(c) => fmt({ fill: c }, 'Fill colour')} testId="rb-fill" />
              <Menu label="Borders" icon={<Grid3x3 />} testId="rb-borders">
                {(['all', 'outside', 'inside', 'top', 'bottom', 'left', 'right'] as const).map((w) => <GlassDropdownMenuItem key={w} onSelect={() => ops.borders(ctx, w, side)}>{w === 'all' ? 'All borders' : w === 'outside' ? 'Outside borders' : w === 'inside' ? 'Inside borders' : `${w[0].toUpperCase()}${w.slice(1)} border`}</GlassDropdownMenuItem>)}
                <GlassDropdownMenuItem onSelect={() => ops.borders(ctx, 'none', side)}>No border</GlassDropdownMenuItem>
                <GlassDropdownMenuSeparator />
                {(['thin', 'medium', 'thick', 'dashed', 'dotted', 'double'] as BorderStyle[]).map((b) => <GlassDropdownMenuItem key={b} onSelect={() => setBorderStyle(b)}>{borderStyle === b ? '✓ ' : ''}Line: {b}</GlassDropdownMenuItem>)}
                <GlassDropdownMenuSeparator />
                {[['#28090C', 'Dark'], ['#790B13', 'Burgundy'], ['#D4B58C', 'Champagne'], ['#B2B2B2', 'Grey']].map(([c, n]) => <GlassDropdownMenuItem key={c} onSelect={() => setBorderColor(c)}>{borderColor === c ? '✓ ' : ''}Colour: {n}</GlassDropdownMenuItem>)}
              </Menu>
            </RGroup>
            <RGroup title="Alignment">
              <Btn label="Align left" icon={<AlignLeft />} active={st.h === 'left'} onClick={() => fmt({ h: 'left' })} disabled={!has} />
              <Btn label="Centre" icon={<AlignCenter />} active={st.h === 'center'} onClick={() => fmt({ h: 'center' })} disabled={!has} testId="rb-center" />
              <Btn label="Align right" icon={<AlignRight />} active={st.h === 'right'} onClick={() => fmt({ h: 'right' })} disabled={!has} />
              <Btn label="Justify" icon={<AlignJustify />} active={st.h === 'justify'} onClick={() => fmt({ h: 'justify', wrap: true })} disabled={!has} />
              <Btn label="Top" icon={<AlignStartVertical className="rotate-90" />} active={st.v === 'top'} onClick={() => fmt({ v: 'top' })} disabled={!has} />
              <Btn label="Middle" icon={<AlignCenterVertical className="rotate-90" />} active={st.v === 'middle'} onClick={() => fmt({ v: 'middle' })} disabled={!has} />
              <Btn label="Bottom" icon={<AlignEndVertical className="rotate-90" />} active={st.v === 'bottom'} onClick={() => fmt({ v: 'bottom' })} disabled={!has} />
              <Btn label="Wrap text" icon={<WrapText />} active={!!st.wrap} onClick={() => ops.toggle(ctx, 'wrap')} disabled={!has} testId="rb-wrap" />
              <Btn label="Decrease indent" icon={<IndentDecrease />} onClick={() => fmt({ indent: Math.max(0, (st.indent ?? 0) - 1) || undefined })} disabled={!has} />
              <Btn label="Increase indent" icon={<IndentIncrease />} onClick={() => fmt({ indent: Math.min(10, (st.indent ?? 0) + 1) })} disabled={!has} />
              <Menu label="Orientation" icon={<SquareSplitHorizontal />}>
                {[[0, 'Horizontal'], [45, 'Angle up (45°)'], [-45, 'Angle down (-45°)'], [90, 'Rotate up (90°)'], [-90, 'Rotate down (-90°)']].map(([d, n]) => <GlassDropdownMenuItem key={String(d)} onSelect={() => fmt({ rotate: (d as number) || undefined }, 'Text rotation')}>{n}</GlassDropdownMenuItem>)}
              </Menu>
              <Menu label="Merge" icon={<Merge />} testId="rb-merge">
                <GlassDropdownMenuItem onSelect={() => p.onMerge(true)}>Merge and centre</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => p.onMerge(false)}>Merge cells</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.doUnmerge(ctx)}>Unmerge cells</GlassDropdownMenuItem>
              </Menu>
            </RGroup>
            <RGroup title="Number">
              <select aria-label="Number format" data-testid="rb-numfmt" className="field !h-8 !w-[128px] !rounded-lg !px-2 text-[12.5px]" disabled={!has} value={NUMBER_FORMATS.find((f) => f.fmt === st.numFmt)?.id ?? (st.numFmt ? 'custom' : 'general')} onChange={(e) => { const f = NUMBER_FORMATS.find((x) => x.id === e.target.value); if (f) fmt({ numFmt: f.id === 'general' ? undefined : f.fmt }, 'Number format'); else if (e.target.value === 'custom-new') p.open('styles') }}>
                {NUMBER_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                {st.numFmt && !NUMBER_FORMATS.some((f) => f.fmt === st.numFmt) && <option value="custom">Custom: {st.numFmt}</option>}
                <option value="custom-new">Custom format…</option>
              </select>
              <Btn label="Currency (₹)" icon={<IndianRupee />} onClick={() => fmt({ numFmt: '"₹"#,##0.00' }, 'Currency')} disabled={!has} />
              <Btn label="Percent" icon={<Percent />} onClick={() => fmt({ numFmt: '0%' }, 'Percent')} disabled={!has} />
              <Btn label="Comma style" icon={<Hash />} onClick={() => fmt({ numFmt: '#,##0.00' }, 'Comma style')} disabled={!has} />
              <Btn label="Increase decimals" icon={<Plus />} onClick={() => ops.decimals(ctx, 1)} disabled={!has} />
              <Btn label="Decrease decimals" icon={<Minus />} onClick={() => ops.decimals(ctx, -1)} disabled={!has} />
            </RGroup>
            <RGroup title="Styles">
              <Btn wide label="Conditional formatting" icon={<Highlighter />} onClick={() => p.open('cond')} disabled={!has} testId="rb-cond" />
              <Btn wide label="Cell styles" icon={<BookMarked />} onClick={() => p.open('styles')} disabled={!has} />
            </RGroup>
            <RGroup title="Cells">
              <Menu label="Insert" icon={<Plus />} testId="rb-insert">
                <GlassDropdownMenuItem onSelect={() => ops.insertRowsAt(ctx, 'above')}>Insert rows above</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.insertRowsAt(ctx, 'below')}>Insert rows below</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.insertColumnsAt(ctx, 'left')}>Insert columns left</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.insertColumnsAt(ctx, 'right')}>Insert columns right</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.insertCells(ctx)}>Insert cells (shift down)</GlassDropdownMenuItem>
              </Menu>
              <Menu label="Delete" icon={<Minus />} testId="rb-delete">
                <GlassDropdownMenuItem onSelect={() => p.onConfirmDelete('rows')}>Delete rows</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => p.onConfirmDelete('columns')}>Delete columns</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.deleteCells(ctx)}>Delete cells (shift up)</GlassDropdownMenuItem>
              </Menu>
              <Menu label="Format" icon={<Columns3 />}>
                <GlassDropdownMenuItem onSelect={() => p.open('height')}>Row height…</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => a && ops.autoFitRows(ctx.sheet, a.rowIds, p.wb)}>Auto-fit row height</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => p.open('width')}>Column width…</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => a && ops.autoFitColumns(ctx.sheet, a.colIds, p.wb)}>Auto-fit column width</GlassDropdownMenuItem>
                <GlassDropdownMenuSeparator />
                <GlassDropdownMenuItem onSelect={() => ops.hideRows(ctx)}>Hide rows</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.unhideRows()}>Unhide all rows</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.hideColumns(ctx)}>Hide columns</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.unhideColumns()}>Unhide all columns</GlassDropdownMenuItem>
              </Menu>
            </RGroup>
            <RGroup title="Editing">
              <Btn label="Sum" icon={<Sigma />} onClick={() => p.open('functions')} disabled={!has} />
              <Btn label="Clear formats" icon={<Eraser />} onClick={() => ops.clearFmt(ctx)} disabled={!has} />
              <Btn label="Find (Ctrl+F)" icon={<Search />} onClick={() => p.open('find')} />
              <Btn label="Replace (Ctrl+H)" icon={<TextCursorInput />} onClick={() => p.open('replace')} />
            </RGroup>
          </>
        )}
        {tab === 'insert' && (
          <>
            <RGroup title="Tables">
              <Btn wide label="Pivot table" icon={<Table2 />} onClick={() => p.open('pivot')} testId="rb-pivot" />
            </RGroup>
            <RGroup title="Charts">
              <Btn wide label="Chart" icon={<BarChart3 />} onClick={() => p.open('chart')} testId="rb-chart" />
            </RGroup>
            <RGroup title="Cells">
              <Btn wide label="Rows" icon={<Rows3 />} onClick={() => ops.insertRowsAt(ctx, 'below')} disabled={!has} />
              <Btn wide label="Columns" icon={<Columns3 />} onClick={() => ops.insertColumnsAt(ctx, 'right')} disabled={!has} />
            </RGroup>
            <RGroup title="Links and notes">
              <Btn wide label="Link" icon={<Link2 />} onClick={() => p.open('link')} disabled={!has} />
              <Btn wide label="Note" icon={<MessageSquarePlus />} onClick={() => p.open('note')} disabled={!has} />
            </RGroup>
            <RGroup title="Codes">
              <Btn wide label="QR code / barcode" icon={<QrCode />} onClick={() => p.open('qrcode')} disabled={!has} />
            </RGroup>
          </>
        )}
        {tab === 'page' && (
          <>
            <RGroup title="Page setup">
              <Menu label="Margins" icon={<Ruler />} testId="rb-margins">
                {(['normal', 'narrow', 'wide'] as const).map((m) => <GlassDropdownMenuItem key={m} onSelect={() => setPage({ margins: MARGINS[m] }, 'Margins')}>{m[0].toUpperCase() + m.slice(1)}{pg.margins.left === MARGINS[m].left && pg.margins.top === MARGINS[m].top ? ' ✓' : ''}</GlassDropdownMenuItem>)}
                <GlassDropdownMenuSeparator />
                <GlassDropdownMenuItem onSelect={() => p.open('page')}>Custom margins…</GlassDropdownMenuItem>
              </Menu>
              <Menu label="Orientation" icon={<SquareSplitHorizontal />} testId="rb-orientation">
                <GlassDropdownMenuItem onSelect={() => setPage({ orientation: 'portrait' }, 'Portrait')}>Portrait{pg.orientation === 'portrait' ? ' ✓' : ''}</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => setPage({ orientation: 'landscape' }, 'Landscape')}>Landscape{pg.orientation === 'landscape' ? ' ✓' : ''}</GlassDropdownMenuItem>
              </Menu>
              <Menu label="Size" icon={<FileDown />} testId="rb-size">
                {(['A4', 'A3', 'A5', 'Letter', 'Legal'] as PaperSize[]).map((z) => <GlassDropdownMenuItem key={z} onSelect={() => setPage({ paper: z }, 'Paper size')}>{z}{pg.paper === z ? ' ✓' : ''}</GlassDropdownMenuItem>)}
              </Menu>
              <Menu label="Print area" icon={<Table2 />} testId="rb-printarea">
                <GlassDropdownMenuItem disabled={!has} onSelect={() => { const a = ops.areaOf(ctx); if (a?.rowIds.length && a.colIds.length) setPage({ printArea: { r1: a.rowIds[0], r2: a.rowIds[a.rowIds.length - 1], c1: a.colIds[0], c2: a.colIds[a.colIds.length - 1] } }, 'Set print area') }}>Set print area to selection</GlassDropdownMenuItem>
                <GlassDropdownMenuItem disabled={!pg.printArea} onSelect={() => setPage({ printArea: undefined }, 'Clear print area')}>Clear print area</GlassDropdownMenuItem>
              </Menu>
              <Menu label="Breaks" icon={<SplitSquareHorizontal />} testId="rb-breaks">
                <GlassDropdownMenuItem disabled={!has} onSelect={() => { const r = ctx.active && ctx.rows[ctx.active.r]; if (r) setPage({ pageBreaks: [...new Set([...(pg.pageBreaks ?? []), r.id])] }, 'Insert page break') }}>Insert page break above this row</GlassDropdownMenuItem>
                <GlassDropdownMenuItem disabled={!has || !pg.pageBreaks?.length} onSelect={() => { const r = ctx.active && ctx.rows[ctx.active.r]; if (r) setPage({ pageBreaks: (pg.pageBreaks ?? []).filter((x) => x !== r.id) }, 'Remove page break') }}>Remove page break</GlassDropdownMenuItem>
                <GlassDropdownMenuItem disabled={!pg.pageBreaks?.length} onSelect={() => setPage({ pageBreaks: [] }, 'Reset page breaks')}>Reset all page breaks</GlassDropdownMenuItem>
              </Menu>
              <Btn wide label="Print titles" icon={<Rows3 />} active={!!pg.printTitles} onClick={() => setPage({ printTitles: !pg.printTitles }, 'Print titles')} />
            </RGroup>
            <RGroup title="Scale to fit">
              <Menu label="Fit" icon={<ZoomIn />} testId="rb-fit">
                <GlassDropdownMenuItem onSelect={() => setPage({ fit: 'width' }, 'Fit columns')}>All columns on one page{pg.fit === 'width' ? ' ✓' : ''}</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => setPage({ fit: 'page' }, 'Fit sheet')}>Whole sheet on one page{pg.fit === 'page' ? ' ✓' : ''}</GlassDropdownMenuItem>
                {[100, 90, 75, 50].map((n) => <GlassDropdownMenuItem key={n} onSelect={() => setPage({ fit: 'none', scale: n }, 'Scale')}>Actual size × {n}%{pg.fit === 'none' && pg.scale === n ? ' ✓' : ''}</GlassDropdownMenuItem>)}
              </Menu>
            </RGroup>
            <RGroup title="Sheet options">
              <Btn wide label="Print gridlines" icon={<Grid3x3 />} active={!!pg.gridlines} onClick={() => setPage({ gridlines: !pg.gridlines }, 'Print gridlines')} />
              <Btn wide label={ctx.sheet.showGridlines === false ? 'Show gridlines' : 'Hide gridlines'} icon={ctx.sheet.showGridlines === false ? <EyeOff /> : <Eye />} onClick={() => toggleGridlines(ctx)} />
            </RGroup>
            <RGroup title="Finish">
              <Btn wide label="Headers, footers, logo and more" icon={<PenLine />} onClick={() => p.open('page')} testId="rb-page" />
              <Btn wide label="Print preview" icon={<Printer />} onClick={() => p.open('preview')} />
            </RGroup>
          </>
        )}
        {tab === 'formulas' && (
          <>
            <RGroup title="Function library">
              <Btn wide label="Insert function" icon={<FunctionSquare />} onClick={() => p.open('functions')} testId="rb-functions" />
              <Btn wide label="Formula Builder" icon={<Calculator />} onClick={() => p.open('formulabuilder')} />
              <Btn wide label="Ask in words" icon={<Wand2 />} onClick={() => p.open('nlformula')} />
            </RGroup>
            <RGroup title="Defined names">
              <Btn wide label="Named ranges" icon={<Tags />} onClick={() => p.open('names')} testId="rb-names" />
            </RGroup>
            <RGroup title="Formula auditing">
              <Btn wide label="Trace and explain" icon={<ScanLine />} onClick={() => p.open('audit')} disabled={!ctx.active} />
              <Btn wide label={p.showFormulas ? 'Show results' : 'Show formulas'} icon={<Eye />} onClick={() => p.setShowFormulas(!p.showFormulas)} active={p.showFormulas} />
              <Btn wide label="Excel Doctor" icon={<Stethoscope />} onClick={p.onDoctor} />
            </RGroup>
            <RGroup title="What-if">
              <Btn wide label="Goal Seek" icon={<Target />} onClick={() => p.open('goal')} />
            </RGroup>
          </>
        )}
        {tab === 'data' && (
          <>
            <RGroup title="Sort and filter">
              <Btn label="Sort A to Z" icon={<ArrowDownAZ />} onClick={() => ctx.active && ops.sortRecords(ctx.sheet, [{ colId: ctx.sheet.columns[ctx.active.c].id, dir: 'asc' }], p.wb)} disabled={!ctx.active} />
              <Btn label="Sort Z to A" icon={<ArrowUpAZ />} onClick={() => ctx.active && ops.sortRecords(ctx.sheet, [{ colId: ctx.sheet.columns[ctx.active.c].id, dir: 'desc' }], p.wb)} disabled={!ctx.active} />
              <Btn wide label="Sort…" icon={<ArrowDownAZ />} onClick={() => p.open('sort')} testId="rb-sort" />
              <Btn wide label="Filter…" icon={<Filter />} onClick={() => p.open('filter')} />
            </RGroup>
            <RGroup title="Data tools">
              <Btn wide label="Text to columns" icon={<SplitSquareHorizontal />} onClick={() => p.open('textcols')} disabled={!ctx.active} />
              <Btn wide label="Remove duplicates" icon={<Eraser />} onClick={() => p.open('dedupe')} testId="rb-dedupe" />
              <Btn wide label="Data validation" icon={<Lock />} onClick={p.onValidation} disabled={!ctx.active} />
            </RGroup>
            <RGroup title="Outline">
              <Btn wide label="Group" icon={<Group />} onClick={() => ops.groupRows(ctx)} disabled={!has} />
              <Btn wide label="Ungroup" icon={<Ungroup />} onClick={() => ops.ungroupRows(ctx)} disabled={!has} />
            </RGroup>
          </>
        )}
        {tab === 'review' && (
          <>
            <RGroup title="Notes">
              <Btn wide label="New or edit note" icon={<MessageSquarePlus />} onClick={() => p.open('note')} disabled={!ctx.active} testId="rb-note" />
            </RGroup>
            <RGroup title="Protect">
              <Btn wide label={ctx.sheet.protection?.on ? 'Unprotect sheet' : 'Protect sheet'} icon={<Lock />} onClick={() => p.open('protect')} testId="rb-protect" />
            </RGroup>
            <RGroup title="Check">
              <Btn wide label="Excel Doctor" icon={<Stethoscope />} onClick={p.onDoctor} />
              <Btn wide label="Compare workbooks" icon={<GitCompare />} onClick={() => p.open('compare')} />
            </RGroup>
          </>
        )}
        {tab === 'view' && (
          <>
            <RGroup title="Freeze">
              <Menu label="Freeze panes" icon={<Snowflake />} testId="rb-freeze">
                <GlassDropdownMenuItem onSelect={() => ops.freezePanes(ctx, 'here')}>Freeze panes at the selected cell</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.freezePanes(ctx, 'row')}>Freeze top record</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.freezePanes(ctx, 'column')}>Freeze first column</GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => ops.freezePanes(ctx, 'none')}>Unfreeze panes</GlassDropdownMenuItem>
              </Menu>
            </RGroup>
            <RGroup title="Show">
              <Btn wide label="Gridlines" icon={ctx.sheet.showGridlines === false ? <EyeOff /> : <Eye />} active={ctx.sheet.showGridlines !== false} onClick={() => toggleGridlines(ctx)} />
              <Btn wide label="Formulas" icon={<FunctionSquare />} active={p.showFormulas} onClick={() => p.setShowFormulas(!p.showFormulas)} />
            </RGroup>
            <RGroup title="Zoom">
              <select aria-label="Zoom" className="field !h-8 !w-[86px] !rounded-lg !px-2 text-[12.5px]" value={ctx.sheet.zoom ?? 100} onChange={(e) => setZoom(Number(e.target.value))}>
                {[50, 75, 90, 100, 110, 125, 150, 200].map((z) => <option key={z} value={z}>{z}%</option>)}
              </select>
              <Btn label="Zoom in" icon={<ZoomIn />} onClick={() => setZoom(Math.min(200, (ctx.sheet.zoom ?? 100) + 10))} />
            </RGroup>
            <RGroup title="Modes">
              <Btn wide label="Focus mode" icon={<PenLine />} onClick={p.onFocus} />
              <Btn wide label="Presentation" icon={<CalendarDays />} onClick={p.onPresent} />
            </RGroup>
          </>
        )}
      </div>
    </div>
  )
}

function toggleGridlines(ctx: ops.Ctx) {
  const on = ctx.sheet.showGridlines === false
  useEditor.getState().updateSheet((s) => ({ ...s, showGridlines: on }), on ? 'Show gridlines' : 'Hide gridlines')
}
function setPageOf(patch: Partial<PageSetup>, label: string) {
  useEditor.getState().updateSheet((s) => ({ ...s, page: { ...DEFAULT_PAGE, ...(s.page ?? {}), ...patch } }), label)
}
function setZoom(z: number) {
  useEditor.getState().updateSheet((s) => ({ ...s, zoom: z }))
}
