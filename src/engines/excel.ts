// Real .xlsx in and out with ExcelJS: styled headers, number formats, live Excel formulas,
// a totals row and photos embedded in their cells.
import type { Attachment, CellValue, Column, ExportProfile, Sheet, Workbook } from '@/types'
import { computeSheet, isFormula, literal, toExcelFormula, unsupportedFunctions, type FValue } from './formula'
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

  for (const sheet of wb.sheets) {
    const cols = sheet.columns.filter((c) => !hidden.has(c.id))
    const ws = book.addWorksheet(sheet.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') || 'Sheet', {
      views: [{ state: 'frozen', ySplit: 1, xSplit: Math.min(sheet.frozenColumns ?? 0, cols.length) }],
      properties: { defaultRowHeight: 20 },
    })
    const computed = computeSheet(sheet)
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
        // Keep real formulas in Excel when every referenced column is present.
        if (isFormula(raw) && !hasHiddenFormulaDeps && unsupportedFunctions(raw as string).length === 0) {
          const f = toExcelFormula(raw as string, sheet.columns, excelRow)
          const result = value === null || Array.isArray(value) ? undefined : (value as string | number | boolean)
          cell.value = { formula: f, result } as never
        } else {
          cell.value = toExcelValue(value, c)
        }
        const fmt = numFmt(c)
        if (fmt) cell.numFmt = fmt
        if (c.type === 'formula' && typeof value === 'number') cell.numFmt = sheet.columns.some((x) => x.type === 'currency' && (c.formula ?? '').includes(`[${x.name}]`)) ? '"₹"#,##0.00' : '#,##0.##'
        if (c.type === 'date' && cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy'
        cell.alignment = { vertical: 'middle', wrapText: c.type === 'longtext' }
      }
      xr.height = photoRow ? 72 : 20
      if (ri % 2 === 1) xr.eachCell({ includeEmpty: true }, (cell) => (cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: IVORY } }))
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
const MAX_COLS = 200

export interface ImportResult {
  sheets: Sheet[]
  warnings: string[]
  images: { sheetIndex: number; rowIndex: number; colIndex: number; blob: Blob }[]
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
  const ExcelJS = await loadExcelJS()
  const book = new ExcelJS.Workbook()
  try {
    await book.xlsx.load(await file.arrayBuffer())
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
    if (merged.length) warnings.push(`“${ws.name}”: ${merged.length} merged cell range(s) were unmerged; values stay in the first cell.`)
    let unsupported = 0
    let mappedFormulaColumns = 0
    const rawRows: CellValue[][] = []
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
          if (f && !/!|\[|\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+:/.test(f) && unsupportedFunctions(f).length === 0) {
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
      if (any) rawRows.push(vals)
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
    sheets.push({ ...newSheet(ws.name.slice(0, 60), columns, rows), showTotals: false, frozenColumns })
    sheetIndex++
  }
  if (!sheets.length) throw new Error('No worksheets were found in this file.')
  if ((book as unknown as { definedNames?: { model?: unknown[] } }).definedNames?.model?.length) warnings.push('Named ranges are not supported and were ignored.')
  warnings.push('Charts, pivot tables, macros, conditional formatting and comments are not imported. Your original file is kept unchanged.')
  return { sheets, warnings, images }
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
