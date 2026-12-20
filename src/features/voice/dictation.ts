// Voice entry through the browser's built-in speech recognition (Web Speech API).
// Important: in Chrome and Edge, audio is sent to the browser maker's speech service; Safari may
// recognise on the device. SheetEase asks once before using it and never records in the background.
import { confirm } from '@/components/shared/Confirm'
import { getSetting, setSetting } from '@/database/db'
import { useUI } from '@/store/ui'
import { track } from '@/services/telemetry'

type SR = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

const Ctor = () => (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition

export const dictationSupported = () => typeof window !== 'undefined' && !!Ctor()

const LANGS = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' } as const

export async function startDictation(lang?: string, onPartial?: (t: string) => void): Promise<string> {
  track('voice')
  const C = Ctor()
  if (!C) throw new Error('Voice input isn’t supported in this browser. Type instead, or use Chrome, Edge or Safari.')
  if (!(await getSetting('voice.consent', false))) {
    const ok = await confirm({ title: 'Use your browser’s speech recognition?', message: 'In Chrome and Edge, what you say is sent to the browser maker’s speech service to be turned into text. Safari may do it on this device. SheetEase itself never uploads audio.', confirmLabel: 'Allow Voice' })
    if (!ok) throw new Error('Voice input was not allowed.')
    await setSetting('voice.consent', true)
  }
  return new Promise((resolve, reject) => {
    const r = new C()
    r.lang = lang ?? LANGS[useUI.getState().language]
    r.interimResults = !!onPartial
    r.maxAlternatives = 1
    r.continuous = false
    let text = ''
    r.onresult = (e) => {
      text = Array.from(e.results).map((x) => x[0].transcript).join(' ')
      onPartial?.(text)
    }
    r.onerror = (e) => reject(new Error(e.error === 'not-allowed' ? 'Microphone permission was declined.' : e.error === 'no-speech' ? 'No speech was heard. Try again.' : e.error === 'network' ? 'Speech recognition needs an internet connection in this browser.' : `Voice input stopped (${e.error}).`))
    r.onend = () => resolve(text.trim())
    r.start()
  })
}
