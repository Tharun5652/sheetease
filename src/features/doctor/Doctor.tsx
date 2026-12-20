import { CheckCircle2, ShieldAlert, Stethoscope, Wrench } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { GlassActionButton, GlassBadge } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { db } from '@/database/db'
import { logActivity, restoreVersion, snapshot } from '@/database/repo'
import { applyFixes, diagnose, type Issue } from '@/engines/doctor'
import { useEditor } from '@/store/editor'
import { Empty, PageHeader, Pill } from '@/components/shared/ui'
import { notify } from '@/components/shared/notify'
import { cn } from '@/utils/id'
import { track } from '@/services/telemetry'

export default function Doctor() {
  const [params, setParams] = useSearchParams()
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).reverse().sortBy('updatedAt'), [], [])
  const wid = params.get('w') ?? workbooks[0]?.id ?? null
  const wb = workbooks.find((w) => w.id === wid)
  const [sheetId, setSheetId] = useState<string | null>(null)
  const sheet = wb?.sheets.find((s) => s.id === sheetId) ?? wb?.sheets[0]
  const issues = useMemo(() => (sheet ? diagnose(sheet) : []), [sheet])
  const fixable = issues.filter((i) => i.fix)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  useEffect(() => setChosen(new Set(fixable.filter((i) => i.severity !== 'error' || i.kind === 'type').map((i) => i.id))), [sheet?.id, issues.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const counts = { error: issues.filter((i) => i.severity === 'error').length, warning: issues.filter((i) => i.severity === 'warning').length, tip: issues.filter((i) => i.severity === 'tip').length }
  const col = (id?: string) => sheet?.columns.find((c) => c.id === id)

  const apply = async () => {
    if (!wb || !sheet) return
    const list = fixable.filter((i) => chosen.has(i.id))
    if (!list.length) throw new Error('Nothing selected')
    const v = await snapshot(wb, 'Before Excel Doctor repairs')
    const fixed = applyFixes(sheet, list)
    track('doctor')
    await db.workbooks.put({ ...wb, updatedAt: Date.now(), sheets: wb.sheets.map((s) => (s.id === sheet.id ? fixed : s)) })
    if (useEditor.getState().wb?.id === wb.id) useEditor.setState({ wb: null })
    await logActivity('Excel Doctor repaired', `${list.length} issue${list.length > 1 ? 's' : ''} · ${wb.name}`, wb.id)
    notify.success(`Repaired ${list.length} issue${list.length > 1 ? 's' : ''}`, 'A version was saved first.', { label: 'Undo', onAction: () => restoreVersion(v) })
  }

  return (
    <div>
      <PageHeader eyebrow="Excel Doctor" title="Find and fix problems before they reach your report" subtitle="Checks required fields, duplicates, numbers stored as text, out-of-range values, invalid dates, emails and phones, formula errors, and different spellings of the same thing (Smart Merge)." />
      {!workbooks.length ? <Empty icon={<Stethoscope />} title="No workbooks to check">Import an Excel file or create one first.</Empty> : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <GlassSelect label="Workbook" className="w-full sm:w-80" value={wid} onValueChange={(v) => { if (v) { params.set('w', v); setParams(params); setSheetId(null) } }} options={workbooks.map((w) => ({ value: w.id, label: w.name }))} />
            {wb && wb.sheets.length > 1 && <GlassSelect label="Sheet" className="w-full sm:w-56" value={sheet?.id ?? null} onValueChange={setSheetId} options={wb.sheets.map((s) => ({ value: s.id, label: s.name }))} />}
          </div>
          <div className="mb-6 grid grid-cols-3 gap-3">
            <div className="panel p-4"><p className="text-[13px] text-muted">Errors</p><p className="font-display text-[28px] font-bold text-danger tabular-nums">{counts.error}</p></div>
            <div className="panel p-4"><p className="text-[13px] text-muted">Warnings</p><p className="font-display text-[28px] font-bold text-warning tabular-nums">{counts.warning}</p></div>
            <div className="panel p-4"><p className="text-[13px] text-muted">Tidy-ups</p><p className="font-display text-[28px] font-bold text-accent tabular-nums">{counts.tip}</p></div>
          </div>
          {issues.length === 0 ? (
            <div className="panel flex items-center gap-4 p-6"><CheckCircle2 className="size-10 text-success" /><div><p className="font-display text-lg font-semibold">This sheet looks healthy.</p><p className="text-muted">No problems found in {sheet?.rows.length ?? 0} records.</p></div></div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <section>
                <h2 className="mb-3 font-semibold">Findings</h2>
                <ul className="panel max-h-[60dvh] divide-y divide-line overflow-y-auto">
                  {issues.map((i) => (
                    <li key={i.id} className="flex items-start gap-3 p-3.5 text-[14px]">
                      {i.fix ? <input type="checkbox" className="mt-0.5 size-4 accent-[#790B13]" checked={chosen.has(i.id)} onChange={() => setChosen((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n })} aria-label="Apply this fix" /> : <ShieldAlert className="mt-0.5 size-4 shrink-0 text-faint" />}
                      <div className="min-w-0 flex-1">
                        <p>{i.message}</p>
                        <p className="mt-0.5 text-[12px] text-faint">{i.fix ? ('deleteRow' in i.fix ? 'Fix: remove the row' : `Fix: change to “${String(i.fix.value)}”`) : 'Needs a person: open the workbook to correct it.'}</p>
                      </div>
                      <Pill tone={i.severity === 'error' ? 'bad' : i.severity === 'warning' ? 'warn' : 'brand'}>{i.severity === 'tip' ? 'tidy' : i.severity}</Pill>
                    </li>
                  ))}
                </ul>
                {wb && <Link to={`/app/w/${wb.id}?sheet=${sheet?.id}`} className="btn-plain mt-3 text-accent">Open the workbook to fix the rest</Link>}
              </section>
              <section>
                <h2 className="mb-3 flex items-center gap-2 font-semibold">Repair preview <GlassBadge className="bg-[#790B13] text-[#FFF0DC]">Safe</GlassBadge></h2>
                <RepairPreview issues={fixable.filter((i) => chosen.has(i.id))} colName={(id) => col(id)?.name ?? ''} rowNo={(id) => (sheet ? sheet.rows.findIndex((r) => r.id === id) + 1 : 0)} />
                <div className="mt-4 flex items-center gap-3">
                  <GlassActionButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC] data-[state=success]:bg-[#1f7a4d]" pendingLabel="Repairing" successLabel="Repaired" resetAfter={1800} icon={<Wrench />} onAction={apply} disabled={!chosen.size}>
                    Apply {chosen.size} fix{chosen.size === 1 ? '' : 'es'}
                  </GlassActionButton>
                  <p className="text-[12px] text-faint">A version is saved first, so this can be undone.</p>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function RepairPreview({ issues, colName, rowNo }: { issues: Issue[]; colName: (id?: string) => string; rowNo: (id?: string) => number }) {
  if (!issues.length) return <div className="panel p-5 text-[14px] text-muted">Tick findings to preview their fixes side by side.</div>
  return (
    <div className="panel max-h-[50dvh] overflow-auto">
      <table className="w-full text-[13.5px]">
        <thead className="sticky top-0 bg-surface text-left text-[12px] text-muted"><tr><th className="px-3 py-2">Where</th><th className="px-3 py-2">Original</th><th className="px-3 py-2">Corrected</th></tr></thead>
        <tbody className="divide-y divide-line">
          {issues.map((i) => (
            <tr key={i.id}>
              <td className="px-3 py-2 whitespace-nowrap text-muted">Row {rowNo(i.rowId)}{i.columnId ? ` · ${colName(i.columnId)}` : ''}</td>
              <td className="px-3 py-2"><span className="rounded bg-danger/10 px-1.5 py-0.5 text-danger line-through decoration-danger/50">{i.fix && 'deleteRow' in i.fix ? 'whole row' : JSON.stringify(i.before ?? '')}</span></td>
              <td className={cn('px-3 py-2')}><span className="rounded bg-success/12 px-1.5 py-0.5 text-success">{i.fix && 'deleteRow' in i.fix ? 'removed' : JSON.stringify(i.fix && 'value' in i.fix ? i.fix.value : '')}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
