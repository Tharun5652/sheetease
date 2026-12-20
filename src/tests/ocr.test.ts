import { describe, expect, it } from 'vitest'
import { linesToTable, otsu, preprocessPixels, wordsToTable, type OcrWord } from '@/services/ocr'

const w = (text: string, x0: number, x1: number, y = 0): OcrWord => ({ text, x0, x1, y0: y, y1: y + 20, confidence: 90 })

describe('OCR table layout', () => {
  it('finds columns from word positions, keeping multi-word cells together', () => {
    const t = wordsToTable([
      [w('Item', 0, 60), w('Qty', 300, 340), w('Price', 450, 520)],
      [w('Basmati', 0, 90), w('rice', 100, 140), w('5', 310, 325), w('480', 460, 510)],
      [w('Toor', 0, 55), w('dal', 65, 100), w('2', 310, 325), w('260', 460, 510)],
    ])
    expect(t).toEqual([['Item', 'Qty', 'Price'], ['Basmati rice', '5', '480'], ['Toor dal', '2', '260']])
  })
  it('keeps a single-column list as one cell per line', () => {
    expect(wordsToTable([[w('Hello', 0, 50), w('world', 60, 110)]])).toEqual([['Hello world']])
  })
  it('splits tab-separated lines produced by the OCR layout', () => {
    expect(linesToTable(['Item\tQty', 'Rice\t5'])).toEqual([['Item', 'Qty'], ['Rice', '5']])
  })
})

describe('photo clean-up', () => {
  it('chooses a threshold between two peaks', () => {
    const h = new Array(256).fill(0); h[40] = 500; h[210] = 500
    const t = otsu(h, 1000)
    expect(t).toBeGreaterThanOrEqual(40); expect(t).toBeLessThan(210)
  })
  it('turns a low-contrast grey image into black and white', () => {
    const px = new Uint8ClampedArray([100, 100, 100, 255, 140, 140, 140, 255, 100, 100, 100, 255, 140, 140, 140, 255])
    preprocessPixels(px, true)
    expect([px[0], px[4], px[8], px[12]]).toEqual([0, 255, 0, 255])
  })
})
