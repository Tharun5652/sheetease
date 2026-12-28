// Form entry: the everyday way to add records without touching the grid.
// Rapid Entry Mode keeps the form open and focused for the next record; Focus Mode shows one field at a time.
import { ArrowLeft, Barcode, Camera, Check, ChevronLeft, ChevronRight, Focus, Mic, Rocket, Sparkles, Undo2 } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GlassActionButton, GlassButton } from '@/components/liquid-glass'
import { GlassDateReel } from '@/components/liquid-glass/glass-date-reel'
import { Switch } from '@/components/shared/Controls'
import { db } from '@/database/db'
import { addAttachment, attachmentIds, attachmentValue, logActivity, rememberValues, suggestionsFor } from '@/database/repo'
import { blankRow, resolveDefault, useEditor } from '@/store/editor'
import { computeSheet, formatValue } from '@/engines/formula'
import type { CellValue, Column, Row } from '@/types'
import { findDuplicate, isVisible, normalise, validate } from './validate'
import { CameraSheet } from '@/features/photos/CameraSheet'
import { preparePhoto } from '@/services/photos'
import { pickFiles } from '@/services/files'
import { PhotoThumb } from '@/features/excel/PhotoThumb'
import { notify, errorMessage } from '@/components/shared/notify'
import { confirm } from '@/components/shared/Confirm'
import { resolvedTheme, useUI } from '@/store/ui'
import { startDictation, dictationSupported } from '@/features/voice/dictation'
import { cn } from '@/utils/id'
import { track } from '@/services/telemetry'

