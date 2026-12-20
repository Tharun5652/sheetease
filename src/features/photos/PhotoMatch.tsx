import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, ImagePlus, ScanSearch } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass'
import { Progress } from '@/components/shared/ui'
import { notify, errorMessage } from '@/components/shared/notify'
import { db } from '@/database/db'
import { imageSignature, similarity, type ImageSignature } from '@/engines/imagematch'
import { pickFiles } from '@/services/files'
import { objectUrl } from '@/services/photos'
import { track } from '@/services/telemetry'
import { clientFeatureBlocked } from '@/services/account'
import type { Attachment } from '@/types'
import { CameraSheet } from './CameraSheet'

interface Match { att: Attachment; score: number; workbook: string; workbookId: string; sheetId?: string; label: string }

/** Find records whose photo looks like a new photo: same product, same shelf, same document. */
export function PhotoMatch() {
  const [camera, setCamera] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [useAi, setUseAi] = useState(false)

  const run = async (blob: Blob) => {
    const blocked = clientFeatureBlocked('photo-match')
    if (blocked) { notify.info('Photo matching', blocked); return }
    try {
      setQuery(URL.createObjectURL(blob)); setMatches(null); setProgress(0)
      const q = await imageSignature(blob)
      let embed: ((b: Blob) => Promise<number[]>) | null = null
      if (useAi) {
        const ai = await import('@/services/localai')
        if (await ai.ensureModel('vision')) { embed = ai.imageEmbedding; q.embedding = await embed(blob) }
      }
      const photos = await db.attachments.where('kind').equals('photo').toArray()
      const workbooks = new Map((await db.workbooks.toArray()).filter((w) => !w.deletedAt).map((w) => [w.id, w]))
      const scored: Match[] = []
      for (const [i, a] of photos.entries()) {
        const wb = workbooks.get(a.workbookId)
        if (!wb) continue
        let sig: ImageSignature | undefined = a.signature?.thumb ? a.signature : undefined
        if (!sig || (embed && !sig.embedding)) {
          try {
            sig = sig ?? (await imageSignature(a.blob))
            if (embed && !sig.embedding) sig = { ...sig, embedding: await embed(a.blob) }
            await db.attachments.update(a.id, { signature: sig })
          } catch { continue }
        }
        if (!embed) sig = { ...sig, embedding: undefined }
        const sheet = wb.sheets.find((s) => s.rows.some((r) => r.id === a.rowId))
        const row = sheet?.rows.find((r) => r.id === a.rowId)
        const label = row ? sheet!.columns.map((c) => row.cells[c.id]).filter((v) => v !== null && v !== undefined && v !== '' && !String(v).startsWith('att:')).slice(0, 3).join(' · ') : 'Photo'
        scored.push({ att: a, score: similarity(q, sig), workbook: wb.name, workbookId: wb.id, sheetId: sheet?.id, label })
        if (i % 10 === 0) setProgress(i / Math.max(1, photos.length))
      }
      scored.sort((x, y) => y.score - x.score)
      setMatches(scored.slice(0, 8))
      track('photo_match')
    } catch (e) { notify.error('Could not compare photos', errorMessage(e)) } finally { setProgress(null) }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="panel p-5">
        <p className="flex items-center gap-2 font-semibold"><ScanSearch className="size-5 text-accent" /> Find a matching photo</p>
        <p className="mt-1 text-[14px] text-muted">Take or choose a photo of an item, shelf or document. SheetEase compares its shape, layout and colours with the photos in your records, on this device, and shows the closest matches.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Camera />} iconPosition="start" onClick={() => setCamera(true)}>Photograph</GlassButton>
          <GlassButton size="lg" icon={<ImagePlus />} iconPosition="start" onClick={async () => { const [f] = await pickFiles('image/*'); if (f) void run(f) }}>Choose photo</GlassButton>
        </div>
        <label className="mt-3 flex items-center gap-2 text-[14px]"><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} /> Also use the on-device AI model (smarter “same kind of thing” matching; downloads about 90 MB once)</label>
      </div>
      {progress !== null && <div className="panel p-4"><p className="mb-2 text-[14px]">Comparing photos… {Math.round(progress * 100)}%</p><Progress value={progress} label="Comparing photos" /></div>}
      {matches && (
        <div className="panel p-5">
          <div className="flex items-center gap-3">
            {query && <img src={query} alt="Your photo" className="size-16 rounded-xl object-cover" />}
            <p className="font-semibold">{matches.length ? 'Closest matches' : 'No photos in your records yet'}</p>
          </div>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2" aria-label="Matches">
            {matches.map((m) => (
              <li key={m.att.id}>
                <Link to={`/app/w/${m.workbookId}?${m.sheetId ? `sheet=${m.sheetId}&` : ''}row=${m.att.rowId ?? ''}`} className="flex items-center gap-3 rounded-2xl border border-line p-2 hover:bg-primary/5">
                  <img src={objectUrl(m.att.blob)} alt="" className="size-16 rounded-xl object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{m.label || 'Record'}</span>
                    <span className="block truncate text-[12px] text-muted">{m.workbook}</span>
                  </span>
                  <span className={m.score >= 0.85 ? 'font-semibold text-primary' : 'text-muted'} data-testid="match-score">{Math.round(m.score * 100)}%</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted">85% and above is very likely the same item or document. Lower scores are only similar.</p>
        </div>
      )}
      <CameraSheet open={camera} onClose={() => setCamera(false)} onCapture={(b) => run(b)} />
    </div>
  )
}
