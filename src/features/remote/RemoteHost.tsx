import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import QRCode from 'qrcode'
import { Smartphone, Unplug } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { notify } from '@/components/shared/notify'
import { db } from '@/database/db'
import { addAttachment, attachmentValue, newRow } from '@/database/repo'
import { featureState, useAccount } from '@/services/account'
import { hostRemote, type Channel, type HostSession, type Msg } from '@/services/remote'
import { track } from '@/services/telemetry'

async function dataUrlToBlob(u: string) { return (await fetch(u)).blob() }

/** The computer side of Phone as Excel Remote: shows a code and QR, then writes incoming records. */
export function RemoteHost() {
  const user = useAccount((s) => s.user)
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [])
  const [wbId, setWbId] = useState<string>('')
  const [session, setSession] = useState<HostSession | null>(null)
  const [qr, setQr] = useState('')
  const [state, setState] = useState<'idle' | 'waiting' | 'connected'>('idle')
  const [received, setReceived] = useState(0)
  const added = useRef<{ sheetId: string; rowId: string }[]>([])
  const wbRef = useRef('')
  useEffect(() => { if (!wbId && workbooks?.length) setWbId(workbooks[0].id) }, [workbooks, wbId])
  useEffect(() => () => session?.stop(), [session])
  const flag = featureState('remote')

  const hello = async (ch: Channel) => {
    const wb = await db.workbooks.get(wbRef.current)
    if (!wb) return
    await ch.send({ t: 'hello', workbook: wb.name, sheetId: wb.sheets[0].id, sheets: wb.sheets.map((s) => ({ id: s.id, name: s.name, columns: s.columns.filter((c) => c.type !== 'formula' && !c.formula).map((c) => ({ id: c.id, name: c.name, type: c.type, options: c.options, required: c.required })) })) })
  }

  const onMsg = async (m: Msg, ch: Channel) => {
    if (m.t === 'record') {
      try {
        const wb = await db.workbooks.get(wbRef.current)
        const sheet = wb?.sheets.find((s) => s.id === m.sheetId)
        if (!wb || !sheet) throw new Error('That sheet is no longer on the computer.')
        const row = newRow({ ...m.cells }, 'remote')
        for (const [colId, url] of Object.entries(m.photos ?? {})) {
          const blob = await dataUrlToBlob(url)
          const att = await addAttachment({ workbookId: wb.id, rowId: row.id, name: 'phone-photo.jpg', type: blob.type || 'image/jpeg', size: blob.size, blob, kind: 'photo' })
          row.cells[colId] = attachmentValue([att.id])
        }
        sheet.rows.push(row)
        await db.workbooks.put({ ...wb, updatedAt: Date.now() })
        added.current.push({ sheetId: sheet.id, rowId: row.id })
        setReceived((n) => n + 1)
        track('record_added')
        await ch.send({ t: 'ack', id: m.id, ok: true, rows: sheet.rows.length })
      } catch (e) {
        await ch.send({ t: 'ack', id: m.id, ok: false, rows: 0, error: (e as Error).message })
      }
    } else if (m.t === 'undo') {
      const last = added.current.pop()
      const wb = await db.workbooks.get(wbRef.current)
      const sheet = wb?.sheets.find((s) => s.id === last?.sheetId)
      if (wb && sheet && last) {
        sheet.rows = sheet.rows.filter((r) => r.id !== last.rowId)
        await db.workbooks.put({ ...wb, updatedAt: Date.now() })
        await db.attachments.where('rowId').equals(last.rowId).delete()
        setReceived((n) => Math.max(0, n - 1))
      }
      await ch.send({ t: 'undone', ok: !!last, rows: sheet?.rows.length ?? 0 })
    } else if (m.t === 'bye') {
      setState('idle'); setSession(null)
      notify.info('Phone disconnected')
    }
  }

  const start = async () => {
    wbRef.current = wbId
    try {
      const s = await hostRemote({
        onOpen: (ch) => { setState('connected'); track('remote_session'); notify.success('Phone connected'); void hello(ch) },
        onMsg: (m, ch) => void onMsg(m, ch),
        onClose: () => { setState('idle'); setSession(null) },
        onError: (e) => { notify.error('Phone remote', e); setState('idle'); setSession(null) },
      })
      const url = `${location.origin}/remote?code=${s.code}`
      setQr(await QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: '#450609', light: '#FFFAF3' } }))
      setSession(s); setState('waiting'); setReceived(0); added.current = []
    } catch (e) { notify.error('Could not start', (e as Error).message) }
  }
  const stop = () => { session?.stop(); setSession(null); setState('idle') }

  return (
    <section className="panel mt-4 p-5" aria-label="Phone as Excel Remote">
      <div className="flex items-start gap-3">
        <Smartphone className="size-6 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display font-semibold">Phone as Excel Remote</h2>
          <p className="text-[14px] text-muted">Type or photograph on your phone; each record lands in a workbook on this computer. The phone and computer connect directly and encrypted. Only the short pairing code passes through SheetEase.</p>
          {!user ? <p className="mt-3 text-[14px]">Sign in with a free account on this computer to start pairing. The phone doesn’t need an account.</p>
            : !flag.allowed ? <p className="mt-3 text-[14px]">{flag.reason}</p>
            : state === 'idle' ? (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                <GlassSelect label="Records go into" className="sm:w-72" value={wbId} onValueChange={(v) => v && setWbId(v)} options={(workbooks ?? []).map((w) => ({ value: w.id, label: `${w.emoji ?? '📄'} ${w.name}` }))} />
                <GlassButton material="tinted" className="bg-[#790B13] text-[#FFF0DC]" disabled={!wbId} onClick={start}>Pair a phone</GlassButton>
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row">
                {state === 'waiting' && qr && <img src={qr} alt={`QR code to pair, code ${session?.code}`} width={180} height={180} className="rounded-2xl" />}
                <div>
                  {state === 'waiting' ? (
                    <>
                      <p className="text-[14px] text-muted">Scan with the phone camera, or open <b>{location.host}/remote</b> and type:</p>
                      <p className="font-display mt-1 text-4xl font-bold tracking-[0.2em] text-primary" data-testid="remote-code">{session?.code}</p>
                      <p className="mt-1 text-[12px] text-muted">Valid for 10 minutes, for one phone.</p>
                    </>
                  ) : (
                    <p className="text-[15px] font-semibold text-primary" aria-live="polite" data-testid="remote-status">Connected · {received} record{received === 1 ? '' : 's'} received</p>
                  )}
                  <GlassButton className="mt-3" onClick={stop}><Unplug className="size-4" /> {state === 'connected' ? 'Disconnect' : 'Cancel'}</GlassButton>
                </div>
              </div>
            )}
        </div>
      </div>
    </section>
  )
}
