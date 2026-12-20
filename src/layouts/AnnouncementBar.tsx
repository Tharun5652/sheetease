import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useAccount } from '@/services/account'
import { cn } from '@/utils/id'

const KEY = 'sheetease.dismissed'
const NONE: never[] = []
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } }

export function AnnouncementBar() {
  const items = useAccount((s) => s.config?.announcements ?? NONE)
  const [dismissed, setDismissed] = useState(read)
  const visible = items.filter((a) => !dismissed.includes(a.id))
  if (!visible.length) return null
  const dismiss = (id: string) => { const next = [...dismissed, id].slice(-50); localStorage.setItem(KEY, JSON.stringify(next)); setDismissed(next) }
  return (
    <div className="mb-5 space-y-2" role="region" aria-label="Announcements">
      {visible.map((a) => {
        const Icon = a.tone === 'warning' ? TriangleAlert : a.tone === 'success' ? CheckCircle2 : Info
        return (
          <div key={a.id} className={cn('flex items-start gap-3 rounded-2xl border px-4 py-3 text-[14px]', a.tone === 'warning' ? 'border-warning/30 bg-warning/10' : a.tone === 'success' ? 'border-success/30 bg-success/10' : 'border-primary/20 bg-primary/6')}>
            <Icon className={cn('mt-0.5 size-4 shrink-0', a.tone === 'warning' ? 'text-warning' : a.tone === 'success' ? 'text-success' : 'text-primary')} />
            <div className="min-w-0 flex-1"><p className="font-semibold">{a.title}</p><p className="text-muted">{a.body}</p></div>
            <button className="btn-plain !h-7 !px-1.5 text-faint" aria-label="Dismiss" onClick={() => dismiss(a.id)}><X className="size-4" /></button>
          </div>
        )
      })}
    </div>
  )
}
