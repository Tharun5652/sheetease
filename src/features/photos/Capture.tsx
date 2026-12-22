import { Barcode, Camera, FileScan, ImagePlus, Minus, Plus, Trash2, Check, ScanSearch } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/shared/Select'
import { CameraSheet } from './CameraSheet'
import { PhotoMatch } from './PhotoMatch'
import { TextToRecords } from './TextToRecords'
import { db } from '@/database/db'
import { addAttachment, attachmentValue, logActivity } from '@/database/repo'
import { preparePhoto, objectUrl } from '@/services/photos'
import { pickFiles } from '@/services/files'
import { recognise, type OcrLang } from '@/services/ocr'
import { pdfLines } from '@/services/pdfText'
import { blankRow } from '@/store/editor'
import { PageHeader, Progress, Empty } from '@/components/shared/ui'
import { notify, errorMessage } from '@/components/shared/notify'
import { uid } from '@/utils/id'
import type { Row } from '@/types'

type Mode = 'photos' | 'barcode' | 'document' | 'match'

export default function Capture() {
  const [mode, setMode] = useState<Mode>('photos')
  return (
    <div>
      <PageHeader eyebrow="Scan & Capture" title="Capture now, organise later" subtitle="Take several photos in a row, count stock by scanning barcodes, or read a printed list into rows. Everything is processed on this device." />
      <div className="mb-6">
        <AdaptiveTabs<Mode> aria-label="Capture mode" size="lg" value={mode} onValueChange={setMode} options={[{ value: 'photos', label: 'Photos', icon: <Camera /> }, { value: 'barcode', label: 'Barcodes', icon: <Barcode /> }, { value: 'document', label: 'Document', icon: <FileScan /> }, { value: 'match', label: 'Find match', icon: <ScanSearch /> }]} />
      </div>
      {mode === 'photos' ? <PhotoQueue /> : mode === 'barcode' ? <BarcodeCount /> : mode === 'match' ? <PhotoMatch /> : <DocumentReader />}
    </div>
  )
}

/** Smart Capture Queue: shoot quickly, then turn the photos into records in one go. */
function PhotoQueue() {
  const nav = useNavigate()
  const [camera, setCamera] = useState(false)
  const queue = useLiveQuery(() => db.inbox.where('kind').equals('image').filter((i) => i.status === 'new' && i.note === 'queue').sortBy('createdAt'), [], [])
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt && w.sheets.some((s) => s.columns.some((c) => c.type === 'photo'))).toArray(), [], [])
  const [target, setTarget] = useState<string | null>(null)
  const add = async (blobs: Blob[]) => {
    for (const b of blobs) {
      try {
        const p = await preparePhoto(b, (b as File).name ?? `Capture ${new Date().toLocaleTimeString()}.jpg`)
        await db.inbox.put({ id: uid('i'), createdAt: Date.now(), kind: 'image', name: p.name, blob: p.blob, status: 'new', note: 'queue' })
      } catch (e) {
        notify.error('Photo skipped', errorMessage(e))
      }
    }
  }
  const process = async () => {
    const [wid, sid] = (target ?? ':').split(':')
    const wb = await db.workbooks.get(wid)
    const sheet = wb?.sheets.find((s) => s.id === sid)
    const col = sheet?.columns.find((c) => c.type === 'photo')
    if (!wb || !sheet || !col) return
    const rows: Row[] = []
    for (const item of queue) {
      const r = blankRow(sheet.columns)
      const att = await addAttachment({ workbookId: wb.id, rowId: r.id, name: item.name, type: item.blob!.type || 'image/jpeg', size: item.blob!.size, blob: item.blob!, kind: 'photo' })
      r.cells[col.id] = attachmentValue([att.id])
      rows.push(r)
      await db.inbox.update(item.id, { status: 'done' })
    }
    await db.workbooks.put({ ...wb, updatedAt: Date.now(), sheets: wb.sheets.map((s) => (s.id === sheet.id ? { ...s, rows: [...s.rows, ...rows] } : s)) })
    await logActivity('Processed capture queue', `${rows.length} photos → ${wb.name}`, wb.id)
    notify.success(`${rows.length} records created with photos`, 'Fill in the details in Cards view or the form.')
    nav(`/app/w/${wb.id}?sheet=${sheet.id}`)
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div className="mb-4 flex flex-wrap gap-2">
          <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Camera />} iconPosition="start" onClick={() => setCamera(true)}>Start capturing</GlassButton>
          <GlassButton size="lg" icon={<ImagePlus />} iconPosition="start" onClick={async () => add(await pickFiles('image/*', true))}>From gallery</GlassButton>
        </div>
        {queue.length === 0 ? (
          <Empty icon={<Camera />} title="The queue is empty">Photos you take here wait in the queue, even if you close the app, until you turn them into records.</Empty>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
            {queue.map((q) => (
              <figure key={q.id} className="group pop-in relative aspect-square overflow-hidden rounded-2xl bg-fg/5">
                {q.blob && <img src={objectUrl(q.blob)} alt={q.name} className="h-full w-full object-cover" />}
                <button className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-black/50 text-white opacity-90" aria-label="Remove photo" onClick={() => db.inbox.delete(q.id)}><Trash2 className="size-4" /></button>
              </figure>
            ))}
          </div>
        )}
      </div>
      <aside className="panel h-fit space-y-4 p-5">
        <p className="font-semibold">{queue.length} photo{queue.length === 1 ? '' : 's'} waiting</p>
        {workbooks.length ? (
          <GlassSelect label="Create records in" className="w-full" value={target} onValueChange={setTarget} placeholder="Choose a sheet with a photo column" options={workbooks.flatMap((w) => w.sheets.filter((s) => s.columns.some((c) => c.type === 'photo')).map((s) => ({ value: `${w.id}:${s.id}`, label: `${w.name} › ${s.name}` })))} />
        ) : (
          <p className="text-[14px] text-muted">You need a sheet with a Photo column. The Damaged stock and Expense templates have one.</p>
        )}
        <GlassButton size="md" material="tinted" className="w-full bg-[#790B13] text-[#FFF0DC]" disabled={!queue.length || !target} icon={<Check />} onClick={process}>One record per photo</GlassButton>
      </aside>
      <CameraSheet open={camera} keepOpen onClose={() => setCamera(false)} onCapture={(b) => add([b])} />
    </div>
  )
}

