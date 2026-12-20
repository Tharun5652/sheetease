import imageCompression from 'browser-image-compression'
import { effectiveMode, useUI } from '@/store/ui'

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif']

/** Validate and compress a photo before it is stored. Quality follows Settings → Image quality. */
export async function preparePhoto(file: Blob, name = 'photo.jpg'): Promise<{ blob: Blob; width: number; height: number; name: string }> {
  if (file.type && !ACCEPTED.includes(file.type)) throw new Error('Only photos (JPEG, PNG, WebP, HEIC) can be attached.')
  if (file.size > 40 * 1024 * 1024) throw new Error('This photo is larger than 40 MB.')
  const ui = useUI.getState()
  // Lite and Offline modes keep photos smaller to save storage and memory.
  const q = (['lite', 'offline'].includes(effectiveMode(ui.perfMode)) ? Math.min(ui.imageQuality, 60) : ui.imageQuality) / 100
  const maxSide = Math.round(1000 + q * 1400)
  let out: Blob = file
  try {
    out = await imageCompression(file as File, { maxSizeMB: 0.25 + q * 1.5, maxWidthOrHeight: maxSide, initialQuality: Math.max(0.5, q), useWebWorker: true, libURL: new URL(`${import.meta.env.BASE_URL}vendor/lib/browser-image-compression.js`, location.href).href, fileType: 'image/jpeg' })
  } catch {
    // Formats the browser can't decode (some HEIC) are stored as they are.
  }
  let width = 0, height = 0
  try {
    const bmp = await createImageBitmap(out)
    width = bmp.width
    height = bmp.height
    bmp.close()
  } catch { /* unknown size */ }
  return { blob: out, width, height, name: name.replace(/\.(heic|heif|png|webp)$/i, '.jpg') }
}

/** Rotate by 90° steps and optionally crop to a centred aspect ratio. */
export async function editPhoto(blob: Blob, opts: { rotate?: 0 | 90 | 180 | 270; aspect?: number | null }): Promise<Blob> {
  const bmp = await createImageBitmap(blob)
  const rot = opts.rotate ?? 0
  const swap = rot === 90 || rot === 270
  let sw = bmp.width, sh = bmp.height, sx = 0, sy = 0
  if (opts.aspect) {
    const target = swap ? 1 / opts.aspect : opts.aspect
    if (sw / sh > target) { const nw = sh * target; sx = (sw - nw) / 2; sw = nw } else { const nh = sw / target; sy = (sh - nh) / 2; sh = nh }
  }
  const c = document.createElement('canvas')
  c.width = swap ? sh : sw
  c.height = swap ? sw : sh
  const ctx = c.getContext('2d')!
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((rot * Math.PI) / 180)
  ctx.drawImage(bmp, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh)
  bmp.close()
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not edit photo'))), 'image/jpeg', 0.9))
}

export const objectUrl = (() => {
  const cache = new Map<Blob, string>()
  return (b: Blob) => {
    let u = cache.get(b)
    if (!u) { u = URL.createObjectURL(b); cache.set(b, u) }
    return u
  }
})()