export default function FormEntry() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { wb, load, setSheet, sheetId, addRows, undo } = useEditor()
  const theme = resolvedTheme(useUI((s) => s.theme))
  const memoryOn = useUI((s) => s.fieldMemory)
  const [cells, setCells] = useState<Record<string, CellValue>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [rapid, setRapid] = useState(true)
  const [mode, setMode] = useState<'form' | 'focus'>('form')
  const [step, setStep] = useState(0)
  const [saved, setSaved] = useState(0)
  const [camFor, setCamFor] = useState<{ col: Column; kind: 'photo' | 'barcode' } | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => { if (id) void load(id).then(() => { const s = params.get('sheet'); if (s) setSheet(s) }) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const sheet = wb?.sheets.find((s) => s.id === sheetId) ?? wb?.sheets[0]
  const draftId = wb && sheet ? `${wb.id}:${sheet.id}` : ''

  // Restore an unfinished draft, or start from defaults.
  useEffect(() => {
    if (!sheet || !draftId) return
    void db.drafts.get(draftId).then((d) => {
      if (d && Object.values(d.cells).some((v) => v !== null && v !== '')) {
        setCells(d.cells)
        notify.info('Draft restored', 'Your unfinished record was saved automatically.')
      } else setCells(blankRow(sheet.columns).cells)
    })
  }, [draftId]) // eslint-disable-line react-hooks/exhaustive-deps
  // Automatic draft saving.
  useEffect(() => {
    if (!draftId) return
    const t = setTimeout(() => {
      const meaningful = Object.entries(cells).some(([k, v]) => v !== null && v !== '' && sheet?.columns.find((c) => c.id === k)?.defaultValue === undefined)
      if (meaningful) void db.drafts.put({ id: draftId, cells, updatedAt: Date.now() })
    }, 500)
    return () => clearTimeout(t)
  }, [cells, draftId]) // eslint-disable-line react-hooks/exhaustive-deps

  const fields = useMemo(() => (sheet ? sheet.columns.filter((c) => c.type !== 'formula' && isVisible(c, cells)) : []), [sheet, cells])
  const live = useMemo(() => {
    if (!sheet) return []
    // Work it out in place, after the saved records, so formulas that look at other rows or sheets are right too.
    const next = { ...sheet, rows: [...sheet.rows, { ...blankRow([]), cells: normalise(cells, sheet.columns) }] }
    const probe = computeSheet(next, wb ? { ...wb, sheets: wb.sheets.map((s) => (s.id === next.id ? next : s)) } : undefined)
    return sheet.columns.map((c, i) => (c.type === 'formula' ? { c, v: probe.values[sheet.rows.length][i] } : null)).filter(Boolean) as { c: Column; v: unknown }[]
  }, [sheet, wb, cells])

  if (!wb || !sheet) return <div className="p-8"><div className="skeleton h-96" /></div>

  const set = (colId: string, v: CellValue) => {
    setCells((c) => ({ ...c, [colId]: v }))
    if (errors[colId]) setErrors((e) => { const n = { ...e }; delete n[colId]; return n })
  }

  const save = async () => {
    const data = normalise(cells, sheet.columns)
    const errs = validate(data, sheet.columns, (c) => isVisible(c, data))
    setErrors(errs)
    if (Object.keys(errs).length) {
      navigator.vibrate?.([30, 40, 30])
      const firstBad = sheet.columns.findIndex((c) => errs[c.id])
      if (mode === 'focus') setStep(Math.max(0, fields.findIndex((f) => f.id === sheet.columns[firstBad]?.id)))
      throw new Error(Object.values(errs)[0])
    }
    const dup = findDuplicate(data, sheet.columns, sheet.rows)
    if (dup) {
      const ok = await confirm({ title: dup.column ? `“${data[dup.column.id]}” is already used` : 'This looks like a duplicate', message: dup.column ? `${dup.column.name} should be unique. Save this record anyway?` : 'A record with the same values already exists. Save it anyway?', confirmLabel: 'Save Anyway' })
      if (!ok) throw new Error('Not saved')
    }
    const row: Row = { ...blankRow([]), cells: data }
    addRows([row], 'Add record')
    // Write it to the device before saying it is saved, so closing the page straight after can't lose it.
    await useEditor.getState().flush()
    if (memoryOn) await rememberValues(sheet.columns, data)
    await db.drafts.delete(draftId)
    setSaved((n) => n + 1)
    track('record_added')
    void logActivity('Form entry', sheet.name, wb.id)
    // Rapid Entry: keep sticky values (dates, people) and clear the rest.
    const next = blankRow(sheet.columns).cells
    if (rapid) for (const c of sheet.columns) if (c.type === 'date' || /recorded by|staff|employee|customer|date/i.test(c.name)) next[c.id] = data[c.id] ?? next[c.id]
    setCells(next)
    setStep(0)
    setResetKey((k) => k + 1)
    // If the write failed, the editor has already said so and keeps trying.
    if (!useEditor.getState().saveError) notify.success('Record saved', undefined, { label: 'Undo', onAction: undo })
    if (!rapid) setTimeout(() => nav(`/app/w/${wb.id}?sheet=${sheet.id}`), 600)
    else setTimeout(() => first.current?.focus(), 50)
  }

  const onCode = (text: string) => {
    if (!camFor) return
    set(camFor.col.id, text)
    // Product photo/record matching: fill the rest from the last record with this code.
    const prev = [...sheet.rows].reverse().find((r) => String(r.cells[camFor.col.id] ?? '') === text)
    if (prev) {
      setCells((c) => {
        const n = { ...c, [camFor.col.id]: text }
        for (const col of sheet.columns) if (col.remember && (n[col.id] === null || n[col.id] === undefined || n[col.id] === '') && col.type !== 'photo') n[col.id] = prev.cells[col.id] ?? null
        return n
      })
      notify.success('Product found', 'Details were filled from your last record with this code. Check them before saving.')
    } else notify.info('Code scanned', text)
  }
  const addPhoto = async (col: Column, blobs: Blob[]) => {
    try {
      const ids: string[] = attachmentIds(cells[col.id])
      for (const b of blobs) {
        const p = await preparePhoto(b, (b as File).name ?? 'photo.jpg')
        const a = await addAttachment({ workbookId: wb.id, name: p.name, type: p.blob.type, size: p.blob.size, width: p.width, height: p.height, blob: p.blob, kind: 'photo' })
        ids.push(a.id)
      }
      set(col.id, attachmentValue(ids))
    } catch (e) {
      notify.error('Photo not added', errorMessage(e))
    }
  }

  const fieldUI = (c: Column, autoFocus = false) => (
    <Field key={c.id} col={c} value={cells[c.id] ?? null} error={errors[c.id]} onChange={(v) => set(c.id, v)} inputRef={autoFocus ? first : undefined} theme={theme} memory={memoryOn} onCamera={() => setCamFor({ col: c, kind: 'photo' })} onGallery={async () => addPhoto(c, await pickFiles('image/*', true))} onScan={() => setCamFor({ col: c, kind: 'barcode' })} onEnter={() => (mode === 'focus' ? (step < fields.length - 1 ? setStep(step + 1) : undefined) : undefined)} />
  )

  return (
    <div className="mx-auto max-w-2xl px-4 pt-4 pb-40 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <GlassButton size="md" aria-label="Back" className="w-10 !px-0" icon={<ArrowLeft />} onClick={() => nav(`/app/w/${wb.id}?sheet=${sheet.id}`)} />
        <div className="min-w-0">
          <p className="eyebrow">{wb.name}</p>
          <h1 className="font-display truncate text-[24px] font-bold tracking-tight">{sheet.name} · New record</h1>
        </div>
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <AdaptiveTabs<'form' | 'focus'> aria-label="Entry mode" size="md" value={mode} onValueChange={(m) => { setMode(m); setStep(0) }} options={[{ value: 'form', label: 'Full form', icon: <Rocket /> }, { value: 'focus', label: 'Focus', icon: <Focus /> }]} />
        <Switch theme={theme} size="sm" label="Rapid Entry" description="Stay here after saving" checked={rapid} onChange={setRapid} color="#790B13" />
      </div>
      {saved > 0 && <p className="mb-4 text-[13px] text-success">✓ {saved} record{saved > 1 ? 's' : ''} saved in this session</p>}
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault() }}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void save().catch(() => {}) } }}
      >
        {mode === 'form' ? (
          <div key={resetKey} className="panel space-y-5 p-5 md:p-6">{fields.map((c, i) => fieldUI(c, i === 0))}</div>
        ) : (
          <div className="panel p-6">
            <div className="mb-5 flex items-center gap-1.5" aria-hidden>{fields.map((_, i) => <span key={i} className={cn('h-1.5 flex-1 rounded-full transition-colors', i <= step ? 'bg-primary' : 'bg-fg/10')} />)}</div>
            <p className="mb-2 text-[13px] text-muted">Question {Math.min(step + 1, fields.length)} of {fields.length}</p>
            <div key={`${resetKey}-${step}`} className="rise-in min-h-40">{fields[step] && fieldUI(fields[step], true)}</div>
            <div className="mt-6 flex justify-between gap-2">
              <GlassButton size="lg" disabled={step === 0} icon={<ChevronLeft />} iconPosition="start" onClick={() => setStep(step - 1)}>Back</GlassButton>
              {step < fields.length - 1 && <GlassButton size="lg" icon={<ChevronRight />} onClick={() => setStep(step + 1)}>Next</GlassButton>}
            </div>
          </div>
        )}
        {live.length > 0 && (
          <div className="panel flex flex-wrap gap-x-6 gap-y-2 p-4">
            {live.map(({ c, v }) => (
              <div key={c.id}><p className="text-[12px] text-muted">{c.name}</p><p className="font-display text-[20px] font-bold tabular-nums">{formatValue(v as never, c) || '—'}</p></div>
            ))}
          </div>
        )}
      </form>
      <div className="fixed bottom-[calc(84px+var(--safe-bottom))] left-1/2 z-30 flex w-max -translate-x-1/2 gap-2 rounded-full border border-line bg-[#FFFAF3]/85 p-1.5 shadow-lift backdrop-blur-xl wide:sticky wide:bottom-8 wide:left-auto wide:mx-auto wide:mt-6 wide:translate-x-0 dark:bg-[#2f070b]/85">
        <GlassButton size="lg" aria-label="Undo last saved record" className="w-12 !px-0" icon={<Undo2 />} onClick={undo} disabled={!saved} />
        <GlassActionButton key={resetKey} size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC] data-[state=success]:bg-[#1f7a4d]" pendingLabel="Saving" successLabel="Saved" resetAfter={900} icon={<Check />} onAction={save}>
          Save record
        </GlassActionButton>
      </div>
      <CameraSheet open={!!camFor} mode={camFor?.kind === 'barcode' ? 'barcode' : 'photo'} onClose={() => setCamFor(null)} onCapture={(b) => camFor && addPhoto(camFor.col, [b])} onCode={onCode} />
    </div>
  )
}

