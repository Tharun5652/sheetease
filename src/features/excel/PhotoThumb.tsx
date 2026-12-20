import { ImageOff } from 'lucide-react'
import { usePhotoUrl } from '@/hooks/usePhoto'
import { cn } from '@/utils/id'

export function PhotoThumb({ id, className, onClick, alt = 'Photo' }: { id: string; className?: string; onClick?: () => void; alt?: string }) {
  const { url, att } = usePhotoUrl(id)
  const body = url ? <img src={url} alt={att?.name ?? alt} className="h-full w-full object-cover" loading="lazy" decoding="async" draggable={false} /> : <ImageOff className="size-4 opacity-40" />
  return onClick ? (
    <button type="button" onClick={onClick} className={cn('press grid shrink-0 place-items-center overflow-hidden rounded-lg bg-fg/6', className)}>{body}</button>
  ) : (
    <span className={cn('grid shrink-0 place-items-center overflow-hidden rounded-lg bg-fg/6', className)}>{body}</span>
  )
}
