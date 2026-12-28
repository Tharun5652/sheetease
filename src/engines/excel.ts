// Real .xlsx in and out with ExcelJS: styled headers, number formats, live Excel formulas,
// a totals row and photos embedded in their cells.
import type { Attachment, BorderSide, CellStyle, CellValue, Column, CondRule, ExportProfile, NamedRange, PageSetup, PaperSize, Sheet, Workbook } from '@/types'
import { mergeBounds, styleKey } from './sheetformat'
import { computeSheet, isFormula, literal, moneyColumns, toExcelFormula, unsupportedFunctions, type FValue } from './formula'
import { attachmentIds, newColumn, newRow, newSheet } from '@/database/repo'
import { colLetter } from '@/utils/id'

const BRAND = 'FF790B13'
const CREAM = 'FFFFF0DC'
const IVORY = 'FFFFFAF3'

type LoadPhoto = (id: string) => Promise<Attachment | undefined>

async function loadExcelJS() {
  const mod = await import('exceljs')
  return (mod.default ?? mod) as typeof import('exceljs')
}

function numFmt(c: Column) {
  if (c.type === 'currency') return '"₹"#,##0.00'
  if (c.type === 'number') return '#,##0.##'
  return undefined
}

async function imageForExcel(att: Attachment, maxPx: number): Promise<{ buffer: ArrayBuffer; ext: 'jpeg' | 'png'; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(att.blob)
    const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
    return { buffer: await blob.arrayBuffer(), ext: 'jpeg', w, h }
  } catch {
    if (att.type === 'image/png' || att.type === 'image/jpeg') return { buffer: await att.blob.arrayBuffer(), ext: att.type === 'image/png' ? 'png' : 'jpeg', w: att.width ?? 120, h: att.height ?? 120 }
    return null
  }
}

// ---------- formatting helpers (SheetEase ⇄ Excel) ----------

const argb = (hex?: string) => (hex && /^#[0-9a-f]{6}$/i.test(hex) ? 'FF' + hex.slice(1).toUpperCase() : undefined)
const hexOf = (c?: { argb?: string; theme?: number }) => (c?.argb && /^[0-9A-F]{8}$/i.test(c.argb) ? '#' + c.argb.slice(2).toUpperCase() : undefined)
const PAPER_CODE: Record<PaperSize, number> = { Letter: 1, Legal: 5, A3: 8, A4: 9, A5: 11 }
const CODE_PAPER: Record<number, PaperSize> = { 1: 'Letter', 5: 'Legal', 8: 'A3', 9: 'A4', 11: 'A5' }

function excelBorder(b?: BorderSide) {
  if (!b) return undefined
  return { style: b.style === 'dashed' ? 'dashed' : b.style === 'dotted' ? 'dotted' : b.style === 'double' ? 'double' : b.style, color: { argb: argb(b.color) ?? 'FF28090C' } }
}

/** Apply a SheetEase cell style to an ExcelJS cell. */
function applyCellStyle(cell: import('exceljs').Cell, st: CellStyle) {
  const font: Record<string, unknown> = { ...(cell.font ?? {}) }
  if (st.font) font.name = st.font
  if (st.size) font.size = st.size
  if (st.bold !== undefined) font.bold = st.bold
  if (st.italic) font.italic = true
  if (st.underline) font.underline = true
  if (st.strike) font.strike = true
  if (st.color) font.color = { argb: argb(st.color) }
  cell.font = font as never
  if (st.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(st.fill)! } }
  if (st.h || st.v || st.wrap || st.rotate || st.indent) {
    cell.alignment = { ...(cell.alignment ?? {}), horizontal: st.h ?? cell.alignment?.horizontal, vertical: st.v ?? cell.alignment?.vertical ?? 'middle', wrapText: st.wrap ?? cell.alignment?.wrapText, textRotation: st.rotate ?? undefined, indent: st.indent ?? undefined } as never
  }
  if (st.numFmt) cell.numFmt = st.numFmt
  if (st.border) cell.border = { top: excelBorder(st.border.top), bottom: excelBorder(st.border.bottom), left: excelBorder(st.border.left), right: excelBorder(st.border.right) } as never
  if (st.locked === false) cell.protection = { locked: false }
}

