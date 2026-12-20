import { useEffect, useRef, useState } from 'react'
import { Camera, Check, Send, Undo2, Unplug } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { LogoMark } from '@/components/shared/Logo'
import { preparePhoto } from '@/services/photos'
import { joinRemote, type Channel, type Msg, type RemoteSheet } from '@/services/remote'

const T = {
  en: { title: 'Pair with your computer', how: 'On the computer, open Connected Devices → Pair a phone, then type the code shown there.', code: 'Pairing code', connect: 'Connect', connecting: 'Connecting…', disconnected: 'Disconnected', sent: 'sent', again: 'Pair again', loading: 'Connected. Loading the form…', to: 'Connected to', send: 'Send to computer', sending: 'Sending…', undo: 'Undo last record', photo: 'Take photo', ready: 'Photo ready', saved: 'Saved · row', removed: 'Last record removed', required: 'is required.', noAnswer: 'No answer from the computer. Check that SheetEase is still open there.', newCode: 'Make a new code on the computer to continue.', sheet: 'Sheet' },
  hi: { title: 'अपने कंप्यूटर से जोड़ें', how: 'कंप्यूटर पर जुड़े डिवाइस → फ़ोन जोड़ें खोलें, फिर वहाँ दिखा कोड यहाँ लिखें।', code: 'जोड़ने का कोड', connect: 'जोड़ें', connecting: 'जोड़ा जा रहा है…', disconnected: 'कनेक्शन टूट गया', sent: 'भेजे गए', again: 'फिर से जोड़ें', loading: 'जुड़ गया। फ़ॉर्म खुल रहा है…', to: 'इससे जुड़ा है:', send: 'कंप्यूटर पर भेजें', sending: 'भेजा जा रहा है…', undo: 'पिछला रिकॉर्ड हटाएँ', photo: 'फ़ोटो लें', ready: 'फ़ोटो तैयार', saved: 'सहेजा गया · पंक्ति', removed: 'पिछला रिकॉर्ड हटा दिया गया', required: 'भरना ज़रूरी है।', noAnswer: 'कंप्यूटर से जवाब नहीं आया। देखें कि वहाँ SheetEase खुला है।', newCode: 'आगे बढ़ने के लिए कंप्यूटर पर नया कोड बनाएँ।', sheet: 'शीट' },
  kn: { title: 'ನಿಮ್ಮ ಕಂಪ್ಯೂಟರ್‌ಗೆ ಜೋಡಿಸಿ', how: 'ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಸಂಪರ್ಕಿತ ಸಾಧನಗಳು → ಫೋನ್ ಜೋಡಿಸಿ ತೆರೆಯಿರಿ, ನಂತರ ಅಲ್ಲಿ ಕಾಣುವ ಕೋಡ್ ಇಲ್ಲಿ ಬರೆಯಿರಿ.', code: 'ಜೋಡಣೆ ಕೋಡ್', connect: 'ಸಂಪರ್ಕಿಸಿ', connecting: 'ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ…', disconnected: 'ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ', sent: 'ಕಳುಹಿಸಲಾಗಿದೆ', again: 'ಮತ್ತೆ ಜೋಡಿಸಿ', loading: 'ಸಂಪರ್ಕವಾಗಿದೆ. ಫಾರ್ಮ್ ತೆರೆಯುತ್ತಿದೆ…', to: 'ಇದಕ್ಕೆ ಸಂಪರ್ಕಿತ:', send: 'ಕಂಪ್ಯೂಟರ್‌ಗೆ ಕಳುಹಿಸಿ', sending: 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…', undo: 'ಕೊನೆಯ ದಾಖಲೆ ತೆಗೆದುಹಾಕಿ', photo: 'ಫೋಟೋ ತೆಗೆಯಿರಿ', ready: 'ಫೋಟೋ ಸಿದ್ಧ', saved: 'ಉಳಿಸಲಾಗಿದೆ · ಸಾಲು', removed: 'ಕೊನೆಯ ದಾಖಲೆ ತೆಗೆದುಹಾಕಲಾಗಿದೆ', required: 'ತುಂಬುವುದು ಕಡ್ಡಾಯ.', noAnswer: 'ಕಂಪ್ಯೂಟರ್‌ನಿಂದ ಉತ್ತರವಿಲ್ಲ. ಅಲ್ಲಿ SheetEase ತೆರೆದಿದೆಯೇ ನೋಡಿ.', newCode: 'ಮುಂದುವರಿಯಲು ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಹೊಸ ಕೋಡ್ ಮಾಡಿ.', sheet: 'ಹಾಳೆ' },
}
type PL = keyof typeof T
const initialLang = (): PL => { const l = (new URLSearchParams(location.search).get('lang') ?? localStorage.getItem('sheetease.remote.lang') ?? navigator.language ?? 'en').slice(0, 2); return l === 'hi' || l === 'kn' ? l : 'en' }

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
  const [lang, setLang] = useState<PL>(initialLang)
  const t = T[lang]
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
    if (missing) { setError(`${missing.name} ${t.required}`); return }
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
    if (!r || r.t !== 'ack') { setError(t.noAnswer); return }
    if (!r.ok) { setError(r.error ?? 'Not saved'); return }
    setSent((n) => n + 1); setLast(`${t.saved} ${r.rows}`); setValues({}); setPhotos({})
  }
  const undo = async () => {
    if (!ch.current) return
    const r = new Promise<Msg>((res) => pending.current.set('undo', res))
    await ch.current.send({ t: 'undo' })
    const m = await r
    pending.current.delete('undo')
    if (m.t === 'undone' && m.ok) { setSent((n) => Math.max(0, n - 1)); setLast(t.removed) }
  }

  return (
    <div className="min-h-dvh bg-[#FFFAF3] px-4 py-6 text-[#28090C] dark:bg-[#230407] dark:text-[#FFF0DC]">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center gap-2"><LogoMark size={32} /><span className="font-display text-lg font-bold">SheetEase Remote</span>
          <select aria-label="Language" className="ml-auto rounded-full border border-line bg-transparent px-3 py-1 text-[13px]" value={lang} onChange={(e) => { const l = e.target.value as PL; setLang(l); localStorage.setItem('sheetease.remote.lang', l) }}><option value="en">English</option><option value="hi">हिंदी</option><option value="kn">ಕನ್ನಡ</option></select></div>
        {state === 'enter' || state === 'joining' ? (
          <div className="panel p-5">
            <h1 className="font-display text-xl font-semibold">{t.title}</h1>
            <p className="mt-1 text-[14px] text-muted">{t.how}</p>
            <input aria-label={t.code} className="field mt-4 !h-14 text-center font-display text-2xl tracking-[0.3em] uppercase" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} autoCapitalize="characters" autoComplete="off" />
            {error && <p role="alert" className="mt-2 text-[14px] text-danger">{error}</p>}
            <GlassButton size="lg" className="mt-4 w-full bg-[#790B13] text-[#FFF0DC]" material="tinted" disabled={code.length !== 6 || state === 'joining'} onClick={join}>{state === 'joining' ? t.connecting : t.connect}</GlassButton>
          </div>
        ) : state === 'closed' ? (
          <div className="panel p-5 text-center">
            <Unplug className="mx-auto size-6 text-accent" />
            <p className="mt-2 font-semibold">{t.disconnected}</p>
            <p className="text-[14px] text-muted">{sent} {t.sent}. {t.newCode}</p>
            <GlassButton className="mt-3" onClick={() => { setState('enter'); setCode(''); setHello(null) }}>{t.again}</GlassButton>
          </div>
        ) : !hello || !sheet ? <div className="panel p-5">{t.loading}</div> : (
          <form className="panel space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void send() }}>
            <p className="text-[13px] text-muted">{t.to} <b>{hello.workbook}</b> · {sent} {t.sent}</p>
            {hello.sheets.length > 1 && <GlassSelect label={t.sheet} value={sheetId} onValueChange={(v) => v && setSheetId(v)} options={hello.sheets.map((s) => ({ value: s.id, label: s.name }))} />}
            {sheet.columns.map((c) => (
              <div key={c.id}>
                {c.type === 'checkbox' ? (
                  <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={values[c.id] === true} onChange={(e) => setValues({ ...values, [c.id]: e.target.checked })} /> {c.name}</label>
                ) : c.type === 'photo' ? (
                  <label className="block text-[14px] font-medium">{c.name}
                    <span className="field mt-1 flex items-center gap-2 text-muted"><Camera className="size-4" /> {photos[c.id] ? t.ready : t.photo}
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
              <GlassButton type="submit" size="lg" material="tinted" className="flex-1 bg-[#790B13] text-[#FFF0DC]" disabled={sending}><Send className="size-4" /> {sending ? t.sending : t.send}</GlassButton>
              <GlassButton type="button" size="lg" aria-label={t.undo} disabled={!sent} onClick={undo}><Undo2 className="size-4" /></GlassButton>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
