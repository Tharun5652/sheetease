// The assistant's memory stays on this device (localStorage), is never uploaded, and can be
// viewed, exported, cleared or switched off from the Assistant screen.
const KEY = 'sheetease.ai.memory'
const MAX = 50

export interface AiChange { at: number; workbookId: string; versionId?: string; title: string; action: string; params: Record<string, unknown>; created?: boolean }
export interface AiTurn { at: number; text: string; lang: string; action: string | null; outcome: 'applied' | 'answered' | 'cancelled' | 'asked' | 'failed' }
export interface AiMemory { enabled: boolean; changes: AiChange[]; turns: AiTurn[] }

const empty = (): AiMemory => ({ enabled: true, changes: [], turns: [] })
let mem: AiMemory | null = null
const listeners = new Set<() => void>()

function storage(): Storage | undefined { try { return globalThis.localStorage } catch { return undefined } }
export function readMemory(): AiMemory {
  if (mem) return mem
  try { const raw = storage()?.getItem(KEY); mem = raw ? { ...empty(), ...JSON.parse(raw) } : empty() } catch { mem = empty() }
  return mem!
}
function write(next: AiMemory) {
  mem = next
  try { storage()?.setItem(KEY, JSON.stringify(next)) } catch { /* private mode or full: memory just lasts for this visit */ }
  listeners.forEach((l) => l())
}
export const subscribeMemory = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Undo needs the last change even when history is switched off, so changes are always kept (only the last few). */
export function recordAiChange(c: AiChange) { const m = readMemory(); write({ ...m, changes: [c, ...m.changes].slice(0, m.enabled ? MAX : 1) }) }
export function lastAiChange(): AiChange | undefined { return readMemory().changes[0] }
export function forgetAiChange() { const m = readMemory(); write({ ...m, changes: m.changes.slice(1) }) }
export function recordTurn(t: AiTurn) { const m = readMemory(); if (m.enabled) write({ ...m, turns: [t, ...m.turns].slice(0, MAX) }) }
export function setMemoryEnabled(enabled: boolean) { const m = readMemory(); write(enabled ? { ...m, enabled } : { enabled, changes: m.changes.slice(0, 1), turns: [] }) }
export function clearMemory() { write({ ...empty(), enabled: readMemory().enabled }) }
export function exportMemory(): string { return JSON.stringify({ exportedAt: new Date().toISOString(), ...readMemory() }, null, 2) }
