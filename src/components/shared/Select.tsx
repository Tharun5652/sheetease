// The Liquid Glass select is 16 rem wide by default. Inside a narrow column or on a 320 px
// phone that pushed it past its container, so every select in the app goes through this
// wrapper, which caps it at the width of its container (it can still be made narrower).
import { GlassSelect as Base, type GlassSelectProps } from '@/components/liquid-glass/glass-select'
import { cn } from '@/utils/id'

export function GlassSelect({ className, ...props }: GlassSelectProps) {
  return <Base {...props} className={cn('max-w-full min-w-0 [&_[data-glass-host]>span]:min-w-0 [&_[data-glass-host]>span]:truncate', className)} />
}
