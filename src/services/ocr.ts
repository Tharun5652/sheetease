// OCR with Tesseract.js (Apache-2.0). The engine and English, Hindi and Kannada data are served
// by SheetEase itself from /vendor/ocr (copied from npm at build time), so there is no CDN and
// photos never leave the device. Before reading, the photo is cleaned up (upscaled, greyscale,
// contrast and optional black-and-white), and table columns are found from word positions.
import { getSetting, setSetting } from '@/database/db'
import { confirm } from '@/components/shared/Confirm'
import { track } from './telemetry'
import { clientFeatureBlocked } from './account'

export interface OcrWord { text: string; x0: number; x1: number; y0: number; y1: number; confidence: number }
export interface OcrLine { text: string; confidence: number; words?: OcrWord[] }
export type OcrLang = 'eng' | 'hin' | 'kan' | 'eng+hin' | 'eng+kan'

let workerPromise: Promise<import('tesseract.js').Worker> | null = null
let workerLang = ''
const VENDOR = `${import.meta.env.BASE_URL}vendor/ocr`

export async function ensureOcrConsent() {
  if (await getSetting('ocr.consent', false)) return true
  const ok = await confirm({ title: 'Set up the text reader?', message: 'Reading text from photos loads the text reader (about 4–8 MB) from SheetEase once and keeps it on this device. Your photos are read on this device and are never uploaded.', confirmLabel: 'Set up' })
  if (ok) await setSetting('ocr.consent', true)
  return ok
}

/** Upscale small photos, convert to greyscale, stretch contrast and (optionally) binarise with Otsu's threshold. */
export async function cleanUpForOcr(image: Blob, binarise = true): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(image)
    const scale = Math.min(2.5, Math.max(1, 1800 / Math.max(bmp.width, bmp.height)))
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    const img = ctx.getImageData(0, 0, w, h)
    preprocessPixels(img.data, binarise)
    ctx.putImageData(img, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } catch {
    return image
  }
}

/** Greyscale + 1–99 percentile contrast stretch + optional Otsu threshold, in place on RGBA pixels. */
export function preprocessPixels(d: Uint8ClampedArray, binarise: boolean) {
  const n = d.length / 4
  const grey = new Uint8Array(n)
  const hist = new Uint32Array(256)
  for (let i = 0; i < n; i++) {
    const g = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2])
    grey[i] = g
    hist[g]++
  }
  let lo = 0, hi = 255, acc = 0
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.01) { lo = v; break } }
  acc = 0
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.01) { hi = v; break } }
  const span = Math.max(1, hi - lo)
  const stretched = new Uint32Array(256)
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(255, Math.round(((grey[i] - lo) * 255) / span)))
    grey[i] = v
    stretched[v]++
  }
  let threshold = -1
  if (binarise) threshold = otsu(stretched, n)
  for (let i = 0; i < n; i++) {
    const v = threshold >= 0 ? (grey[i] > threshold ? 255 : 0) : grey[i]
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v
    d[i * 4 + 3] = 255
  }
}

export function otsu(hist: ArrayLike<number>, total: number) {
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0, wB = 0, best = 0, threshold = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sumB += t * hist[t]
    const mB = sumB / wB, mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; threshold = t }
  }
  return threshold
}

/**
 * Find table columns from word positions: x-ranges that no word covers on enough lines are
 * gaps between columns. Returns each line as cells. Lines with one word stay one cell.
 */
