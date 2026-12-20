// On-device AI models (Transformers.js, Apache-2.0). All optional, all free: each model downloads
// once from the Hugging Face Hub after the person agrees, then runs on this device (WebGPU when the
// browser has it, otherwise WebAssembly). Nothing typed, spoken or photographed is sent anywhere.
import { create } from 'zustand'
import { confirm } from '@/components/shared/Confirm'
import { getSetting, setSetting } from '@/database/db'
import { track } from '../telemetry'
import { clientFeatureBlocked } from '../account'

export type ModelKey = 'voice' | 'translate' | 'assistant' | 'vision'
export interface ModelInfo { key: ModelKey; title: string; purpose: string; task: string; model: string; dtype: string; sizeMB: number; webgpuPreferred?: boolean }

export const MODELS: Record<ModelKey, ModelInfo> = {
  voice: { key: 'voice', title: 'Voice typing (Whisper base)', purpose: 'Turns speech into text on this device, in English, Hindi and Kannada. Used by the microphone buttons when “On-device voice” is on.', task: 'automatic-speech-recognition', model: 'onnx-community/whisper-base', dtype: 'q8', sizeMB: 80 },
  translate: { key: 'translate', title: 'Translator (NLLB-200 distilled)', purpose: 'Translates sentences between English, Hindi and Kannada for the Excel Translator, beyond the built-in word list.', task: 'translation', model: 'Xenova/nllb-200-distilled-600M', dtype: 'q8', sizeMB: 620 },
  assistant: { key: 'assistant', title: 'Assistant (Qwen2.5 0.5B Instruct)', purpose: 'Answers free-form questions about a sheet in the AI Assistant when the built-in rules don’t understand.', task: 'text-generation', model: 'onnx-community/Qwen2.5-0.5B-Instruct', dtype: 'q4', sizeMB: 460, webgpuPreferred: true },
  vision: { key: 'vision', title: 'Photo understanding (CLIP ViT-B/32)', purpose: 'Adds “looks like the same kind of thing” to photo matching, on top of the built-in shape and colour check.', task: 'image-feature-extraction', model: 'Xenova/clip-vit-base-patch32', dtype: 'q8', sizeMB: 90 },
}

type Status = 'idle' | 'downloading' | 'ready' | 'error'
export const useModels = create<{ status: Record<ModelKey, Status>; progress: Record<ModelKey, number>; error: Partial<Record<ModelKey, string>> }>(() => ({
  status: { voice: 'idle', translate: 'idle', assistant: 'idle', vision: 'idle' },
  progress: { voice: 0, translate: 0, assistant: 0, vision: 0 },
  error: {},
}))

export const hasWebGPU = () => typeof navigator !== 'undefined' && 'gpu' in navigator

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; key?: ModelKey }>()
const fileProgress = new Map<ModelKey, Map<string, { loaded: number; total: number }>>()

function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string; progress?: { status: string; file?: string; loaded?: number; total?: number } }>) => {
    const w = waiting.get(e.data.id)
    if (!w) return
    if (e.data.progress) {
      const p = e.data.progress
      if (w.key && p.status === 'progress' && p.file) {
        const files = fileProgress.get(w.key) ?? new Map()
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 })
        fileProgress.set(w.key, files)
        const all = [...files.values()]
        const frac = all.reduce((a, f) => a + f.loaded, 0) / Math.max(1, all.reduce((a, f) => a + f.total, 0))
        useModels.setState((s) => ({ progress: { ...s.progress, [w.key!]: frac } }))
      }
      return
    }
    waiting.delete(e.data.id)
    if (e.data.error) w.reject(new Error(e.data.error))
    else w.resolve(e.data.result)
  }
  return worker
}

function call<T>(key: ModelKey, kind: 'load' | 'run', input?: unknown, options?: Record<string, unknown>): Promise<T> {
  const m = MODELS[key]
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject, key })
    getWorker().postMessage({ id, kind, task: m.task, model: m.model, dtype: m.dtype, device: m.webgpuPreferred && hasWebGPU() ? 'webgpu' : 'wasm', input, options })
  })
}

const consentKey = (k: ModelKey) => `localai.${k}`
export const isModelEnabled = (k: ModelKey) => getSetting<boolean>(consentKey(k), false)

