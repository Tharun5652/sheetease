// PDF reports with jsPDF + AutoTable, laid out by each sheet's Page Setup: paper size,
// orientation, margins, centring, scaling, headers and footers with page numbers, print titles,
// gridlines, print area, page breaks, cell formatting, merged cells, a title block with a logo,
// and signature lines.
import type { Attachment, CellStyle, ExportProfile, PageSetup, Sheet, Workbook } from '@/types'
import { computeSheet, formatValue } from './formula'
import { formatWithNumFmt, mergeBounds, styleKey } from './sheetformat'
import { attachmentIds } from '@/database/repo'

const BRAND: [number, number, number] = [121, 11, 19]
const CREAM: [number, number, number] = [255, 240, 220]
const INK: [number, number, number] = [40, 9, 12]
const PAPER: Record<PageSetup['paper'], [number, number]> = { A4: [595.28, 841.89], A3: [841.89, 1190.55], A5: [419.53, 595.28], Letter: [612, 792], Legal: [612, 1008] }

const DEFAULT: PageSetup = { paper: 'A4', orientation: 'portrait', margins: { top: 0.75, bottom: 0.75, left: 0.7, right: 0.7, header: 0.3, footer: 0.3 }, fit: 'width', scale: 100, printTitles: true, gridlines: true, footer: { center: 'Page &[Page] of &[Pages]' } }

async function thumb(blob: Blob, px = 160): Promise<{ url: string; w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(blob)
    const s = Math.min(1, px / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * s))
    c.height = Math.max(1, Math.round(bmp.height * s))
    const g = c.getContext('2d')!
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height)
    g.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    return { url: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height }
  } catch {
    return null
  }
}

const rgb = (hex?: string): [number, number, number] | undefined => {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return undefined
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}
// The built-in PDF fonts have no ₹ glyph; write "Rs." so amounts stay readable everywhere.
const money = (s: string) => s.replace(/₹/g, 'Rs. ')
const fontFor = (f?: string) => (f && /times|cambria|georgia|serif/i.test(f) ? 'times' : f && /courier|mono/i.test(f) ? 'courier' : 'helvetica')

function hf(text: string | undefined, page: number, pages: string, wb: Workbook, sheet: Sheet) {
  if (!text) return ''
  const now = new Date()
  return money(text
    .replace(/&\[Page\]/gi, String(page)).replace(/&\[Pages\]/gi, pages)
    .replace(/&\[Date\]/gi, now.toLocaleDateString('en-IN')).replace(/&\[Time\]/gi, now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))
    .replace(/&\[File\]/gi, wb.name).replace(/&\[Sheet\]/gi, sheet.name))
}

