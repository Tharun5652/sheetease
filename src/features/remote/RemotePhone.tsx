import { useEffect, useRef, useState } from 'react'
import { Camera, Check, Send, Undo2, Unplug } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { LogoMark } from '@/components/shared/Logo'
import { preparePhoto } from '@/services/photos'
import { joinRemote, type Channel, type Msg, type RemoteSheet } from '@/services/remote'

const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b) })

/** The phone side: no account and no install needed. Opens from the QR code on the computer. */
export default function RemotePhone() {
  const params = new URLSearchParams(location.search)
  const [code, setCode] = useState(params.get('code') ?? '')
  const [state, setState] = useState<'enter' | 'joining' | 'connected' | 'closed'>('enter')
  const [error, setError] = useState('')
  const [hello, setHello] = useState<Extract<Msg, { t: 'hello' }> | null>(null)
  const [sheetId, setSheetId] = useState('')
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(0)
  const [last, setLast] = useState('')
  const ch = useRef<Channel | null>(null)
  const close = useRef<(() => void) | null>(null)
  const pending = useRef(new Map<string, (m: Msg) => void>())
  useEffect(() => () => close.current?.(), [])

  const onMsg = (m: Msg) => {
    if (m.t === 'hello') { setHello(m); setSheetId(m.sheetId) }
    else if (m.t === 'ack') pending.current.get(m.id)?.(m)
    else if (m.t === 'undone') { pending.current.get('undo')?.(m) }
    else if (m.t === 'bye') { setState('closed') }
  }
  const join = async () => {
    setError(''); setState('joining')
    try {
      close.current = await joinRemote(code, { onOpen: (c) => { ch.current = c; setState('connected') }, onMsg, onClose: () => setState('closed') })
      setTimeout(() => setState((s) => { if (s === 'joining') { setError('Could not reach the computer. Make sure both are online, then make a new code.'); return 'enter' } return s }), 20000)
    } catch (e) { setError((e as Error).message); setState('enter') }
  }
  const sheet: RemoteSheet | undefined = hello?.sheets.find((s) => s.id === sheetId)
  const send = async () => {
    if (!ch.current || !sheet) return
    const missing = sheet.columns.find((c) => c.required && c.type !== 'photo' && (values[c.id] === undefined || values[c.id] === ''))
    if (missing) { setError(`${missing.name} is required.`); return }
    setError(''); setSending(true)
    const id = Math.random().toString(36).slice(2)
    const cells: Record<string, string | number | boolean | null> = {}
    for (const c of sheet.columns) {
      const v = values[c.id]
      if (v === undefined || v === '') continue
      cells[c.id] = (c.type === 'number' || c.type === 'currency') && typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : v
    }
    const ack = new Promise<Msg>((res) => pending.current.set(id, res))
    await ch.current.send({ t: 'record', id, sheetId: sheet.id, cells, photos })
    const r = await Promise.race([ack, new Promise<null>((res) => setTimeout(() => res(null), 15000))])
    pending.current.delete(id)
    setSending(false)
    if (!r || r.t !== 'ack') { setError('No answer from the computer. Check that SheetEase is still open there.'); return }
    if (!r.ok) { setError(r.error ?? 'Not saved'); return }
    setSent((n) => n + 1); setLast(`Saved · row ${r.rows}`); setValues({}); setPhotos({})
  }
  const undo = async () => {
    if (!ch.current) return
    const r = new Promise<Msg>((res) => pending.current.set('undo', res))
    await ch.current.send({ t: 'undo' })
    const m = await r
    pending.current.delete('undo')
    if (m.t === 'undone' && m.ok) { setSent((n) => Math.max(0, n - 1)); setLast('Last record removed') }
  }

  return (
    <div className="min-h-dvh bg-[#FFFAF3] px-4 py-6 text-[#28090C] dark:bg-[#230407] dark:text-[#FFF0DC]">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center gap-2"><LogoMark size={32} /><span className="font-display text-lg font-bold">SheetEase Remote</span></div>
        {state === 'enter' || state === 'joining' ? (
          <div className="panel p-5">
            <h1 className="font-display text-xl font-semibold">Pair with your computer</h1>
            <p className="mt-1 text-[14px] text-muted">On the computer, open Connected Devices → Pair a phone, then type the code shown there.</p>
            <input aria-label="Pairing code" className="field mt-4 !h-14 text-center font-display text-2xl tracking-[0.3em] uppercase" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} autoCapitalize="characters" autoComplete="off" />
            {error && <p role="alert" className="mt-2 text-[14px] text-danger">{error}</p>}
            <GlassButton size="lg" className="mt-4 w-full bg-[#790B13] text-[#FFF0DC]" material="tinted" disabled={code.length !== 6 || state === 'joining'} onClick={join}>{state === 'joining' ? 'Connecting…' : 'Connect'}</GlassButton>
          </div>
        ) : state === 'closed' ? (
          <div className="panel p-5 text-center">
            <Unplug className="mx-auto size-6 text-accent" />
            <p className="mt-2 font-semibold">Disconnected</p>
            <p className="text-[14px] text-muted">{sent} record{sent === 1 ? '' : 's'} sent. Make a new code on the computer to continue.</p>
            <GlassButton className="mt-3" onClick={() => { setState('enter'); setCode(''); setHello(null) }}>Pair again</GlassButton>
          </div>
        ) : !hello || !sheet ? <div className="panel p-5">Connected. Loading the form…</div> : (
          <form className="panel space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void send() }}>
            <p className="text-[13px] text-muted">Connected to <b>{hello.workbook}</b> · {sent} sent</p>
            {hello.sheets.length > 1 && <GlassSelect label="Sheet" value={sheetId} onValueChange={(v) => v && setSheetId(v)} options={hello.sheets.map((s) => ({ value: s.id, label: s.name }))} />}
            {sheet.columns.map((c) => (
              <div key={c.id}>
                {c.type === 'checkbox' ? (
                  <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={values[c.id] === true} onChange={(e) => setValues({ ...values, [c.id]: e.target.checked })} /> {c.name}</label>
                ) : c.type === 'photo' ? (
                  <label className="block text-[14px] font-medium">{c.name}
                    <span className="field mt-1 flex items-center gap-2 text-muted"><Camera className="size-4" /> {photos[c.id] ? 'Photo ready' : 'Take photo'}
                      <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const p = await preparePhoto(f); setPhotos({ ...photos, [c.id]: await blobToDataUrl(p.blob) }) }} />
                    </span>
                  </label>
                ) : c.type === 'select' && c.options?.length ? (
                  <label className="block text-[14px] font-medium">{c.name}
                    <select className="field mt-1" value={String(values[c.id] ?? '')} onChange={(e) => setValues({ ...values, [c.id]: e.target.value })}><option value="">—</option>{c.options.map((o) => <option key={o}>{o}</option>)}</select>
                  </label>
                ) : (
                  <label className="block text-[14px] font-medium">{c.name}{c.required ? ' *' : ''}
                    <input className="field mt-1" aria-label={c.name} value={String(values[c.id] ?? '')} onChange={(e) => setValues({ ...values, [c.id]: e.target.value })}
                      type={c.type === 'date' ? 'date' : c.type === 'email' ? 'email' : c.type === 'phone' ? 'tel' : 'text'}
                      inputMode={c.type === 'number' || c.type === 'currency' ? 'decimal' : undefined} />
                  </label>
                )}
              </div>
            ))}
            {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
            {last && <p className="flex items-center gap-1 text-[14px] text-[#2f6b3a]" aria-live="polite"><Check className="size-4" /> {last}</p>}
            <div className="flex gap-2 pt-1">
              <GlassButton type="submit" size="lg" material="tinted" className="flex-1 bg-[#790B13] text-[#FFF0DC]" disabled={sending}><Send className="size-4" /> {sending ? 'Sending…' : 'Send to computer'}</GlassButton>
              <GlassButton type="button" size="lg" aria-label="Undo last record" disabled={!sent} onClick={undo}><Undo2 className="size-4" /></GlassButton>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
