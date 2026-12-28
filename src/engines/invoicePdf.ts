// Draws a bill (see invoice.ts) as an A4 PDF with jsPDF + AutoTable.
import { amountInWords, billTotals, GST_STATES, upiLink, type BillDraft, type BusinessProfile } from './invoice'

const BRAND: [number, number, number] = [121, 11, 19]
const CREAM: [number, number, number] = [255, 240, 220]
const INK: [number, number, number] = [40, 9, 12]
const SOFT: [number, number, number] = [110, 85, 87]

// The built-in PDF fonts have no ₹ glyph, so amounts are written with "Rs.".
const amt = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const day = (iso: string) => iso.split('-').reverse().join('-')
const state = (code: string) => (code ? `${GST_STATES[code]} (${code})` : '')
/** Letters the built-in fonts cannot draw (Hindi, Kannada, emoji …). */
export const unprintable = (s: string) => /[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac₹]/.test(s)

/** Hindi, Kannada and other scripts are drawn as a picture with the device's own fonts. */
function textImage(text: string, px: number, bold: boolean, color: [number, number, number]) {
  const k = 4
  const c = document.createElement('canvas')
  const font = `${bold ? '700 ' : ''}${px * k}px system-ui, "Noto Sans", "Noto Sans Devanagari", "Noto Sans Kannada", sans-serif`
  let g = c.getContext('2d')!
  g.font = font
  c.width = Math.ceil(g.measureText(text).width) + 2 * k
  c.height = Math.ceil(px * k * 1.5)
  g = c.getContext('2d')!
  g.font = font
  g.fillStyle = `rgb(${color.join(',')})`
  g.textBaseline = 'middle'
  g.fillText(text, 0, c.height / 2)
  return { url: c.toDataURL('image/png'), w: c.width / k, h: c.height / k }
}

