import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ThemePref = 'light' | 'dark' | 'system'
export type Lang = 'en' | 'hi' | 'kn'

interface UIState {
  theme: ThemePref
  lightweight: boolean
  reduceMotion: boolean
  privacyShield: boolean
  accessibility: boolean
  beginner: boolean
  fieldMemory: boolean
  imageQuality: number // 40..100
  language: Lang
  sidebarCollapsed: boolean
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
      lightweight: false,
      reduceMotion: false,
      privacyShield: false,
      accessibility: false,
      beginner: true,
      fieldMemory: true,
      imageQuality: 75,
      language: 'en',
      sidebarCollapsed: false,
      currency: '₹',
      lastWorkbookId: null,
      lastBackupAt: null,
      onboarded: false,
      set: (p) => set(p),
    }),
    { name: 'sheetease.ui' },
  ),
)

export const resolvedTheme = (t: ThemePref) => (t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t)

export function applyDocumentClasses(s: Pick<UIState, 'theme' | 'lightweight' | 'reduceMotion' | 'privacyShield' | 'accessibility' | 'language'>) {
  const root = document.documentElement
  const dark = resolvedTheme(s.theme) === 'dark'
  root.classList.toggle('dark', dark)
  root.dataset.theme = dark ? 'dark' : 'light'
  root.classList.toggle('lightweight', s.lightweight)
  root.classList.toggle('reduce-motion', s.reduceMotion)
  root.classList.toggle('privacy-shield', s.privacyShield)
  root.classList.toggle('a11y-mode', s.accessibility)
  root.lang = s.language
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#230407' : '#FFF0DC')
}
