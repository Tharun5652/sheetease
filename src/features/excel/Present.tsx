// Presentation Mode: a calm, large, read-only view for meetings and screen sharing.
import { ChevronLeft, ChevronRight, Shield, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { db } from '@/database/db'
import { computeSheet, formatValue } from '@/engines/formula'
import { insightsFor } from '@/engines/insights'
import { useUI } from '@/store/ui'
import { cn } from '@/utils/id'

const PAGE = 12

export default function Present() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const wb = useLiveQuery(() => (id ? db.workbooks.get(id) : undefined), [id])
  const sheet = wb?.sheets.find((s) => s.id === params.get('sheet')) ?? wb?.sheets[0]
  const shield = useUI((s) => s.privacyShield)
  const setUI = useUI((s) => s.set)
  const [page, setPage] = useState(0)
  const computed = useMemo(() => (sheet ? computeSheet(sheet, wb ?? undefined) : null), [sheet, wb])
  const insights = useMemo(() => (sheet ? insightsFor(sheet, wb ?? undefined).slice(0, 3) : []), [sheet, wb])
  if (!wb || !sheet || !computed) return null
  const cols = sheet.columns.filter((c) => c.type !== 'photo')
  const pages = Math.max(1, Math.ceil(sheet.rows.length / PAGE))
  return (
    <div className="flex min-h-dvh flex-col bg-[#230407] p-6 text-[#FFF0DC] md:p-12">
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold tracking-[0.16em] text-[#D4B58C] uppercase">{sheet.name}</p>
          <h1 className="font-display text-[32px] font-bold tracking-tight md:text-[48px]">{wb.name}</h1>
        </div>
        <div className="flex gap-2">
          <GlassButton size="lg" aria-label="Privacy Shield" aria-pressed={shield} className={cn('w-12 !px-0', shield && 'text-[#D4B58C]')} icon={<Shield />} onClick={() => setUI({ privacyShield: !shield })} />
          <GlassButton size="lg" aria-label="Close presentation" className="w-12 !px-0" icon={<X />} onClick={() => nav(`/app/w/${wb.id}?sheet=${sheet.id}`)} />
        </div>
      </header>
      <div className="mb-8 grid gap-3 md:grid-cols-3">{insights.map((s, i) => <div key={i} className="rounded-3xl bg-[#FFF0DC]/6 p-5"><p className="font-display text-[20px] font-semibold">{s.title}</p><p className="mt-1 text-[15px] opacity-70">{s.detail}</p></div>)}</div>
      <div className="flex-1 overflow-x-auto rounded-3xl bg-[#FFF0DC]/4">
        <table className="w-full text-[16px] md:text-[18px]">
          <thead><tr className="text-left text-[#D4B58C]">{cols.map((c) => <th key={c.id} className="px-5 py-4 font-semibold whitespace-nowrap">{c.name}</th>)}</tr></thead>
          <tbody>
            {sheet.rows.slice(page * PAGE, page * PAGE + PAGE).map((r) => {
              const vals = computed.values[sheet.rows.indexOf(r)]
              return <tr key={r.id} className="border-t border-[#FFF0DC]/8">{cols.map((c) => <td key={c.id} data-confidential={c.confidential && shield ? 'true' : undefined} className={cn('px-5 py-3.5', ['number', 'currency', 'formula'].includes(c.type) && 'text-right tabular-nums')}>{formatValue(vals[sheet.columns.indexOf(c)], c)}</td>)}</tr>
            })}
          </tbody>
        </table>
      </div>
      <footer className="mt-6 flex items-center justify-center gap-4">
        <GlassButton size="lg" aria-label="Previous page" className="w-12 !px-0" disabled={page === 0} icon={<ChevronLeft />} onClick={() => setPage(page - 1)} />
        <span className="tabular-nums opacity-70">{page + 1} / {pages}</span>
        <GlassButton size="lg" aria-label="Next page" className="w-12 !px-0" disabled={page >= pages - 1} icon={<ChevronRight />} onClick={() => setPage(page + 1)} />
      </footer>
    </div>
  )
}