function BarcodeCount() {
  const nav = useNavigate()
  const [scanning, setScanning] = useState(false)
  const [counts, setCounts] = useState<{ code: string; n: number }[]>([])
  const [manual, setManual] = useState('')
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt && w.sheets.some((s) => s.columns.some((c) => c.type === 'barcode'))).toArray(), [], [])
  const [target, setTarget] = useState<string | null>(null)
  const bump = (code: string, d = 1) => setCounts((c) => { const f = c.find((x) => x.code === code); return f ? c.map((x) => (x.code === code ? { ...x, n: Math.max(0, x.n + d) } : x)).filter((x) => x.n > 0) : [{ code, n: 1 }, ...c] })
  const save = async () => {
    const [wid, sid] = (target ?? ':').split(':')
    const wb = await db.workbooks.get(wid)
    const sheet = wb?.sheets.find((s) => s.id === sid)
    if (!wb || !sheet) return
    const bc = sheet.columns.find((c) => c.type === 'barcode')!
    const qty = sheet.columns.find((c) => c.type === 'number' && /qty|quantity|stock|count/i.test(c.name)) ?? sheet.columns.find((c) => c.type === 'number')
    const rows = counts.map(({ code, n }) => {
      const r = blankRow(sheet.columns)
      const prev = [...sheet.rows].reverse().find((x) => String(x.cells[bc.id]) === code)
      if (prev) for (const c of sheet.columns) if (c.remember && c.type !== 'photo') r.cells[c.id] = prev.cells[c.id] ?? null
      r.cells[bc.id] = code
      if (qty) r.cells[qty.id] = n
      r.source = 'barcode'
      if (!prev) r.unverified = []
      return r
    })
    await db.workbooks.put({ ...wb, updatedAt: Date.now(), sheets: wb.sheets.map((s) => (s.id === sheet.id ? { ...s, rows: [...s.rows, ...rows] } : s)) })
    await logActivity('Added scanned barcodes', `${rows.length} codes · ${wb.name}`, wb.id)
    notify.success(`Added ${rows.length} records`, 'Known products were filled from earlier records.')
    setCounts([])
    nav(`/app/w/${wb.id}?sheet=${sheet.id}`)
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div className="mb-4 flex flex-wrap gap-2">
          <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Barcode />} iconPosition="start" onClick={() => setScanning(true)}>Scan barcodes</GlassButton>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { bump(manual.trim()); setManual('') } }}>
            <input className="field !h-12 !w-56" placeholder="Or type / use a USB scanner" value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Barcode" />
          </form>
        </div>
        {counts.length === 0 ? <Empty icon={<Barcode />} title="Nothing scanned yet">Scan the same item again to count it. Works with EAN, UPC, Code 128, QR and more.</Empty> : (
          <ul className="panel divide-y divide-line">
            {counts.map((c) => (
              <li key={c.code} className="flex items-center gap-3 p-3.5">
                <span className="min-w-0 flex-1 truncate font-mono text-[14px]">{c.code}</span>
                <button className="btn-plain !h-9 !px-2" aria-label="One less" onClick={() => bump(c.code, -1)}><Minus className="size-4" /></button>
                <span className="w-8 text-center font-semibold tabular-nums">{c.n}</span>
                <button className="btn-plain !h-9 !px-2" aria-label="One more" onClick={() => bump(c.code, 1)}><Plus className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside className="panel h-fit space-y-4 p-5">
        <p className="font-semibold">{counts.reduce((n, c) => n + c.n, 0)} items · {counts.length} codes</p>
        {workbooks.length ? <GlassSelect label="Add to" className="w-full" value={target} onValueChange={setTarget} placeholder="Choose a sheet with a barcode column" options={workbooks.flatMap((w) => w.sheets.filter((s) => s.columns.some((c) => c.type === 'barcode')).map((s) => ({ value: `${w.id}:${s.id}`, label: `${w.name} › ${s.name}` })))} /> : <p className="text-[14px] text-muted">Create an Inventory or Damaged stock workbook to save scans.</p>}
        <GlassButton size="md" material="tinted" className="w-full bg-[#790B13] text-[#FFF0DC]" icon={<Check />} disabled={!counts.length || !target} onClick={save}>Add to sheet</GlassButton>
      </aside>
      <CameraSheet open={scanning} mode="barcode" keepOpen onClose={() => setScanning(false)} onCode={(t) => bump(t)} />
    </div>
  )
}

function DocumentReader() {
  const [camera, setCamera] = useState(false)
  const [progress, setProgress] = useState<{ p: number; s: string } | null>(null)
  const [result, setResult] = useState<{ lines: string[]; conf?: number[]; source: 'ocr' | 'import'; title: string } | null>(null)
  const [lang, setLang] = useState<OcrLang>('eng')
  const read = async (file: Blob, name: string) => {
    try {
      if (file.type === 'application/pdf' || name.toLowerCase().endsWith('.pdf')) {
        setProgress({ p: 0.3, s: 'Reading PDF' })
        const lines = await pdfLines(file)
        if (!lines.length) throw new Error('This PDF has no text layer (it may be a scan). Take a photo of it instead.')
        setResult({ lines, source: 'import', title: name.replace(/\.pdf$/i, '') })
      } else {
        const p = await preparePhoto(file, name)
        setProgress({ p: 0, s: 'Starting' })
        const r = await recognise(p.blob, lang, (pp, s) => setProgress({ p: pp, s }))
        if (!r.lines.length) throw new Error('No text was found. Try a sharper, well-lit photo taken straight on.')
        setResult({ lines: r.lines.map((l) => l.text), conf: r.lines.map((l) => l.confidence), source: 'ocr', title: `Scanned ${new Date().toLocaleDateString()}` })
      }
    } catch (e) {
      notify.error('Couldn’t read the document', errorMessage(e))
    } finally {
      setProgress(null)
    }
  }
  if (result) return <div className="max-w-3xl"><TextToRecords lines={result.lines} confidences={result.conf} source={result.source} title={result.title} onDone={() => setResult(null)} /><button className="btn-plain mt-3" onClick={() => setResult(null)}>Start over</button></div>
  return (
    <div className="max-w-2xl space-y-4">
      <div className="panel p-5">
        <p className="font-semibold">Photo-to-Excel and Document-to-Excel</p>
        <p className="mt-1 text-[14px] text-muted">Photograph a printed list, bill or register, or choose a PDF. Each line becomes a row you can check before saving. Low-confidence lines are flagged.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Camera />} iconPosition="start" onClick={() => setCamera(true)}>Photograph</GlassButton>
          <GlassButton size="lg" icon={<ImagePlus />} iconPosition="start" onClick={async () => { const [f] = await pickFiles('image/*,application/pdf'); if (f) void read(f, f.name) }}>Choose image or PDF</GlassButton>
          <select className="field !h-12 !w-auto" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} aria-label="Text language">
            <option value="eng">English</option><option value="hin">हिंदी</option><option value="kan">ಕನ್ನಡ</option><option value="eng+hin">English + हिंदी</option><option value="eng+kan">English + ಕನ್ನಡ</option>
          </select>
        </div>
      </div>
      {progress && <div className="panel p-4"><p className="mb-2 text-[14px]">{progress.s.replace(/^\w/, (c) => c.toUpperCase())}… {Math.round(progress.p * 100)}%</p><Progress value={progress.p} label="Reading progress" /></div>}
      <CameraSheet open={camera} onClose={() => setCamera(false)} onCapture={(b) => read(b, 'photo.jpg')} />
    </div>
  )
}