export function wordsToTable(lines: OcrWord[][]): string[][] {
  const rows = lines.filter((l) => l.length)
  if (!rows.length) return []
  const minX = Math.min(...rows.flat().map((w) => w.x0)), maxX = Math.max(...rows.flat().map((w) => w.x1))
  const width = Math.max(1, maxX - minX)
  const cover = new Uint16Array(width + 1)
  const multi = rows.filter((l) => l.length > 1)
  for (const l of multi) for (const w of l) for (let x = w.x0 - minX; x <= w.x1 - minX; x++) cover[x]++
  // A gap must be empty on (almost) every multi-word line and wider than a normal word space.
  const heights = rows.flat().map((w) => w.y1 - w.y0).sort((a, b) => a - b)
  const charH = heights[Math.floor(heights.length / 2)] || 10
  const allow = Math.floor(multi.length * 0.1)
  const cuts: number[] = []
  let run = 0
  for (let x = 0; x <= width; x++) {
    if (cover[x] <= allow) run++
    else { if (run >= charH * 0.9 && x - run > 0) cuts.push(minX + x - Math.round(run / 2)); run = 0 }
  }
  return rows.map((l) => {
    const cells: string[][] = Array.from({ length: cuts.length + 1 }, () => [])
    for (const w of l) {
      const mid = (w.x0 + w.x1) / 2
      let i = 0
      while (i < cuts.length && mid > cuts[i]) i++
      cells[i].push(w.text)
    }
    return cells.map((c) => c.join(' ').trim())
  })
}

export async function recognise(image: Blob, lang: OcrLang = 'eng', onProgress?: (p: number, status: string) => void, signal?: AbortSignal, opts: { cleanUp?: boolean } = {}): Promise<{ text: string; lines: OcrLine[]; confidence: number }> {
  const blocked = clientFeatureBlocked('ocr')
  if (blocked) throw new Error(blocked)
  if (!(await ensureOcrConsent())) throw new Error('Text reading was not allowed.')
  track('ocr')
  const { createWorker, OEM } = await import('tesseract.js')
  if (!workerPromise || workerLang !== lang) {
    if (workerPromise) (await workerPromise).terminate()
    workerLang = lang
    workerPromise = createWorker(lang, OEM.LSTM_ONLY, {
      workerPath: `${VENDOR}/worker.min.js`,
      corePath: `${VENDOR}/core`,
      langPath: `${VENDOR}/lang`,
      workerBlobURL: false,
      logger: (m: { progress: number; status: string }) => onProgress?.(m.progress, m.status),
    })
  }
  const worker = await workerPromise
  const onAbort = () => { void worker.terminate(); workerPromise = null }
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    onProgress?.(0, 'cleaning up the photo')
    const input = opts.cleanUp === false ? image : await cleanUpForOcr(image)
    // Keep spaces between words so columns can be measured.
    await worker.setParameters({ preserve_interword_spaces: '1' })
    const res = await worker.recognize(input, {}, { blocks: true, text: true })
    const raw: { words: OcrWord[]; confidence: number; text: string }[] = []
    for (const b of res.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
      raw.push({ text: l.text.trim(), confidence: l.confidence, words: l.words.map((w) => ({ text: w.text, confidence: w.confidence, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1 })) })
    }
    const table = wordsToTable(raw.map((r) => r.words))
    const multiCol = table.some((r) => r.filter(Boolean).length > 1)
    const lines: OcrLine[] = raw.map((r, i) => ({ text: multiCol ? table[i].join('\t').replace(/\t+$/, '') : r.text, confidence: r.confidence, words: r.words })).filter((l) => l.text.trim())
    if (!lines.length) res.data.text.split('\n').filter((t) => t.trim()).forEach((t) => lines.push({ text: t.trim(), confidence: res.data.confidence }))
    return { text: res.data.text, lines, confidence: res.data.confidence }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

/** Split OCR or PDF lines into a table: columns by tabs, pipes or runs of 2+ spaces. */
export function linesToTable(lines: string[]): string[][] {
  const rows = lines.map((l) => (l.includes('\t') ? l.split('\t').map((c) => c.trim()) : l.split(/\s*\|\s*|\s{2,}/).map((c) => c.trim()).filter(Boolean))).filter((r) => r.some(Boolean))
  // A line of "item qty price" written with single spaces: peel numbers off the end.
  return rows.map((r) => {
    if (r.length > 1) return r
    const m = /^(.*?)\s+(\d[\d,.]*)\s+(\d[\d,.]*)$/.exec(r[0]) ?? /^(.*?)\s+(\d[\d,.]*)$/.exec(r[0])
    return m ? m.slice(1).map((x) => x.trim()) : r
  })
}
