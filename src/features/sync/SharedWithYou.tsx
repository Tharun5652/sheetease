import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Users } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass'
import { notify } from '@/components/shared/notify'
import { db } from '@/database/db'
import { useAccount } from '@/services/account'
import { listCloud, openShared, syncAvailable, type CloudItem } from '@/services/sync'

/** Workbooks other people shared with this account that are not on this device yet. */
export function SharedWithYou() {
  const user = useAccount((s) => s.user)
  const nav = useNavigate()
  const [items, setItems] = useState<CloudItem[]>([])
  const localIds = useLiveQuery(() => db.workbooks.toCollection().primaryKeys(), [])
  useEffect(() => {
    if (!user || !syncAvailable().ok) return
    listCloud().then((l) => setItems([...l.shared, ...l.owned])).catch(() => setItems([]))
  }, [user])
  const missing = items.filter((i) => localIds && !localIds.includes(i.id))
  if (!missing.length) return null
  return (
    <section className="panel mb-4 p-4" aria-label="Shared with you">
      <p className="flex items-center gap-2 font-semibold"><Users className="size-4 text-primary" /> In your account, not on this device yet</p>
      <ul className="mt-2 divide-y divide-line text-[14px]">
        {missing.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate">{i.name} <span className="text-muted">· {i.role === 'owner' ? 'yours, synced' : `${i.owner ?? 'someone'} · ${i.role === 'editor' ? 'can edit' : 'can view'}`}</span></span>
            <GlassButton size="sm" onClick={async () => { try { nav(`/app/w/${await openShared(i)}`) } catch (e) { notify.error('Could not open', (e as Error).message) } }}>Open here</GlassButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
