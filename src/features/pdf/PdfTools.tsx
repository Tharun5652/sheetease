// PDF tools: join files, keep, move, turn or remove pages, add photos as pages, and take a table out of
// a PDF into a sheet. Everything happens on the device; no file is uploaded.
import { ArrowLeft, ArrowRight, Check, Download, FilePlus2, FileSpreadsheet, Files, ImagePlus, RotateCw, Share2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { errorMessage, notify } from '@/components/shared/notify'
import { PageHeader } from '@/components/shared/ui'
import { createWorkbook, logActivity } from '@/database/repo'
import { csvToSheet } from '@/engines/csv'
import { tableFrom } from '@/engines/pdfTable'
import { canShareFiles, deliver, pickFiles } from '@/services/files'
import { buildPdf, MAX_PAGES, pdfBits, readSource, type PdfPage, type PdfSource } from '@/services/pdfTools'
import { cn } from '@/utils/id'

const PRIMARY = 'bg-[#790B13] text-[#FFF0DC]'
type Tab = 'pages' | 'table'

export default function PdfTools() {
  const [tab, setTab] = useState<Tab>('pages')
  return (
    <div>
      <PageHeader eyebrow="PDF tools · on this device" title="Work with PDFs" subtitle="Join PDFs, choose and turn pages, make a PDF from photos, or take a table into Excel. Your files are not uploaded." />
      <div className="mb-5"><AdaptiveTabs<Tab> aria-label="PDF tools" size="lg" value={tab} onValueChange={setTab} options={[{ value: 'pages', label: 'Join and edit', icon: <Files /> }, { value: 'table', label: 'PDF to Excel', icon: <FileSpreadsheet /> }]} /></div>
      {tab === 'pages' ? <Pages /> : <TableToSheet />}
    </div>
  )
}

function Pages() {
  const [sources, setSources] = useState<PdfSource[]>([])
  const [pages, setPages] = useState<PdfPage[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [numbers, setNumbers] = useState(false)
  const [busy, setBusy] = useState('')

  const add = async (accept: string) => {
    const files = await pickFiles(accept, true)
    if (!files.length) return
    let list = sources, all = pages
    for (const f of files) {
      setBusy(`Reading ${f.name}`)
      try {
        const r = await readSource(f, list.length, MAX_PAGES - all.length, (n, of) => setBusy(`Reading ${f.name}, page ${n} of ${of}`))
        list = [...list, r.source]; all = [...all, ...r.pages]
        setSources(list); setPages(all)
      } catch (e) { notify.error('Could not add the file', errorMessage(e)) }
    }
    setBusy('')
  }
  const chosen = picked.size ? pages.filter((p) => picked.has(p.id)) : pages
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const turn = () => setPages(pages.map((p) => (picked.has(p.id) ? { ...p, turn: (p.turn + 90) % 360 } : p)))
  const move = (by: -1 | 1) => {
    const list = [...pages], order = by < 0 ? list.map((_, i) => i) : list.map((_, i) => list.length - 1 - i)
    for (const i of order) { const j = i + by; if (picked.has(list[i].id) && list[j] && !picked.has(list[j].id)) [list[i], list[j]] = [list[j], list[i]] }
    setPages(list)
  }
  const remove = () => { setPages(pages.filter((p) => !picked.has(p.id))); setPicked(new Set()) }
  const save = async (how: 'download' | 'share') => {
    setBusy('Making the PDF')
    try {
      const bytes = await buildPdf(sources, chosen, { numbers })
      const name = `${sources.length === 1 ? sources[0].name.replace(/\.[a-z0-9]+$/i, '') : 'joined'}-${chosen.length}-page${chosen.length > 1 ? 's' : ''}.pdf`
      const r = await deliver(new Blob([bytes as BlobPart], { type: 'application/pdf' }), name, how)
      if (r !== 'cancelled') { notify.success('PDF ready', `${chosen.length} page${chosen.length > 1 ? 's' : ''}`); await logActivity('Made a PDF', `${chosen.length} pages`) }
    } catch (e) { notify.error('Could not make the PDF', errorMessage(e)) } finally { setBusy('') }
  }

  return (
    <div className="space-y-4" data-testid="pdf-pages">
      <div className="panel p-5">
        <p className="font-semibold">1. Add files</p>
        <p className="mt-0.5 text-[14px] text-muted">Add one PDF to change it, several to join them, or photos to turn them into pages.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <GlassButton size="md" material="tinted" className={PRIMARY} icon={<FilePlus2 />} disabled={!!busy} onClick={() => void add('application/pdf,.pdf')}>Add PDF</GlassButton>
          <button type="button" className="btn-plain border border-line" disabled={!!busy} onClick={() => void add('image/*')}><ImagePlus className="size-4" /> Add photos</button>
        </div>
        <p className="mt-2 min-h-5 text-[13px] text-muted" role="status">{busy && `${busy}…`}</p>
      </div>

      {pages.length > 0 && (
        <>
          <div className="panel p-4 md:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold">2. Choose and arrange</p>
              <button type="button" className="btn-plain" onClick={() => setPicked(picked.size === pages.length ? new Set() : new Set(pages.map((p) => p.id)))}>{picked.size === pages.length ? 'Choose none' : 'Choose all'}</button>
            </div>
            <p className="text-[14px] text-muted" aria-live="polite">{picked.size ? `${picked.size} of ${pages.length} pages chosen` : 'Tap a page to choose it. Then turn, move or remove it.'}</p>
            <div className="my-3 flex flex-wrap gap-2">
              <button type="button" className="btn-plain border border-line" disabled={!picked.size} onClick={turn}><RotateCw className="size-4" /> Turn</button>
              <button type="button" className="btn-plain border border-line" disabled={!picked.size} onClick={() => move(-1)}><ArrowLeft className="size-4" /> Earlier</button>
              <button type="button" className="btn-plain border border-line" disabled={!picked.size} onClick={() => move(1)}><ArrowRight className="size-4" /> Later</button>
              <button type="button" className="btn-plain border border-line" disabled={!picked.size} onClick={remove}><Trash2 className="size-4" /> Remove</button>
            </div>
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {pages.map((p, i) => {
                const on = picked.has(p.id)
                return (
                  <li key={p.id}>
                    <button type="button" className={cn('press relative block w-full rounded-xl border-2 p-1 text-center', on ? 'border-primary bg-primary/10' : 'border-line')} aria-pressed={on} aria-label={`Page ${i + 1}: ${p.label}${p.turn ? `, turned ${p.turn} degrees` : ''}`} onClick={() => toggle(p.id)}>
                      <span className="grid aspect-square place-items-center overflow-hidden rounded-lg bg-fg/8"><img src={p.thumb} alt="" className="max-h-full max-w-full bg-white transition-transform" style={{ transform: `rotate(${p.turn}deg)` }} /></span>
                      <span className="mt-1 block text-[13px] tabular-nums">{i + 1}</span>
                      {on && <span className={cn('absolute top-2 right-2 grid size-6 place-items-center rounded-full', PRIMARY)}><Check className="size-4" /></span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="panel p-5">
            <p className="font-semibold">3. Save</p>
            <label className="mt-1 flex min-h-11 items-center gap-2 text-[14px]"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Add page numbers</label>
            <div className="mt-2 flex flex-wrap gap-2">
              <GlassButton size="lg" material="tinted" className={cn(PRIMARY, 'max-sm:w-full')} icon={<Download />} disabled={!!busy} onClick={() => void save('download')}>{picked.size ? `Save the ${picked.size} chosen page${picked.size > 1 ? 's' : ''}` : `Save all ${pages.length} pages`}</GlassButton>
              {canShareFiles() && <button type="button" className="btn-plain border border-line" disabled={!!busy} onClick={() => void save('share')}><Share2 className="size-4" /> Share</button>}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function TableToSheet() {
  const nav = useNavigate()
  const [file, setFile] = useState('')
  const [rows, setRows] = useState<string[][] | null>(null)
  const [busy, setBusy] = useState(false)
  const read = async () => {
    const [f] = await pickFiles('application/pdf,.pdf')
    if (!f) return
    setBusy(true); setRows(null); setFile(f.name.replace(/\.pdf$/i, ''))
    try { setRows(tableFrom(await pdfBits(f))) } catch (e) { notify.error('Could not read the PDF', errorMessage(e)) } finally { setBusy(false) }
  }
  const create = async () => {
    if (!rows?.length) return
    setBusy(true)
    try {
      const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\r\n')
      const wb = await createWorkbook(file || 'From PDF', [csvToSheet(csv, (file || 'From PDF').slice(0, 30)).sheet])
      await logActivity('Table taken from a PDF', wb.name, wb.id)
      nav(`/app/w/${wb.id}`)
    } catch (e) { notify.error('Could not make the sheet', errorMessage(e)); setBusy(false) }
  }
  return (
    <div className="space-y-4" data-testid="pdf-table">
      <div className="panel p-5">
        <p className="font-semibold">Take a table out of a PDF</p>
        <p className="mt-0.5 text-[14px] text-muted">For bank statements, price lists and reports. If the PDF is a scan or a photo, use <Link className="text-accent underline" to="/app/capture">Smart Capture</Link> instead.</p>
        <div className="mt-3"><GlassButton size="md" material="tinted" className={PRIMARY} icon={<FilePlus2 />} disabled={busy} onClick={() => void read()}>{busy ? 'Reading…' : 'Choose a PDF'}</GlassButton></div>
      </div>
      {rows && !rows.length && <div className="panel p-5" role="status"><p className="font-semibold">No table found in this PDF.</p><p className="mt-1 text-[14px] text-muted">It may be a scan, which is a picture of text. <Link className="text-accent underline" to="/app/capture">Read it with Smart Capture</Link>.</p></div>}
      {rows && rows.length > 0 && (
        <div className="panel p-4 md:p-5">
          <p className="font-semibold">Check it first</p>
          <p className="text-[14px] text-muted">{rows.length - 1} rows and {rows[0].length} columns. The first row becomes the headings. {rows.length > 9 && 'Here is the start.'}</p>
          <div className="my-3 max-w-full overflow-x-auto rounded-xl border border-line" tabIndex={0} role="region" aria-label="Table found in the PDF">
            <table className="w-full text-[13px]"><tbody className="divide-y divide-line">{rows.slice(0, 9).map((r, i) => <tr key={i} className={i ? '' : 'bg-fg/5 font-semibold'}>{r.map((c, j) => <td key={j} className="px-3 py-1.5 whitespace-nowrap">{c}</td>)}</tr>)}</tbody></table>
          </div>
          <GlassButton size="lg" material="tinted" className={cn(PRIMARY, 'max-sm:w-full')} icon={<FileSpreadsheet />} disabled={busy} onClick={() => void create()}>Make a sheet from it</GlassButton>
        </div>
      )}
    </div>
  )
}
