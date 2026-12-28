// Make a bill or GST invoice from records: check the details, then download or share the PDF.
import { ArrowLeft, Download, Plus, Share2, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { notify, errorMessage } from '@/components/shared/notify'
import { getSetting, setSetting } from '@/database/db'
import { localDay, logActivity } from '@/database/repo'
import { typedNumber } from '@/engines/formula'
import { billProblems, billRows, billTotals, draftFromRows, EMPTY_PROFILE, numberCells, sellerState, STATE_LIST, upiLink, validGstin, validUpi, type BillDraft, type BillLine, type BusinessProfile } from '@/engines/invoice'
import { canShareFiles, deliver } from '@/services/files'
import { track } from '@/services/telemetry'
import { useEditor } from '@/store/editor'
import { GstGuide } from './GstGuide'

const KEY = 'business-profile'
const rs = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function Text({ label, value, onChange, hint, bad, ...rest }: { label: string; value: string; onChange: (v: string) => void; hint?: string; bad?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <label className="block min-w-0 text-[13px] text-muted">{label}
      <input {...rest} aria-invalid={bad || undefined} className="field mt-1 text-[16px]! text-fg" value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className={`mt-1 block text-[12px] ${bad ? 'text-danger' : 'text-faint'}`}>{hint}</span>}
    </label>
  )
}
/** Keeps what is typed ("12." while typing 12.5) and reports the number. */
function Num({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '')
  useEffect(() => { setText((t) => ((typedNumber(t) ?? 0) === value ? t : value ? String(value) : '')) }, [value])
  return <Text label={label} inputMode="decimal" value={text} onChange={(t) => { setText(t); onChange(typedNumber(t) ?? 0) }} />
}
const State = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <label className="block min-w-0 text-[13px] text-muted">{label}
    <select className="field mt-1 text-[16px]! text-fg" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a state</option>
      {STATE_LIST.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
    </select>
  </label>
)
const Card = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="panel p-4 md:p-5"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-display text-[17px] font-semibold">{title}</h2>{action}</div>{children}</section>
)

