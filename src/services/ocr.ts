// OCR with Tesseract.js (Apache-2.0). The engine and language data (~5–15 MB) download once
// from the jsDelivr CDN when first used, after the user agrees; the photo itself never leaves the device.
import { confirm } from '@/components/shared/Confirm'
import { getSetting, setSetting } from '@/database/db'
import { track } from './telemetry'

export interface OcrLine { text: string; confidence: number }

let workerPromise: Promise<import('tesseract.js').Worker> | null = null
let workerLang = ''

export async function ensureOcrConsent() {
  if (await getSetting('ocr.consent', false)) return true
  const ok = await confirm({ title: 'Download the text reader?', message: 'Reading text from photos needs a one-time download of about 10 MB (the Tesseract engine and language files) from jsDelivr. Your photos are read on this device and are not uploaded.', confirmLabel: 'Download' })
  if (ok) await setSetting('ocr.consent', true)
  return ok
}

export async function recognise(image: Blob, lang: 'eng' | 'hin' | 'kan' | 'eng+hin' = 'eng', onProgress?: (p: number, status: string) => void, signal?: AbortSignal): Promise<{ text: string; lines: OcrLine[]; confidence: number }> {
  if (!(await ensureOcrConsent())) throw new Error('Text reading was not allowed.')
  track('ocr')
  const { createWorker } = await import('tesseract.js')
  if (!workerPromise || workerLang !== lang) {
    if (workerPromise) (await workerPromise).terminate()
    workerLang = lang
    workerPromise = createWorker(lang, 1, { logger: (m: { progress: number; status: string }) => onProgress?.(m.progress, m.status) })
  }
  const worker = await workerPromise
  const onAbort = () => { void worker.terminate(); workerPromise = null }
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const res = await worker.recognize(image, {}, { blocks: true, text: true })
    const lines: OcrLine[] = []
    for (const b of res.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) lines.push({ text: l.text.trim(), confidence: l.confidence })
    if (!lines.length) res.data.text.split('\n').filter((t) => t.trim()).forEach((t) => lines.push({ text: t.trim(), confidence: res.data.confidence }))
    return { text: res.data.text, lines: lines.filter((l) => l.text), confidence: res.data.confidence }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

/** Split OCR or PDF lines into a table: columns by tabs, pipes or runs of 2+ spaces. */
export function linesToTable(lines: string[]): string[][] {
  const rows = lines.map((l) => l.split(/\t|\s*\|\s*|\s{2,}/).map((c) => c.trim()).filter(Boolean)).filter((r) => r.length)
  // A line of "item qty price" written with single spaces: peel numbers off the end.
  return rows.map((r) => {
    if (r.length > 1) return r
    const m = /^(.*?)\s+(\d[\d,.]*)\s+(\d[\d,.]*)$/.exec(r[0]) ?? /^(.*?)\s+(\d[\d,.]*)$/.exec(r[0])
    return m ? m.slice(1).map((x) => x.trim()) : r
  })
}
