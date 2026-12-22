// Lexical retrieval (BM25) used by the intent engine and the knowledge base. It runs in a few
// milliseconds on any phone, works offline, and needs no model download. When a semantic model is
// downloaded (Settings → On-device AI), results can be re-ranked by embeddings; BM25 stays the
// fallback, so retrieval never depends on a large model.

const STOP = new Set(['the', 'a', 'an', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'is', 'it', 'this', 'that', 'my', 'me', 'i', 'please', 'with', 'be', 'do', 'want', 'can', 'you', 'all', 'some', 'by', 'as', 'at'])

export function stem(w: string) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2)
  return w
}

export function tokens(text: string, keepStop = false): string[] {
  return text
    .toLowerCase()
    .replace(/#(div\/0!|n\/a|ref!|value!|name\?|num!|calc!|spill!|circ!)/g, (m) => ' err_' + m.replace(/[^a-z0-9]/g, '') + ' ')
    .split(/[^a-z0-9_\p{sc=Knda}\p{sc=Deva}%]+/u)
    .filter((w) => w && (keepStop || !STOP.has(w)))
    .map(stem)
}

export interface Doc { id: string; text: string; boost?: string }
export interface Hit { id: string; score: number }

export class Bm25 {
  private docs: { id: string; tf: Map<string, number>; len: number }[] = []
  private df = new Map<string, number>()
  private avg = 1
  constructor(docs: Doc[], private k1 = 1.4, private b = 0.7) {
    for (const d of docs) {
      const t = [...tokens(d.text), ...(d.boost ? tokens(d.boost).flatMap((x) => [x, x]) : [])]
      const tf = new Map<string, number>()
      for (const w of t) tf.set(w, (tf.get(w) ?? 0) + 1)
      for (const w of tf.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1)
      this.docs.push({ id: d.id, tf, len: t.length })
    }
    this.avg = this.docs.reduce((s, d) => s + d.len, 0) / Math.max(1, this.docs.length)
  }
  search(query: string, limit = 5): Hit[] {
    const q = [...new Set(tokens(query))]
    const N = this.docs.length
    const out: Hit[] = []
    for (const d of this.docs) {
      let s = 0
      for (const w of q) {
        const f = d.tf.get(w)
        if (!f) continue
        const df = this.df.get(w) ?? 0
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5))
        s += idf * ((f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * d.len) / this.avg)))
      }
      if (s > 0) out.push({ id: d.id, score: s })
    }
    return out.sort((a, b) => b.score - a.score).slice(0, limit)
  }
}
