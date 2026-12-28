import { BarChart3, Table2 } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { GlassSelect } from '@/components/shared/Select'
import { db } from '@/database/db'
import { localDay } from '@/database/repo'
import { analyse, forChart, PERIODS, periodRange, type Bucket, type Measure, type Period } from '@/engines/analytics'
import { formatValue, isRowNumber } from '@/engines/formula'
import { insightsFor } from '@/engines/insights'
import { Empty, PageHeader, Stat } from '@/components/shared/ui'
import { resolvedTheme, useUI } from '@/store/ui'

const COUNT = '__count'
const AGGS: { value: Measure; label: string }[] = [{ value: 'sum', label: 'Total' }, { value: 'average', label: 'Average' }, { value: 'min', label: 'Smallest' }, { value: 'max', label: 'Largest' }, { value: 'count', label: 'Number of records' }]
const BUCKETS: { value: Bucket; label: string }[] = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]

export default function Analytics() {
  const [params, setParams] = useSearchParams()
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).reverse().sortBy('updatedAt'), [], [])
  const wid = params.get('w') ?? workbooks[0]?.id ?? null
  const wb = workbooks.find((w) => w.id === wid)
  const [sid, setSid] = useState<string | null>(null)
  const sheet = wb?.sheets.find((s) => s.id === sid) ?? wb?.sheets[0]
  const nums = sheet?.columns.filter((c) => c.type === 'number' || c.type === 'currency' || (c.type === 'formula' && !isRowNumber(c))) ?? []
  const groups = sheet?.columns.filter((c) => ['select', 'text', 'date', 'checkbox', 'barcode'].includes(c.type)) ?? []
  const [measure, setMeasure] = useState<string | null>(null)
  const [group, setGroup] = useState<string | null>(null)
  const [agg, setAgg] = useState<Measure>('sum')
  const [bucket, setBucket] = useState<Bucket | null>(null)
  const [period, setPeriod] = useState<Period>('all')
  const [custom, setCustom] = useState({ from: localDay(), to: localDay() })
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const m = measure === COUNT ? null : nums.find((c) => c.id === measure) ?? nums.find((c) => c.type === 'formula' && c.total !== false) ?? nums[0] ?? null
  const g = groups.find((c) => c.id === group) ?? groups.find((c) => c.type === 'select') ?? groups[0]
  // The period uses the date being grouped by, or the sheet's first date column.
  const dateCol = g?.type === 'date' ? g : sheet?.columns.find((c) => c.type === 'date')
  const dark = resolvedTheme(useUI((s) => s.theme)) === 'dark'
  const ink = dark ? '#FFF0DC' : '#28090C'
  const bar = dark ? '#E08A8F' : '#790B13'
  const how: Measure = m ? agg : 'count'
  const range = useMemo(() => (dateCol && period !== 'all' ? { column: dateCol, ...(period === 'custom' ? custom : periodRange(period)!) } : null), [dateCol, period, custom])
  const isDate = g?.type === 'date'
  // Without a choice, dates are put together so the chart stays readable.
  const by = useMemo<Bucket>(() => {
    if (bucket || !sheet || !g || !isDate) return bucket ?? 'day'
    const days = new Set(sheet.rows.map((r) => String(r.cells[g.id] ?? '').slice(0, 10)))
    return days.size > 45 ? 'month' : 'day'
  }, [bucket, sheet, g, isDate])
  const result = useMemo(() => (sheet && g ? analyse(sheet, wb, { group: g, measure: m, agg: how, bucket: by, range }) : null), [sheet, wb, g, m, how, by, range])
  const all = result?.groups ?? []
  const data = result ? forChart(result, isDate, how) : []
  const top = all.reduce<(typeof all)[number] | null>((a, x) => (!a || x.value > a.value ? x : a), null)
  const showCount = how === 'count'
  const fmt = (v: number) => (m && !showCount ? formatValue(v, m) : v.toLocaleString('en-IN'))
  const what = !m || showCount ? 'Records' : how === 'sum' ? m.name : `${AGGS.find((x) => x.value === how)!.label} of ${m.name}`
  const totalLabel = !m || showCount ? 'Records counted' : how === 'sum' ? (/^total\b/i.test(m.name) ? m.name : `Total ${m.name}`) : what
  const insights = useMemo(() => (sheet ? insightsFor(sheet, wb) : []), [sheet, wb])

  return (
    <div>
      <PageHeader eyebrow="Analytics" title="See what your records say" subtitle="Charts and summaries update as you add records. Everything is calculated on this device." />
      {!wb || !sheet ? <Empty icon={<BarChart3 />} title="No data yet">Add records to a workbook to see charts here.</Empty> : (
        <>
          <div className="mb-6 flex flex-wrap gap-3">
            <GlassSelect label="Workbook" className="w-full sm:w-64" value={wid} onValueChange={(v) => { if (v) { params.set('w', v); setParams(params); setSid(null); setMeasure(null); setGroup(null); setBucket(null); setPeriod('all') } }} options={workbooks.map((w) => ({ value: w.id, label: w.name }))} />
            {wb.sheets.length > 1 && <GlassSelect label="Sheet" className="w-full sm:w-48" value={sheet.id} onValueChange={(v) => { setSid(v); setMeasure(null); setGroup(null); setBucket(null); setPeriod('all') }} options={wb.sheets.map((s) => ({ value: s.id, label: s.name }))} />}
            <GlassSelect label="Measure" className="w-full sm:w-52" value={m?.id ?? COUNT} onValueChange={(v) => setMeasure(v)} options={[{ value: COUNT, label: 'Number of records' }, ...nums.map((c) => ({ value: c.id, label: c.name }))]} />
            <GlassSelect label="Group by" className="w-full sm:w-52" value={g?.id ?? null} onValueChange={setGroup} options={groups.map((c) => ({ value: c.id, label: c.name }))} />
            {m && <GlassSelect label="Show" className="w-full sm:w-48" value={agg} onValueChange={(v) => v && setAgg(v as Measure)} options={AGGS} />}
            {isDate && <GlassSelect label="Dates by" className="w-full sm:w-40" value={by} onValueChange={(v) => v && setBucket(v as Bucket)} options={BUCKETS} />}
            {dateCol && <GlassSelect label="Period" className="w-full sm:w-56" value={period} onValueChange={(v) => v && setPeriod(v as Period)} options={PERIODS} />}
            {dateCol && period === 'custom' && (
              <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] text-muted">From<input type="date" className="field" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom((c) => ({ from: e.target.value, to: c.to < e.target.value ? e.target.value : c.to }))} /></label>
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] text-muted">To<input type="date" className="field" value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom((c) => ({ to: e.target.value, from: c.from > e.target.value ? e.target.value : c.from }))} /></label>
              </div>
            )}
          </div>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Records" value={(result?.records ?? 0).toLocaleString('en-IN')} hint={range ? `of ${sheet.rows.length.toLocaleString('en-IN')} in the sheet` : undefined} />
            <Stat label={totalLabel} value={fmt(result?.total ?? 0)} />
            <Stat label="Groups" value={all.length} />
            <Stat label={isDate ? 'Highest' : `Top ${g?.name ?? ''}`} value={<span className="text-[18px]">{top?.name ?? '—'}</span>} hint={top ? fmt(top.value) : undefined} />
          </div>
          {!!result?.errors && <p className="mb-4 text-[13px] text-warning">{result.errors} cell{result.errors > 1 ? 's' : ''} in “{m?.name}” show{result.errors > 1 ? '' : 's'} an error and {result.errors > 1 ? 'are' : 'is'} not counted. Excel Doctor can find {result.errors > 1 ? 'them' : 'it'}.</p>}
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="panel p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="font-semibold">{what} by {g?.name}</h2>
                <AdaptiveTabs<'chart' | 'table'> aria-label="View" size="sm" value={view} onValueChange={setView} options={[{ value: 'chart', label: 'Chart', icon: <BarChart3 /> }, { value: 'table', label: 'Table', icon: <Table2 /> }]} />
              </div>
              {!g || !data.length ? <p className="py-10 text-center text-muted">{range ? 'No records in this period.' : 'Not enough data to chart.'}</p> : view === 'table' ? (
                <table className="w-full text-[14px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-2">{g.name}</th><th className="py-2 text-right">{what}</th></tr></thead><tbody className="divide-y divide-line">{all.map((d) => <tr key={d.key}><td className="py-2">{d.name}</td><td className="py-2 text-right tabular-nums">{fmt(d.value)}</td></tr>)}</tbody></table>
              ) : (
                <div className="h-80" role="img" aria-label={`${what} by ${g.name}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    {isDate ? (
                      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke={ink} strokeOpacity={0.08} />
                        <XAxis dataKey="name" tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => Number(v).toLocaleString('en-IN')} />
                        <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ stroke: ink, strokeOpacity: 0.2 }} contentStyle={{ background: dark ? '#2f070b' : '#FFFAF3', border: '1px solid rgba(121,11,19,.15)', borderRadius: 12, color: ink }} />
                        <Line type="monotone" dataKey="value" name={what} stroke={bar} strokeWidth={2} dot={{ r: 4, fill: bar, stroke: dark ? '#2f070b' : '#FFFAF3', strokeWidth: 2 }} isAnimationActive />
                      </LineChart>
                    ) : (
                      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke={ink} strokeOpacity={0.08} />
                        <XAxis dataKey="name" tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={(v) => (String(v).length > 12 ? `${String(v).slice(0, 11)}…` : String(v))} />
                        <YAxis tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => Number(v).toLocaleString('en-IN')} />
                        <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ fill: ink, fillOpacity: 0.05 }} contentStyle={{ background: dark ? '#2f070b' : '#FFFAF3', border: '1px solid rgba(121,11,19,.15)', borderRadius: 12, color: ink }} />
                        <Bar dataKey="value" name={what} fill={bar} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </section>
            <aside className="space-y-2">
              <p className="font-semibold">Smart insights</p>
              {insights.map((s, i) => <div key={i} className="panel p-3.5"><p className="text-[14px] font-medium">{s.title}</p><p className="text-[13px] text-muted">{s.detail}</p></div>)}
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
