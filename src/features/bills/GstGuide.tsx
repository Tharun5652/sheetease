// "How does GST work?" with numbers people can change, next to the bill they are making.
import { useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { billTotals, EMPTY_PROFILE, type BillDraft, type BusinessProfile } from '@/engines/invoice'
import { cn } from '@/utils/id'

const rs = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** The guide adds up with the same function as a real bill, so the two can never disagree. The GSTIN is only a sample. */
export function gstExample(amount: number, rate: number, sameState: boolean) {
  const seller: BusinessProfile = { ...EMPTY_PROFILE, gstin: '27AAPFU0939F1ZV' }
  const bill: BillDraft = { number: '1', date: '', customer: '', customerPhone: '', customerAddress: '', customerGstin: '', place: sameState ? '27' : '29', inclusive: false, roundOff: false, paid: 0, lines: [{ item: '', hsn: '', qty: 1, unit: '', rate: amount, discount: 0, gst: rate }] }
  return billTotals(bill, seller)
}
export function GstGuide() {
  const [amount, setAmount] = useState(1000), [rate, setRate] = useState(18), [same, setSame] = useState(true)
  const t = gstExample(amount, rate, same), tax = t.taxes[0]
  return (
    <details className="panel p-4 md:p-5" data-testid="gst-guide">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden"><Info className="size-5 shrink-0 text-accent" /> How does GST work?</summary>
      <div className="mt-2 space-y-3 text-[14px]">
        <p className="text-muted">GST is a tax added to the price. The customer pays it to you, and you pass it on to the government. Try your own numbers:</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[13px] text-muted">Price before tax<input className="field mt-1 !text-[16px] text-fg" type="number" inputMode="decimal" min={0} value={amount || ''} onChange={(e) => setAmount(Math.max(0, Math.min(1e9, Number(e.target.value) || 0)))} /></label>
          <label className="text-[13px] text-muted">GST rate<select className="field mt-1 !text-[16px] text-fg" value={rate} onChange={(e) => setRate(Number(e.target.value))}>{[0, 5, 18, 40].map((r) => <option key={r} value={r}>{r}%</option>)}</select></label>
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Where is the customer?">
          {([[true, 'Same state as you'], [false, 'Another state']] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={same === v} className={cn('press min-h-11 rounded-xl border-2 px-2 text-[14px] font-medium', same === v ? 'border-primary bg-primary/10' : 'border-line')} onClick={() => setSame(v)}>{l}</button>)}
        </div>
        <dl className="space-y-1.5 rounded-xl bg-fg/5 p-3 tabular-nums" data-testid="gst-example">
          <Row k="Price before tax" v={rs(t.subtotal)} />
          {tax && tax.igst + tax.cgst + tax.sgst > 0 && (same ? <><Row k={`CGST ${rate / 2}% (central government)`} v={rs(tax.cgst)} /><Row k={`SGST ${rate / 2}% (your state)`} v={rs(tax.sgst)} /></> : <Row k={`IGST ${rate}% (between states)`} v={rs(tax.igst)} />)}
          <div className="border-t border-line pt-1.5"><Row k={<b>Customer pays</b>} v={<b>{rs(t.total)}</b>} /></div>
        </dl>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>The tax is the same in both cases. Only its name changes.</li>
          <li>Most goods are 5% or 18%. Some basic items are 0%, and some luxury items 40%. Check the rate for your product.</li>
          <li>Only a business registered for GST may charge it. Fill in your GSTIN below and SheetEase adds GST. Leave it empty and you get a normal bill.</li>
        </ul>
      </div>
    </details>
  )
}
const Row = ({ k, v }: { k: ReactNode; v: ReactNode }) => <div className="flex justify-between gap-3"><dt>{k}</dt><dd className="shrink-0">{v}</dd></div>