/** Ask once, download (or load from cache), and mark the model ready. */
export async function ensureModel(key: ModelKey, ask = true): Promise<boolean> {
  const m = MODELS[key]
  const blocked = clientFeatureBlocked(key === 'voice' ? 'voice-local' : 'ai-local')
  if (blocked) throw new Error(blocked)
  if (!(await isModelEnabled(key))) {
    if (!ask) return false
    const ok = await confirm({ title: `Download ${m.title}?`, message: `About ${m.sizeMB >= 1000 ? (m.sizeMB / 1000).toFixed(1) + ' GB' : m.sizeMB + ' MB'}, once, from the Hugging Face Hub (free). Afterwards it runs on this device and works offline. ${m.purpose}`, confirmLabel: 'Download' })
    if (!ok) return false
    await setSetting(consentKey(key), true)
  }
  if (useModels.getState().status[key] === 'ready') return true
  useModels.setState((s) => ({ status: { ...s.status, [key]: 'downloading' }, error: { ...s.error, [key]: undefined } }))
  try {
    await call(key, 'load')
    useModels.setState((s) => ({ status: { ...s.status, [key]: 'ready' }, progress: { ...s.progress, [key]: 1 } }))
    return true
  } catch (e) {
    const raw = (e as Error).message
    const msg = /fetch|network|load failed/i.test(raw) ? 'Could not reach the Hugging Face Hub to download this model. Check your internet connection and try again.' : raw
    useModels.setState((s) => ({ status: { ...s.status, [key]: 'error' }, error: { ...s.error, [key]: msg } }))
    throw new Error(`${m.title}: ${msg}`)
  }
}

/** Forget a model: removes the consent and clears the downloaded files from the browser cache. */
export async function removeModels() {
  for (const k of Object.keys(MODELS) as ModelKey[]) await setSetting(consentKey(k), false)
  worker?.terminate(); worker = null
  try { await caches.delete('transformers-cache') } catch { /* no Cache API */ }
  useModels.setState({ status: { voice: 'idle', translate: 'idle', assistant: 'idle', vision: 'idle' }, progress: { voice: 0, translate: 0, assistant: 0, vision: 0 }, error: {} })
}

// ---- Tasks ------------------------------------------------------------------------------------

const NLLB: Record<'en' | 'hi' | 'kn', string> = { en: 'eng_Latn', hi: 'hin_Deva', kn: 'kan_Knda' }

export async function translateText(texts: string[], from: 'en' | 'hi' | 'kn', to: 'en' | 'hi' | 'kn'): Promise<string[]> {
  if (!(await ensureModel('translate'))) throw new Error('The translator model was not downloaded.')
  track('ai_local')
  const out: string[] = []
  for (const t of texts) {
    const r = await call<{ translation_text: string }[]>('translate', 'run', t, { src_lang: NLLB[from], tgt_lang: NLLB[to] })
    out.push(r[0]?.translation_text ?? t)
  }
  return out
}

/** 16 kHz mono PCM in, text out. Language: en, hi or kn (Whisper's own codes). */
export async function transcribe(audio: Float32Array, lang: 'en' | 'hi' | 'kn'): Promise<string> {
  if (!(await ensureModel('voice'))) throw new Error('The voice model was not downloaded.')
  track('voice_local')
  const name = { en: 'english', hi: 'hindi', kn: 'kannada' }[lang]
  const r = await call<{ text: string }>('voice', 'run', audio, { language: name, task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 })
  return (r.text ?? '').trim()
}

export async function imageEmbedding(blob: Blob): Promise<number[]> {
  if (!(await ensureModel('vision', false))) throw new Error('not enabled')
  const r = await call<number[][]>('vision', 'run', blob)
  return (Array.isArray(r[0]) ? r[0] : (r as unknown as number[])) as number[]
}

export async function askLocalModel(question: string, context: string): Promise<string> {
  if (!(await ensureModel('assistant'))) throw new Error('The assistant model was not downloaded.')
  track('ai_local')
  const messages = [
    { role: 'system', content: 'You help small businesses and schools with spreadsheets. Answer briefly and only from the sheet data given. If the data does not contain the answer, say so. When useful, give an Excel formula.' },
    { role: 'user', content: `${context}\n\nQuestion: ${question}` },
  ]
  const r = await call<{ generated_text: { role: string; content: string }[] }[]>('assistant', 'run', messages, { max_new_tokens: 256, do_sample: false })
  const last = r[0]?.generated_text?.at(-1)
  return (last?.content ?? '').trim()
}

/** Decode any recorded audio blob to 16 kHz mono for Whisper. */
export async function toWhisperAudio(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer()
  const ctx = new OfflineAudioContext(1, 16000, 16000)
  const decoded = await ctx.decodeAudioData(buf)
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000)
  const src = off.createBufferSource()
  src.buffer = decoded
  src.connect(off.destination)
  src.start()
  const out = await off.startRendering()
  return out.getChannelData(0)
}
