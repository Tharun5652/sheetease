// The numbered steps at the top of a guided flow (make a sheet, teach the AI).
import { Check } from 'lucide-react'
import { cn } from '@/utils/id'

export function Stages({ stage, labels }: { stage: number; labels: string[] }) {
  return (
    <ol className="mb-5 flex items-center gap-2" aria-label="Steps" data-testid="stages">
      {labels.map((l, i) => {
        const n = i + 1, done = n < stage, now = n === stage
        return (
          <li key={l} className={cn('flex min-w-0 items-center gap-2', i < labels.length - 1 && 'flex-1')} aria-current={now ? 'step' : undefined}>
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold', now ? 'bg-[#790B13] text-[#FFF0DC]' : done ? 'bg-success/15 text-success' : 'bg-fg/8 text-muted')}>{done ? <Check className="size-4" aria-label="Done" /> : n}</span>
            <span className={cn('text-[13px] leading-tight sm:text-[14px]', now ? 'font-semibold' : 'text-muted')}>{l}</span>
            {i < labels.length - 1 && <span aria-hidden className="h-px min-w-2 flex-1 bg-line" />}
          </li>
        )
      })}
    </ol>
  )
}
