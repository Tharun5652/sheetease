import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ThemePref = 'light' | 'dark' | 'system'
export type Lang = 'en' | 'hi' | 'kn'

interface UIState {
  theme: ThemePref
  /** Guardian performance mode; 'auto' follows the device recommendation. */
  perfMode: PerfPref
  lightweight: boolean
  reduceMotion: boolean
  privacyShield: boolean
  accessibility: boolean
  beginner: boolean
  fieldMemory: boolean
  imageQuality: number // 40..100
  language: Lang
  sidebarCollapsed: boolean
  /** Sidebar groups (NAV_GROUPS ids) the person has folded away. */
  navClosed: string[]
  currency: string
  lastWorkbookId: string | null
  lastBackupAt: number | null
  onboarded: boolean
  set: (p: Partial<Omit<UIState, 'set'>>) => void
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      theme: 'system',
      perfMode: 'auto',
      lightweight: false,
      reduceMotion: false,
      privacyShield: false,
      accessibility: false,
      beginner: true,
      fieldMemory: true,
      imageQuality: 75,
      language: 'en',
      sidebarCollapsed: false,
      navClosed: ['safety', 'community', 'account'],
      currency: '₹',
      lastWorkbookId: null,
      lastBackupAt: null,
      onboarded: false,
      set: (p) => set(p),
    }),
    { name: 'sheetease.ui' },
  ),
)

export type PerfMode = 'ultra' | 'balanced' | 'lite' | 'offline'
export type PerfPref = PerfMode | 'auto'

/** Recommend a mode from what the browser reports about the device and connection. */
export function recommendMode(): { mode: PerfMode; reasons: string[] } {
  if (typeof navigator === 'undefined') return { mode: 'balanced', reasons: [] }
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } }
  const reasons: string[] = []
  if (!navigator.onLine) return { mode: 'offline', reasons: ['No internet connection right now'] }
  const mem = n.deviceMemory, cores = navigator.hardwareConcurrency
  if (n.connection?.saveData) reasons.push('Data Saver is on')
  if (n.connection?.effectiveType && /(^|-)2g$/.test(n.connection.effectiveType)) reasons.push('Slow mobile connection')
  if (mem !== undefined && mem <= 2) reasons.push(`${mem} GB memory`)
  if (cores !== undefined && cores <= 2) reasons.push(`${cores} processor cores`)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) reasons.push('Reduce motion is on in the system')
  if (reasons.length) return { mode: 'lite', reasons }
  const gpu = 'gpu' in navigator
  if ((mem === undefined || mem >= 8) && (cores ?? 0) >= 8 && gpu) return { mode: 'ultra', reasons: [`${mem ?? '8+'} GB memory, ${cores} cores and WebGPU`] }
  return { mode: 'balanced', reasons: [mem !== undefined ? `${mem} GB memory, ${cores ?? '?'} cores` : 'Typical device'] }
}
export const effectiveMode = (pref: PerfPref): PerfMode => (pref === 'auto' ? recommendMode().mode : pref)

export const resolvedTheme = (t: ThemePref) => (t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t)

export function applyDocumentClasses(s: Pick<UIState, 'theme' | 'lightweight' | 'reduceMotion' | 'privacyShield' | 'accessibility' | 'language'> & { perfMode?: PerfPref }) {
  const root = document.documentElement
  const dark = resolvedTheme(s.theme) === 'dark'
  root.classList.toggle('dark', dark)
  root.dataset.theme = dark ? 'dark' : 'light'
  const mode = effectiveMode(s.perfMode ?? 'auto')
  root.dataset.perf = mode
  root.classList.toggle('lightweight', s.lightweight || mode === 'lite' || mode === 'offline')
  root.classList.toggle('reduce-motion', s.reduceMotion)
  root.classList.toggle('privacy-shield', s.privacyShield)
  root.classList.toggle('a11y-mode', s.accessibility)
  root.lang = s.language
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#230407' : '#FFF0DC')
}