/** Read an ExcelJS cell's formatting as a SheetEase style (only what differs from the default). */
function readCellStyle(cell: import('exceljs').Cell): CellStyle | null {
  const st: CellStyle = {}
  const f = cell.font
  if (f) {
    if (f.name && !/^(calibri|aptos|aptos narrow|arial)$/i.test(f.name)) st.font = f.name
    if (f.size && f.size !== 11 && f.size !== 10) st.size = f.size
    if (f.bold) st.bold = true
    if (f.italic) st.italic = true
    if (f.underline) st.underline = true
    if (f.strike) st.strike = true
    const c = hexOf(f.color as { argb?: string })
    if (c && c !== '#000000') st.color = c
  }
  const fill = cell.fill as { type?: string; pattern?: string; fgColor?: { argb?: string } } | undefined
  if (fill?.type === 'pattern' && fill.pattern === 'solid') { const c = hexOf(fill.fgColor); if (c && c !== '#FFFFFF') st.fill = c }
  const a = cell.alignment
  if (a) {
    if (a.horizontal && ['left', 'center', 'right', 'justify'].includes(a.horizontal)) st.h = a.horizontal as CellStyle['h']
    if (a.vertical && ['top', 'middle', 'bottom'].includes(a.vertical)) st.v = a.vertical as CellStyle['v']
    if (a.wrapText) st.wrap = true
    if (typeof a.textRotation === 'number' && a.textRotation) st.rotate = Math.max(-90, Math.min(90, a.textRotation > 90 ? 90 - a.textRotation : a.textRotation))
    if (a.indent) st.indent = a.indent
  }
  if (cell.numFmt && cell.numFmt !== 'General') st.numFmt = cell.numFmt
  const b = cell.border as Record<string, { style?: string; color?: { argb?: string } } | undefined> | undefined
  if (b) {
    const side = (x?: { style?: string; color?: { argb?: string } }): BorderSide | undefined => (x?.style ? { style: (['thin', 'medium', 'thick', 'dashed', 'dotted', 'double'].includes(x.style) ? x.style : 'thin') as BorderSide['style'], color: hexOf(x.color) ?? '#28090C' } : undefined)
    const border = { top: side(b.top), bottom: side(b.bottom), left: side(b.left), right: side(b.right) }
    if (border.top || border.bottom || border.left || border.right) st.border = Object.fromEntries(Object.entries(border).filter(([, v]) => v)) as CellStyle['border']
  }
  if (cell.protection?.locked === false) st.locked = false
  return Object.keys(st).length ? st : null
}

/** Excel's rules for sheet names: 31 characters, none of \ / ? * [ ] :, and unique. */
export function excelSheetNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((n) => {
    const base = (n.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Sheet').slice(0, 31)
    let name = base, k = 2
    while (used.has(name.toLowerCase())) name = `${base.slice(0, 27)} (${k++})`
    used.add(name.toLowerCase())
    return name
  })
}
const quoteSheet = (n: string) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`)
/** Point other-sheet references at the names used in the file. */
function renameSheetRefs(formula: string, map: Map<string, string>) {
  if (![...map].some(([a, b]) => a !== b)) return formula
  return formula.replace(/'((?:[^']|'')+)'!|([A-Za-z_][A-Za-z0-9_.]*)!/g, (m, q: string | undefined, plain: string | undefined) => {
    const name = (q ?? plain ?? '').replace(/''/g, "'")
    const to = map.get(name.toLowerCase())
    return to ? `${quoteSheet(to)}!` : m
  })
}

function condToExcel(rule: CondRule, ref: string, first: string): Record<string, unknown> | null {
  const style = { font: { color: rule.style.color ? { argb: argb(rule.style.color) } : undefined, bold: rule.style.bold || undefined, italic: rule.style.italic || undefined }, fill: rule.style.fill ? { type: 'pattern', pattern: 'solid', bgColor: { argb: argb(rule.style.fill) } } : undefined }
  const n = (v?: string) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? v : `"${String(v ?? '').replace(/"/g, '""')}"`)
  const abs = ref.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')
  switch (rule.type) {
    case 'greater': return { type: 'cellIs', operator: 'greaterThan', formulae: [n(rule.value)], style }
    case 'less': return { type: 'cellIs', operator: 'lessThan', formulae: [n(rule.value)], style }
    case 'between': return { type: 'cellIs', operator: 'between', formulae: [n(rule.value), n(rule.value2)], style }
    case 'equal': return { type: 'cellIs', operator: 'equal', formulae: [n(rule.value)], style }
    case 'contains': return { type: 'containsText', operator: 'containsText', text: rule.value ?? '', style }
    case 'duplicate': return { type: 'expression', formulae: [`AND(${first}<>"",COUNTIF(${abs},${first})>1)`], style }
    case 'unique': return { type: 'expression', formulae: [`AND(${first}<>"",COUNTIF(${abs},${first})=1)`], style }
    case 'top': return { type: 'top10', rank: Number(rule.value) || 10, style }
    case 'bottom': return { type: 'top10', rank: Number(rule.value) || 10, bottom: true, style }
    case 'blank': return { type: 'expression', formulae: [`LEN(TRIM(${first}))=0`], style }
    case 'notblank': return { type: 'expression', formulae: [`LEN(TRIM(${first}))>0`], style }
    case 'dataBar': return { type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: 'FFA83B43' } }
    case 'colorScale': return { type: 'colorScale', cfvo: [{ type: 'min' }, { type: 'max' }], color: [{ argb: 'FFF8D7D3' }, { argb: 'FFD7EBD0' }] }
  }
  return null
}

