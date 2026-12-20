// Visual photo matching, entirely on the device. Each photo gets a small signature:
//  - a 64-bit difference hash (dHash) of a 9×8 greyscale thumbnail: survives resizing,
//    recompression and small lighting changes, so the same item photographed again scores high;
//  - a 4×4×4 colour histogram: tells a red box from a blue one when the shapes are similar.
// Similarity is a weighted mix of the two (0 to 1). An optional on-device AI model can add an
// embedding for "looks like the same kind of thing" matching (see services/localai).

export interface ImageSignature { dhash: string; hist: number[]; thumb?: number[]; embedding?: number[] }

/** Average-downsample RGBA pixels to a w×h greyscale grid. */
function greyGrid(data: Uint8ClampedArray, width: number, height: number, gw: number, gh: number) {
  const out = new Float64Array(gw * gh)
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x0 = Math.floor((gx * width) / gw), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / gw))
    const y0 = Math.floor((gy * height) / gh), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / gh))
    let sum = 0, n = 0
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      n++
    }
    out[gy * gw + gx] = n ? sum / n : 0
  }
  return out
}

export function dHash(data: Uint8ClampedArray, width: number, height: number): string {
  const g = greyGrid(data, width, height, 9, 8)
  let bits = ''
  // A small tolerance keeps flat areas (a plain wall, a white page) stable under sensor noise.
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g[y * 9 + x] < g[y * 9 + x + 1] - 2 ? '1' : '0'
  let hex = ''
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
  return hex
}

/** 8×8 greyscale layout, normalised to zero mean and unit length, compared by correlation. */
export function layoutThumb(data: Uint8ClampedArray, width: number, height: number): number[] {
  const g = Array.from(greyGrid(data, width, height, 8, 8))
  const mean = g.reduce((a, b) => a + b, 0) / g.length
  const c = g.map((v) => v - mean)
  const len = Math.sqrt(c.reduce((a, b) => a + b * b, 0)) || 1
  return c.map((v) => Math.round((v / len) * 1000) / 1000)
}

export function colourHistogram(data: Uint8ClampedArray): number[] {
  const h = new Array(64).fill(0)
  let n = 0
  // Sample every 4th pixel: plenty for 64 bins and 4× faster on large photos.
  for (let i = 0; i < data.length; i += 16) {
    h[((data[i] >> 6) << 4) | ((data[i + 1] >> 6) << 2) | (data[i + 2] >> 6)]++
    n++
  }
  return h.map((v) => Math.round((v / Math.max(1, n)) * 10000) / 10000)
}

export function hamming(a: string, b: string) {
  let d = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16)
    while (x) { d += x & 1; x >>= 1 }
  }
  return d
}

const cosine = (a: number[], b: number[]) => {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

export function similarity(a: ImageSignature, b: ImageSignature) {
  const shape = 1 - hamming(a.dhash, b.dhash) / 64
  let colour = 0
  for (let i = 0; i < 64; i++) colour += Math.min(a.hist[i] ?? 0, b.hist[i] ?? 0)
  const layout = a.thumb && b.thumb ? Math.max(0, cosine(a.thumb, b.thumb)) : shape
  const basic = 0.4 * shape + 0.3 * layout + 0.3 * colour
  if (a.embedding && b.embedding) return 0.5 * basic + 0.5 * Math.max(0, cosine(a.embedding, b.embedding))
  return basic
}

export function signatureFromPixels(data: Uint8ClampedArray, width: number, height: number): ImageSignature {
  return { dhash: dHash(data, width, height), hist: colourHistogram(data), thumb: layoutThumb(data, width, height) }
}

/** Browser helper: decode a photo to a 128px thumbnail and compute its signature. */
export async function imageSignature(blob: Blob): Promise<ImageSignature> {
  const bmp = await createImageBitmap(blob)
  const s = Math.min(1, 128 / Math.max(bmp.width, bmp.height))
  const w = Math.max(9, Math.round(bmp.width * s)), h = Math.max(8, Math.round(bmp.height * s))
  const c = new OffscreenCanvas(w, h)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  return signatureFromPixels(ctx.getImageData(0, 0, w, h).data, w, h)
}
