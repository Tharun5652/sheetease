import { History as HistoryIcon, RotateCcw, Camera } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { db } from '@/database/db'
import { restoreVersion, snapshot } from '@/database/repo'
import { useEditor } from '@/store/editor'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { Empty, PageHeader, Pill } from '@/components/shared/ui'
import type { Version } from '@/types'

/** Excel Time Machine: every workbook keeps its last 60 versions on this device. */
export default function History() {
  const [params, setParams] = useSearchParams()
  const workbooks = useLiveQuery(() => db.workbooks.toArray(), [], [])
  const wid = params.get('w')
  const versions = useLiveQuery(() => (wid ? db.versions.where('workbookId').equals(wid).reverse().sortBy('createdAt') : db.versions.orderBy('createdAt').reverse().limit(60).toArray()), [wid], [])
  const restore = async (v: Version) => {
    const wb = workbooks.find((w) => w.id === v.workbookId)
    if (!(await confirm({ title: 'Restore this version?', message: `“${wb?.name ?? 'Workbook'}” goes back to ${new Date(v.createdAt).toLocaleString()} (${v.rowCount} records). The current state is saved as a version first.`, confirmLabel: 'Restore' }))) return
    useEditor.setState({ wb: null })
    await restoreVersion(v)
    notify.success('Version restored')
  }
  const saveNow = async () => {
    const wb = workbooks.find((w) => w.id === wid)
    if (!wb) return
    await useEditor.getState().flush()
    await snapshot((await db.workbooks.get(wb.id))!, 'Saved by hand')
    notify.success('Version saved')
  }
  return (
    <div className="max-w-4xl">
      <PageHeader eyebrow="Excel Time Machine" title="Go back to any earlier version" subtitle="Versions are saved when you create, import, repair or restore, and every ten minutes while you edit. They stay on this device and are included in backups." actions={wid ? <GlassButton size="lg" icon={<Camera />} iconPosition="start" onClick={saveNow}>Save a version now</GlassButton> : undefined} />
      <GlassSelect label="Workbook" className="mb-6 w-full sm:w-80" value={wid ?? '__all'} onValueChange={(v) => { if (!v || v === '__all') params.delete('w'); else params.set('w', v); setParams(params) }} options={[{ value: '__all', label: 'All workbooks' }, ...workbooks.map((w) => ({ value: w.id, label: w.name }))]} />
      {versions.length === 0 ? <Empty icon={<HistoryIcon />} title="No versions yet" /> : (
        <ol className="relative space-y-3 border-l-2 border-line pl-6">
          {versions.map((v) => {
            const wb = workbooks.find((w) => w.id === v.workbookId)
            return (
              <li key={v.id} className="relative">
                <span className="absolute top-5 -left-[31px] size-3 rounded-full border-2 border-surface bg-accent" />
                <div className="panel flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{v.label}</p>
                    <p className="text-[13px] text-muted">{new Date(v.createdAt).toLocaleString()} · {wb?.name ?? 'Deleted workbook'}</p>
                  </div>
                  <Pill>{v.rowCount} records</Pill>
                  <button className="btn-plain border border-line" onClick={() => restore(v)}><RotateCcw className="size-4" /> Restore</button>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