export default function BillMaker() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { wb, load } = useEditor()
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<BusinessProfile>(EMPTY_PROFILE)
  const [open, setOpen] = useState(false)
  const [bill, setBill] = useState<BillDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const share = canShareFiles()

  const sheet = wb?.sheets.find((s) => s.id === params.get('sheet')) ?? wb?.sheets[0]
  const ids = useMemo(() => (params.get('rows') ?? '').split(',').filter(Boolean), [params])
  const rows = useMemo(() => (sheet ? billRows(sheet, ids) : []), [sheet, ids])

  useEffect(() => {
    if (!id) return
    void (async () => {
      const [w, saved] = await Promise.all([load(id), getSetting<Partial<BusinessProfile>>(KEY, {})])
      const p = { ...EMPTY_PROFILE, ...saved }
      setProfile(p)
      setOpen(!p.name)
      const s = w?.sheets.find((x) => x.id === params.get('sheet')) ?? w?.sheets[0]
      if (w && s) setBill(draftFromRows(s, billRows(s, ids), w, p, localDay()))
      setReady(true)
    })()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => (bill ? billTotals(bill, profile) : null), [bill, profile])
  const problems = useMemo(() => (bill ? billProblems(bill, profile) : { stop: [], note: [] }), [bill, profile])
  const pay = totals && totals.due > 0 && validUpi(profile.upi) && profile.name.trim() ? upiLink(profile, totals.due, `Bill ${bill!.number}`) : null
  useEffect(() => {
    let live = true
    if (!pay) { setQr(null); return }
    void import('qrcode').then((q) => q.toDataURL(pay, { margin: 1, width: 320 })).then((u) => { if (live) setQr(u) })
    return () => { live = false }
  }, [pay])

  if (!ready) return <div className="p-8"><div className="skeleton h-96" /></div>
  if (!wb || !sheet || !bill || !totals || !rows.length) return (
    <div className="mx-auto max-w-md p-8 text-center">
      <p className="font-display text-xl font-semibold">No records to bill</p>
      <p className="mt-1 text-muted">Open a workbook, tick one or more records, and choose “Make a bill”.</p>
      <Link to={wb ? `/app/w/${wb.id}` : '/app/files'} className="btn-plain mt-4 border border-line">Go to the records</Link>
    </div>
  )

  const set = (patch: Partial<BillDraft>) => setBill((b) => b && { ...b, ...patch })
  const setLine = (i: number, patch: Partial<BillLine>) => setBill((b) => b && { ...b, lines: b.lines.map((l, k) => (k === i ? { ...l, ...patch } : l)) })
  const setP = (patch: Partial<BusinessProfile>) => {
    const before = sellerState(profile)
    const next = { ...profile, ...patch }
    setProfile(next)
    void setSetting(KEY, next)
    // The customer is taken to be in the same state until someone says otherwise.
    if (!bill.place || bill.place === before) set({ place: sellerState(next) })
  }

  const make = async (how: 'download' | 'share') => {
    if (problems.stop.length) { if (!profile.name.trim()) setOpen(true); notify.warning('A few details are missing', problems.stop[0]); return }
    setBusy(true)
    try {
      const { billToPdf } = await import('@/engines/invoicePdf')
      const result = await deliver(await billToPdf(bill, profile), `Bill ${bill.number.replace(/\//g, '-')}${bill.customer ? ` ${bill.customer}` : ''}.pdf`, how)
      if (result === 'cancelled') return
      track('export_pdf')
      // Count on only when this bill used the next running number.
      if (bill.number === `${profile.prefix}${profile.next}`) {
        const next = { ...profile, next: profile.next + 1 }
        setProfile(next)
        await setSetting(KEY, next)
      }
      const cells = numberCells(sheet, rows)
      const s = useEditor.getState()
      if (cells && !sheet.protection?.on) {
        const want = new Set(cells.rowIds)
        s.apply((w) => ({ ...w, sheets: w.sheets.map((x) => (x.id !== sheet.id ? x : { ...x, rows: x.rows.map((r) => (want.has(r.id) ? { ...r, cells: { ...r.cells, [cells.colId]: bill.number }, updatedAt: Date.now() } : r)) })) }), 'Add bill number')
      }
      await logActivity('Made a bill', `${bill.number} · ${bill.customer || 'Cash customer'} · ${rs(totals.total)}`, wb.id)
      notify.success(`Bill ${bill.number} is ready`, cells ? 'The bill number was added to the record.' : undefined)
    } catch (e) { notify.error('The bill could not be made', errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pt-4 pb-44 md:pt-8 md:pb-10">
      <div className="mb-5 flex items-center gap-3">
        <GlassButton size="md" aria-label="Back" className="w-10 !px-0" icon={<ArrowLeft />} onClick={() => nav(`/app/w/${wb.id}?sheet=${sheet.id}`)} />
        <div className="min-w-0"><p className="eyebrow truncate">{wb.name}</p><h1 className="font-display text-[24px] font-bold tracking-tight">{totals.withGst ? 'GST invoice' : 'Make a bill'}</h1></div>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <GstGuide />
          <Card title="Your business" action={<button className="btn-plain border border-line" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit'}</button>}>
            {!open ? (
              <p className="text-[14px] text-muted"><b className="text-fg">{profile.name || 'Not filled in yet'}</b>{profile.gstin && ` · GSTIN ${profile.gstin}`}{profile.upi && ` · ${profile.upi}`}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Text label="Business name" value={profile.name} onChange={(name) => setP({ name })} autoComplete="organization" />
                <Text label="Phone" value={profile.phone} onChange={(phone) => setP({ phone })} type="tel" autoComplete="tel" />
                <label className="block text-[13px] text-muted sm:col-span-2">Address<textarea className="field mt-1 !h-20 py-2.5 text-[16px]! text-fg" value={profile.address} onChange={(e) => setP({ address: e.target.value })} /></label>
                <Text label="GSTIN (leave empty if not registered)" value={profile.gstin} onChange={(v) => setP({ gstin: v.toUpperCase().trim() })} maxLength={15} bad={!!profile.gstin && !validGstin(profile.gstin)} hint={profile.gstin && !validGstin(profile.gstin) ? 'Check all 15 characters' : 'GST is charged only when this is filled'} />
                <Text label="UPI ID for payments" value={profile.upi} onChange={(upi) => setP({ upi: upi.trim() })} placeholder="name@bank" autoCapitalize="none" bad={!!profile.upi && !validUpi(profile.upi)} hint={profile.upi && !validUpi(profile.upi) ? 'It looks like name@bank' : 'Adds a QR code to scan and pay'} />
                <Text label="Email (optional)" value={profile.email} onChange={(email) => setP({ email })} type="email" autoComplete="email" />
                <div className="grid grid-cols-2 gap-3">
                  <Text label="Bill no. starts with" value={profile.prefix} maxLength={10} onChange={(prefix) => { if (bill.number === `${profile.prefix}${profile.next}`) set({ number: `${prefix}${profile.next}` }); setP({ prefix }) }} />
                  <Num label="Next number" value={profile.next} onChange={(n) => { const next = Math.max(1, Math.floor(n)); if (bill.number === `${profile.prefix}${profile.next}`) set({ number: `${profile.prefix}${next}` }); setP({ next }) }} />
                </div>
                <label className="block text-[13px] text-muted sm:col-span-2">Terms or a thank-you note (optional)<textarea className="field mt-1 !h-16 py-2.5 text-[16px]! text-fg" value={profile.terms} onChange={(e) => setP({ terms: e.target.value })} /></label>
                <p className="text-[12px] text-faint sm:col-span-2">Saved on this device and used for your next bills.</p>
              </div>
            )}
          </Card>
          <Card title="Bill and customer">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Bill number" value={bill.number} maxLength={16} onChange={(number) => set({ number })} />
              <Text label="Date" type="date" value={bill.date} onChange={(date) => set({ date })} />
              <Text label="Customer" value={bill.customer} onChange={(customer) => set({ customer })} placeholder="Cash customer" />
              <Text label="Customer phone" type="tel" value={bill.customerPhone} onChange={(customerPhone) => set({ customerPhone })} />
              <Text label="Customer address" value={bill.customerAddress} onChange={(customerAddress) => set({ customerAddress })} />
              {totals.withGst && <Text label="Customer GSTIN (if registered)" value={bill.customerGstin} maxLength={15} bad={!!bill.customerGstin && !validGstin(bill.customerGstin)} onChange={(v) => { const customerGstin = v.toUpperCase().trim(); set({ customerGstin, ...(validGstin(customerGstin) ? { place: customerGstin.slice(0, 2) } : {}) }) }} />}
              {totals.withGst && <State label="Place of supply" value={bill.place} onChange={(place) => set({ place })} />}
            </div>
          </Card>
          <Card title={`Items (${bill.lines.length})`} action={<button className="btn-plain border border-line" onClick={() => set({ lines: [...bill.lines, { item: '', hsn: '', qty: 1, unit: '', rate: 0, discount: 0, gst: bill.lines[0]?.gst ?? 0 }] })}><Plus className="size-4" /> Add item</button>}>
            <ul className="space-y-4">
              {bill.lines.map((l, i) => (
                <li key={i} className="rounded-2xl border border-line p-3">
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1"><Text label="Item" value={l.item} onChange={(item) => setLine(i, { item })} /></div>
                    <button className="btn-plain !h-11 text-danger" aria-label={`Remove ${l.item || 'item'}`} onClick={() => set({ lines: bill.lines.filter((_, k) => k !== i) })}><Trash2 className="size-4" /></button>
                  </div>
                  <div className={`mt-2 grid grid-cols-2 gap-2 ${totals.withGst ? 'sm:grid-cols-5' : 'sm:grid-cols-3'}`}>
                    <Num label="Qty" value={l.qty} onChange={(qty) => setLine(i, { qty })} />
                    <Num label="Rate ₹" value={l.rate} onChange={(rate) => setLine(i, { rate })} />
                    <Num label="Discount %" value={l.discount} onChange={(discount) => setLine(i, { discount })} />
                    {totals.withGst && <Num label="GST %" value={l.gst} onChange={(gst) => setLine(i, { gst })} />}
                    {totals.withGst && <Text label="HSN / SAC" value={l.hsn} onChange={(hsn) => setLine(i, { hsn })} />}
                  </div>
                  <p className="mt-2 text-right text-[13px] text-muted tabular-nums">{totals.withGst && totals.lines[i].tax > 0 && `${rs(totals.lines[i].taxable)} + GST ${rs(totals.lines[i].tax)} = `}<b className="text-fg">{rs(totals.lines[i].total)}</b></p>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-[14px]">
              {totals.withGst && <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-[#790B13]" checked={bill.inclusive} onChange={(e) => set({ inclusive: e.target.checked })} /> Rates already include GST</label>}
              <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-[#790B13]" checked={bill.roundOff} onChange={(e) => set({ roundOff: e.target.checked })} /> Round to the nearest rupee</label>
            </div>
          </Card>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card title="Total">
            <dl className="space-y-1.5 text-[14px] tabular-nums" data-testid="bill-total">
              <Line k={totals.withGst ? 'Taxable value' : 'Subtotal'} v={rs(totals.subtotal)} />
              {totals.taxes.map((t) => (totals.interState ? <Line key={t.rate} k={`IGST ${t.rate}%`} v={rs(t.igst)} /> : <div key={t.rate} className="space-y-1.5"><Line k={`CGST ${t.rate / 2}%`} v={rs(t.cgst)} /><Line k={`SGST ${t.rate / 2}%`} v={rs(t.sgst)} /></div>))}
              {totals.round !== 0 && <Line k="Round off" v={rs(totals.round)} />}
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2"><dt className="font-semibold">Total</dt><dd className="font-display text-[24px] font-bold">{rs(totals.total)}</dd></div>
            </dl>
            <div className="mt-3"><Num label="Already paid ₹" value={bill.paid} onChange={(paid) => set({ paid })} /></div>
            {bill.paid > 0 && <p className="mt-2 flex justify-between text-[14px] font-semibold"><span>Balance due</span><span className="tabular-nums">{rs(totals.due)}</span></p>}
            {qr && <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white p-3 text-[#28090C]"><img src={qr} alt={`UPI QR code to pay ${rs(totals.due)}`} className="size-28" /><p className="min-w-0 text-[13px]"><b>Scan to pay</b><br /><span className="break-all">{profile.upi}</span><br />{rs(totals.due)}</p></div>}
          </Card>
          {(problems.stop.length > 0 || problems.note.length > 0) && (
            <ul className="panel space-y-2 p-4 text-[13px]">
              {problems.stop.map((x) => <li key={x} className="text-danger">{x}</li>)}
              {problems.note.map((x) => <li key={x} className="text-muted">{x}</li>)}
            </ul>
          )}
          <div className="flex gap-2 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(84px+var(--safe-bottom))] max-lg:z-30 max-lg:justify-center wide:max-lg:static">
            <GlassButton size="lg" material="tinted" className="flex-1 bg-[#790B13] text-[#FFF0DC] max-lg:max-w-60" icon={<Download />} iconPosition="start" disabled={busy} onClick={() => void make('download')}>{busy ? 'Making…' : 'Download PDF'}</GlassButton>
            {share && <GlassButton size="lg" className="flex-1 max-lg:max-w-48" icon={<Share2 />} iconPosition="start" disabled={busy} onClick={() => void make('share')}>Share</GlassButton>}
          </div>
          <p className="text-[12px] text-faint">Check the details before you send a bill. SheetEase prepares it from your records and does not file GST returns or e-invoices.</p>
        </aside>
      </div>
    </div>
  )
}

const Line = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>
