// Imports documentation and code knowledge from a public GitHub repository, read-only.
// - Public repositories only, with no token (nothing to leak). GitHub allows 60 API calls an
//   hour without one; file contents come from raw.githubusercontent.com, which isn't counted.
// - Pinned to one commit, so the import can be traced and refreshed later.
// - Code is never run, built or installed. From code files only comments, doc comments and
//   the names/signatures of exported functions are kept; full source is not imported.
// - Secret-looking files (.env, keys, certificates, credentials) are never offered or fetched.
import { markdownSections, type Section } from './chunk'

export interface RepoRef { owner: string; repo: string; ref?: string; path?: string }
export interface RepoFile { path: string; size: number; kind: 'doc' | 'code' | 'data'; blocked?: string }
export interface RepoInfo extends RepoRef { branch: string; commit: string; licence: string | null; description: string | null; files: RepoFile[]; truncated: boolean }

export const MAX_FILE_KB = 200
export const MAX_FILES = 150

export function parseRepoUrl(raw: string): RepoRef | null {
  const m = /^(?:https:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:\/(?:tree|blob)\/([^/\s]+)(?:\/(.*))?)?\/?$/.exec(raw.trim())
  if (!m) return null
  return { owner: m[1], repo: m[2], ref: m[3], path: m[4]?.replace(/\/$/, '') }
}

const BLOCK = /(^|\/)(\.env(\..*)?|\.npmrc|\.pypirc|\.netrc|id_rsa.*|id_ed25519.*|.*\.(pem|key|p12|pfx|jks|keystore|crt|cer|der|kdbx)|credentials(\.\w+)?|secrets?(\.\w+)?|.*secret.*\.(json|ya?ml|txt)|service-account.*\.json|wrangler\.toml|\.dev\.vars)$/i
const SKIP_DIR = /(^|\/)(node_modules|dist|build|out|vendor|\.git|\.next|coverage|__pycache__|\.venv|venv|target)\//
const DOC = /\.(md|mdx|markdown|txt|rst|adoc)$/i
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|cs|php|swift|sh|ps1|vb|bas|sql)$/i
const DATA = /\.(csv|tsv|json|jsonl|ya?ml|toml)$/i
const LOCK = /(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|poetry\.lock|composer\.lock|Gemfile\.lock)$/

async function gh<T>(path: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(`https://api.github.com${path}`, { headers: { accept: 'application/vnd.github+json' }, signal, credentials: 'omit' })
  if (r.status === 404) throw new Error('Repository not found. Only public repositories can be imported.')
  if (r.status === 403 || r.status === 429) throw new Error('GitHub’s hourly limit for imports without sign-in was reached. Try again later.')
  if (!r.ok) throw new Error(`GitHub answered ${r.status}.`)
  return r.json() as Promise<T>
}

export async function loadRepo(ref: RepoRef, signal?: AbortSignal): Promise<RepoInfo> {
  const base = `/repos/${ref.owner}/${ref.repo}`
  const meta = await gh<{ default_branch: string; private: boolean; description: string | null; license: { spdx_id: string } | null }>(base, signal)
  if (meta.private) throw new Error('Private repositories are not imported.')
  const branch = ref.ref ?? meta.default_branch
  const c = await gh<{ sha: string }>(`${base}/commits/${encodeURIComponent(branch)}`, signal)
  const tree = await gh<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>(`${base}/git/trees/${c.sha}?recursive=1`, signal)
  const files: RepoFile[] = []
  for (const t of tree.tree) {
    if (t.type !== 'blob') continue
    if (ref.path && !(t.path === ref.path || t.path.startsWith(ref.path + '/'))) continue
    if (SKIP_DIR.test(t.path + '/') || LOCK.test(t.path)) continue
    const kind = DOC.test(t.path) ? 'doc' : CODE.test(t.path) ? 'code' : DATA.test(t.path) ? 'data' : null
    const blocked = BLOCK.test(t.path) ? 'may contain secrets' : (t.size ?? 0) > MAX_FILE_KB * 1024 ? `larger than ${MAX_FILE_KB} KB` : undefined
    if (kind || BLOCK.test(t.path)) files.push({ path: t.path, size: t.size ?? 0, kind: kind ?? 'data', blocked })
  }
  files.sort((a, b) => (a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === 'doc' ? -1 : b.kind === 'doc' ? 1 : a.kind.localeCompare(b.kind)))
  return { ...ref, branch, commit: c.sha, licence: meta.license?.spdx_id && meta.license.spdx_id !== 'NOASSERTION' ? meta.license.spdx_id : null, description: meta.description, files, truncated: tree.truncated }
}

