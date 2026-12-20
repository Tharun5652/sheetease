import { Camera, ImagePlus, RotateCw, Crop, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/database/db'
import { addAttachment, attachmentIds, attachmentValue } from '@/database/repo'
import { editPhoto, preparePhoto } from '@/services/photos'
import { pickFiles } from '@/services/files'
import { notify, errorMessage } from '@/components/shared/notify'
import { usePhotoUrl } from '@/hooks/usePhoto'
import { CameraSheet } from '@/features/photos/CameraSheet'
import type { CellValue } from '@/types'
import { cn } from '@/utils/id'

/** Add, preview, rotate, crop and remove the photos of one cell. */
export function PhotoManager({ workbookId, rowId, value, onChange }: { workbookId: string; rowId: string; value: CellValue; onChange: (v: CellValue) => void }) {
  const ids = attachmentIds(value)
  const [active, setActive] = useState<string | null>(ids[0] ?? null)
  const [camera, setCamera] = useState(false)
  const [busy, setBusy] = useState(false)
  const add = async (files: Blob[]) => {
    if (!files.length) return
    setBusy(true)
    try {
      const added: string[] = []
      for (const f of files) {
        const p = await preparePhoto(f, (f as File).name ?? 'photo.jpg')
        const att = await addAttachment({ workbookId, rowId, name: p.name, type: p.blob.type || 'image/jpeg', size: p.blob.size, width: p.width, height: p.height, blob: p.blob, kind: 'photo' })
        added.push(att.id)
      }
      onChange(attachmentValue([...ids, ...added]))
      setActive(added[added.length - 1])
    } catch (e) {
      notify.error('Photo not added', errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const remove = async (id: string) => {
    onChange(attachmentValue(ids.filter((x) => x !== id)))
    setActive(ids.find((x) => x !== id) ?? null)
  }
  const edit = async (id: string, op: { rotate?: 90; aspect?: number }) => {
    const att = await db.attachments.get(id)
    if (!att) return
    const blob = await editPhoto(att.blob, op)
    const bmp = await createImageBitmap(blob)
    await db.attachments.update(id, { blob, size: blob.size, width: bmp.width, height: bmp.height, type: 'image/jpeg' })
    bmp.close()
  }
  return (
    <div className="space-y-3">
      {active ? <Preview id={active} /> : (
        <div className="grid aspect-[4/3] place-items-center rounded-2xl border border-dashed border-line-strong text-center text-[14px] text-muted">
          <span>No photo yet.<br />Take one or choose from your gallery.</span>
        </div>
      )}
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {ids.map((id) => <Thumb key={id} id={id} active={id === active} onClick={() => setActive(id)} />)}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-plain justify-center border border-line" disabled={busy} onClick={() => setCamera(true)}><Camera className="size-4" /> Camera</button>
        <button className="btn-plain justify-center border border-line" disabled={busy} onClick={async () => add(await pickFiles('image/*', true))}><ImagePlus className="size-4" /> Gallery</button>
      </div>
      {active && (
        <div className="flex flex-wrap gap-1">
          <button className="btn-plain" onClick={() => edit(active, { rotate: 90 })}><RotateCw className="size-4" /> Rotate</button>
          <button className="btn-plain" onClick={() => edit(active, { aspect: 1 })}><Crop className="size-4" /> Square crop</button>
          <button className="btn-plain" onClick={() => edit(active, { aspect: 4 / 3 })}><Crop className="size-4" /> 4:3 crop</button>
          <button className="btn-plain ml-auto text-danger" onClick={() => remove(active)}><Trash2 className="size-4" /> Remove</button>
        </div>
      )}
      <CameraSheet open={camera} onClose={() => setCamera(false)} onCapture={(b) => add([b])} />
    </div>
  )
}

function Preview({ id }: { id: string }) {
  const { url, att } = usePhotoUrl(id)
  return (
    <figure className="overflow-hidden rounded-2xl bg-fg/5">
      {url ? <img src={url} alt={att?.name ?? 'Photo'} className="fade-in max-h-[50dvh] w-full object-contain" /> : <div className="skeleton aspect-[4/3]" />}
      {att && <figcaption className="px-3 py-2 text-[12px] text-muted">{att.width}×{att.height} · {(att.size / 1024).toFixed(0)} KB</figcaption>}
    </figure>
  )
}

function Thumb({ id, active, onClick }: { id: string; active: boolean; onClick: () => void }) {
  const att = useLiveQuery(() => db.attachments.get(id), [id])
  const { url } = usePhotoUrl(id)
  return (
    <button onClick={onClick} className={cn('press size-14 overflow-hidden rounded-xl border-2', active ? 'border-accent' : 'border-transparent')} aria-label={att?.name ?? 'Photo'}>
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </button>
  )
}
