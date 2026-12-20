// Guardian: live checks of saving, formulas, duplicates, storage, privacy, exports, recovery,
// performance, connection and free-plan cost, plus the performance mode picker.
import { AlertTriangle, CheckCircle2, CircleOff, HelpCircle, RefreshCw, ShieldAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { GlassTabs } from '@/components/liquid-glass'
import { PageHeader, Pill, Skeleton } from '@/components/shared/ui'
import { MODE_INFO, modeLabel, runShields, type Shield } from '@/services/guardian'
import { effectiveMode, recommendMode, useUI, type PerfPref } from '@/store/ui'

const ICON = { ok: <CheckCircle2 className="text-success" />, warn: <AlertTriangle className="text-warning" />, alert: <ShieldAlert className="text-danger" />, off: <CircleOff className="text-faint" />, unavailable: <HelpCircle className="text-faint" /> }
const LABEL = { ok: 'Protected', warn: 'Needs a look', alert: 'Act now', off: 'Off', unavailable: 'Unavailable' }
const TONE = { ok: 'good', warn: 'warn', alert: 'bad', off: 'neutral', unavailable: 'neutral' } as const

export default function Guardian() {
  const perfMode = useUI((s) => s.perfMode)
  const set = useUI((s) => s.set)
  const [shields, setShields] = useState<Shield[] | null>(null)
  const [busy, setBusy] = useState(false)
  const check = useCallback(async () => { setBusy(true); try { setShields(await runShields()) } finally { setBusy(false) } }, [])
  useEffect(() => { void check() }, [check, perfMode])
  const rec = recommendMode()
  const counts = shields?.reduce((a, s) => ({ ...a, [s.status]: (a[s.status] ?? 0) + 1 }), {} as Record<string, number>)
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader eyebrow="Safety" title="Guardian" subtitle="Live checks that keep your work saved, correct and private. Each one shows what it measured on this device." actions={<button type="button" className="btn-plain border border-line" onClick={check} disabled={busy}><RefreshCw className={`size-4 ${busy ? 'animate-spin' : ''}`} /> Check again</button>} />
      <section className="panel space-y-3 p-5" aria-label="Performance mode">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold">Performance mode</h2>
          <span className="text-[13px] text-muted">Now: <b>{modeLabel(effectiveMode(perfMode))}</b> · Recommended: <b>{modeLabel(rec.mode)}</b>{rec.reasons.length ? ` (${rec.reasons.join(', ')})` : ''}</span>
        </div>
        <div className="overflow-x-auto no-scrollbar"><GlassTabs<PerfPref> aria-label="Performance mode" size="sm" value={perfMode} onValueChange={(v) => set({ perfMode: v })} options={(['auto', 'ultra', 'balanced', 'lite', 'offline'] as PerfPref[]).map((v) => ({ value: v, label: modeLabel(v) }))} /></div>
        <p className="text-[13.5px] text-muted">{MODE_INFO[perfMode]}</p>
      </section>
      {counts && <p className="text-[13.5px] text-muted">{counts.ok ?? 0} protected · {(counts.warn ?? 0) + (counts.alert ?? 0)} need a look · {(counts.off ?? 0) + (counts.unavailable ?? 0)} off or unavailable</p>}
      {!shields ? <Skeleton className="h-64" /> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="shields">
          {shields.map((s) => (
            <li key={s.id} className="panel flex gap-3 p-4" data-shield={s.id} data-status={s.status}>
              <span className="mt-0.5 [&_svg]:size-5">{ICON[s.status]}</span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2"><b className="text-[14.5px]">{s.name}</b><Pill tone={TONE[s.status]}>{LABEL[s.status]}</Pill></div>
                <p className="text-[13.5px]">{s.summary}</p>
                {s.detail && <p className="text-[12.5px] text-muted">{s.detail}</p>}
                {s.action && (s.action.to ? <Link className="text-[13px] font-medium text-accent underline" to={s.action.to}>{s.action.label}</Link> : <button type="button" className="text-[13px] font-medium text-accent underline" onClick={async () => { await s.action!.run?.(); await check() }}>{s.action.label}</button>)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
