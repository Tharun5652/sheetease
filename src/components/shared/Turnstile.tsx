// Cloudflare Turnstile (free, privacy-friendly bot check). Loaded only where a form needs it.
import { useEffect, useRef } from 'react'
import { resolvedTheme, useUI } from '@/store/ui'

type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id: string) => void }
declare global { interface Window { turnstile?: TS } }

let loader: Promise<TS> | null = null
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loader ??= new Promise<TS>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile unavailable')))
    s.onerror = () => { loader = null; reject(new Error('The security check could not load. Check your connection.')) }
    document.head.appendChild(s)
  })
  return loader
}

export function Turnstile({ siteKey, onToken, action, resetKey = 0 }: { siteKey: string; onToken: (t: string | null) => void; action?: string; resetKey?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const theme = resolvedTheme(useUI((s) => s.theme))
  useEffect(() => {
    let id: string | null = null
    let alive = true
    onToken(null)
    loadTurnstile().then((ts) => {
      if (!alive || !ref.current) return
      id = ts.render(ref.current, { sitekey: siteKey, action, theme, appearance: 'interaction-only', callback: (t: string) => onToken(t), 'expired-callback': () => onToken(null), 'error-callback': () => onToken(null) })
    }).catch(() => onToken(null))
    return () => { alive = false; if (id) window.turnstile?.remove(id) }
  }, [siteKey, action, theme, resetKey]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className="min-h-0" />
}
