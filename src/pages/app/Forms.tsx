import { ClipboardList, FormInput, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '@/database/db'
import { Empty, PageHeader, Pill } from '@/components/shared/ui'
import { timeAgo } from '@/utils/id'

export default function Forms() {
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).reverse().sortBy('updatedAt'), [])
  const drafts = useLiveQuery(() => db.drafts.toArray(), [], [])
  return (
    <div>
      <PageHeader eyebrow="Forms" title="Fill a form, get a spreadsheet" subtitle="Every sheet is also a mobile-friendly form. Its fields, rules, choices and calculations come from the sheet’s columns, so changing a column changes the form." />
      {drafts.length > 0 && (
        <div className="panel mb-6 p-4">
          <p className="mb-2 font-semibold">Unfinished drafts</p>
          <ul className="divide-y divide-line">
            {drafts.map((d) => {
              const [wid, sid] = d.id.split(':')
              const wb = workbooks?.find((w) => w.id === wid)
              const s = wb?.sheets.find((x) => x.id === sid)
              return (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
                  <Link to={`/app/w/${wid}/form?sheet=${sid}`} className="min-w-0 truncate font-medium text-accent">{wb?.name ?? 'Workbook'} › {s?.name ?? 'Sheet'}</Link>
                  <span className="flex items-center gap-2 text-muted">{timeAgo(d.updatedAt)}<button className="btn-plain !h-8 !px-2" aria-label="Discard draft" onClick={() => db.drafts.delete(d.id)}><Trash2 className="size-4" /></button></span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {!workbooks?.length ? (
        <Empty icon={<FormInput />} title="No forms yet">Create a workbook or use a template and its form appears here.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {workbooks.flatMap((w) => w.sheets.map((s) => (
            <Link key={s.id} to={`/app/w/${w.id}/form?sheet=${s.id}`} className="panel press block p-5 transition hover:shadow-lift">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary"><ClipboardList className="size-5" /></span>
                <Pill>{s.rows.length} records</Pill>
              </div>
              <p className="mt-4 font-semibold">{s.name}</p>
              <p className="text-[13px] text-muted">{w.name} · {s.columns.filter((c) => c.type !== 'formula').length} fields{s.columns.some((c) => c.type === 'photo') ? ' · photos' : ''}</p>
            </Link>
          )))}
        </div>
      )}
    </div>
  )
}
