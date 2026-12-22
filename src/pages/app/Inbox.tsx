// Universal Data Inbox: drop anything here (files, photos, PDFs, pasted text) and sort it later.
import { Check, FileSpreadsheet, FileText, Image as ImageIcon, Inbox as InboxIcon, ScanText, StickyNote, Trash2, Upload } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { db } from '@/database/db'
import { importSpreadsheet } from '@/services/workflows'
import { fileKind, pickFiles } from '@/services/files'
import { objectUrl } from '@/services/photos'
import { recognise } from '@/services/ocr'
import { pdfLines } from '@/services/pdfText'
import { TextToRecords } from '@/features/photos/TextToRecords'
import { BottomSheet, Empty, PageHeader, Pill, Progress } from '@/components/shared/ui'
import { notify, errorMessage } from '@/components/shared/notify'
import type { InboxItem } from '@/types'
import { cn, formatBytes, timeAgo, uid } from '@/utils/id'

const ICON = { image: <ImageIcon />, spreadsheet: <FileSpreadsheet />, csv: <FileSpreadsheet />, pdf: <FileText />, text: <StickyNote />, other: <FileText /> }

export default function Inbox() {
  const nav = useNavigate()
  const [tab, setTab] = useState<'new' | 'done'>('new')
  const [drag, setDrag] = useState(false)
  const [note, setNote] = useState('')
  const [review, setReview] = useState<{ item: InboxItem; lines: string[]; conf?: number[] } | null>(null)
  const [busy, setBusy] = useState<{ id: string; p: number } | null>(null)
  const items = useLiveQuery(() => db.inbox.where('status').equals(tab).filter((i) => i.note !== 'queue').reverse().sortBy('createdAt'), [tab], [])

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      if (f.size > 60 * 1024 * 1024) { notify.warning(`${f.name} is larger than 60 MB and was skipped`); continue }
      const k = fileKind(f)
      await db.inbox.put({ id: uid('i'), createdAt: Date.now(), kind: k === 'xlsx' ? 'spreadsheet' : k === 'backup' ? 'other' : k, name: f.name, blob: f, status: 'new' })
    }
    if (files.length) notify.success(`${files.length} item${files.length > 1 ? 's' : ''} added to the inbox`)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    void addFiles([...e.dataTransfer.files])
    const text = e.dataTransfer.getData('text/plain')
    if (!e.dataTransfer.files.length && text) void db.inbox.put({ id: uid('i'), createdAt: Date.now(), kind: 'text', name: text.slice(0, 40), text, status: 'new' })
  }
  const done = (id: string) => db.inbox.update(id, { status: 'done' })
  const process = async (it: InboxItem) => {
    try {
      if (it.kind === 'spreadsheet' || it.kind === 'csv') {
        const { wb } = await importSpreadsheet(new File([it.blob!], it.name, { type: it.blob!.type }))
        await done(it.id)
        return nav(`/app/w/${wb.id}`)
      }
      if (it.kind === 'text') return setReview({ item: it, lines: (it.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean) })
      if (it.kind === 'pdf') return setReview({ item: it, lines: await pdfLines(it.blob!) })
      if (it.kind === 'image') {
        setBusy({ id: it.id, p: 0 })
        const r = await recognise(it.blob!, 'eng', (p) => setBusy({ id: it.id, p }))
        setBusy(null)
        if (!r.lines.length) return notify.warning('No text found in this image')
        return setReview({ item: it, lines: r.lines.map((l) => l.text), conf: r.lines.map((l) => l.confidence) })
      }
      notify.info('SheetEase can’t open this kind of file yet')
    } catch (e) {
      setBusy(null)
      notify.error('Couldn’t process this item', errorMessage(e))
    }
  }

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
      <PageHeader eyebrow="Universal Data Inbox" title="Drop it here. Sort it later." subtitle="Screenshots, receipts, Excel and CSV files, PDFs and quick notes wait here until you turn them into records." actions={<GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Upload />} iconPosition="start" onClick={async () => addFiles(await pickFiles('image/*,.pdf,.xlsx,.xlsm,.csv,.txt', true))}>Add files</GlassButton>} />
      <div className={cn('mb-6 grid gap-3 rounded-[24px] border-2 border-dashed p-5 transition-colors md:grid-cols-[1fr_auto]', drag ? 'border-accent bg-primary/6' : 'border-line-strong')}>
        <textarea className="min-h-20 resize-none bg-transparent text-[15px] outline-none placeholder:text-faint" placeholder="Paste a note, a WhatsApp message or a list… or drop files anywhere on this page" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Quick note" />
        <div className="flex items-end">
          <GlassButton size="md" disabled={!note.trim()} onClick={async () => { await db.inbox.put({ id: uid('i'), createdAt: Date.now(), kind: 'text', name: note.split('\n')[0].slice(0, 50), text: note, status: 'new' }); setNote('') }}>Save note</GlassButton>
        </div>
      </div>
      <div className="mb-4"><AdaptiveTabs<'new' | 'done'> aria-label="Inbox" size="md" value={tab} onValueChange={setTab} options={[{ value: 'new', label: 'To sort' }, { value: 'done', label: 'Done' }]} /></div>
      {items.length === 0 ? <Empty icon={<InboxIcon />} title={tab === 'new' ? 'Inbox zero' : 'Nothing processed yet'}>{tab === 'new' ? 'Add files or paste a note to start.' : 'Items you turn into records move here.'}</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((it) => (
            <li key={it.id} className="panel flex gap-4 p-4">
              {it.kind === 'image' && it.blob ? <img src={objectUrl(it.blob)} alt="" className="size-20 shrink-0 rounded-xl object-cover" /> : <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary [&_svg]:size-7">{ICON[it.kind]}</span>}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{it.name}</p>
                <p className="text-[12px] text-muted">{it.kind} · {it.blob ? formatBytes(it.blob.size) + ' · ' : ''}{timeAgo(it.createdAt)}</p>
                {it.text && <p className="mt-1 line-clamp-2 text-[13px] text-muted">{it.text}</p>}
                {busy?.id === it.id && <div className="mt-2"><Progress value={busy.p} label="Reading" /></div>}
                {tab === 'new' ? (
                  <div className="mt-3 flex flex-wrap gap-1">
                    <button className="btn-plain !h-8 bg-primary/10 !text-primary" onClick={() => process(it)}>
                      {it.kind === 'spreadsheet' || it.kind === 'csv' ? <><FileSpreadsheet className="size-4" /> Import</> : it.kind === 'image' ? <><ScanText className="size-4" /> Read text</> : <><ScanText className="size-4" /> Make records</>}
                    </button>
                    <button className="btn-plain !h-8" onClick={() => done(it.id)}><Check className="size-4" /> Done</button>
                    <button className="btn-plain !h-8 text-danger" aria-label="Delete" onClick={() => db.inbox.delete(it.id)}><Trash2 className="size-4" /></button>
                  </div>
                ) : <div className="mt-2"><Pill tone="good">Processed</Pill></div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <BottomSheet open={!!review} onClose={() => setReview(null)} title="Turn into records">
        {review && <TextToRecords lines={review.lines} confidences={review.conf} source={review.item.kind === 'image' ? 'ocr' : 'import'} title={review.item.name.replace(/\.[a-z]+$/i, '')} onDone={() => { void done(review.item.id); setReview(null) }} />}
      </BottomSheet>
    </div>
  )
}
