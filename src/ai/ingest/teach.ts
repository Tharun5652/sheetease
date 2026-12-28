// Helpers for "Teach the AI": works out what kind of link was pasted, and turns a copied YouTube
// transcript into readable sections that remember where in the video they came from.
import type { Section } from './chunk'
import { parseRepoUrl } from './github'

export type LinkKind = { kind: 'video'; id: string; url: string } | { kind: 'github'; url: string } | { kind: 'website'; url: string }

/** The video id of any usual YouTube address: watch, youtu.be, shorts, live, embed. */
export function youtubeId(raw: string): string | null {
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`) } catch { return null }
  const h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '')
  const id = h === 'youtu.be' ? u.pathname.split('/')[1] : h === 'youtube.com' || h === 'youtube-nocookie.com' ? u.searchParams.get('v') ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)?.[1] : undefined
  return id && /^[\w-]{11}$/.test(id) ? id : null
}
export function linkKind(raw: string): LinkKind | null {
  const text = raw.trim()
  const id = youtubeId(text)
  if (id) return { kind: 'video', id, url: `https://www.youtube.com/watch?v=${id}` }
  const url = /^https?:\/\//i.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text}`
  try { if (!new URL(url).hostname.includes('.')) return null } catch { return null }
  return /^https:\/\/(www\.)?github\.com\//i.test(url) && parseRepoUrl(url) ? { kind: 'github', url } : { kind: 'website', url }
}

const TIME = /^\s*\[?\(?((?:\d{1,2}:)?\d{1,3}:\d{2})(?:[.,]\d+)?\)?\]?\s*/
const SPOKEN = /^\s*(?:\d+\s+hours?,?\s*)?(?:\d+\s+minutes?,?\s*)?(?:\d+\s+seconds?)\s*/i
const seconds = (t: string) => t.split(':').reduce((s, x) => s * 60 + Number(x), 0)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A transcript copied from YouTube ("0:05", then the words, line by line) as sections of about three minutes. */
export function transcriptSections(raw: string): Section[] {
  const out: { at: number; words: string[] }[] = []
  let now = 0, timed = false
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    let text = line
    const m = TIME.exec(text)
    if (m) { now = seconds(m[1]); timed = true; text = text.slice(m[0].length).replace(SPOKEN, '') }
    // Subtitle files (SRT, VTT) have counters, arrows and tags between the words.
    text = text.replace(/^-->.*$/, '').replace(/<[^>]+>/g, '').replace(/\[(music|applause|laughter|संगीत|ಸಂಗೀತ)\]/gi, '').replace(/^>>\s*/, '').trim()
    if (!text || /^\d+$/.test(text) || /^(WEBVTT|transcript|search in video|show transcript|english \(auto-generated\)|kind:|language:)/i.test(text)) continue
    const last = out.at(-1)
    const long = last && last.words.join(' ').length > 2600
    if (!last || long || (timed && now - last.at >= 180)) out.push({ at: now, words: [text] })
    else if (last.words.at(-1) !== text) last.words.push(text)
  }
  return out.map((s) => ({ heading: timed ? `from ${clock(s.at)}` : '', text: s.words.join(' ').replace(/\s+/g, ' ') }))
}
