// Opt-in usage statistics. Nothing is counted or sent unless the person agrees.
// Only event counts from a fixed list are sent (e.g. "export_xlsx: 2"), with a random installation
// id, a coarse platform name, the app version and the number of projects. Never file names,
// records, photos, AI conversations or anything typed.
import { db } from '@/database/db'

export type TelemetryEvent =
  | 'install' | 'workbook_created' | 'record_added' | 'import' | 'export_xlsx' | 'export_pdf' | 'export_csv' | 'print'
  | 'backup' | 'restore' | 'ocr' | 'voice' | 'voice_local' | 'ai_local' | 'assistant' | 'doctor' | 'recipe_run' | 'template_used'
  | 'community_template_installed' | 'template_published' | 'remote_session' | 'translate' | 'photo_match' | 'sync' | 'feedback'

const KEY = 'sheetease.telemetry'
export const APP_VERSION = '3.0.0-beta.1'
type State = { consent: 'granted' | 'denied' | null; installationId: string; counts: Partial<Record<TelemetryEvent, number>>; askedAt?: number }

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    if (s?.installationId) return { ...s, counts: s.counts ?? {} }
  } catch { /* ignore */ }
  const id = 'i' + crypto.getRandomValues(new Uint32Array(4)).join('').slice(0, 30)
  const s: State = { consent: null, installationId: id, counts: {} }
  localStorage.setItem(KEY, JSON.stringify(s))
  return s
}
const save = (s: State) => localStorage.setItem(KEY, JSON.stringify(s))

export const telemetryState = () => load()

export function track(event: TelemetryEvent, n = 1) {
  try {
    const s = load()
    if (s.consent !== 'granted') return
    s.counts[event] = (s.counts[event] ?? 0) + n
    save(s)
  } catch { /* storage unavailable */ }
}

export function platformName() {
  const ua = navigator.userAgent
  const os = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Windows/i.test(ua) ? 'windows' : /Mac OS X/i.test(ua) ? 'mac' : /CrOS/i.test(ua) ? 'chromeos' : /Linux/i.test(ua) ? 'linux' : 'other'
  const br = /Edg\//.test(ua) ? 'edge' : /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox\//.test(ua) ? 'firefox' : /Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other'
  return `${os}-${br}`
}
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

let flushing = false
export async function flush(keepalive = false) {
  const s = load()
  if (s.consent !== 'granted' || flushing) return
  flushing = true
  const counts = { ...s.counts }
  try {
    const projectCount = await db.workbooks.filter((w) => !w.deletedAt).count().catch(() => 0)
    const res = await fetch('/api/telemetry', {
      method: 'POST', credentials: 'include', keepalive,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ installationId: s.installationId, platform: platformName(), standalone: isStandalone(), appVersion: APP_VERSION, projectCount, events: counts }),
    })
    if (res.ok) {
      const now = load()
      for (const [k, v] of Object.entries(counts)) {
        const left = (now.counts[k as TelemetryEvent] ?? 0) - (v ?? 0)
        if (left > 0) now.counts[k as TelemetryEvent] = left
        else delete now.counts[k as TelemetryEvent]
      }
      save(now)
    }
  } catch { /* offline: try again later */ } finally { flushing = false }
}

export async function setConsent(granted: boolean) {
  const s = load()
  s.consent = granted ? 'granted' : 'denied'
  s.askedAt = Date.now()
  if (!granted) {
    s.counts = {}
    save(s)
    // Ask the server to forget this installation's statistics.
    await fetch(`/api/telemetry/${s.installationId}`, { method: 'DELETE', credentials: 'include' }).catch(() => {})
    return
  }
  save(s)
  await flush()
}

let started = false
export function startTelemetry() {
  if (started) return
  started = true
  window.addEventListener('appinstalled', () => track('install'))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(true) })
  setInterval(() => void flush(), 10 * 60 * 1000)
  void flush()
}