function Field({ col, value, error, onChange, inputRef, theme, memory, onCamera, onGallery, onScan, onEnter }: { col: Column; value: CellValue; error?: string; onChange: (v: CellValue) => void; inputRef?: React.Ref<HTMLInputElement>; theme: 'light' | 'dark'; memory: boolean; onCamera: () => void; onGallery: () => void; onScan: () => void; onEnter: () => void }) {
  const [sugs, setSugs] = useState<string[]>([])
  const [listening, setListening] = useState(false)
  useEffect(() => { if (col.remember && memory) void suggestionsFor(col.name).then(setSugs) }, [col.name, col.remember, memory])
  const id = `f-${col.id}`
  const label = (
    <label htmlFor={id} className="mb-1.5 flex items-center justify-between text-[14px] font-medium">
      <span>{col.name}{col.required && <span className="text-accent"> *</span>}</span>
      {col.hint && <span className="text-[12px] font-normal text-faint">{col.hint}</span>}
    </label>
  )
  const err = error ? <p className="mt-1.5 text-[13px] text-danger" role="alert">{error}</p> : null
  const str = value === null || value === undefined ? '' : String(value).replace(/^'/, '')
  const dictate = async () => {
    setListening(true)
    try {
      const text = await startDictation()
      if (text) onChange(col.type === 'number' || col.type === 'currency' ? Number(text.replace(/[^\d.]/g, '')) || text : (str ? str + ' ' : '') + text)
    } catch (e) {
      notify.error('Voice input', errorMessage(e))
    } finally {
      setListening(false)
    }
  }
  const common = { id, 'aria-invalid': !!error, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !(e.metaKey || e.ctrlKey) && (e.target as HTMLElement).tagName !== 'TEXTAREA') { e.preventDefault(); onEnter() } } }

  if (col.type === 'photo') {
    const ids = attachmentIds(value)
    return (
      <div>
        {label}
        <div className="flex flex-wrap items-center gap-2">
          {ids.map((pid) => <PhotoThumb key={pid} id={pid} className="size-20 rounded-2xl" onClick={() => onChange(attachmentValue(ids.filter((x) => x !== pid)))} alt="Tap to remove" />)}
          <button type="button" onClick={onCamera} className="press grid size-20 place-items-center rounded-2xl border-2 border-dashed border-line-strong text-accent"><Camera className="size-6" /><span className="sr-only">Take photo</span></button>
          <button type="button" onClick={onGallery} className="btn-plain border border-line">Gallery</button>
        </div>
        {ids.length > 0 && <p className="mt-1 text-[12px] text-faint">Tap a photo to remove it.</p>}
        {err}
      </div>
    )
  }
  if (col.type === 'select') {
    return (
      <div>
        {label}
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={col.name}>
          {(col.options ?? []).map((o) => (
            <button type="button" role="radio" aria-checked={str === o} key={o} onClick={() => onChange(str === o ? null : o)} className={cn('press h-11 rounded-full border px-4 text-[14px] font-medium transition-colors', str === o ? 'border-primary bg-primary text-primary-ink' : 'border-line-strong hover:bg-fg/5')}>{o}</button>
          ))}
        </div>
        {err}
      </div>
    )
  }
  if (col.type === 'checkbox') {
    return (
      <div>
        <Switch theme={theme} label={col.name} description={col.hint} checked={value === true} onChange={(v) => onChange(v)} color="#790B13" />
        {err}
      </div>
    )
  }
  if (col.type === 'date') {
    return (
      <div>
        {label}
        <div className="flex flex-col items-start gap-2">
          <GlassDateReel mode="date" intro={false} aria-label={col.name} value={str ? `${str}` : null} onValueChange={(v) => onChange(v ? v.slice(0, 10) : null)} />
          <div className="flex gap-2">
            <button type="button" className="btn-plain border border-line !h-9" onClick={() => onChange(resolveDefault('=TODAY()'))}>Today</button>
            <input type="date" className="field !h-9 !w-auto" value={str} onChange={(e) => onChange(e.target.value || null)} aria-label={`${col.name} (keyboard)`} />
          </div>
        </div>
        {err}
      </div>
    )
  }
  if (col.type === 'longtext') {
    return (
      <div>
        {label}
        <textarea {...common} className="field !h-28 py-3" value={str} onChange={(e) => onChange(e.target.value)} />
        {err}
      </div>
    )
  }
  return (
    <div>
      {label}
      <div className="flex gap-2">
        <input
          {...common}
          ref={inputRef}
          className="field !h-12 text-[16px]"
          value={str}
          list={sugs.length ? `${id}-sugs` : undefined}
          type={col.type === 'email' ? 'email' : col.type === 'phone' ? 'tel' : 'text'}
          inputMode={col.type === 'number' || col.type === 'currency' ? 'decimal' : col.type === 'phone' ? 'tel' : col.type === 'email' ? 'email' : undefined}
          enterKeyHint="next"
          autoComplete="off"
          placeholder={col.type === 'currency' ? '₹ 0.00' : col.type === 'barcode' ? 'Scan or type a code' : ''}
          onChange={(e) => onChange(e.target.value)}
        />
        {col.type === 'barcode' && <GlassButton size="lg" aria-label="Scan barcode" className="w-12 shrink-0 !px-0" icon={<Barcode />} onClick={onScan} />}
        {dictationSupported() && col.type !== 'barcode' && <GlassButton size="lg" aria-label={listening ? 'Listening…' : `Speak ${col.name}`} className={cn('w-12 shrink-0 !px-0', listening && 'text-[#A83B43]')} icon={<Mic />} onClick={dictate} />}
      </div>
      {sugs.length > 0 && (
        <>
          <datalist id={`${id}-sugs`}>{sugs.map((s) => <option key={s} value={s} />)}</datalist>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Sparkles className="size-3.5 self-center text-gold" aria-hidden />
            {sugs.slice(0, 5).map((s) => <button type="button" key={s} className="rounded-full bg-fg/6 px-3 py-1 text-[12.5px] hover:bg-primary/10" onClick={() => onChange(col.type === 'number' || col.type === 'currency' ? Number(s) : s)}>{s}</button>)}
          </div>
        </>
      )}
      {err}
    </div>
  )
}
