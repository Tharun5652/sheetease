// Knowledge the Super Admin published in the AI Control Centre. Fetched read-only, cached on the
// device for offline use. During a staged rollout this device picks a version from its own random
// id, which never leaves the device.
import { api } from '@/services/api'
import { useAccount } from '@/services/account'
import { setCustomKnowledge, type KbEntry } from './knowledge'

const KEY = 'sheetease.ai.kb'
interface Release { version: number; rollout: number; entries: KbEntry[]; previous: { version: number; entries: KbEntry[] } | null }

function bucket(): number {
  let id = ''
  try { id = JSON.parse(localStorage.getItem('sheetease.telemetry') ?? '{}').installationId ?? '' } catch { /* no id yet */ }
  if (!id) { id = localStorage.getItem('sheetease.ai.bucket') ?? String(Math.random()); localStorage.setItem('sheetease.ai.bucket', id) }
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0) % 100
}

export function pickRelease(r: Release, b = bucket()): { version: number; entries: KbEntry[] } {
  if (r.rollout >= 100 || b < r.rollout || !r.previous) return { version: r.version, entries: r.entries }
  return r.previous
}

let loaded = false
/** Uses the cached copy straight away, then refreshes it from the server when online. */
export async function loadPublishedKnowledge(): Promise<number> {
  try { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (c?.entries) setCustomKnowledge(c.entries) } catch { /* ignore a broken cache */ }
  if (loaded || !useAccount.getState().hasBackend) return 0
  loaded = true
  try {
    const r = await api<Release>('/ai/knowledge')
    const pick = pickRelease(r)
    const entries = pick.entries.map((e) => ({ ...e, category: 'custom' as const, source: `published v${pick.version}` }))
    setCustomKnowledge(entries)
    localStorage.setItem(KEY, JSON.stringify({ version: pick.version, entries }))
    return pick.version
  } catch { loaded = false; return 0 }
}
