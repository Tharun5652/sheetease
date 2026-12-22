// The Liquid Glass input is a fixed 18 rem wide by default, which a one-column form on a
// 320 px phone could not shrink below. Here the default is "full width, at most 18 rem":
// the same look on wider screens, and it shrinks with its container on narrow ones.
import { GlassInput as Base, type GlassInputProps } from '@/components/liquid-glass/glass-input'
import { cn } from '@/utils/id'

export function GlassInput({ className = '', ...props }: GlassInputProps) {
  const sized = /(^|\s)!?(w-|max-w-)/.test(className)
  return <Base {...props} className={cn(sized ? 'min-w-0' : 'w-full max-w-72 min-w-0', className)} />
}
