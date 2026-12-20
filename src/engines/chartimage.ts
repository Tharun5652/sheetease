// Chart data and a canvas renderer shared by the charts panel and the Excel/PDF exports.
import type { ChartSpec, Sheet, Workbook } from '@/types'
import { computeSheet, formatValue } from '@/engines/formula'

export const CHART_COLORS = ['#790B13', '#C9A26B', '#A83B43', '#3D5A80', '#6B8F71', '#450609']

export function chartData(sheet: Sheet, spec: ChartSpec, wb?: Workbook) {
  const { values } = computeSheet(sheet, wb)
  const li = sheet.columns.findIndex((c) => c.id === spec.labelColId)
  const series = spec.seriesColIds.map((id) => ({ id, i: sheet.columns.findIndex((c) => c.id === id), name: sheet.columns.find((c) => c.id === id)?.name ?? '' })).filter((s) => s.i >= 0)
  const rows = values.map((r) => {
    const o: Record<string, string | number | null> = { label: li >= 0 ? formatValue(r[li], sheet.columns[li]) || '(blank)' : '' }
    if (li >= 0 && typeof r[li] === 'number') o.x = r[li] as number
    for (const s of series) o[s.name] = typeof r[s.i] === 'number' ? (r[s.i] as number) : null
    return o
  })
  // Pie and doughnut charts add up repeated labels.
  if (spec.type === 'pie' || spec.type === 'doughnut') {
    const name = series[0]?.name ?? ''
    const sums = new Map<string, number>()
    for (const r of rows) if (typeof r[name] === 'number') sums.set(String(r.label), (sums.get(String(r.label)) ?? 0) + (r[name] as number))
    return { rows: [...sums].map(([label, v]) => ({ label, [name]: v })), series }
  }
  return { rows, series }
}

/** Draw a chart into a PNG without the page (for Excel and PDF exports). */
export async function chartToPng(sheet: Sheet, spec: ChartSpec, wb?: Workbook, w = 720, h = 420): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined') return null
  const canvas: OffscreenCanvas | HTMLCanvasElement = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = canvas.getContext('2d') as CanvasRenderingContext2D | null
  if (!g) return null
  const { rows, series } = chartData(sheet, spec, wb)
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#28090C'; g.font = '600 20px sans-serif'; g.fillText(spec.title, 20, 32)
  const pad = { l: 70, r: 20, t: 56, b: 56 }
  const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b
  g.font = '12px sans-serif'
  if (spec.type === 'pie' || spec.type === 'doughnut') {
    const name = series[0]?.name ?? ''
    const total = rows.reduce((s, r) => s + (Number(r[name]) || 0), 0) || 1
    let a = -Math.PI / 2
    const cx = pad.l + ph / 2, cy = pad.t + ph / 2, rad = ph / 2
    rows.forEach((r, i) => {
      const v = Number(r[name]) || 0
      const b = a + (v / total) * Math.PI * 2
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, rad, a, b); g.closePath()
      g.fillStyle = CHART_COLORS[i % CHART_COLORS.length]; g.fill(); g.strokeStyle = '#FFFFFF'; g.lineWidth = 2; g.stroke()
      a = b
      g.fillStyle = CHART_COLORS[i % CHART_COLORS.length]; g.fillRect(cx + rad + 30, pad.t + i * 20, 12, 12)
      g.fillStyle = '#28090C'; g.fillText(`${r.label} — ${v} (${Math.round((v / total) * 100)}%)`, cx + rad + 48, pad.t + i * 20 + 11)
    })
    if (spec.type === 'doughnut') { g.beginPath(); g.arc(cx, cy, rad * 0.55, 0, Math.PI * 2); g.fillStyle = '#FFFFFF'; g.fill() }
  } else {
    const vals = rows.flatMap((r) => series.map((s) => Number(r[s.name]) || 0))
    const max = Math.max(0, ...vals), min = Math.min(0, ...vals)
    const span = max - min || 1
    const y = (v: number) => pad.t + ph - ((v - min) / span) * ph
    g.strokeStyle = '#E7D4BE'; g.lineWidth = 1
    for (let k = 0; k <= 4; k++) { const v = min + (span * k) / 4; const yy = y(v); g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(pad.l + pw, yy); g.stroke(); g.fillStyle = '#6b5557'; g.fillText(Number(v.toPrecision(4)).toLocaleString('en-IN'), 8, yy + 4) }
    const n = Math.max(1, rows.length)
    if (spec.type === 'scatter') {
      const xs = rows.map((r) => Number(r.x) || 0); const xmin = Math.min(...xs), xmax = Math.max(...xs); const xs_ = xmax - xmin || 1
      rows.forEach((r) => { g.beginPath(); g.arc(pad.l + ((Number(r.x) - xmin) / xs_) * pw, y(Number(r[series[0]?.name]) || 0), 5, 0, Math.PI * 2); g.fillStyle = CHART_COLORS[0]; g.fill() })
    } else if (spec.type === 'line' || spec.type === 'area') {
      series.forEach((s, si) => {
        g.beginPath()
        rows.forEach((r, i) => { const xx = pad.l + (pw * (i + 0.5)) / n; const yy = y(Number(r[s.name]) || 0); if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy) })
        g.strokeStyle = CHART_COLORS[si % CHART_COLORS.length]; g.lineWidth = 2.5; g.stroke()
        if (spec.type === 'area') { g.lineTo(pad.l + (pw * (n - 0.5)) / n, y(0)); g.lineTo(pad.l + pw * 0.5 / n, y(0)); g.closePath(); g.globalAlpha = 0.18; g.fillStyle = CHART_COLORS[si % CHART_COLORS.length]; g.fill(); g.globalAlpha = 1 }
      })
    } else {
      const band = pw / n, bw = (band * 0.7) / Math.max(1, series.length)
      rows.forEach((r, i) => series.forEach((s, si) => {
        const v = Number(r[s.name]) || 0
        g.fillStyle = CHART_COLORS[si % CHART_COLORS.length]
        g.fillRect(pad.l + band * i + band * 0.15 + bw * si, Math.min(y(v), y(0)), bw - 2, Math.abs(y(v) - y(0)))
      }))
    }
    g.fillStyle = '#6b5557'
    rows.forEach((r, i) => { if (n <= 24 || i % Math.ceil(n / 24) === 0) { g.save(); g.translate(pad.l + (pw * (i + 0.5)) / n, pad.t + ph + 14); g.rotate(n > 8 ? -0.5 : 0); g.textAlign = n > 8 ? 'right' : 'center'; g.fillText(String(r.label).slice(0, 18), 0, 0); g.restore() } })
    series.forEach((s, si) => { g.fillStyle = CHART_COLORS[si % CHART_COLORS.length]; g.fillRect(w - 160, 18 + si * 18, 12, 12); g.fillStyle = '#28090C'; g.fillText(s.name.slice(0, 20), w - 142, 29 + si * 18) })
  }
  return 'convertToBlob' in canvas ? canvas.convertToBlob({ type: 'image/png' }) : new Promise((res) => (canvas as HTMLCanvasElement).toBlob((b) => res(b), 'image/png'))
}