export async function workbookToPdf(wb: Workbook, opts: { profile?: ExportProfile; loadPhoto: (id: string) => Promise<Attachment | undefined>; sheetIds?: string[] }): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const hidden = new Set(opts.profile?.hiddenColumnIds ?? [])
  const includePhotos = opts.profile?.includePhotos ?? true
  const sheets = wb.sheets.filter((s) => !opts.sheetIds || opts.sheetIds.includes(s.id))
  const setupOf = (s: Sheet): PageSetup => ({ ...DEFAULT, ...(s.page ?? {}), margins: { ...DEFAULT.margins, ...(s.page?.margins ?? {}) }, ...(opts.profile ? { orientation: opts.profile.orientation } : {}) })
  const first = setupOf(sheets[0] ?? wb.sheets[0])
  const doc = new jsPDF({ orientation: first.orientation, unit: 'pt', format: PAPER[first.paper] })
  let firstPage = true
  // Pages of each sheet, to write header/footer page numbers when the count is known.
  const sheetPages: { sheet: Sheet; page: PageSetup; from: number; to: number }[] = []

  for (const sheet of sheets) {
    const pg = setupOf(sheet)
    const [pw0, ph0] = PAPER[pg.paper]
    const [pw, ph] = pg.orientation === 'landscape' ? [ph0, pw0] : [pw0, ph0]
    if (firstPage) firstPage = false
    else doc.addPage([pw0, ph0], pg.orientation)
    const startPage = doc.getNumberOfPages()
    const M = { top: pg.margins.top * 72, bottom: pg.margins.bottom * 72, left: pg.margins.left * 72, right: pg.margins.right * 72 }
    const { values, totals } = computeSheet(sheet, wb)

    // Print area: a block of rows and columns.
    let rowIdx = sheet.rows.map((_, i) => i).filter((i) => !(sheet.hiddenRows ?? []).includes(sheet.rows[i].id))
    let colIdx = sheet.columns.map((c, i) => ({ c, i })).filter(({ c }) => !hidden.has(c.id) && !c.hidden && (includePhotos || c.type !== 'photo')).map((x) => x.i)
    if (pg.printArea) {
      const b = mergeBounds(sheet, pg.printArea)
      if (b) { rowIdx = rowIdx.filter((i) => i >= b.r1 && i <= b.r2); colIdx = colIdx.filter((i) => i >= b.c1 && i <= b.c2) }
    }
    const cols = colIdx.map((i) => ({ c: sheet.columns[i], i }))

    const images = new Map<string, { url: string; w: number; h: number }>()
    if (includePhotos) {
      for (const ri of rowIdx) for (const { c } of cols) if (c.type === 'photo') {
        const id = attachmentIds(sheet.rows[ri].cells[c.id])[0]
        if (id) { const a = await opts.loadPhoto(id); const d = a && (await thumb(a.blob)); if (d) images.set(`${sheet.rows[ri].id}:${c.id}`, d) }
      }
    }

    // Title block on the sheet's first page.
    let y = M.top
    const title = opts.profile?.title || pg.title
    if (pg.logoId) {
      const a = await opts.loadPhoto(pg.logoId)
      const t = a && (await thumb(a.blob, 240))
      if (t) { const h = 48; const w = Math.min(160, (t.w / t.h) * h); doc.addImage(t.url, 'JPEG', M.left, y, w, h); if (!title) y += h + 10 }
    }
    if (title) {
      doc.setTextColor(...BRAND); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
      const x = pg.logoId ? pw / 2 : M.left
      doc.text(money(title), x, y + 18, { align: pg.logoId ? 'center' : 'left' })
      if (pg.subtitle) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(...INK); doc.text(money(pg.subtitle), x, y + 36, { align: pg.logoId ? 'center' : 'left' }) }
      y += pg.subtitle ? 52 : 34
      doc.setDrawColor(...BRAND); doc.setLineWidth(1.2); doc.line(M.left, y, pw - M.right, y); y += 12
    } else if (!pg.logoId && !sheet.page) {
      // Sheets without a page setup keep the familiar SheetEase banner.
      doc.setFillColor(...BRAND); doc.rect(0, 0, pw, 56, 'F')
      doc.setTextColor(...CREAM); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(money(wb.name), 32, 34)
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`${sheet.name} · ${sheet.rows.length} records · ${new Date().toLocaleString('en-IN')}`, pw - 32, 34, { align: 'right' })
      y = Math.max(y, 72)
    }

    // Column widths from the sheet (pixels → points), then scaled by the fit setting.
    const printable = pw - M.left - M.right
    const base = cols.map(({ c }) => (c.type === 'photo' ? 70 : Math.max(36, ((c.width ?? 140) * 0.75))))
    const sum = base.reduce((a, b) => a + b, 0) || 1
    let scale = pg.fit === 'none' ? pg.scale / 100 : Math.min(pg.fit === 'width' || pg.fit === 'page' ? printable / sum : 1, 2)
    if (pg.fit === 'page') {
      const rowsH = (rowIdx.length + 2) * 18
      scale = Math.min(scale, (ph - y - M.bottom) / rowsH)
    }
    scale = Math.max(0.25, Math.min(scale, pg.fit === 'none' ? 4 : 1.6))
    const widths = base.map((w) => w * scale)
    const tableW = widths.reduce((a, b) => a + b, 0)
    const left = pg.centerH ? Math.max(M.left, (pw - tableW) / 2) : M.left
    const fontSize = Math.max(5, Math.min(14, 8.5 * scale))

    // Body with styles, number formats and merged cells (merges only in natural order).
    const covered = new Set<string>()
    const spans = new Map<string, { rowSpan: number; colSpan: number }>()
    for (const m of sheet.merges ?? []) {
      const b = mergeBounds(sheet, m)
      if (!b) continue
      const cIn = colIdx.filter((i) => i >= b.c1 && i <= b.c2), rIn = rowIdx.filter((i) => i >= b.r1 && i <= b.r2)
      if (!cIn.length || !rIn.length) continue
      spans.set(`${rIn[0]}:${cIn[0]}`, { rowSpan: rIn.length, colSpan: cIn.length })
      for (const r of rIn) for (const c of cIn) if (!(r === rIn[0] && c === cIn[0])) covered.add(`${r}:${c}`)
    }
    const cellText = (ri: number, ci: number) => {
      const c = sheet.columns[ci]
      if (c.type === 'photo') return images.has(`${sheet.rows[ri].id}:${c.id}`) ? '' : '—'
      const st = sheet.styles?.[styleKey(sheet.rows[ri].id, c.id)]
      return money(st?.numFmt ? formatWithNumFmt(values[ri][ci], st.numFmt) : formatValue(values[ri][ci], c))
    }
    const styleFor = (st: CellStyle | undefined) => {
      if (!st) return undefined
      const o: Record<string, unknown> = {}
      if (st.bold || st.italic) o.fontStyle = st.bold && st.italic ? 'bolditalic' : st.bold ? 'bold' : 'italic'
      if (st.fill) o.fillColor = rgb(st.fill)
      if (st.color) o.textColor = rgb(st.color)
      if (st.h) o.halign = st.h === 'justify' ? 'justify' : st.h
      if (st.v) o.valign = st.v
      if (st.size) o.fontSize = Math.max(5, st.size * 0.85 * scale)
      if (st.font) o.font = fontFor(st.font)
      if (st.border) { o.lineWidth = { top: st.border.top ? 0.8 : 0, bottom: st.border.bottom ? 0.8 : 0, left: st.border.left ? 0.8 : 0, right: st.border.right ? 0.8 : 0 }; o.lineColor = rgb(st.border.bottom?.color ?? st.border.top?.color ?? '#28090C') }
      return o
    }
    const breaks = new Set(pg.pageBreaks ?? [])
    const chunks: number[][] = [[]]
    for (const ri of rowIdx) { if (breaks.has(sheet.rows[ri].id) && chunks[chunks.length - 1].length) chunks.push([]); chunks[chunks.length - 1].push(ri) }
    const head = [cols.map(({ c }) => {
      const st = sheet.styles?.[`h|${c.id}`]
      return { content: money(c.name), styles: { ...(styleFor(st) ?? {}) } }
    })]
    const foot = sheet.showTotals && (opts.profile?.includeTotals ?? true) ? [cols.map(({ c, i }, k) => (k === 0 ? 'Total' : totals[i] === null ? '' : money(formatValue(totals[i], c.type === 'formula' ? { ...c, type: 'number' } : c))))] : undefined
    chunks.forEach((chunk, n) => {
      if (n > 0) { doc.addPage([pw0, ph0], pg.orientation); y = M.top }
      const body = chunk.map((ri) => cols.map(({ c, i }) => {
        if (covered.has(`${ri}:${i}`)) return null
        const span = spans.get(`${ri}:${i}`)
        return { content: cellText(ri, i), ...(span ?? {}), styles: { ...(styleFor(sheet.styles?.[styleKey(sheet.rows[ri].id, c.id)]) ?? {}) } }
      }).filter((x) => x !== null))
      let startY = y
      if (pg.centerV && n === 0) {
        const est = (chunk.length + 1 + (foot ? 1 : 0)) * (fontSize * 1.9 + 4)
        startY = Math.max(y, (ph - est) / 2)
      }
      autoTable(doc, {
        startY,
        margin: { top: M.top, bottom: M.bottom, left, right: Math.max(M.right, pw - left - tableW) },
        head,
        body: body as never,
        foot: n === chunks.length - 1 ? foot : undefined,
        showHead: pg.printTitles === false ? 'firstPage' : 'everyPage',
        showFoot: 'lastPage',
        theme: pg.gridlines === false ? 'plain' : 'grid',
        tableWidth: tableW,
        columnStyles: Object.fromEntries(widths.map((w, k) => [k, { cellWidth: w }])),
        styles: { fontSize, cellPadding: Math.max(2, 4 * scale), textColor: INK, lineColor: [231, 212, 190], lineWidth: pg.gridlines === false ? 0 : 0.5, valign: 'middle', overflow: 'linebreak' },
        headStyles: { fillColor: BRAND, textColor: CREAM, fontStyle: 'bold' },
        footStyles: { fillColor: CREAM, textColor: INK, fontStyle: 'bold' },
        alternateRowStyles: sheet.styles && Object.keys(sheet.styles).length ? undefined : { fillColor: [255, 250, 243] },
        bodyStyles: { minCellHeight: includePhotos && images.size ? 46 * Math.min(1, scale) : 0 },
        didDrawCell: (data) => {
          if (data.section !== 'body') return
          const col = cols[data.column.index]?.c
          if (col?.type !== 'photo') return
          const row = sheet.rows[chunk[data.row.index]]
          const img = row && images.get(`${row.id}:${col.id}`)
          if (img) {
            const h = data.cell.height - 6
            const w = Math.min(data.cell.width - 6, h * (img.w / img.h))
            doc.addImage(img.url, 'JPEG', data.cell.x + 3, data.cell.y + 3, w, h)
          }
        },
      })
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12
    })

    // Signature lines after the table.
    if (pg.signatures?.length) {
      const n = pg.signatures.length
      const gap = 24, w = Math.min(180, (pw - M.left - M.right - gap * (n - 1)) / n)
      if (y + 70 > ph - M.bottom) { doc.addPage([pw0, ph0], pg.orientation); y = M.top }
      y += 44
      doc.setDrawColor(...INK); doc.setLineWidth(0.6); doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
      pg.signatures.forEach((label, k) => {
        const x = pw - M.right - (n - k) * w - (n - k - 1) * gap
        doc.line(x, y, x + w, y)
        doc.text(money(label), x + w / 2, y + 13, { align: 'center' })
      })
    }
    sheetPages.push({ sheet, page: pg, from: startPage, to: doc.getNumberOfPages() })
  }

  // Headers and footers, now that page counts are known.
  const total = doc.getNumberOfPages()
  for (const sp of sheetPages) {
    const pg = sp.page
    for (let p = sp.from; p <= sp.to; p++) {
      doc.setPage(p)
      const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight()
      const L = pg.margins.left * 72, R = pw - pg.margins.right * 72
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(110, 85, 87)
      const hy = Math.max(14, pg.margins.header * 72 + 6), fy = ph - Math.max(10, pg.margins.footer * 72)
      const put = (parts: PageSetup['header'], yy: number) => {
        if (!parts) return
        if (parts.left) doc.text(hf(parts.left, p, String(total), wb, sp.sheet), L, yy)
        if (parts.center) doc.text(hf(parts.center, p, String(total), wb, sp.sheet), pw / 2, yy, { align: 'center' })
        if (parts.right) doc.text(hf(parts.right, p, String(total), wb, sp.sheet), R, yy, { align: 'right' })
      }
      put(pg.header, hy)
      put(pg.footer, fy)
      if (!sp.sheet.page) doc.text('Generated with SheetEase', L, fy - 10)
    }
  }
  return doc.output('blob')
}