export interface XlsxOptions {
  profile?: ExportProfile
  loadPhoto: LoadPhoto
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

export async function workbookToXlsx(wb: Workbook, opts: XlsxOptions): Promise<Blob> {
  const ExcelJS = await loadExcelJS()
  const book = new ExcelJS.Workbook()
  book.creator = 'SheetEase'
  book.created = new Date()
  book.title = wb.name
  const hidden = new Set(opts.profile?.hiddenColumnIds ?? [])
  const includePhotos = opts.profile?.includePhotos ?? true
  const includeTotals = opts.profile?.includeTotals ?? true
  const totalRows = wb.sheets.reduce((n, s) => n + s.rows.length, 0)
  let done = 0

  const fileNames = excelSheetNames(wb.sheets.map((s) => s.name))
  const nameMap = new Map(wb.sheets.map((s, i) => [s.name.toLowerCase(), fileNames[i]]))
  const chartJobs: { sheet: Sheet; name: string }[] = []
  for (const [si, sheet] of wb.sheets.entries()) {
    const cols = sheet.columns.filter((c) => !hidden.has(c.id))
    const ws = book.addWorksheet(fileNames[si], {
      views: [{ state: 'frozen', ySplit: 1 + (sheet.frozenRows ?? 0), xSplit: Math.min(sheet.frozenColumns ?? 0, cols.length), showGridLines: sheet.showGridlines !== false, zoomScale: sheet.zoom ?? 100 }],
      properties: { defaultRowHeight: 20, tabColor: sheet.tabColor ? { argb: argb(sheet.tabColor) } : undefined } as never,
    })
    const computed = computeSheet(sheet, wb)
    const money = moneyColumns(sheet.columns)
    if (sheet.charts?.length) chartJobs.push({ sheet, name: fileNames[si] })
    const colIndexInSheet = new Map(sheet.columns.map((c, i) => [c.id, i]))
    // Formulas refer to columns by their position in the exported sheet.
    ws.columns = cols.map((c) => ({ header: c.name, key: c.id, width: c.type === 'photo' ? 18 : Math.min(48, Math.max(10, (c.width ?? 140) / 7)) }))
    const header = ws.getRow(1)
    header.height = 26
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: CREAM }, name: 'Calibri', size: 11 }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } }
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
      cell.border = { bottom: { style: 'thin', color: { argb: 'FF450609' } } }
    })
    const hasHiddenFormulaDeps = hidden.size > 0
    cols.forEach((c, ci) => {
      const hs = sheet.styles?.[`h|${c.id}`]
      if (hs) applyCellStyle(header.getCell(ci + 1), hs)
      if (c.hidden) ws.getColumn(ci + 1).hidden = true
    })
    if (sheet.headerHeight) header.height = sheet.headerHeight * 0.75

    for (let ri = 0; ri < sheet.rows.length; ri++) {
      if (opts.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
      const row = sheet.rows[ri]
      const excelRow = ri + 2
      const xr = ws.getRow(excelRow)
      let photoRow = false
      for (let ci = 0; ci < cols.length; ci++) {
        const c = cols[ci]
        const si = colIndexInSheet.get(c.id)!
        const cell = xr.getCell(ci + 1)
        const value = computed.values[ri][si]
        const raw = c.type === 'formula' ? c.formula : row.cells[c.id]
        if (c.type === 'photo') {
          const ids = attachmentIds(row.cells[c.id])
          if (includePhotos && ids.length) {
            const att = await opts.loadPhoto(ids[0])
            if (att) {
              const img = await imageForExcel(att, 360)
              if (img) {
                const id = book.addImage({ buffer: img.buffer, extension: img.ext })
                const boxH = 90
                const ratio = img.w / img.h
                const h = boxH
                const w = Math.min(120, h * ratio)
                ws.addImage(id, { tl: { col: ci + 0.08, row: excelRow - 1 + 0.06 }, ext: { width: w, height: h - 8 }, editAs: 'oneCell' })
                photoRow = true
              }
            }
            if (ids.length > 1) cell.value = `+${ids.length - 1} more`
          }
          continue
        }
        // A calculated date goes out as a real date, not as text.
        const day = isFormula(raw) && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null
        // Keep real formulas in Excel when every referenced column is present.
        if (isFormula(raw) && !hasHiddenFormulaDeps && unsupportedFunctions(raw as string).length === 0) {
          const f = renameSheetRefs(toExcelFormula(raw as string, sheet.columns, excelRow), nameMap)
          const result = value === null || Array.isArray(value) ? undefined : day ?? (value as string | number | boolean)
          cell.value = { formula: f, result } as never
        } else {
          cell.value = day ?? toExcelValue(value, c)
        }
        const fmt = numFmt(c)
        if (fmt) cell.numFmt = fmt
        if (c.type === 'formula' && typeof value === 'number') cell.numFmt = money.has(c.id) ? '"₹"#,##0.00' : '#,##0.##'
        if (day) cell.numFmt = 'dd-mmm-yyyy'
        if (c.type === 'date' && cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy'
        cell.alignment = { vertical: 'middle', wrapText: c.type === 'longtext' }
        const st = sheet.styles?.[styleKey(row.id, c.id)]
        if (st) applyCellStyle(cell, st)
        const note = sheet.notes?.[styleKey(row.id, c.id)]
        if (note) cell.note = note.text
        const link = sheet.links?.[styleKey(row.id, c.id)]
        if (link && /^(https?:|mailto:)/i.test(link)) cell.value = { text: String(cell.value ?? link), hyperlink: link } as never
      }
      const customH = sheet.rowHeights?.[row.id]
      xr.height = customH ? customH * 0.75 : photoRow ? 72 : 20
      if (sheet.hiddenRows?.includes(row.id)) xr.hidden = true
      const grp = sheet.groups?.find((g) => g.rowIds.includes(row.id))
      if (grp) { xr.outlineLevel = 1; if (grp.collapsed) xr.hidden = true }
      if (sheet.page?.pageBreaks?.includes(row.id) && ri > 0) ws.getRow(excelRow - 1).addPageBreak()
      // Banded rows only for sheets without their own formatting.
      if (ri % 2 === 1 && !sheet.styles) xr.eachCell({ includeEmpty: true }, (cell) => (cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: IVORY } }))
      done++
      if (done % 20 === 0) opts.onProgress?.(done, totalRows)
    }

    if (includeTotals && sheet.showTotals && sheet.rows.length) {
      const tr = ws.getRow(sheet.rows.length + 2)
      tr.getCell(1).value = 'Total'
      cols.forEach((c, ci) => {
        const si = colIndexInSheet.get(c.id)!
        if (computed.totals[si] === null || ci === 0) return
        const L = colLetter(ci)
        tr.getCell(ci + 1).value = { formula: `SUBTOTAL(9,${L}2:${L}${sheet.rows.length + 1})`, result: computed.totals[si] } as never
        tr.getCell(ci + 1).numFmt = numFmt(c) ?? ws.getCell(`${L}2`).numFmt ?? '#,##0.##'
      })
      tr.font = { bold: true, color: { argb: 'FF28090C' } }
      tr.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = { top: { style: 'medium', color: { argb: BRAND } } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } }
      })
    }
    if (cols.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rows.length + 1), column: cols.length } }
    // Data validation for select columns, so the file stays tidy in Excel too.
    cols.forEach((c, ci) => {
      if (c.type === 'select' && c.options?.length && sheet.rows.length) {
        const list = c.options.join(',')
        if (list.length < 250) {
          for (let r = 2; r <= sheet.rows.length + 1; r++) ws.getCell(`${colLetter(ci)}${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${list.replace(/"/g, '')}"`] }
        }
      }
    })
    // Merged cells (only when every merged column is in the file).
    const posInFile = new Map(cols.map((c, i) => [c.id, i + 1]))
    for (const m of sheet.merges ?? []) {
      const b = mergeBounds(sheet, m)
      if (!b) continue
      const c1 = posInFile.get(sheet.columns[b.c1].id), c2 = posInFile.get(sheet.columns[b.c2].id)
      if (!c1 || !c2 || c2 - c1 !== b.c2 - b.c1) continue
      try { ws.mergeCells(b.r1 + 2, c1, b.r2 + 2, c2) } catch { /* overlapping merges are skipped */ }
    }
    // Conditional formatting rules, recalculated by Excel.
    for (const rule of sheet.conditional ?? []) {
      for (const id of rule.colIds) {
        const ci = posInFile.get(id)
        if (!ci || !sheet.rows.length) continue
        const L = colLetter(ci - 1)
        const ref = `${L}2:${L}${sheet.rows.length + 1}`
        const r = condToExcel(rule, ref, `${L}2`)
        if (r) ws.addConditionalFormatting({ ref, rules: [{ priority: 1, ...r } as never] })
      }
    }
    // Number limits become Excel data validation too.
    cols.forEach((c, ci) => {
      if ((c.type === 'number' || c.type === 'currency') && (c.min !== undefined || c.max !== undefined) && sheet.rows.length) {
        const L = colLetter(ci)
        for (let r = 2; r <= sheet.rows.length + 1; r++) ws.getCell(`${L}${r}`).dataValidation = { type: 'decimal', allowBlank: !c.required, operator: c.min !== undefined && c.max !== undefined ? 'between' : c.min !== undefined ? 'greaterThanOrEqual' : 'lessThanOrEqual', formulae: c.min !== undefined && c.max !== undefined ? [c.min, c.max] : [c.min ?? c.max!], showErrorMessage: true, errorTitle: c.name, error: `Enter a number${c.min !== undefined ? ` from ${c.min}` : ''}${c.max !== undefined ? ` up to ${c.max}` : ''}.` } as never
      }
    })
    // Page setup, headers and footers, print titles and print area.
    if (sheet.page) {
      const pg: PageSetup = sheet.page
      ws.pageSetup = {
        ...ws.pageSetup,
        paperSize: PAPER_CODE[pg.paper] as never,
        orientation: pg.orientation,
        margins: { ...pg.margins },
        horizontalCentered: !!pg.centerH,
        verticalCentered: !!pg.centerV,
        fitToPage: pg.fit !== 'none',
        fitToWidth: pg.fit !== 'none' ? 1 : undefined,
        fitToHeight: pg.fit === 'page' ? 1 : 0,
        scale: pg.fit === 'none' ? pg.scale : 100,
        showGridLines: pg.gridlines !== false,
        printTitlesRow: pg.printTitles === false ? undefined : '1:1',
      } as never
      if (pg.printArea) {
        const b = mergeBounds(sheet, pg.printArea)
        const c1 = b && posInFile.get(sheet.columns[b.c1].id), c2 = b && posInFile.get(sheet.columns[b.c2].id)
        if (b && c1 && c2) ws.pageSetup.printArea = `${colLetter(c1 - 1)}1:${colLetter(c2 - 1)}${b.r2 + 2}`
      }
      const { excelHF } = await import('@/features/excel/PageLayout')
      const head = excelHF(pg.header), foot = excelHF(pg.footer)
      ws.headerFooter = { ...(head ? { oddHeader: head } : {}), ...(foot ? { oddFooter: foot } : {}) } as never
    }
    if (sheet.protection?.on) await ws.protect('', { selectLockedCells: true, selectUnlockedCells: true, formatCells: !!sheet.protection.allowFormat, formatColumns: !!sheet.protection.allowFormat, formatRows: !!sheet.protection.allowFormat, sort: false, autoFilter: true })
  }
  // Named ranges.
  for (const n of wb.names ?? []) {
    try { book.definedNames.add(renameSheetRefs(n.ref, nameMap).replace(/^=/, ''), n.name) } catch { /* invalid ranges are skipped */ }
  }
  // Charts travel as pictures on their own sheet (ExcelJS cannot write native charts).
  if (chartJobs.length && typeof document !== 'undefined') {
    const { chartToPng } = await import('./chartimage')
    const cs = book.addWorksheet(excelSheetNames([...fileNames, 'Charts']).pop()!)
    cs.getCell('A1').value = 'Charts (pictures made by SheetEase; edit the data on the other sheets)'
    cs.getCell('A1').font = { bold: true, color: { argb: BRAND } }
    let row = 2
    for (const job of chartJobs) for (const spec of job.sheet.charts ?? []) {
      const png = await chartToPng(job.sheet, spec, wb)
      if (!png) continue
      const id = book.addImage({ buffer: await png.arrayBuffer(), extension: 'png' })
      cs.getCell(`A${row}`).value = `${spec.title} — from “${job.name}”`
      cs.addImage(id, { tl: { col: 0, row }, ext: { width: 720, height: 420 } })
      row += 24
    }
  }
  opts.onProgress?.(totalRows, totalRows)
  const buffer = await book.xlsx.writeBuffer()
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

