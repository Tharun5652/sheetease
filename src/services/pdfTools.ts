// PDF work on the device: open, show small previews, join, reorder, rotate, number pages and turn photos
// into pages. PDF.js draws the previews; @cantoo/pdf-lib (MIT) writes the file. Both load when first used.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { TextBit } from '@/engines/pdfTable'

export interface PdfPage { id: string; source: number; page: number; turn: number; thumb: string; label: string; ratio: number }
export type PdfSource = { kind: 'pdf'; name: string; bytes: Uint8Array } | { kind: 'photo'; name: string; bytes: Uint8Array; w: number; h: number }
export const MAX_PAGES = 300
const MAX_BYTES = 80 * 1024 * 1024

async function openPdf(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  // PDF.js takes over the buffer it is given, so it gets a copy.
  try { return await pdfjs.getDocument({ data: bytes.slice() }).promise } catch (e) {
    throw new Error((e as Error).name === 'PasswordException' ? 'This PDF has a password. Save a copy without the password first.' : 'This file could not be opened as a PDF.')
  }
}

export async function readSource(file: File, index: number, room: number, onPage?: (done: number, of: number) => void): Promise<{ source: PdfSource; pages: PdfPage[] }> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 80 MB.`)
  if (file.type.startsWith('image/')) return readPhoto(file, index)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const doc = await openPdf(bytes)
  if (doc.numPages > room) throw new Error(`${file.name} has ${doc.numPages} pages. There is room for ${room} more (${MAX_PAGES} at most).`)
  const pages: PdfPage[] = []
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const size = page.getViewport({ scale: 1 })
      const view = page.getViewport({ scale: 220 / Math.max(size.width, 1) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(view.width); canvas.height = Math.ceil(view.height)
      await page.render({ canvas, viewport: view }).promise
      pages.push({ id: crypto.randomUUID(), source: index, page: n - 1, turn: 0, thumb: canvas.toDataURL('image/jpeg', 0.7), label: `${file.name}, page ${n}`, ratio: size.width / size.height })
      canvas.width = 0
      page.cleanup()
      onPage?.(n, doc.numPages)
    }
  } finally { await doc.cleanup() }
  return { source: { kind: 'pdf', name: file.name, bytes }, pages }
}

async function readPhoto(file: File, index: number) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} could not be read as a photo.`) })
  const draw = (max: number, q: number) => {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height)
    return { url: c.toDataURL('image/jpeg', q), w: c.width, h: c.height }
  }
  const full = draw(2200, 0.85), small = draw(300, 0.7)
  bmp.close()
  const bytes = Uint8Array.from(atob(full.url.split(',')[1]), (x) => x.charCodeAt(0))
  return { source: { kind: 'photo' as const, name: file.name, bytes, w: full.w, h: full.h }, pages: [{ id: crypto.randomUUID(), source: index, page: 0, turn: 0, thumb: small.url, label: file.name, ratio: full.w / full.h }] }
}

/** Writes the chosen pages, in order, to one new PDF. */
export async function buildPdf(sources: PdfSource[], pages: Pick<PdfPage, 'source' | 'page' | 'turn'>[], opts: { numbers?: boolean } = {}): Promise<Uint8Array> {
  const { PDFDocument, PageSizes, StandardFonts, degrees, rgb } = await import('@cantoo/pdf-lib')
  const out = await PDFDocument.create()
  const opened = new Map<number, Awaited<ReturnType<typeof PDFDocument.load>>>()
  const font = opts.numbers ? await out.embedFont(StandardFonts.Helvetica) : null
  // Copying each file's pages in one go shares its fonts and pictures, which keeps the new file small.
  const copies = new Map<string, Awaited<ReturnType<typeof out.copyPages>>[number]>()
  for (const [i, s] of sources.entries()) {
    const wanted = [...new Set(pages.filter((p) => p.source === i).map((p) => p.page))]
    if (s.kind !== 'pdf' || !wanted.length) continue
    let doc = opened.get(i)
    if (!doc) { doc = await PDFDocument.load(s.bytes); opened.set(i, doc) }
    const got = await out.copyPages(doc, wanted)
    wanted.forEach((n, k) => copies.set(`${i}:${n}`, got[k]))
  }
  for (const [at, p] of pages.entries()) {
    const s = sources[p.source]
    let page
    if (s.kind === 'pdf') page = out.addPage(copies.get(`${p.source}:${p.page}`)!)
    else {
      const [short, long] = PageSizes.A4
      const size: [number, number] = s.w > s.h ? [long, short] : [short, long]
      page = out.addPage(size)
      const k = Math.min((size[0] - 40) / s.w, (size[1] - 40) / s.h)
      const img = await out.embedJpg(s.bytes)
      page.drawImage(img, { x: (size[0] - s.w * k) / 2, y: (size[1] - s.h * k) / 2, width: s.w * k, height: s.h * k })
    }
    const turn = (page.getRotation().angle + p.turn + 360) % 360
    page.setRotation(degrees(turn))
    if (font) {
      const text = `${at + 1} / ${pages.length}`, w = font.widthOfTextAtSize(text, 10), { width, height } = page.getSize()
      // The bottom middle as the reader sees it, whichever way the page is turned.
      const spot = turn === 90 ? { x: width - 18, y: height / 2 - w / 2 } : turn === 180 ? { x: width / 2 + w / 2, y: height - 18 } : turn === 270 ? { x: 18, y: height / 2 + w / 2 } : { x: width / 2 - w / 2, y: 18 }
      page.drawText(text, { ...spot, size: 10, font, color: rgb(0.35, 0.35, 0.35), rotate: degrees(turn) })
    }
  }
  return out.save()
}

/** The text of each page with its position, for finding a table. */
export async function pdfBits(file: Blob, maxPages = 60): Promise<TextBit[][]> {
  const doc = await openPdf(new Uint8Array(await file.arrayBuffer()))
  const out: TextBit[][] = []
  try {
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const text = await (await doc.getPage(n)).getTextContent()
      out.push((text.items as { str?: string; width?: number; transform?: number[] }[]).flatMap((t) => (t.str && t.transform ? [{ s: t.str, w: t.width ?? 0, x: t.transform[4], y: t.transform[5] }] : [])))
    }
  } finally { await doc.cleanup() }
  return out
}
