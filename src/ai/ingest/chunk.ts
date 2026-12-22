// Turns extracted text into knowledge pieces the admin reviews before anything is stored.
import { scanText, type ScanFlag } from './scan'

export interface Section { heading: string; text: string }
export interface Piece { title: string; body: string; keywords?: string; flags: ScanFlag[]; reasons: string[]; include: boolean }

const MAX_BODY = 3600

/** Split long text on paragraph, then sentence, boundaries so no piece passes MAX_BODY. */
export function splitLong(text: string, max = MAX_BODY): string[] {
  const t = text.trim()
  if (t.length <= max) return t ? [t] : []
  const out: string[] = []
  let cur = ''
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = '' }
  for (const para of t.split(/\n{2,}/)) {
    if (para.length > max) {
      push()
      for (const sent of para.split(/(?<=[.!?।])\s+/)) {
        if (sent.length > max) { push(); for (let i = 0; i < sent.length; i += max) out.push(sent.slice(i, i + max)) }
        else if ((cur + ' ' + sent).length > max) { push(); cur = sent }
        else cur = cur ? `${cur} ${sent}` : sent
      }
      push()
    } else if ((cur + '\n\n' + para).length > max) { push(); cur = para }
    else cur = cur ? `${cur}\n\n${para}` : para
  }
  push()
  return out
}

/** Sections → reviewable pieces. Very short sections are merged into the one before. */
export function toPieces(sourceTitle: string, sections: Section[]): Piece[] {
  const merged: Section[] = []
  for (const s of sections) {
    const text = s.text.replace(/[ \t]+\n/g, '\n').trim()
    if (!text) continue
    const last = merged.at(-1)
    if (last && (text.length < 60 || (!s.heading && last.text.length + text.length < 800))) last.text += `\n\n${s.heading ? s.heading + '\n' : ''}${text}`
    else merged.push({ heading: s.heading, text })
  }
  const out: Piece[] = []
  const base = sourceTitle.slice(0, 80)
  for (const s of merged) {
    const parts = splitLong(s.text)
    parts.forEach((body, i) => {
      if (body.length < 10) return
      const head = s.heading ? `${base}: ${s.heading}` : base
      const title = (parts.length > 1 ? `${head} (${i + 1}/${parts.length})` : head).slice(0, 120)
      const r = scanText(`${title}\n${body}`)
      out.push({ title: title.length >= 2 ? title : `${title} entry`, body, flags: r.flags, reasons: r.reasons, include: !r.flags.includes('secret') && !r.flags.includes('personal-data') })
    })
  }
  // Number duplicate titles so each piece can be found again.
  const seen = new Map<string, number>()
  for (const p of out) { const n = (seen.get(p.title) ?? 0) + 1; seen.set(p.title, n); if (n > 1) p.title = `${p.title.slice(0, 112)} #${n}` }
  return out
}

/** Markdown and plain text: headings start sections. */
export function markdownSections(text: string): Section[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out: Section[] = [{ heading: '', text: '' }]
  let fence = false
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence
    const m = !fence && /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(l)
    if (m) out.push({ heading: m[2].slice(0, 100), text: '' })
    else out[out.length - 1].text += l + '\n'
  }
  return out
}