function toExcelValue(v: FValue, c: Column): string | number | boolean | Date | null {
  if (v === null || Array.isArray(v)) return null
  if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d))
  }
  if (c.type === 'checkbox') return v === true || v === 'TRUE' || v === 'true'
  return typeof v === 'string' ? literal(v) : v
}

// ---------------- import ----------------

const MAX_IMPORT_BYTES = 40 * 1024 * 1024
const MAX_ROWS = 50000
const MAX_INFLATED_BYTES = 400 * 1024 * 1024

/**
 * Total uncompressed size from the zip's central directory, read before anything is unpacked,
 * so a "zip bomb" (a small file that expands to gigabytes) is refused up front.
 * Returns null when the zip structure is not valid.
 */
export function zipInflatedSize(b: Uint8Array): number | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  // End of central directory: signature 0x06054b50, searched from the end (comment ≤ 65535 bytes).
  let eocd = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return null
  const entries = v.getUint16(eocd + 10, true)
  let off = v.getUint32(eocd + 16, true)
  if (entries === 0xffff || off === 0xffffffff) return null // ZIP64 is not used by real .xlsx files of a size we accept
  let total = 0
  for (let k = 0; k < entries; k++) {
    if (off + 46 > b.length || v.getUint32(off, true) !== 0x02014b50) return null
    total += v.getUint32(off + 24, true)
    off += 46 + v.getUint16(off + 28, true) + v.getUint16(off + 30, true) + v.getUint16(off + 32, true)
  }
  return total
}
const MAX_COLS = 200

