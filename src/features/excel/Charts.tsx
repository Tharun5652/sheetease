// Charts inserted on a sheet (Insert → Chart). They read the sheet live; Excel exports carry them
// as pictures made by chartToPng() on a "Charts" sheet.
import { Download, Trash2 } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import type { ChartSpec, Sheet, Workbook } from '@/types'
export { CHART_COLORS, chartData, chartToPng }
import { CHART_COLORS, chartData, chartToPng } from '@/engines/chartimage'
import { useEditor } from '@/store/editor'
import { deliver } from '@/services/files'

export function ChartsPanel({ sheet, wb }: { sheet: Sheet; wb: Workbook }) {
  if (!sheet.charts?.length) return null
  return (
    <div className="no-print flex gap-3 overflow-x-auto border-t border-line bg-bg/60 p-3" aria-label="Charts">
      {sheet.charts.map((c) => (
        <figure key={c.id} className="w-[440px] max-w-[88vw] shrink-0 rounded-2xl border border-line bg-surface p-3" data-testid="chart">
          <figcaption className="mb-1 flex items-center gap-2">
            <span className="flex-1 truncate text-[14px] font-semibold">{c.title}</span>
            <button type="button" className="btn-plain !h-7 !px-2" aria-label="Download chart as picture" onClick={async () => { const b = await chartToPng(sheet, c, wb); if (b) void deliver(b, `${c.title || 'chart'}.png`) }}><Download className="size-3.5" /></button>
            <button type="button" className="btn-plain !h-7 !px-2 text-danger" aria-label="Delete chart" onClick={() => useEditor.getState().updateSheet((s) => ({ ...s, charts: (s.charts ?? []).filter((x) => x.id !== c.id) }), 'Delete chart')}><Trash2 className="size-3.5" /></button>
          </figcaption>
          <div className="h-[230px]"><ChartView sheet={sheet} spec={c} wb={wb} /></div>
        </figure>
      ))}
    </div>
  )
}

function ChartView({ sheet, spec, wb }: { sheet: Sheet; spec: ChartSpec; wb: Workbook }) {
  const { rows, series } = chartData(sheet, spec, wb)
  const axis = { stroke: 'currentColor', strokeOpacity: 0.35, fontSize: 11 }
  const grid = <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
  const legend = series.length > 1 ? <Legend wrapperStyle={{ fontSize: 12 }} /> : null
  if (spec.type === 'pie' || spec.type === 'doughnut') {
    const name = series[0]?.name ?? ''
    return (
      <ResponsiveContainer>
        <PieChart>
          <Pie data={rows} dataKey={name} nameKey="label" innerRadius={spec.type === 'doughnut' ? '55%' : 0} outerRadius="85%" stroke="var(--surface)" strokeWidth={2}>
            {rows.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
          </Pie>
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    )
  }
  if (spec.type === 'scatter') {
    return (
      <ResponsiveContainer>
        <ScatterChart>
          {grid}
          <XAxis dataKey="x" type="number" name={sheet.columns.find((c) => c.id === spec.labelColId)?.name} {...axis} />
          <YAxis dataKey={series[0]?.name} type="number" {...axis} />
          <Tooltip />
          <Scatter data={rows} fill={CHART_COLORS[0]} />
        </ScatterChart>
      </ResponsiveContainer>
    )
  }
  const Chart = spec.type === 'line' ? LineChart : spec.type === 'area' ? AreaChart : BarChart
  return (
    <ResponsiveContainer>
      <Chart data={rows} layout={spec.type === 'bar' ? 'vertical' : 'horizontal'} margin={{ left: 4, right: 8, top: 6, bottom: 0 }}>
        {grid}
        {spec.type === 'bar' ? <><XAxis type="number" {...axis} /><YAxis type="category" dataKey="label" width={90} {...axis} /></> : <><XAxis dataKey="label" {...axis} /><YAxis {...axis} width={48} /></>}
        <Tooltip />
        {legend}
        {series.map((s, i) => spec.type === 'line' ? <Line key={s.id} dataKey={s.name} stroke={CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={2} dot={{ r: 3 }} /> : spec.type === 'area' ? <Area key={s.id} dataKey={s.name} stroke={CHART_COLORS[i % CHART_COLORS.length]} fill={CHART_COLORS[i % CHART_COLORS.length]} fillOpacity={0.2} strokeWidth={2} /> : <Bar key={s.id} dataKey={s.name} fill={CHART_COLORS[i % CHART_COLORS.length]} radius={[4, 4, 0, 0]} />)}
      </Chart>
    </ResponsiveContainer>
  )
}
