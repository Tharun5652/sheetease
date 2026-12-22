import { BarChart3, Table2 } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { GlassSelect } from '@/components/shared/Select'
import { db } from '@/database/db'
import { computeSheet, formatValue } from '@/engines/formula'
import { insightsFor } from '@/engines/insights'
import { Empty, PageHeader, Stat } from '@/components/shared/ui'
import { resolvedTheme, useUI } from '@/store/ui'

export default function Analytics() {
  const [params, setParams] = useSearchParams()
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).reverse().sortBy('updatedAt'), [], [])
  const wid = params.get('w') ?? workbooks[0]?.id ?? null
  const wb = workbooks.find((w) => w.id === wid)
  const [sid, setSid] = useState<string | null>(null)
  const sheet = wb?.sheets.find((s) => s.id === sid) ?? wb?.sheets[0]
  const nums = sheet?.columns.filter((c) => c.type === 'number' || c.type === 'currency' || c.type === 'formula') ?? []
  const groups = sheet?.columns.filter((c) => ['select', 'text', 'date', 'checkbox', 'barcode'].includes(c.type)) ?? []
  const [measure, setMeasure] = useState<string | null>(null)
  const [group, setGroup] = useState<string | null>(null)
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const m = nums.find((c) => c.id === measure) ?? nums.find((c) => c.type === 'formula') ?? nums[0]
  const g = groups.find((c) => c.id === group) ?? groups.find((c) => c.type === 'select') ?? groups[0]
  const dark = resolvedTheme(useUI((s) => s.theme)) === 'dark'
  const ink = dark ? '#FFF0DC' : '#28090C'
  const bar = dark ? '#E08A8F' : '#790B13'

  const data = useMemo(() => {
    if (!sheet || !g) return []
    const { values } = computeSheet(sheet)
    const gi = sheet.columns.indexOf(g)
    const mi = m ? sheet.columns.indexOf(m) : -1
    const map = new Map<string, number>()
    values.forEach((r) => {
      const k = formatValue(r[gi], g) || '(blank)'
      const v = mi >= 0 ? (typeof r[mi] === 'number' ? (r[mi] as number) : 0) : 1
      map.set(k, (map.get(k) ?? 0) + v)
    })
    const out = [...map.entries()].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
    return g.type === 'date' ? out.sort((a, b) => a.name.localeCompare(b.name)) : out.sort((a, b) => b.value - a.value).slice(0, 12)
  }, [sheet, g, m])
  const total = data.reduce((s, d) => s + d.value, 0)
  const fmt = (v: number) => (m ? formatValue(v, m) : String(v))
  const insights = useMemo(() => (sheet ? insightsFor(sheet) : []), [sheet])

  return (
    <div>
      <PageHeader eyebrow="Analytics" title="See what your records say" subtitle="Charts and summaries update as you add records. Everything is calculated on this device." />
      {!wb || !sheet ? <Empty icon={<BarChart3 />} title="No data yet">Add records to a workbook to see charts here.</Empty> : (
        <>
          <div className="mb-6 flex flex-wrap gap-3">
            <GlassSelect label="Workbook" className="w-full sm:w-64" value={wid} onValueChange={(v) => { if (v) { params.set('w', v); setParams(params); setSid(null); setMeasure(null); setGroup(null) } }} options={workbooks.map((w) => ({ value: w.id, label: w.name }))} />
            {wb.sheets.length > 1 && <GlassSelect label="Sheet" className="w-full sm:w-48" value={sheet.id} onValueChange={setSid} options={wb.sheets.map((s) => ({ value: s.id, label: s.name }))} />}
            <GlassSelect label="Measure" className="w-full sm:w-52" value={m?.id ?? '__count'} onValueChange={(v) => setMeasure(v)} options={[{ value: '__count', label: 'Number of records' }, ...nums.map((c) => ({ value: c.id, label: c.name }))]} />
            <GlassSelect label="Group by" className="w-full sm:w-52" value={g?.id ?? null} onValueChange={setGroup} options={groups.map((c) => ({ value: c.id, label: c.name }))} />
          </div>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Records" value={sheet.rows.length} />
            <Stat label={m ? (/^total\b/i.test(m.name) ? m.name : `Total ${m.name}`) : 'Groups'} value={m ? fmt(total) : data.length} />
            <Stat label="Groups" value={data.length} />
            <Stat label={`Top ${g?.name ?? ''}`} value={<span className="text-[18px]">{data[0]?.name ?? '—'}</span>} hint={data[0] ? fmt(data[0].value) : undefined} />
          </div>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="panel p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="font-semibold">{m ? m.name : 'Records'} by {g?.name}</h2>
                <AdaptiveTabs<'chart' | 'table'> aria-label="View" size="sm" value={view} onValueChange={setView} options={[{ value: 'chart', label: 'Chart', icon: <BarChart3 /> }, { value: 'table', label: 'Table', icon: <Table2 /> }]} />
              </div>
              {!g || !data.length ? <p className="py-10 text-center text-muted">Not enough data to chart.</p> : view === 'table' ? (
                <table className="w-full text-[14px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-2">{g.name}</th><th className="py-2 text-right">{m?.name ?? 'Records'}</th></tr></thead><tbody className="divide-y divide-line">{data.map((d) => <tr key={d.name}><td className="py-2">{d.name}</td><td className="py-2 text-right tabular-nums">{fmt(d.value)}</td></tr>)}</tbody></table>
              ) : (
                <div className="h-80" role="img" aria-label={`${m?.name ?? 'Records'} by ${g.name}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    {g.type === 'date' ? (
                      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke={ink} strokeOpacity={0.08} />
                        <XAxis dataKey="name" tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => Number(v).toLocaleString('en-IN')} />
                        <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ stroke: ink, strokeOpacity: 0.2 }} contentStyle={{ background: dark ? '#2f070b' : '#FFFAF3', border: '1px solid rgba(121,11,19,.15)', borderRadius: 12, color: ink }} />
                        <Line type="monotone" dataKey="value" name={m?.name ?? 'Records'} stroke={bar} strokeWidth={2} dot={{ r: 4, fill: bar, stroke: dark ? '#2f070b' : '#FFFAF3', strokeWidth: 2 }} isAnimationActive />
                      </LineChart>
                    ) : (
                      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke={ink} strokeOpacity={0.08} />
                        <XAxis dataKey="name" tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} interval={0} />
                        <YAxis tick={{ fill: ink, fillOpacity: 0.6, fontSize: 12 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => Number(v).toLocaleString('en-IN')} />
                        <Tooltip formatter={(v) => fmt(Number(v))} cursor={{ fill: ink, fillOpacity: 0.05 }} contentStyle={{ background: dark ? '#2f070b' : '#FFFAF3', border: '1px solid rgba(121,11,19,.15)', borderRadius: 12, color: ink }} />
                        <Bar dataKey="value" name={m?.name ?? 'Records'} fill={bar} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive />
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
