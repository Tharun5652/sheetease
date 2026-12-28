// Add the records of a CSV or Excel file to the open sheet, after checking which column is which.
import { useMemo, useState } from 'react'
import { BottomSheet } from '@/components/shared/ui'
import { notify } from '@/components/shared/notify'
import { csvToSheet } from '@/engines/csv'
import { matchColumns, planImport, type Mapping } from '@/engines/importmap'
import type { Sheet, Workbook } from '@/types'
import { pickFiles } from '@/services/files'
import { track } from '@/services/telemetry'
import { useEditor } from '@/store/editor'

export interface RowsFile { name: string; sheets: Sheet[]; names?: Workbook['names'] }

/** Ask for a file and read it. Null when nothing was chosen. */
export async function pickRowsFile(): Promise<RowsFile | null> {
  const [file] = await pickFiles('.csv,.xlsx,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  if (!file) return null
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.xls')) throw new Error('Old .xls files are not supported. Save the file as .xlsx in Excel first.')
  let r: RowsFile
  if (lower.endsWith('.csv') || file.type === 'text/csv') {
    if (file.size > 30 * 1024 * 1024) throw new Error('This CSV file is larger than 30 MB.')
    r = { name: file.name, sheets: [csvToSheet(await file.text(), file.name.replace(/\.csv$/i, '')).sheet] }
  } else {
    const { xlsxToSheets } = await import('@/engines/excel')
    const x = await xlsxToSheets(file)
    r = { name: file.name, sheets: x.sheets, names: x.names }
  }
  r.sheets = r.sheets.filter((s) => s.rows.length)
  if (!r.sheets.length) throw new Error('No records were found in this file.')
  return r
}

export function ImportRows({ file, target, close }: { file: RowsFile; target: Sheet; close: () => void }) {
  const [si, setSi] = useState(0)
  const source = file.sheets[si]
  const [maps, setMaps] = useState<Record<number, Mapping>>({})
  const mapping = useMemo(() => maps[si] ?? matchColumns(source.columns, target.columns), [maps, si, source, target.columns])
  const [skip, setSkip] = useState(true)
  const plan = useMemo(() => planImport(source, target, mapping, { skipDuplicates: skip, wb: { id: '', name: '', sheets: file.sheets, names: file.names, createdAt: 0, updatedAt: 0 } }), [source, target, mapping, skip, file])
  const options = target.columns.filter((c) => c.type !== 'formula' && c.type !== 'photo')
  const taken = Object.values(mapping).filter((v): v is string => !!v && v !== 'new')
  const twice = options.find((c) => taken.filter((x) => x === c.id).length > 1)
  const sample = (colId: string) => { const v = source.rows.map((r) => r.cells[colId]).find((x) => x !== null && x !== undefined && x !== ''); return v === undefined ? '' : String(v).slice(0, 40) }
  const add = () => {
    const n = plan.rows.length
    useEditor.getState().updateSheet((s) => ({ ...s, columns: [...s.columns, ...plan.columns], rows: [...s.rows, ...plan.rows] }), 'Add records from a file')
    track('import')
    notify.success(`Added ${n} record${n > 1 ? 's' : ''}`, [plan.duplicates && `${plan.duplicates} already in the sheet`, plan.doubtful && `${plan.doubtful} value${plan.doubtful > 1 ? 's' : ''} to check`].filter(Boolean).join(' · ') || undefined, { label: 'Undo', onAction: () => useEditor.getState().undo() })
    close()
  }
  return (
    <BottomSheet open onClose={close} title={`Add records to “${target.name}”`}>
      <div className="space-y-4 text-[14px]">
        <p className="text-muted">From {file.name}. Check which column each value goes to.</p>
        {file.sheets.length > 1 && <label className="block text-[13px] text-muted">Sheet in the file<select className="field mt-1" value={si} onChange={(e) => setSi(Number(e.target.value))}>{file.sheets.map((s, i) => <option key={s.id} value={i}>{s.name} ({s.rows.length})</option>)}</select></label>}
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {source.columns.map((c) => (
            <li key={c.id} className="grid grid-cols-2 items-center gap-3 p-3">
              <span className="min-w-0"><b className="block truncate">{c.name}</b><span className="block truncate text-[12px] text-faint">{sample(c.id) || 'empty'}</span></span>
              <select className="field" aria-label={`Where “${c.name}” goes`} value={mapping[c.id] ?? ''} onChange={(e) => setMaps({ ...maps, [si]: { ...mapping, [c.id]: e.target.value || null } })}>
                <option value="">Leave out</option>
                <option value="new">New column</option>
                {options.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </li>
          ))}
        </ul>
        <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-[#790B13]" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> Leave out records that are already in the sheet</label>
        <p className="rounded-xl bg-fg/5 p-3" role="status">
          <b>{plan.rows.length} record{plan.rows.length === 1 ? '' : 's'}</b> will be added{plan.duplicates ? `, ${plan.duplicates} already there` : ''}{plan.doubtful ? `. ${plan.doubtful} value${plan.doubtful > 1 ? 's don’t' : ' doesn’t'} fit the column and will be marked to check` : ''}.
          {twice && <span className="mt-1 block text-warning">“{twice.name}” is chosen twice. Only the last one is kept.</span>}
        </p>
        <button className="btn-plain w-full justify-center bg-primary !text-primary-ink disabled:opacity-40" disabled={!plan.rows.length} onClick={add}>Add {plan.rows.length} record{plan.rows.length === 1 ? '' : 's'}</button>
      </div>
    </BottomSheet>
  )
}
