import { Moon, Sun } from 'lucide-react'
import { useRef } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { resolvedTheme, useUI } from '@/store/ui'

const BURGUNDY_WAVE = ['#230407', '#790B13', '#A83B43', '#D4B58C']

/** Switching theme turns the page behind a burgundy wave (the kit's Sweep), or cross-fades where that can't play. */
export function ThemeToggle({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const theme = useUI((s) => s.theme)
  const set = useUI((s) => s.set)
  const ref = useRef<HTMLSpanElement>(null)
  const dark = resolvedTheme(theme) === 'dark'
  const toggle = async () => {
    const change = () => set({ theme: dark ? 'light' : 'dark' })
    const { lightweight, reduceMotion } = useUI.getState()
    if (!lightweight && !reduceMotion && ref.current) {
      try {
        const { sweepPage, sweepFrom } = await import('@/components/liquid-glass/glass-sweep')
        if (sweepPage({ ...sweepFrom(ref.current, 'center'), colors: BURGUNDY_WAVE, work: Promise.resolve(), change })) return
      } catch {
        /* fall through to the cross-fade */
      }
    }
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (doc.startViewTransition && !reduceMotion) doc.startViewTransition(change)
    else change()
  }
  return (
    <span ref={ref} className="inline-flex">
      <GlassButton size={size} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} className={size === 'lg' ? 'w-12 !px-0' : size === 'md' ? 'w-10 !px-0' : 'w-8 !px-0'} onClick={toggle} icon={dark ? <Sun /> : <Moon />} />
    </span>
  )
}
