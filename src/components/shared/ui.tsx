import type { ReactNode } from 'react'
import { cn } from '@/utils/id'

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <header className="rise-in mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
        <h1 className="font-display text-[28px] leading-tight font-bold tracking-[-0.025em] md:text-[34px]">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-[15px] text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

export function Section({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mb-8', className)}>
      {title ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel flex flex-col items-center px-6 py-12 text-center">
      {icon ? <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary [&_svg]:size-7">{icon}</div> : null}
      <p className="font-display text-lg font-semibold">{title}</p>
      {children ? <div className="mt-1.5 max-w-md text-[14px] text-muted">{children}</div> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'brand'; className?: string }) {
  const tones = {
    neutral: 'bg-fg/6 text-muted',
    good: 'bg-success/12 text-success',
    warn: 'bg-warning/14 text-warning',
    bad: 'bg-danger/12 text-danger',
    brand: 'bg-primary/10 text-primary',
  }
  return <span className={cn('inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap', tones[tone], className)}>{children}</span>
}

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="panel flex flex-col gap-1 p-4">
      <div className="flex items-center justify-between text-[13px] text-muted">
        <span>{label}</span>
        {icon ? <span className="text-accent [&_svg]:size-4">{icon}</span> : null}
      </div>
      <div className="font-display text-[26px] font-bold tracking-tight tabular-nums">{value}</div>
      {hint ? <div className="text-[12px] text-faint">{hint}</div> : null}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />
}

export function Progress({ value, label }: { value: number; label?: string }) {
  return (
    <div role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-1.5 w-full overflow-hidden rounded-full bg-fg/8">
      <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }} />
    </div>
  )
}

/** A plain bottom sheet for phones (a dialog on larger screens is a GlassDialog). */
export function BottomSheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="sheet-up absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-hidden rounded-t-[28px] border-t border-line bg-surface shadow-lift md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-[560px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px] md:border">
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-fg/15 md:hidden" />
        <div className="flex items-center justify-between px-5 pt-3 pb-2">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <button className="btn-plain" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="scrollbar-thin max-h-[calc(88dvh-64px)] overflow-y-auto px-5 pb-[calc(20px+var(--safe-bottom))]">{children}</div>
      </div>
    </div>
  )
}
