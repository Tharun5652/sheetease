// Review text read from a photo, PDF or pasted note before it becomes records.
import { AlertTriangle, Check, FilePlus2, Rows3 } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/shared/Select'
import { db } from '@/database/db'
import { createWorkbook, logActivity, newColumn, newRow, newSheet } from '@/database/repo'
import { parseEntry } from '@/engines/command'
import { linesToTable } from '@/services/ocr'
import { blankRow } from '@/store/editor'
import type { CellValue, RowSource } from '@/types'
import { notify } from '@/components/shared/notify'
import { cn } from '@/utils/id'

export function TextToRecords({ lines, confidences, source, title, onDone }: { lines: string[]; confidences?: number[]; source: RowSource; title: string; onDone?: () => void }) {
  const nav = useNavigate()
  const [mode, setMode] = useState<'table' | 'sheet'>('table')
  const [keep, setKeep] = useState<boolean[]>(() => lines.map(() => true))
  const [text, setText] = useState(lines)
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [], [])
  const [target, setTarget] = useState<string | null>(null)
  const table = useMemo(() => linesToTable(text.filter((_, i) => keep[i])), [text, keep])
  const width = Math.max(1, ...table.map((r) => r.length))
  const [headerRow, setHeaderRow] = useState(true)
  const [wid, sid] = (target ?? ':').split(':')
  const sheet = workbooks.find((w) => w.id === wid)?.sheets.find((s) => s.id === sid)
  const parsed = useMemo(() => (sheet ? text.map((l, i) => (keep[i] ? parseEntry(l, sheet.columns) : null)) : []), [sheet, text, keep])

  const createTable = async () => {
    const head = headerRow ? table[0] : Array.from({ length: width }, (_, i) => `Column ${i + 1}`)
    const body = headerRow ? table.slice(1) : table
    const cols = Array.from({ length: width }, (_, i) => newColumn(head[i] || `Column ${i + 1}`))
    const rows = body.map((r) => {
      const cells: Record<string, CellValue> = {}
      cols.forEach((c, i) => {
        const v = r[i] ?? ''
        const n = Number(v.replace(/[,₹]/g, ''))
        cells[c.id] = v === '' ? null : !Number.isNaN(n) && /\d/.test(v) && !/^0\d/.test(v) ? n : v.startsWith('=') ? "'" + v : v
      })
      return { ...newRow(cells, source), unverified: cols.map((c) => c.id) }
    })
    cols.forEach((c) => { if (rows.length && rows.every((r) => typeof r.cells[c.id] === 'number' || r.cells[c.id] === null)) c.type = 'number' })
    const wb = await createWorkbook(title, [newSheet('Sheet 1', cols, rows)], { emoji: source === 'ocr' ? '📷' : '📄' })
    await logActivity('Created from text', `${rows.length} rows · ${title}`, wb.id)
    notify.success(`Created “${title}” with ${rows.length} rows`, 'Values read automatically are marked until you check them.')
    onDone?.()
    nav(`/app/w/${wb.id}`)
  }
  const addToSheet = async () => {
    const wb = workbooks.find((w) => w.id === wid)
    if (!wb || !sheet) return
    const rows = parsed.filter((p): p is NonNullable<typeof p> => !!p && Object.keys(p.cells).length > 0).map((p) => { const r = blankRow(sheet.columns); r.cells = { ...r.cells, ...p.cells }; r.source = source; r.unverified = Object.keys(p.cells); return r })
    if (!rows.length) return notify.warning('No values recognised for this sheet')
    await db.workbooks.put({ ...wb, updatedAt: Date.now(), sheets: wb.sheets.map((s) => (s.id === sheet.id ? { ...s, rows: [...s.rows, ...rows] } : s)) })
    await logActivity('Added from text', `${rows.length} records · ${wb.name}`, wb.id)
    notify.success(`Added ${rows.length} records to ${wb.name}`, 'They are marked for checking.')
    onDone?.()
    nav(`/app/w/${wb.id}?sheet=${sheet.id}`)
  }

  return (
    <div className="space-y-4">
      <AdaptiveTabs<'table' | 'sheet'> aria-label="What to make" size="md" value={mode} onValueChange={setMode} options={[{ value: 'table', label: 'New table', icon: <FilePlus2 /> }, { value: 'sheet', label: 'Add to a sheet', icon: <Rows3 /> }]} />
      <div className="panel max-h-[40dvh] overflow-y-auto p-2">
        {text.map((l, i) => (
          <div key={i} className={cn('flex items-center gap-2 rounded-lg px-2 py-1', !keep[i] && 'opacity-40')}>
            <input type="checkbox" className="size-4 accent-[#790B13]" checked={keep[i]} onChange={() => setKeep(keep.map((k, j) => (j === i ? !k : k)))} aria-label={`Use line ${i + 1}`} />
            <input className="h-8 flex-1 rounded-md bg-transparent px-1 font-mono text-[13px] outline-none focus:bg-fg/5" value={l} onChange={(e) => setText(text.map((t, j) => (j === i ? e.target.value : t)))} />
            {confidences?.[i] !== undefined && confidences[i] < 70 && <span title={`Confidence ${Math.round(confidences[i])}%`}><AlertTriangle className="size-4 text-warning" /></span>}
          </div>
        ))}
      </div>
      {mode === 'table' ? (
        <>
          <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="size-4 accent-[#790B13]" checked={headerRow} onChange={(e) => setHeaderRow(e.target.checked)} /> First line holds the column names</label>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-[13px]">
              <tbody className="divide-y divide-line">
                {table.slice(0, 8).map((r, i) => <tr key={i} className={cn(i === 0 && headerRow && 'bg-primary/8 font-semibold text-primary')}>{Array.from({ length: width }, (_, j) => <td key={j} className="border-r border-line px-2 py-1.5 last:border-0">{r[j] ?? ''}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Check />} onClick={createTable} disabled={!table.length}>Create workbook ({Math.max(0, table.length - (headerRow ? 1 : 0))} rows)</GlassButton>
        </>
      ) : (
        <>
          <GlassSelect label="Add to" className="w-full" value={target} onValueChange={setTarget} placeholder="Choose a sheet" options={workbooks.flatMap((w) => w.sheets.map((s) => ({ value: `${w.id}:${s.id}`, label: `${w.name} › ${s.name}` })))} />
          {sheet && <p className="text-[13px] text-muted">{parsed.filter((p) => p && Object.keys(p.cells).length).length} of {keep.filter(Boolean).length} lines have values SheetEase can place. Each is read like a sentence in Zero Excel Mode.</p>}
          <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Check />} disabled={!sheet} onClick={addToSheet}>Add records</GlassButton>
        </>
      )}
    </div>
  )
}
