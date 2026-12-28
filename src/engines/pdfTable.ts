// Finds a table in the positioned text of a PDF page: lines by height, columns by the gaps that most
// lines share. Works on PDFs with real text; a scanned page is a picture and goes to Smart Capture.
export interface TextBit { x: number; y: number; w: number; s: string }

/** Joins bits that belong to one phrase; a clear gap starts a new cell. */
function cellsOf(line: TextBit[]): { x0: number; x1: number; s: string }[] {
  const out: { x0: number; x1: number; s: string }[] = []
  for (const b of [...line].sort((a, c) => a.x - c.x)) {
    const s = b.s.trim()
    if (!s) continue
    const last = out.at(-1)
    const letter = b.w / Math.max(1, b.s.length)
    if (last && b.x - last.x1 < Math.max(4, letter * 1.6)) { last.s += (b.x - last.x1 > letter * 0.25 ? ' ' : '') + s; last.x1 = Math.max(last.x1, b.x + b.w) } else out.push({ x0: b.x, x1: b.x + b.w, s })
  }
  return out
}

export function tableFrom(pages: TextBit[][]): string[][] {
  const lines = pages.flatMap((bits) => {
    const rows: { y: number; bits: TextBit[] }[] = []
    for (const b of [...bits].filter((x) => x.s.trim()).sort((a, c) => c.y - a.y)) {
      const r = rows.at(-1)
      if (r && Math.abs(r.y - b.y) <= 3) r.bits.push(b); else rows.push({ y: b.y, bits: [b] })
    }
    return rows.map((r) => cellsOf(r.bits))
  })
  const table = lines.filter((l) => l.length >= 2)
  if (!table.length) return []
  // The columns are where cells of the widest usual line sit; cells that overlap share a column.
  const counts = new Map<number, number>()
  for (const l of table) counts.set(l.length, (counts.get(l.length) ?? 0) + 1)
  const width = [...counts.entries()].sort((a, b) => b[1] * b[0] - a[1] * a[0])[0][0]
  const cols: { x0: number; x1: number }[] = []
  for (const l of table.filter((x) => x.length === width)) l.forEach((c, i) => { const k = cols[i]; if (!k) cols[i] = { x0: c.x0, x1: c.x1 }; else { k.x0 = Math.min(k.x0, c.x0); k.x1 = Math.max(k.x1, c.x1) } })
  const nearest = (c: { x0: number; x1: number }) => {
    let best = 0, score = -Infinity
    cols.forEach((k, i) => { const over = Math.min(k.x1, c.x1) - Math.max(k.x0, c.x0); if (over > score) { score = over; best = i } })
    return best
  }
  const rows = table.map((l) => {
    const r = Array<string>(cols.length).fill('')
    l.forEach((c, i) => { const at = l.length === width ? i : nearest(c); r[at] = r[at] ? `${r[at]} ${c.s}` : c.s })
    return r
  })
  // Headings printed again on every page are kept once.
  const head = rows[0].join('\u0001')
  return rows.filter((r, i) => i === 0 || r.join('\u0001') !== head)
}