/** From code, keep what explains it: comments, doc comments and exported signatures. */
export function codeKnowledge(path: string, src: string): string {
  const out: string[] = []
  const lines = src.split(/\r?\n/)
  let inBlock = false, block: string[] = []
  for (const raw of lines) {
    const l = raw.trim()
    if (inBlock) { const end = l.includes('*/'); block.push(l.replace(/\*\/.*$/, '').replace(/^\*\s?/, '')); if (end) { inBlock = false; const t = block.join(' ').trim(); if (t.length >= 8) out.push(t); block = [] } continue }
    if (l.startsWith('/*')) { inBlock = !l.includes('*/'); block = [l.replace(/^\/\*\*?/, '').replace(/\*\/.*$/, '')]; if (!inBlock) { const t = block.join(' ').trim(); if (t.length >= 8) out.push(t); block = [] } continue }
    if (/^(\/\/|#(?!!)|--|')\s?/.test(l) && l.length > 12 && !/eslint|prettier|ts-ignore|noqa|@ts-|istanbul/.test(l)) { out.push(l.replace(/^(\/\/+|#+|--|')\s?/, '')); continue }
    const sig = /^(?:export\s+(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|enum)\s+[\w$]+[^{]*|export\s+const\s+[\w$]+|def\s+\w+\([^)]*\)|(?:pub\s+)?fn\s+\w+[^{]*|func\s+\w+[^{]*|(?:Public\s+)?(?:Function|Sub)\s+\w+[^\n]*)/.exec(l)
    if (sig) out.push(`• ${sig[0].replace(/\s*[{:]\s*$/, '').slice(0, 160)}`)
  }
  // Python docstrings
  for (const m of src.matchAll(/"""([\s\S]{20,1500}?)"""/g)) out.push(m[1].trim())
  return out.join('\n').replace(/\n{3,}/g, '\n\n').slice(0, 20000) || `(No comments or exported names in ${path}.)`
}

export async function fetchRepoFiles(info: RepoInfo, paths: string[], onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<{ sections: Section[]; bytes: number; failed: string[] }> {
  const sections: Section[] = []
  const failed: string[] = []
  let bytes = 0, done = 0
  const wanted = info.files.filter((f) => paths.includes(f.path) && !f.blocked).slice(0, MAX_FILES)
  for (const f of wanted) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    try {
      const r = await fetch(`https://raw.githubusercontent.com/${info.owner}/${info.repo}/${info.commit}/${f.path.split('/').map(encodeURIComponent).join('/')}`, { signal, credentials: 'omit' })
      if (!r.ok) throw new Error(String(r.status))
      const text = await r.text()
      bytes += text.length
      if (f.kind === 'doc') for (const s of markdownSections(text)) sections.push({ heading: s.heading ? `${f.path} · ${s.heading}` : f.path, text: s.text })
      else if (f.kind === 'code') sections.push({ heading: f.path, text: codeKnowledge(f.path, text) })
      else sections.push({ heading: f.path, text: text.slice(0, 8000) })
    } catch (e) { if ((e as Error).name === 'AbortError') throw e; failed.push(f.path) }
    onProgress(++done, wanted.length)
  }
  return { sections, bytes, failed }
}
