// Voice entry. Two engines:
//  - On-device (Whisper through Transformers.js): audio never leaves the device. Optional model
//    download, chosen in Settings → On-device AI. Used automatically when the browser has no
//    built-in speech recognition (Firefox).
//  - The browser's speech recognition (Web Speech API): in Chrome and Edge audio is sent to the
//    browser maker's speech service; Safari may recognise on the device. Asked once before use.
// SheetEase never records in the background.
import { confirm } from '@/components/shared/Confirm'
import { getSetting, setSetting } from '@/database/db'
import { useUI } from '@/store/ui'
import { track } from '@/services/telemetry'

type SR = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

const Ctor = () => (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition

const canRecord = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
export const dictationSupported = () => typeof window !== 'undefined' && (!!Ctor() || canRecord())

export type VoiceEngine = 'browser' | 'local'
export const getVoiceEngine = async (): Promise<VoiceEngine> => (await getSetting<VoiceEngine>('voice.engine', Ctor() ? 'browser' : 'local'))
export const setVoiceEngine = (e: VoiceEngine) => setSetting('voice.engine', e)

/** Record until about 1.4 s of silence after speech (or 20 s), entirely on the device. */
export async function recordUtterance(onLevel?: (level: number) => void): Promise<Blob> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => { throw new Error('Microphone permission was declined.') })
  const rec = new MediaRecorder(stream)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  ctx.createMediaStreamSource(stream).connect(analyser)
  const buf = new Float32Array(analyser.fftSize)
  const started = Date.now()
  let heard = false, quietSince = 0
  rec.start(250)
  await new Promise<void>((resolve) => {
    const tick = () => {
      analyser.getFloatTimeDomainData(buf)
      const rms = Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length)
      onLevel?.(Math.min(1, rms * 8))
      const now = Date.now()
      if (rms > 0.02) { heard = true; quietSince = 0 } else if (heard && !quietSince) quietSince = now
      if ((heard && quietSince && now - quietSince > 1400) || now - started > 20000 || (!heard && now - started > 8000)) { resolve(); return }
      requestAnimationFrame(tick)
    }
    tick()
  })
  await new Promise<void>((resolve) => { rec.onstop = () => resolve(); rec.stop() })
  stream.getTracks().forEach((t) => t.stop())
  void ctx.close()
  if (!heard) throw new Error('No speech was heard. Try again.')
  return new Blob(chunks, { type: rec.mimeType })
}

const LANGS = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' } as const

export async function startDictation(lang?: string, onPartial?: (t: string) => void): Promise<string> {
  const ui = useUI.getState().language
  if ((await getVoiceEngine()) === 'local' || !Ctor()) {
    if (!canRecord()) throw new Error('This browser can’t record audio. Type instead.')
    const { toWhisperAudio, transcribe } = await import('@/services/localai')
    const code = (lang?.slice(0, 2) as 'en' | 'hi' | 'kn' | undefined) ?? ui
    onPartial?.('Listening…')
    const blob = await recordUtterance()
    onPartial?.('Recognising on this device…')
    const text = await transcribe(await toWhisperAudio(blob), code === 'hi' || code === 'kn' ? code : 'en')
    onPartial?.(text)
    return text
  }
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
