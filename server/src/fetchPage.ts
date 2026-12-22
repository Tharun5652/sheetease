// Fetches one public web page for the AI knowledge import preview, safely:
//  - https only, ports 443 only, no user:password@, no IP-address hosts, no local or private
//    names (localhost, *.local, *.internal, metadata endpoints…);
//  - redirects are followed by hand (at most 3), and every hop is checked again;
//  - robots.txt is respected for the "SheetEaseKnowledgeImport" agent and "*";
//  - at most 2 MB is read; only HTML, plain text and Markdown are accepted;
//  - scripts, styles, navigation, headers, footers and forms are dropped; headings, paragraphs,
//    lists and tables are kept as text. Nothing on the page is run.
// Nothing fetched here is published: it comes back to the admin as a preview.
const MAX = 2_000_000
const AGENT = 'SheetEaseKnowledgeImport/1.0 (+https://sheetease.sheetease.workers.dev)'
const BLOCKED_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.intranet|.*\.lan|.*\.home|.*\.corp|metadata\.google\.internal|instance-data)$/i
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

export function checkUrl(raw: string): URL | string {
  let u: URL
  try { u = new URL(raw.trim()) } catch { return 'That is not a valid web address.' }
  if (u.protocol !== 'https:') return 'Only https:// addresses can be imported.'
  if (u.username || u.password) return 'Addresses with a user name or password are not allowed.'
  if (u.port && u.port !== '443') return 'Only the standard https port is allowed.'
  const h = u.hostname.toLowerCase()
  if (IPV4.test(h) || h.includes(':') || h.startsWith('[')) return 'Use the site’s name, not an IP address.'
  if (BLOCKED_HOST.test(h) || !h.includes('.')) return 'Local and private network addresses are not allowed.'
  u.hash = ''
  return u
}

/** robots.txt rules for one path: groups for our agent win over "*"; the longest matching rule decides; Allow wins ties. */
export function robotsAllows(robots: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; pat: string }[] }[] = []
  let cur: (typeof groups)[number] | null = null
  let lastWasAgent = false
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase(), v = m[2]
    if (key === 'user-agent') { if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] })); cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue }
    lastWasAgent = false
    if (cur && (key === 'allow' || key === 'disallow') && v) cur.rules.push({ allow: key === 'allow', pat: v })
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && a.length > 2 && 'sheeteaseknowledgeimport'.startsWith(a.replace(/\/.*$/, ''))))
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules)
  let best: { allow: boolean; len: number } | null = null
  for (const r of rules) {
    const re = new RegExp('^' + r.pat.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*'))
    if (re.test(path) && (!best || r.pat.length > best.len || (r.pat.length === best.len && r.allow))) best = { allow: r.allow, len: r.pat.length }
  }
  return best ? best.allow : true
}

async function robotsAllow(u: URL): Promise<boolean> {
  try {
    const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': AGENT }, redirect: 'manual', signal: AbortSignal.timeout(5000) })
    if (!r.ok) return true
    return robotsAllows((await r.text()).slice(0, 200_000), u.pathname + u.search)
  } catch { return true }
}

const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))

/** HTML → sections of plain text (headings start new sections; tables become pipe rows). */
export function htmlToSections(html: string) {
  let h = html.replace(/<!--[\s\S]*?-->/g, '')
  h = h.replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe|template|aside|button|select)\b[\s\S]*?<\/\1>/gi, ' ')
  const main = /<main\b[\s\S]*?<\/main>/i.exec(h)?.[0] ?? /<article\b[\s\S]*?<\/article>/i.exec(h)?.[0] ?? h
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1]?.trim() ?? '').replace(/\s+/g, ' ')
  let t = main
    .replace(/<(h[1-4])\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, inner) => `\n\n§§${inner.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<\/(tr)>/gi, '\n').replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<li\b[^>]*>/gi, '\n• ').replace(/<(br|\/p|\/div|\/li|\/table|\/ul|\/ol|\/blockquote|\/pre)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  t = decode(t).replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n')
  const sections: { heading: string; text: string }[] = []
  for (const part of t.split('\n\n§§')) {
    const [first, ...rest] = part.split('\n')
    const heading = part.startsWith('§§') || sections.length || t.startsWith('\n\n§§') ? first.replace(/^§§/, '').trim() : ''
    const text = (heading ? rest.join('\n') : part).trim()
    if (text.length >= 20) sections.push({ heading: heading.slice(0, 120), text })
  }
  return { title, sections }
}

export async function fetchPage(raw: string): Promise<{ url: string; title: string; bytes: number; type: string; sections: { heading: string; text: string }[] } | { error: string }> {
  let u = checkUrl(raw)
  if (typeof u === 'string') return { error: u }
  if (!(await robotsAllow(u))) return { error: 'This site’s robots.txt asks automated tools not to read this page.' }
  let res: Response | null = null
  for (let hop = 0; hop < 4; hop++) {
    res = await fetch(u.toString(), { headers: { 'user-agent': AGENT, accept: 'text/html,text/plain,text/markdown;q=0.9' }, redirect: 'manual', signal: AbortSignal.timeout(10000) }).catch(() => null)
    if (!res) return { error: 'The site did not answer.' }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      if (hop === 3) return { error: 'Too many redirects.' }
      const next = checkUrl(new URL(res.headers.get('location')!, u).toString())
      if (typeof next === 'string') return { error: `The page redirects somewhere that isn't allowed: ${next}` }
      u = next
      continue
    }
    break
  }
  if (!res || !res.ok) return { error: `The site answered ${res?.status ?? 'nothing'}. Pages behind a sign-in or paywall can't be imported.` }
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!/^(text\/html|text\/plain|text\/markdown|application\/xhtml\+xml)$/.test(type)) return { error: `Only web pages and text can be imported here (this is ${type || 'unknown'}). Upload files with “From files”.` }
  const declared = Number(res.headers.get('content-length') ?? 0)
  if (declared > MAX) return { error: 'The page is larger than 2 MB.' }
  const reader = res.body?.getReader()
  if (!reader) return { error: 'Empty page.' }
  const chunks: Uint8Array[] = []; let bytes = 0
  for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength; if (bytes > MAX) { await reader.cancel(); return { error: 'The page is larger than 2 MB.' } } chunks.push(value) }
  const buf = new Uint8Array(bytes); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.byteLength }
  const text = new TextDecoder().decode(buf)
  if (type === 'text/html' || type === 'application/xhtml+xml') { const { title, sections } = htmlToSections(text); return { url: u.toString(), title: title || u.hostname, bytes, type, sections } }
  const sections = text.split(/\n(?=#{1,4} )/).map((part) => { const m = /^#{1,4} (.+)\n?/.exec(part); return { heading: m?.[1]?.trim().slice(0, 120) ?? '', text: (m ? part.slice(m[0].length) : part).trim() } }).filter((s) => s.text.length >= 20)
  return { url: u.toString(), title: u.pathname.split('/').pop() || u.hostname, bytes, type, sections }
}
