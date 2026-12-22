// Segmented tabs that never run off a phone screen. When the Liquid Glass tabs fit on one row
// they are used as they are; when they would not, the same options are laid out as a grid of
// touch-sized buttons (three to a row where they fit comfortably, otherwise two), with the
// same radio semantics, so labels wrap instead of overflowing.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { GlassTabs, type GlassTabsProps } from '@/components/liquid-glass/glass-tabs'
import { cn } from '@/utils/id'

const PAD = { sm: 12, md: 14, lg: 16 } as const
const FONT = { sm: 12, md: 13, lg: 14 } as const
const ICON = { sm: 14 + 6, md: 16 + 6, lg: 16 + 8 } as const

let canvas: HTMLCanvasElement | null = null
function textWidth(text: string, px: number, family: string) {
  canvas ??= document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text.length * px * 0.62
  ctx.font = `600 ${px}px ${family}`
  return ctx.measureText(text).width
}
const plain = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(plain).join('') : '')

/** Width the one-row Liquid Glass tabs need, from the same sizes the vendored component uses. */
export function tabsWidth<T extends string>(options: GlassTabsProps<T>['options'], size: 'sm' | 'md' | 'lg', family: string) {
  let w = 8 + 4 * (options.length - 1) // track padding and gaps
  for (const o of options) {
    const label = plain(o.label)
    w += 2 * PAD[size] + (label ? textWidth(label, FONT[size], family) : 0) + (o.icon ? (label ? ICON[size] : ICON[size] - 6) : 0)
  }
  return Math.ceil(w * 1.04) // a little room for font differences between browsers
}

export type AdaptiveTabsProps<T extends string> = GlassTabsProps<T> & {
  /** Most columns in the grid layout (default 3). */
  columns?: 2 | 3
  /** Stretch the one-row tabs to the full width. */
  fill?: boolean
}

export function AdaptiveTabs<T extends string>({ columns = 3, fill, className, ...props }: AdaptiveTabsProps<T>) {
  const box = useRef<HTMLDivElement>(null)
  const measured = useRef(0)
  const [layout, setLayout] = useState<{ grid: boolean; cols: number }>({ grid: false, cols: 2 })
  const size = props.size ?? 'md'
  const labels = props.options.map((o) => plain(o.label)).join('|')

  // New labels: forget the old measurement (runs before the check below).
  useLayoutEffect(() => { measured.current = 0 }, [labels, size])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const check = () => {
      const avail = el.clientWidth
      if (!avail) return
      // While the one-row tabs are showing, their real width is the truth; otherwise use the
      // last real width seen, or an estimate from the label text.
      const row = el.querySelector<HTMLElement>(':scope > [role=radiogroup]:not([data-testid=tab-grid])')
      if (row) measured.current = Math.ceil(row.getBoundingClientRect().width)
      const need = measured.current || tabsWidth(props.options, size, getComputedStyle(el).fontFamily)
      const n = props.options.length
      // Three per row only when each cell still gets ~88 px; four options read best as 2 × 2.
      const cols = n === 4 || n === 2 ? 2 : columns === 3 && avail / 3 >= 88 ? 3 : 2
      setLayout((l) => (l.grid === need > avail && l.cols === cols ? l : { grid: need > avail, cols }))
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labels, size, columns])

  return (
    <div
      ref={box}
      // inline-size containment: the one-row tabs can't widen the page around them, so the width
      // measured here is the room really available, not room the tabs themselves pushed open.
      className={cn(/(^|\s)w-/.test(className ?? '') ? 'min-w-0' : 'w-full min-w-0 [contain:inline-size]', className)}
    >
      {layout.grid ? (
        <TabGrid {...props} cols={layout.cols} />
      ) : (
        <GlassTabs {...props} className={cn(fill && 'w-full [&>*]:flex-1')} />
      )}
    </div>
  )
}

function TabGrid<T extends string>({ options, value, onValueChange, cols, ...rest }: GlassTabsProps<T> & { cols: number }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const move = (e: KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowDown: cols, ArrowLeft: -1, ArrowUp: -cols }[e.key as 'ArrowRight']
    if (!step) return
    e.preventDefault()
    const next = (i + step + options.length) % options.length
    refs.current[next]?.focus()
    onValueChange(options[next].value)
  }
  return (
    <div
      role="radiogroup"
      aria-label={rest['aria-label']}
      data-testid="tab-grid"
      className="grid gap-1.5 rounded-[22px] bg-black/[0.05] p-1.5 dark:bg-white/[0.08]"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {options.map((o, i) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={o['aria-label']}
            tabIndex={selected || (value === null && i === 0) ? 0 : -1}
            onClick={() => onValueChange(o.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              'press flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-center text-[12.5px] leading-[1.15] font-semibold transition-[background-color,color,box-shadow] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#A83B43] [&_svg]:size-4 [&_svg]:shrink-0',
              selected
                ? 'bg-white text-[#28090C] shadow-[0_1px_2px_rgba(40,9,12,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-600 hover:bg-white/50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white',
            )}
          >
            {o.icon}
            {o.label !== undefined && o.label !== null && o.label !== '' && <span className="max-w-full min-w-0 text-balance hyphens-auto">{o.label}</span>}
          </button>
        )
      })}
    </div>
  )
}