export interface ImportResult {
  sheets: Sheet[]
  warnings: string[]
  images: { sheetIndex: number; rowIndex: number; colIndex: number; blob: Blob }[]
  names: NamedRange[]
}

const looksLikeDate = (v: unknown) => v instanceof Date

function guessType(values: CellValue[], header: string): Column['type'] {
  const vals = values.filter((v) => v !== null && v !== '')
  if (!vals.length) return 'text'
  const h = header.toLowerCase()
  if (vals.every((v) => typeof v === 'boolean')) return 'checkbox'
  if (vals.every((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))) return 'date'
  if (vals.every((v) => typeof v === 'number')) {
    if (/price|amount|cost|total|value|rate|₹|rs|inr|salary|paid|balance/.test(h)) return 'currency'
    return 'number'
  }
  if (/phone|mobile|contact/.test(h)) return 'phone'
  if (/e-?mail/.test(h)) return 'email'
  const distinct = new Set(vals.map(String))
  if (vals.length >= 6 && distinct.size <= Math.min(8, vals.length / 2)) return 'select'
  if (vals.some((v) => String(v).length > 80)) return 'longtext'
  return 'text'
}

const isoDate = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`

export async function xlsxToSheets(file: Blob): Promise<ImportResult> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error('This file is larger than 40 MB. Split it or save a smaller copy, then try again.')
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (!(head[0] === 0x50 && head[1] === 0x4b)) throw new Error('This is not a valid .xlsx workbook. Older .xls files must be saved as .xlsx in Excel or LibreOffice first.')
  const bytes = await file.arrayBuffer()
  const inflated = zipInflatedSize(new Uint8Array(bytes))
  if (inflated === null) throw new Error('The workbook could not be read. It may be damaged, password-protected or not a real .xlsx file.')
  if (inflated > MAX_INFLATED_BYTES) throw new Error('This workbook expands to more than 400 MB when opened, which is too large to open safely in the browser. Split it into smaller files.')
  const ExcelJS = await loadExcelJS()
  const book = new ExcelJS.Workbook()
  try {
    await book.xlsx.load(bytes)
  } catch {
    throw new Error('The workbook could not be read. It may be damaged, password-protected or not a real .xlsx file.')
  }
  const warnings: string[] = []
  const sheets: Sheet[] = []
  const images: ImportResult['images'] = []
  let sheetIndex = 0
  for (const ws of book.worksheets) {
    if (ws.state && ws.state !== 'visible') warnings.push(`Hidden sheet “${ws.name}” was imported as a normal sheet.`)
    const lastCol = Math.min(ws.actualColumnCount || ws.columnCount, MAX_COLS)
    const lastRow = Math.min(ws.actualRowCount || ws.rowCount, MAX_ROWS + 1)
    if ((ws.actualColumnCount || 0) > MAX_COLS) warnings.push(`“${ws.name}”: only the first ${MAX_COLS} columns were imported.`)
    if ((ws.actualRowCount || 0) > MAX_ROWS + 1) warnings.push(`“${ws.name}”: only the first ${MAX_ROWS.toLocaleString()} rows were imported.`)
    if (!lastCol || !lastRow) {
      sheets.push(newSheet(ws.name))
      sheetIndex++
      continue
    }
    // Find the header row: the first row with at least one text cell in the first 10 rows.
    let headerRow = 1
    for (let r = 1; r <= Math.min(10, lastRow); r++) {
      const row = ws.getRow(r)
      let filled = 0
      for (let c = 1; c <= lastCol; c++) if (row.getCell(c).value !== null && row.getCell(c).value !== undefined && row.getCell(c).value !== '') filled++
      if (filled >= Math.max(1, Math.ceil(lastCol / 2))) { headerRow = r; break }
    }
    if (headerRow > 1) warnings.push(`“${ws.name}”: rows above row ${headerRow} (titles) were left out; row ${headerRow} is used as the column names.`)
    const hdr = ws.getRow(headerRow)
    const names: string[] = []
    for (let c = 1; c <= lastCol; c++) {
      const raw = cellToValue(hdr.getCell(c).value)
      let name = (raw === null ? '' : String(raw)).trim() || `Column ${colLetter(c - 1)}`
      while (names.includes(name)) name += ' (2)'
      names.push(name)
    }
    const columns = names.map((n) => newColumn(n.slice(0, 80)))
    const merged = (ws.model as { merges?: string[] }).merges ?? []
    const sheetNames = new Set(book.worksheets.map((w) => w.name.toLowerCase()))
    let unsupported = 0
    let mappedFormulaColumns = 0
    const rawRows: CellValue[][] = []
    const srcRows: number[] = []
    for (let r = headerRow + 1; r <= lastRow; r++) {
      const row = ws.getRow(r)
      const vals: CellValue[] = []
      let any = false
      for (let c = 1; c <= lastCol; c++) {
        const cell = row.getCell(c)
        let v: CellValue
        const val = cell.value as unknown
        if (val && typeof val === 'object' && ('formula' in (val as object) || 'sharedFormula' in (val as object))) {
          const f = (val as { formula?: string }).formula?.replace(/_xlfn\./gi, '')
          const result = cellToValue((val as { result?: unknown }).result ?? null)
          // Keep simple formulas that SheetEase can calculate and that only point at rows in this sheet.
          if (f && !/\[|\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+:/.test(f) && refsKnownSheets(f, sheetNames, headerRow) && unsupportedFunctions(f).length === 0) {
            v = '=' + shiftFormulaRows(f, headerRow - 1)
            mappedFormulaColumns++
          } else {
            v = result
            unsupported++
          }
        } else v = cellToValue(val)
        if (v !== null && v !== '') any = true
        vals.push(v)
      }
      if (any) { rawRows.push(vals); srcRows.push(r) }
    }
    if (unsupported) warnings.push(`“${ws.name}”: ${unsupported} formula cell(s) use features SheetEase can’t calculate yet (other sheets, external links or unsupported functions). Their last saved values were kept.`)
    columns.forEach((col, ci) => {
      col.type = guessType(rawRows.map((r) => (typeof r[ci] === 'string' && isFormula(r[ci]) ? null : r[ci])), col.name)
      if (col.type === 'select') col.options = [...new Set(rawRows.map((r) => r[ci]).filter((v) => v !== null && v !== '').map(String))].slice(0, 30)
      // Keep what the file says about the column: width, money format and drop-down lists.
      const xc = ws.getColumn(ci + 1)
      if (xc.width) col.width = Math.round(Math.min(480, Math.max(60, xc.width * 7)))
      const first = ws.getCell(headerRow + 1, ci + 1)
      const fmt = String(first.numFmt ?? '')
      if (col.type === 'number' && /₹|Rs|INR|\$|€|£/.test(fmt)) col.type = 'currency'
      const dv = first.dataValidation as { type?: string; formulae?: string[] } | undefined
      if (dv?.type === 'list' && dv.formulae?.[0]?.startsWith('"')) {
        const opts = dv.formulae[0].replace(/^"|"$/g, '').split(',').map((x) => x.trim()).filter(Boolean)
        if (opts.length && opts.length <= 50) { col.type = 'select'; col.options = opts }
      }
    })
    const frozen = (ws.views?.[0] as { state?: string; xSplit?: number } | undefined)
    const frozenColumns = frozen?.state === 'frozen' && frozen.xSplit ? Math.min(frozen.xSplit, columns.length) : undefined
    const rows = rawRows.map((vals) => {
      const cells: Record<string, CellValue> = {}
      vals.forEach((v, ci) => (cells[columns[ci].id] = v))
      return newRow(cells, 'import')
    })
    // Embedded pictures anchored to cells become photo attachments.
    try {
      const imgs = ws.getImages()
      if (imgs.length) {
        const photoCols = new Set<number>()
        for (const im of imgs) {
          const media = (book.model as { media?: { index?: number; buffer: ArrayBuffer; extension: string }[] }).media?.find((m, i) => (m.index ?? i) === Number(im.imageId))
          const tl = im.range.tl as { nativeRow?: number; nativeCol?: number; row?: number; col?: number }
          const r0 = Math.floor(tl.nativeRow ?? tl.row ?? 0) + 1
          const c0 = Math.floor(tl.nativeCol ?? tl.col ?? 0)
          const rowIndex = r0 - headerRow - 1
          if (!media || rowIndex < 0 || rowIndex >= rows.length || c0 >= columns.length) continue
          photoCols.add(c0)
          images.push({ sheetIndex, rowIndex, colIndex: c0, blob: new Blob([media.buffer], { type: `image/${media.extension === 'jpg' ? 'jpeg' : media.extension}` }) })
        }
        photoCols.forEach((c) => (columns[c].type = 'photo'))
        if (images.length) warnings.push(`“${ws.name}”: ${imgs.length} embedded picture(s) were linked to their rows as photos.`)
      }
    } catch {
      warnings.push(`“${ws.name}”: embedded pictures could not be read.`)
    }
    if (mappedFormulaColumns && headerRow > 1) warnings.push(`“${ws.name}”: formulas were adjusted for the removed title rows.`)
    const sheet: Sheet = { ...newSheet(ws.name.slice(0, 60), columns, rows), showTotals: false, frozenColumns }
    readLayout(ws, sheet, headerRow, lastCol, srcRows, merged, warnings)
    sheets.push(sheet)
    sheetIndex++
  }
  if (!sheets.length) throw new Error('No worksheets were found in this file.')
  const names: NamedRange[] = []
  const dn = (book as unknown as { definedNames?: { model?: { name: string; ranges?: string[] }[] } }).definedNames?.model ?? []
  for (const d of dn) {
    if (!d.ranges?.length || d.name.startsWith('_xlnm') || !/^[A-Za-z_][A-Za-z0-9_.]*$/.test(d.name)) continue
    names.push({ name: d.name, ref: d.ranges[0].replace(/\$/g, '') })
  }
  if (dn.length > names.length) warnings.push(`${dn.length - names.length} named range(s) with several areas or special meaning were skipped.`)
  warnings.push('Charts, pivot tables, macros, slicers and conditional formatting rules are not imported (cell formatting, merges, notes, links, page setup and named ranges are). Your original file is kept unchanged.')
  return { sheets, warnings, images, names }
}

/** Other-sheet references are kept only when every named sheet exists in the file and the header is row 1. */
function refsKnownSheets(f: string, sheetNames: Set<string>, headerRow: number) {
  const refs = [...f.matchAll(/'((?:[^']|'')+)'!|([A-Za-z_][A-Za-z0-9_.]*)!/g)].map((m) => (m[1] ?? m[2]).replace(/''/g, "'").toLowerCase())
  if (!refs.length) return true
  return headerRow === 1 && refs.every((n) => sheetNames.has(n))
}

/** Bring formatting, merges, sizes, hidden rows/columns, notes, links and page setup across. */
function readLayout(ws: import('exceljs').Worksheet, sheet: Sheet, headerRow: number, lastCol: number, srcRows: number[], merged: string[], warnings: string[]) {
  const rowAt = new Map<number, string>()
  srcRows.forEach((r, i) => rowAt.set(r, sheet.rows[i].id))
  const colAt = (c: number) => sheet.columns[c - 1]?.id
  const styles: Record<string, CellStyle> = {}
  const notes: NonNullable<Sheet['notes']> = {}
  const links: Record<string, string> = {}
  const rowHeights: Record<string, number> = {}
  const hiddenRows: string[] = []
  // Header cells.
  const hdr = ws.getRow(headerRow)
  for (let c = 1; c <= lastCol; c++) {
    const st = readCellStyle(hdr.getCell(c))
    // Our own exports style every header cell in brand colours; only keep differences that the user made.
    if (st && !(st.fill === '#790B13' && st.bold && st.color === '#FFFFFF' && Object.keys(st).every((k) => ['fill', 'bold', 'color', 'h', 'v', 'border', 'wrap'].includes(k)))) styles[`h|${colAt(c)}`] = st
    const xc = ws.getColumn(c)
    if (xc.hidden && sheet.columns[c - 1]) sheet.columns[c - 1].hidden = true
  }
  if (hdr.height && Math.abs(hdr.height * 4 / 3 - 36) > 4) sheet.headerHeight = Math.round(Math.min(200, hdr.height * 4 / 3))
  for (const [r, rowId] of rowAt) {
    const xr = ws.getRow(r)
    if (xr.height) rowHeights[rowId] = Math.round(Math.min(400, Math.max(16, xr.height * 4 / 3)))
    if (xr.hidden) hiddenRows.push(rowId)
    for (let c = 1; c <= lastCol; c++) {
      const cell = xr.getCell(c)
      const key = `${rowId}|${colAt(c)}`
      const st = readCellStyle(cell)
      if (st) {
        // Drop the zebra banding our own exports add; it is drawn by the app anyway.
        if (st.fill === '#FFFAF3' && Object.keys(st).length <= 2 && (!st.numFmt || st.numFmt === cell.numFmt)) delete st.fill
        if (st.numFmt && sheet.columns[c - 1] && st.numFmt === numFmt(sheet.columns[c - 1])) delete st.numFmt
        if (Object.keys(st).length) styles[key] = st
      }
      const note = cell.note as unknown
      const text = typeof note === 'string' ? note : (note as { texts?: { text: string }[] } | undefined)?.texts?.map((t) => t.text).join('')
      if (text) notes[key] = { text: text.slice(0, 2000), at: Date.now() }
      const v = cell.value as { hyperlink?: string } | null
      const href = v && typeof v === 'object' && 'hyperlink' in v ? v.hyperlink : undefined
      if (href && /^(https?:|mailto:)/i.test(href)) links[key] = href
    }
  }
  if (Object.keys(styles).length) sheet.styles = styles
  if (Object.keys(notes).length) sheet.notes = notes
  if (Object.keys(links).length) sheet.links = links
  if (Object.keys(rowHeights).length) sheet.rowHeights = rowHeights
  if (hiddenRows.length) sheet.hiddenRows = hiddenRows
  // Merged cells inside the data area are kept; ones touching title rows are dropped.
  const merges: NonNullable<Sheet['merges']> = []
  let dropped = 0
  for (const m of merged) {
    const mm = /^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/.exec(m)
    if (!mm) { dropped++; continue }
    const c1 = colAt(colIndex(mm[1])), c2 = colAt(colIndex(mm[3]))
    const r1 = rowAt.get(Number(mm[2])), r2 = rowAt.get(Number(mm[4]))
    if (c1 && c2 && r1 && r2) merges.push({ r1, c1, r2, c2 }); else dropped++
  }
  if (merges.length) sheet.merges = merges
  if (dropped) warnings.push(`“${ws.name}”: ${dropped} merged range(s) in the title or heading rows were unmerged; values stay in the first cell.`)
  // Views.
  const view = ws.views?.[0] as { state?: string; ySplit?: number; showGridLines?: boolean; zoomScale?: number } | undefined
  if (view?.showGridLines === false) sheet.showGridlines = false
  if (view?.zoomScale && view.zoomScale !== 100) sheet.zoom = Math.max(50, Math.min(200, view.zoomScale))
  if (view?.state === 'frozen' && view.ySplit && view.ySplit > headerRow) sheet.frozenRows = Math.min(view.ySplit - headerRow, sheet.rows.length)
  const tab = hexOf((ws.properties as { tabColor?: { argb?: string } }).tabColor)
  if (tab) sheet.tabColor = tab
  // Page setup.
  const ps = ws.pageSetup as Partial<import('exceljs').PageSetup> & { margins?: Record<string, number> }
  const hf = ws.headerFooter as { oddHeader?: string; oddFooter?: string } | undefined
  const hasPage = ps && (ps.orientation === 'landscape' || (ps.paperSize && ps.paperSize !== 9) || ps.fitToPage || (ps.scale && ps.scale !== 100) || ps.horizontalCentered || hf?.oddHeader || hf?.oddFooter || ps.printTitlesRow)
  if (hasPage) {
    const mg = ps.margins
    const page: PageSetup = {
      paper: CODE_PAPER[Number(ps.paperSize)] ?? 'A4',
      orientation: ps.orientation === 'landscape' ? 'landscape' : 'portrait',
      margins: { top: mg?.top ?? 0.75, bottom: mg?.bottom ?? 0.75, left: mg?.left ?? 0.7, right: mg?.right ?? 0.7, header: mg?.header ?? 0.3, footer: mg?.footer ?? 0.3 },
      centerH: !!ps.horizontalCentered || undefined,
      centerV: !!ps.verticalCentered || undefined,
      fit: ps.fitToPage ? (ps.fitToHeight === 0 ? 'width' : 'page') : 'none',
      scale: ps.scale ?? 100,
      printTitles: !!ps.printTitlesRow || undefined,
      gridlines: !!ps.showGridLines || undefined,
      header: hfFromExcel(hf?.oddHeader),
      footer: hfFromExcel(hf?.oddFooter),
    }
    sheet.page = page
  }
}

const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

/** Excel header/footer codes (&L &C &R, &P, &N, &D, &T, &F, &A) to SheetEase's &[Page] style tokens. */
function hfFromExcel(s?: string) {
  if (!s) return undefined
  const out: { left?: string; center?: string; right?: string } = {}
  let cur: 'left' | 'center' | 'right' = 'center'
  for (const part of s.split(/(&[LCR])/)) {
    if (part === '&L') cur = 'left'; else if (part === '&C') cur = 'center'; else if (part === '&R') cur = 'right'
    else if (part) out[cur] = (out[cur] ?? '') + part.replace(/&&/g, '\u0000').replace(/&P/g, '&[Page]').replace(/&N/g, '&[Pages]').replace(/&D/g, '&[Date]').replace(/&T/g, '&[Time]').replace(/&F/g, '&[File]').replace(/&A/g, '&[Sheet]').replace(/&"[^"]*"|&\d+|&[BIUSXYEOH]/g, '').replace(/\u0000/g, '&')
  }
  return Object.keys(out).length ? out : undefined
}

/** Formulas imported from a sheet whose header is lower than row 1 refer to the original rows; move them. */
function shiftFormulaRows(f: string, by: number) {
  if (!by) return f
  return f.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)/g, (_m, a, col, b, row) => `${a}${col}${b}${Math.max(1, Number(row) - by)}`)
}

function cellToValue(v: unknown): CellValue {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return typeof v === 'string' ? v.slice(0, 32000) : v
  if (looksLikeDate(v)) return isoDate(v as Date)
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('')
    if ('text' in o && 'hyperlink' in o) return String(o.text)
    if ('result' in o) return cellToValue(o.result)
    if ('error' in o) return String(o.error)
  }
  return String(v)
}
