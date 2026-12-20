import type { Attachment, ExportProfile, Workbook } from '@/types'
import { computeSheet, formatValue } from './formula'
import { attachmentIds } from '@/database/repo'

const BRAND: [number, number, number] = [121, 11, 19]
const CREAM: [number, number, number] = [255, 240, 220]

async function thumb(att: Attachment, px = 160): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(att.blob)
    const s = Math.min(1, px / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * s)
    c.height = Math.round(bmp.height * s)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    return c.toDataURL('image/jpeg', 0.8)
  } catch {
    return null
  }
}

export async function workbookToPdf(wb: Workbook, opts: { profile?: ExportProfile; loadPhoto: (id: string) => Promise<Attachment | undefined>; sheetIds?: string[] }): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const hidden = new Set(opts.profile?.hiddenColumnIds ?? [])
  const includePhotos = opts.profile?.includePhotos ?? true
  const doc = new jsPDF({ orientation: opts.profile?.orientation ?? 'landscape', unit: 'pt', format: 'a4' })
  // The built-in PDF fonts have no ₹ glyph; write "Rs." so amounts stay readable everywhere.
  const money = (s: string) => s.replace(/₹/g, 'Rs. ')
  const sheets = wb.sheets.filter((s) => !opts.sheetIds || opts.sheetIds.includes(s.id))
  let first = true
  for (const sheet of sheets) {
    if (!first) doc.addPage()
    first = false
    const cols = sheet.columns.map((c, i) => ({ c, i })).filter(({ c }) => !hidden.has(c.id) && (includePhotos || c.type !== 'photo'))
    const { values, totals } = computeSheet(sheet)
    const images = new Map<string, string>()
    if (includePhotos) {
      for (const r of sheet.rows) for (const { c } of cols) if (c.type === 'photo') {
        const id = attachmentIds(r.cells[c.id])[0]
        if (id) {
          const a = await opts.loadPhoto(id)
          const d = a && (await thumb(a))
          if (d) images.set(`${r.id}:${c.id}`, d)
        }
      }
    }
    doc.setFillColor(...BRAND)
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 56, 'F')
    doc.setTextColor(...CREAM)
    doc.setFontSize(16)
    doc.text(opts.profile?.title || wb.name, 32, 34)
    doc.setFontSize(9)
    doc.text(`${sheet.name} · ${sheet.rows.length} records · ${new Date().toLocaleString('en-IN')}`, doc.internal.pageSize.getWidth() - 32, 34, { align: 'right' })
    const body = values.map((row, ri) => cols.map(({ c, i }) => (c.type === 'photo' ? (images.has(`${sheet.rows[ri].id}:${c.id}`) ? '' : '—') : money(formatValue(row[i], c)))))
    const foot = sheet.showTotals && (opts.profile?.includeTotals ?? true) ? [cols.map(({ c, i }, k) => (k === 0 ? 'Total' : totals[i] === null ? '' : money(formatValue(totals[i], c.type === 'formula' ? { ...c, type: 'number' } : c))))] : undefined
    autoTable(doc, {
      startY: 72,
      head: [cols.map(({ c }) => c.name)],
      body,
      foot,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 5, textColor: [40, 9, 12], lineColor: [231, 212, 190], lineWidth: 0.5, valign: 'middle' },
      headStyles: { fillColor: BRAND, textColor: CREAM, fontStyle: 'bold' },
      footStyles: { fillColor: CREAM, textColor: [40, 9, 12], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [255, 250, 243] },
      bodyStyles: { minCellHeight: includePhotos && images.size ? 46 : 0 },
      didDrawCell: (data) => {
        if (data.section !== 'body') return
        const col = cols[data.column.index]?.c
        if (col?.type !== 'photo') return
        const row = sheet.rows[data.row.index]
        const img = row && images.get(`${row.id}:${col.id}`)
        if (img) {
          const h = data.cell.height - 6
          doc.addImage(img, 'JPEG', data.cell.x + 3, data.cell.y + 3, Math.min(data.cell.width - 6, h * 1.33), h)
        }
      },
      didDrawPage: () => {
        doc.setFontSize(8)
        doc.setTextColor(120, 90, 90)
        doc.text('Generated with SheetEase', 32, doc.internal.pageSize.getHeight() - 16)
        doc.text(`Page ${doc.getNumberOfPages()}`, doc.internal.pageSize.getWidth() - 32, doc.internal.pageSize.getHeight() - 16, { align: 'right' })
      },
    })
  }
  return doc.output('blob')
}