export async function billToPdf(b: BillDraft, p: BusinessProfile): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const t = billTotals(b, p)
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = 595.28, H = 841.89, L = 40, R = W - 40
  const put = (text: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: [number, number, number]; right?: boolean; width?: number } = {}) => {
    const size = o.size ?? 9.5
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...(o.color ?? INK))
    let yy = y
    for (const raw of text.replace(/₹/g, 'Rs. ').split('\n')) {
      if (unprintable(raw)) {
        const im = textImage(raw, size, !!o.bold, o.color ?? INK)
        const w = Math.min(im.w, o.width ?? im.w), h = im.h * (w / im.w)
        doc.addImage(im.url, 'PNG', o.right ? x - w : x, yy - h * 0.68, w, h)
        yy += size * 1.35
        continue
      }
      for (const line of o.width ? (doc.splitTextToSize(raw, o.width) as string[]) : [raw]) { doc.text(line, x, yy, { align: o.right ? 'right' : 'left' }); yy += size * 1.35 }
    }
    return yy
  }

  // Seller
  doc.setFillColor(...BRAND); doc.rect(0, 0, W, 8, 'F')
  put(t.taxes.length ? 'TAX INVOICE' : t.withGst ? 'BILL OF SUPPLY' : 'BILL', R, 42, { size: 17, bold: true, color: BRAND, right: true })
  let y = put(p.name, L, 42, { size: 17, bold: true, color: BRAND, width: 330 })
  if (p.address.trim()) y = put(p.address.trim(), L, y, { color: SOFT, width: 300 })
  const contact = [p.phone, p.email].map((x) => x.trim()).filter(Boolean).join('  ·  ')
  if (contact) y = put(contact, L, y, { color: SOFT, width: 300 })
  if (t.withGst) y = put(`GSTIN: ${p.gstin.trim().toUpperCase()}   State: ${state(p.gstin.trim().slice(0, 2))}`, L, y, { bold: true, width: 330 })
  let ry = put(`No. ${b.number}`, R, 62, { size: 11, bold: true, right: true })
  ry = put(`Date: ${day(b.date)}`, R, ry, { right: true })
  y = Math.max(y, ry) + 6
  doc.setDrawColor(...BRAND); doc.setLineWidth(1); doc.line(L, y, R, y); y += 18

  // Buyer
  put('BILL TO', L, y, { size: 8, bold: true, color: SOFT }); y += 14
  y = put(b.customer.trim() || 'Cash customer', L, y, { size: 11.5, bold: true, width: 330 })
  if (b.customerAddress.trim()) y = put(b.customerAddress.trim(), L, y, { width: 330 })
  if (b.customerPhone.trim()) y = put(`Phone: ${b.customerPhone.trim()}`, L, y)
  if (b.customerGstin.trim()) y = put(`GSTIN: ${b.customerGstin.trim().toUpperCase()}`, L, y)
  if (t.withGst) y = put(`Place of supply: ${state(b.place)}`, L, y)
  y += 4

  // Items
  const anyHsn = b.lines.some((l) => l.hsn.trim()), anyDisc = b.lines.some((l) => l.discount > 0)
  const cols = [
    { h: '#', f: (_: (typeof t.lines)[number], i: number) => String(i + 1), right: false },
    { h: 'Item', f: (l: (typeof t.lines)[number]) => l.item.replace(/₹/g, 'Rs. '), right: false },
    ...(anyHsn ? [{ h: 'HSN/SAC', f: (l: (typeof t.lines)[number]) => l.hsn, right: false }] : []),
    { h: 'Qty', f: (l: (typeof t.lines)[number]) => `${l.qty.toLocaleString('en-IN')}${l.unit ? ` ${l.unit}` : ''}`, right: true },
    { h: b.inclusive && t.withGst ? 'Rate (incl. GST)' : 'Rate', f: (l: (typeof t.lines)[number]) => amt(l.rate), right: true },
    ...(anyDisc ? [{ h: 'Disc. %', f: (l: (typeof t.lines)[number]) => (l.discount ? String(l.discount) : ''), right: true }] : []),
    ...(t.withGst ? [{ h: 'Taxable', f: (l: (typeof t.lines)[number]) => amt(l.taxable), right: true }, { h: 'GST', f: (l: (typeof t.lines)[number]) => `${amt(l.tax)} (${l.gst}%)`, right: true }] : []),
    { h: 'Amount', f: (l: (typeof t.lines)[number]) => amt(l.total), right: true },
  ]
  const itemAt = 1
  autoTable(doc, {
    startY: y,
    margin: { left: L, right: 40, bottom: 50 },
    head: [cols.map((c) => c.h)],
    body: t.lines.map((l, i) => cols.map((c) => c.f(l, i))),
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 5, textColor: INK, lineColor: [231, 212, 190], lineWidth: 0.5, overflow: 'linebreak' },
    headStyles: { fillColor: BRAND, textColor: CREAM, fontStyle: 'bold' },
    columnStyles: Object.fromEntries(cols.map((c, i) => [i, { halign: c.right ? 'right' as const : 'left' as const, ...(i === 0 ? { cellWidth: 24 } : {}) }])),
    didParseCell: (d) => {
      if (d.section === 'head' && cols[d.column.index].right) d.cell.styles.halign = 'right'
      if (d.section === 'body' && d.column.index === itemAt && unprintable(String(d.cell.raw))) d.cell.text = ['']
    },
    didDrawCell: (d) => {
      if (d.section !== 'body' || d.column.index !== itemAt || !unprintable(String(d.cell.raw))) return
      const im = textImage(String(d.cell.raw), 9, false, INK)
      const w = Math.min(im.w, d.cell.width - 8), h = im.h * (w / im.w)
      doc.addImage(im.url, 'PNG', d.cell.x + 5, d.cell.y + (d.cell.height - h) / 2, w, h)
    },
  })
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18

  // Totals on the right, payment on the left; kept together on one page.
  const upi = p.upi.trim() && t.due > 0 ? upiLink(p, t.due, `Bill ${b.number}`) : ''
  const rows: [string, string, boolean?][] = [
    [t.withGst ? 'Taxable value' : 'Subtotal', amt(t.subtotal)],
    ...t.taxes.flatMap((x): [string, string][] => (t.interState ? [[`IGST ${x.rate}%`, amt(x.igst)]] : [[`CGST ${x.rate / 2}%`, amt(x.cgst)], [`SGST ${x.rate / 2}%`, amt(x.sgst)]])),
    ...(t.round ? [['Round off', amt(t.round)] as [string, string]] : []),
    ['Total', `Rs. ${amt(t.total)}`, true],
    ...(b.paid > 0 ? [['Paid', amt(b.paid)] as [string, string], ['Balance due', `Rs. ${amt(t.due)}`, true] as [string, string, boolean]] : []),
  ]
  const need = Math.max(rows.length * 16 + 20, upi ? 150 : 0) + 90
  if (y + need > H - 40) { doc.addPage(); y = 50 }
  let ty = y
  for (const [k, v, strong] of rows) {
    if (strong) ty += 4
    if (strong) { doc.setFillColor(...CREAM); doc.rect(R - 220, ty - 12, 220, 19, 'F') }
    put(k, R - 212, ty + 1, { bold: strong, size: strong ? 11 : 9.5 }); put(v, R - 6, ty + 1, { bold: strong, size: strong ? 11 : 9.5, right: true })
    ty += strong ? 21 : 16
  }
  let ly = y
  if (upi) {
    const QR = await import('qrcode')
    doc.addImage(await QR.toDataURL(upi, { margin: 1, width: 360, errorCorrectionLevel: 'M' }), 'PNG', L, ly - 8, 104, 104)
    const qy = put('Scan to pay with any UPI app', L + 114, ly + 8, { bold: true, width: 160 })
    put(`Amount: Rs. ${amt(t.due)}`, L + 114, put(p.upi.trim(), L + 114, qy + 3, { color: SOFT, width: 160 }) + 3, { color: SOFT })
    ly += 112
  }
  y = Math.max(ly, ty) + 10
  y = put(amountInWords(t.total), L, y, { bold: true, width: R - L }) + 4
  if (t.withGst) y = put('Tax payable under reverse charge: No', L, y, { color: SOFT, size: 8.5 }) + 4
  if (p.terms.trim()) y = put(p.terms.trim(), L, y, { color: SOFT, size: 8.5, width: 300 })
  const sy = Math.max(y + 34, ly)
  put(`For ${p.name}`, R, sy, { right: true, bold: true })
  put('Authorised signatory', R, sy + 38, { right: true, color: SOFT, size: 8.5 })
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) { doc.setPage(i); if (pages > 1) put(`${b.number}  ·  Page ${i} of ${pages}`, R, H - 22, { right: true, size: 8, color: SOFT }) }
  return doc.output('blob')
}
