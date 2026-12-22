// Glass quality. "full" draws Liquid Glass refraction with WebGL2; "simple" keeps the same
// controls with their CSS glass (translucent blur, edge highlight), which every browser
// renders reliably. The vendored glass engine creates one shared WebGL2 context on first use
// and falls back to the CSS look when it gets none, so "simple" is applied by declining that
// one context request before any glass control mounts. This module must load first.
const KEY = 'sheetease.glass'
export type GlassPref = 'auto' | 'full' | 'simple'
export type GlassReason = 'chosen' | 'no-webgl2' | 'reduced-transparency' | 'lite-mode' | 'ios' | 'context-lost' | 'ok'

export const glassPref = (): GlassPref => {
  try { const v = localStorage.getItem(KEY); return v === 'full' || v === 'simple' ? v : 'auto' } catch { return 'auto' }
}
export function setGlassPref(v: GlassPref) {
  try { if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); sessionStorage.removeItem(LOST) } catch { /* private mode */ }
}

const LOST = 'sheetease.glass.lost'
let probed: boolean | null = null
const orig = typeof HTMLCanvasElement !== 'undefined' ? HTMLCanvasElement.prototype.getContext : null

/** Does this browser give out a working WebGL2 context at all? (Checked once, then released.) */
export function hasWebGL2() {
  if (probed !== null || !orig) return !!probed
  try {
    const c = document.createElement('canvas')
    const gl = orig.call(c, 'webgl2') as WebGL2RenderingContext | null
    probed = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch { probed = false }
  return probed
}

const isIOS = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

/** What the app uses now, and why. */
export function glassDecision(): { mode: 'full' | 'simple'; reason: GlassReason } {
  const pref = glassPref()
  if (!hasWebGL2()) return { mode: 'simple', reason: 'no-webgl2' }
  if (pref === 'full') return { mode: 'full', reason: 'chosen' }
  if (pref === 'simple') return { mode: 'simple', reason: 'chosen' }
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-transparency: reduce)').matches) return { mode: 'simple', reason: 'reduced-transparency' }
  try {
    const ui = JSON.parse(localStorage.getItem('sheetease.ui') ?? '{}')?.state
    if (ui?.lightweight || ui?.perfMode === 'lite' || ui?.perfMode === 'offline') return { mode: 'simple', reason: 'lite-mode' }
    if (sessionStorage.getItem(LOST)) return { mode: 'simple', reason: 'context-lost' }
  } catch { /* storage unavailable */ }
  // iPhone and iPad Safari cap total canvas memory; a screen with many glass controls can run
  // past it and leave some controls undrawn. Until refraction is verified on real iPhones, they
  // start with simple glass; Settings → Glass quality → Full turns refraction on.
  if (isIOS()) return { mode: 'simple', reason: 'ios' }
  return { mode: 'full', reason: 'ok' }
}

let decided: ReturnType<typeof glassDecision> | null = null
export const currentGlass = () => (decided ??= glassDecision())

if (orig && typeof document !== 'undefined') {
  const mode = currentGlass().mode
  document.documentElement.dataset.glass = mode
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    if (type === 'webgl2' && mode === 'simple') return null
    const ctx = (orig as (this: HTMLCanvasElement, t: string, ...r: unknown[]) => RenderingContext | null).call(this, type, ...rest)
    // A lost WebGL context (GPU reset, too many tabs, memory pressure): the engine shows the CSS
    // look at once; the next visit in this tab starts with simple glass instead of retrying.
    if (type === 'webgl2' && ctx) this.addEventListener('webglcontextlost', () => { try { sessionStorage.setItem(LOST, '1') } catch { /* ignore */ } }, { once: true })
    return ctx
  } as typeof HTMLCanvasElement.prototype.getContext
}
