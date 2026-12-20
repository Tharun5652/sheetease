import { describe, expect, it } from 'vitest'
import { hamming, signatureFromPixels, similarity } from '@/engines/imagematch'

/** A synthetic "photo": a coloured rectangle on a background, at any size. */
function picture(w: number, h: number, fg: [number, number, number], bg: [number, number, number], box: [number, number, number, number], noise = 0) {
  const d = new Uint8ClampedArray(w * h * 4)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * noise
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inside = x >= box[0] * w && x < box[2] * w && y >= box[1] * h && y < box[3] * h
    const c = inside ? fg : bg
    const i = (y * w + x) * 4
    d[i] = c[0] + rnd(); d[i + 1] = c[1] + rnd(); d[i + 2] = c[2] + rnd(); d[i + 3] = 255
  }
  return d
}

describe('visual photo matching', () => {
  const red: [number, number, number] = [200, 30, 40], cream: [number, number, number] = [250, 240, 220], blue: [number, number, number] = [30, 60, 200]
  const original = signatureFromPixels(picture(200, 150, red, cream, [0.2, 0.2, 0.6, 0.8]), 200, 150)
  it('matches the same scene at another size with noise', () => {
    const again = signatureFromPixels(picture(640, 480, red, cream, [0.2, 0.2, 0.6, 0.8], 20), 640, 480)
    expect(hamming(original.dhash, again.dhash)).toBeLessThanOrEqual(6)
    expect(similarity(original, again)).toBeGreaterThan(0.85)
  })
  it('scores a different layout and colour much lower', () => {
    const other = signatureFromPixels(picture(200, 150, blue, cream, [0.55, 0.05, 0.95, 0.45]), 200, 150)
    expect(similarity(original, other)).toBeLessThan(0.7)
    expect(similarity(original, other)).toBeLessThan(similarity(original, original))
  })
  it('gives identical photos a perfect score', () => {
    expect(similarity(original, original)).toBeCloseTo(1, 5)
  })
})
