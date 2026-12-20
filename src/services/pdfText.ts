// Document-to-Excel: read the text of a PDF on the device with PDF.js (Apache-2.0).
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export async function pdfLines(file: Blob, maxPages = 30): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out: string[] = []
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    // Group text items into lines by their vertical position.
    const rows = new Map<number, { x: number; s: string }[]>()
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue
      const y = Math.round(it.transform[5] / 3) * 3
      const list = rows.get(y) ?? []
      list.push({ x: it.transform[4], s: it.str })
      rows.set(y, list)
    }
    ;[...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, items]) => {
      items.sort((a, b) => a.x - b.x)
      let line = ''
      let lastX = -Infinity
      for (const i of items) {
        line += (line && i.x - lastX > 20 ? '  ' : line ? ' ' : '') + i.s.trim()
        lastX = i.x + i.s.length * 4
      }
      out.push(line)
    })
  }
  await doc.cleanup?.()
  return out
}
