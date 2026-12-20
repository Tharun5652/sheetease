import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useLiveQuery } from 'dexie-react-hooks'
import { Cloud, CloudOff, RefreshCw, Trash2, UserPlus } from 'lucide-react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { db } from '@/database/db'
import { featureState } from '@/services/account'
import { addMember, disableSync, enableSync, getRemote, removeMember, syncAvailable, syncNow, useSyncStatus, type Member } from '@/services/sync'
import { timeAgo } from '@/utils/id'

const useSyncDialog = create<{ id: string | null }>(() => ({ id: null }))
export function openSyncDialog(id: string) {
  const a = syncAvailable()
  if (!a.ok) { notify.info('Sync and sharing', a.reason ?? ''); return }
  useSyncDialog.setState({ id })
}

export function SyncDialogHost() {
  const id = useSyncDialog((s) => s.id)
  return id ? <SyncDialog key={id} id={id} /> : null
}

function SyncDialog({ id }: { id: string }) {
  const wb = useLiveQuery(() => db.workbooks.get(id), [id])
  const busy = useSyncStatus((s) => !!s.busy[id])
  const last = useSyncStatus((s) => s.last[id])
  const [members, setMembers] = useState<Member[] | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'editor' | 'viewer'>('editor')
  const [working, setWorking] = useState(false)
  const close = () => useSyncDialog.setState({ id: null })
  const sync = wb?.sync
  const sharing = featureState('collaboration')

  useEffect(() => {
    if (!sync) return
    getRemote(id).then((r) => setMembers(r.members)).catch(() => setMembers([]))
  }, [id, sync?.version, sync])

  if (!wb) return null
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setWorking(true)
    try { await fn(); if (ok) notify.success(ok) } catch (e) { notify.error('Not done', (e as Error).message) } finally { setWorking(false) }
  }
  const turnOff = async () => {
    const owner = sync?.role === 'owner'
    const del = owner
      ? await confirm({ title: 'Turn off sync?', message: 'Your copy stays on this device. The cloud copy is deleted, and anyone you shared it with keeps only the copy already on their device.', confirmLabel: 'Turn off and delete cloud copy' })
      : await confirm({ title: 'Leave this shared workbook?', message: 'You keep the copy on this device, but you will stop getting changes.', confirmLabel: 'Leave' })
    if (del) await run(() => disableSync(wb, true), owner ? 'Sync turned off' : 'You left the shared workbook')
  }

  return (
    <GlassDialog open onOpenChange={(o) => !o && close()}>
      <GlassDialogContent>
        <GlassDialogTitle>Sync and share “{wb.name}”</GlassDialogTitle>
        <GlassDialogDescription>
          Sync keeps this workbook up to date on your other devices and with people you invite. Records and columns are uploaded; photos and attachments always stay on this device.
        </GlassDialogDescription>
        <div className="space-y-4 px-1">
          {!sync ? (
            <div className="rounded-2xl border border-line p-4">
              <p className="flex items-center gap-2 font-semibold"><CloudOff className="size-4" /> Only on this device</p>
              <p className="mt-1 text-[13px] text-muted">Turn on sync to open it on your phone or share it. Free limits: 900 KB per workbook, 30 workbooks, 15 MB in total.</p>
              <GlassButton className="mt-3" material="tinted" disabled={working} onClick={() => run(() => enableSync(wb), 'Sync is on')}><Cloud className="size-4" /> Turn on sync</GlassButton>
            </div>
          ) : (
            <div className="rounded-2xl border border-line p-4">
              <p className="flex items-center gap-2 font-semibold"><Cloud className="size-4 text-primary" /> Syncing{sync.role !== 'owner' ? ` · ${sync.role === 'viewer' ? 'view only' : 'can edit'}` : ''}{sync.owner ? ` · shared by ${sync.owner}` : ''}</p>
              <p className="mt-1 text-[13px] text-muted" aria-live="polite">{busy ? 'Syncing…' : sync.lastError ? sync.lastError : last ?? `Last synced ${timeAgo(sync.syncedAt)}`}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <GlassButton disabled={busy} onClick={() => void syncNow(id).then((m) => notify.info(m))}><RefreshCw className={busy ? 'size-4 animate-spin' : 'size-4'} /> Sync now</GlassButton>
                <GlassButton disabled={working} onClick={turnOff}><CloudOff className="size-4" /> {sync.role === 'owner' ? 'Turn off sync' : 'Leave'}</GlassButton>
              </div>
            </div>
          )}

          {sync?.role === 'owner' && (
            <div className="rounded-2xl border border-line p-4">
              <p className="font-semibold">People with access</p>
              {!sharing.allowed ? <p className="mt-1 text-[13px] text-muted">{sharing.reason}</p> : (
                <>
                  <form className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await addMember(id, email.trim(), role); setEmail(''); setMembers((await getRemote(id)).members); notify.success('Invited', r.hasAccount ? 'They will see it under Shared with you.' : 'They will see it after they create a free account with this email.') }) }}>
                    <label className="flex-1 text-[13px] font-medium">Email<input className="field mt-1" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
                    <GlassSelect label="Access" className="sm:w-36" value={role} onValueChange={(v) => v && setRole(v as 'editor' | 'viewer')} options={[{ value: 'editor', label: 'Can edit' }, { value: 'viewer', label: 'Can view' }]} />
                    <GlassButton type="submit" disabled={working || !email.includes('@')}><UserPlus className="size-4" /> Invite</GlassButton>
                  </form>
                  <ul className="mt-3 divide-y divide-line text-[14px]">
                    {members === null && <li className="py-2 text-muted">Loading…</li>}
                    {members?.length === 0 && <li className="py-2 text-muted">Only you so far.</li>}
                    {members?.map((m) => (
                      <li key={m.email} className="flex items-center justify-between gap-2 py-2">
                        <span className="min-w-0 truncate">{m.email} <span className="text-muted">· {m.role === 'editor' ? 'can edit' : 'can view'}{m.joined ? '' : ' · invited'}</span></span>
                        <GlassButton size="sm" aria-label={`Remove ${m.email}`} onClick={() => run(async () => { await removeMember(id, m.email); setMembers((x) => x?.filter((y) => y.email !== m.email) ?? null) })}><Trash2 className="size-4" /></GlassButton>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
        <GlassDialogFooter>
          <GlassDialogClose onClick={close}>Done</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
