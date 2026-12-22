// Switch, checkbox and slider that are always visible. The Liquid Glass versions draw
// everything (track, knob, tick) on a WebGL2 canvas, so with Simple glass (iPhone by default,
// no WebGL2, reduced transparency, a lost GPU context) they would be blank: the "invisible
// switches" bug. In that case these render plain CSS controls with the same props, roles and
// keyboard behaviour; with full glass they render the vendor controls unchanged.
import { useId, type ChangeEvent } from 'react'
import { Switch as GlassSwitch, type SwitchProps } from '@/components/liquid-glass/controls/Switch'
import { Checkbox as GlassCheckbox, type CheckboxProps } from '@/components/liquid-glass/controls/Checkbox'
import { RangeSlider as GlassRange, type RangeSliderProps } from '@/components/liquid-glass/controls/RangeSlider'
import { currentGlass } from '@/services/glassMode'
import { cn } from '@/utils/id'

const simple = () => currentGlass().mode === 'simple'

function Labelled({ id, label, description, children, reverse }: { id: string; label?: string; description?: string; children: React.ReactNode; reverse?: boolean }) {
  if (!label) return <span className="inline-flex">{children}</span>
  return (
    <div className={cn('inline-flex min-w-0 items-center gap-3', reverse && 'flex-row-reverse')}>
      {children}
      <label htmlFor={id} className="flex min-w-0 cursor-pointer flex-col select-none">
        <span className="text-[13px] font-medium text-fg">{label}</span>
        {description && <span className="text-[12px] text-muted">{description}</span>}
      </label>
    </div>
  )
}

export function Switch(props: SwitchProps) {
  const id = useId()
  if (!simple()) return <GlassSwitch {...props} />
  const { checked = false, onChange, label = 'Notifications', description, color = '#790B13', size = 'md', disabled, name, labelSide } = props
  const h = { sm: 22, md: 28, lg: 36 }[size], w = Math.round(h * 1.75)
  return (
    <Labelled id={id} label={label} description={description} reverse={labelSide === 'left'}>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} data-simple-control
        onClick={() => onChange?.(!checked)}
        className="relative shrink-0 cursor-pointer rounded-full border border-black/10 transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15"
        style={{ width: w, height: h, background: checked ? color : 'color-mix(in oklab, currentColor 18%, transparent)' }}>
        <span aria-hidden className="absolute top-1/2 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.3)] transition-transform duration-200 motion-reduce:transition-none"
          style={{ width: h - 4, height: h - 4, left: 2, transform: `translate(${checked ? w - h : 0}px, -50%)` }} />
        {name && checked && <input type="hidden" name={name} value="on" />}
      </button>
    </Labelled>
  )
}

export function Checkbox(props: CheckboxProps) {
  const id = useId()
  if (!simple()) return <GlassCheckbox {...props} />
  const { checked = false, onChange, label, description, color = '#790B13', size = 'md', disabled, name, shape } = props
  const s = { sm: 18, md: 22, lg: 28 }[size]
  return (
    <Labelled id={id} label={label} description={description}>
      <input id={id} type="checkbox" name={name} checked={checked} disabled={disabled} data-simple-control
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange?.(e.target.checked)}
        className={cn('shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40', shape === 'circle' ? 'rounded-full' : 'rounded')}
        style={{ width: s, height: s, accentColor: color }} />
    </Labelled>
  )
}

export function RangeSlider(props: RangeSliderProps) {
  const id = useId()
  if (!simple()) return <GlassRange {...props} />
  const { value = 50, onChange, min = 0, max = 100, step = 1, label, name, color = '#790B13', showValue = true } = props
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      {label && <label htmlFor={id} className="flex justify-between text-[13px] font-medium text-fg"><span>{label}</span>{showValue && <span className="text-muted tabular-nums">{value}</span>}</label>}
      <input id={id} type="range" name={name} min={min} max={max} step={step} value={value} data-simple-control
        onChange={(e) => onChange?.(Number(e.target.value))} className="h-7 w-full cursor-pointer" style={{ accentColor: color }} />
    </div>
  )
}
