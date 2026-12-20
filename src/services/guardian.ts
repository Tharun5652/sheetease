// Guardian: health checks that look at the real state of this device and the user's workbooks.
// Every check reports what it measured; when something cannot be measured it says "unavailable"
// instead of guessing.
import { db, storageEstimate } from '@/database/db'
import { computeSheet, isError } from '@/engines/formula'
import { neutralise } from '@/engines/csv'
import { useEditor } from '@/store/editor'
import { effectiveMode, recommendMode, useUI } from '@/store/ui'
import { telemetryState } from '@/services/telemetry'
import { api } from '@/services/api'
import { formatBytes, timeAgo } from '@/utils/id'

export type ShieldStatus = 'ok' | 'warn' | 'alert' | 'off' | 'unavailable'
export interface Shield { id: string; name: string; status: ShieldStatus; summary: string; detail?: string; action?: { label: string; to?: string; run?: () => Promise<void> | void } }

const DAY = 86_400_000
/** Cap the work a scan does so it stays quick on big workspaces. */
const SCAN_ROW_LIMIT = 50_000

export async function runShields(): Promise<Shield[]> {
  const ui = useUI.getState()
  const ed = useEditor.getState()
  const out: Shield[] = []
  const workbooks = (await db.workbooks.toArray()).filter((w) => !w.deletedAt)

  // AutoSave
  out.push(ed.saveError
    ? { id: 'autosave', name: 'AutoSave Shield', status: 'alert', summary: 'The latest changes could not be saved', detail: `${ed.saveError} SheetEase keeps retrying every few seconds. Export a copy to be safe.` }
    : { id: 'autosave', name: 'AutoSave Shield', status: 'ok', summary: ed.wb ? (ed.dirty ? 'Saving your latest change…' : ed.lastSavedAt ? `Saved ${timeAgo(ed.lastSavedAt)}` : 'Open workbook is saved') : 'Every change is saved on this device within a second', detail: 'Changes are written to this device’s storage 0.4 s after you stop typing, and again when you switch tabs or close the app.' })

  // Formula and Duplicate scans (bounded)
  let rows = 0, errors = 0, circular = 0, dupSheets = 0, dupRows = 0, scanned = 0
  const errorPlaces: string[] = []
  for (const wb of workbooks) {
    for (const sh of wb.sheets) {
      if (rows + sh.rows.length > SCAN_ROW_LIMIT) continue
      rows += sh.rows.length
      scanned++
      if (sh.columns.some((c) => c.formula) || sh.rows.some((r) => Object.values(r.cells).some((v) => typeof v === 'string' && v.startsWith('=')))) {
        try {
          const { values } = computeSheet(sh, wb)
          let here = 0
          for (const r of values) for (const v of r) if (isError(v)) { here++; if (v === '#CIRC!') circular++ }
          if (here) { errors += here; if (errorPlaces.length < 4) errorPlaces.push(`${wb.name} › ${sh.name} (${here})`) }
        } catch { /* a sheet that cannot be calculated is reported by Excel Doctor */ }
      }
      const seen = new Set<string>()
      let d = 0
      for (const r of sh.rows) {
        const vals = sh.columns.map((c) => r.cells[c.id]).filter((v) => v !== null && v !== undefined && v !== '')
        if (vals.length < 2) continue
        const key = JSON.stringify(vals)
        if (seen.has(key)) d++; else seen.add(key)
      }
      if (d) { dupSheets++; dupRows += d }
    }
  }
  const partial = rows >= SCAN_ROW_LIMIT ? ` (checked the first ${SCAN_ROW_LIMIT.toLocaleString()} rows)` : ''
  out.push(errors
    ? { id: 'formula', name: 'Formula Shield', status: circular ? 'alert' : 'warn', summary: `${errors} formula error${errors > 1 ? 's' : ''}${circular ? `, ${circular} circular` : ''}`, detail: `Found in ${errorPlaces.join(', ')}${partial}. Excel Doctor explains each error and how to fix it.`, action: { label: 'Open Excel Doctor', to: '/app/doctor' } }
    : { id: 'formula', name: 'Formula Shield', status: 'ok', summary: 'No formula errors found', detail: `${scanned} sheet${scanned === 1 ? '' : 's'} checked${partial}. Circular references are stopped before they can freeze the app.` })
  out.push(dupRows
    ? { id: 'duplicates', name: 'Duplicate Shield', status: 'warn', summary: `${dupRows} repeated record${dupRows > 1 ? 's' : ''} in ${dupSheets} sheet${dupSheets > 1 ? 's' : ''}`, detail: 'Rows whose filled cells are exactly the same as an earlier row. Use Data → Remove duplicates to review them.', action: { label: 'Open Excel Doctor', to: '/app/doctor' } }
    : { id: 'duplicates', name: 'Duplicate Shield', status: 'ok', summary: 'No repeated records', detail: `Checked ${rows.toLocaleString()} rows${partial}.` })

  // Storage
  try {
    const est = await storageEstimate()
    if (!est.quota) out.push({ id: 'storage', name: 'Storage Shield', status: 'unavailable', summary: 'This browser does not report storage space' })
    else {
      const pct = (est.usage / est.quota) * 100
      out.push({
        id: 'storage', name: 'Storage Shield', status: pct > 85 ? 'alert' : pct > 60 || !est.persisted ? 'warn' : 'ok',
        summary: `${formatBytes(est.usage)} used of ${formatBytes(est.quota)} available (${pct.toFixed(pct < 1 ? 2 : 0)}%)`,
        detail: est.persisted ? 'Storage is marked persistent: the browser will not clear it to free space.' : 'Storage is not marked persistent yet, so the browser could clear it when the device is very low on space. Allow it below, and keep backups.',
        action: est.persisted ? undefined : { label: 'Keep my data', run: async () => { const { requestPersistence } = await import('@/database/db'); await requestPersistence() } },
      })
    }
  } catch { out.push({ id: 'storage', name: 'Storage Shield', status: 'unavailable', summary: 'Storage space could not be read' }) }

  // Privacy
  const consent = telemetryState().consent
  out.push({ id: 'privacy', name: 'Privacy Shield', status: ui.privacyShield ? 'ok' : 'off', summary: ui.privacyShield ? 'Confidential columns are blurred on screen' : 'Off: confidential columns are shown normally', detail: `Anonymous usage counts: ${consent === 'granted' ? 'shared (counts only, never content)' : 'not shared'}. Workbooks, photos and AI chats never leave this device unless you turn on sync.`, action: { label: 'Privacy settings', to: '/app/settings' } })

  // Export
  const safe = neutralise('=HYPERLINK("http://x")') !== '=HYPERLINK("http://x")' && neutralise('42') === '42'
  out.push({ id: 'export', name: 'Export Shield', status: safe ? 'ok' : 'alert', summary: safe ? 'CSV exports neutralise formula injection' : 'CSV safety check failed', detail: 'Cells that start with = + - @ are written as text in CSV so a spreadsheet program cannot run them. File names are cleaned before download.' })

  // Recovery
  const versions = await db.versions.count()
  const last = ui.lastBackupAt
  out.push({
    id: 'recovery', name: 'Recovery Shield', status: !last ? 'warn' : Date.now() - last > 7 * DAY ? 'warn' : 'ok',
    summary: last ? `Last backup ${timeAgo(last)}` : 'No backup file yet',
    detail: `${versions} saved version${versions === 1 ? '' : 's'} in Version History. Undo keeps the last 100 changes of the open workbook. A backup file protects you if this device is lost or the browser data is cleared.`,
    action: { label: 'Make a backup', to: '/app/backups' },
  })

  // Performance
  const rec = recommendMode()
  const mode = effectiveMode(ui.perfMode)
  const biggest = workbooks.flatMap((w) => w.sheets.map((s) => s.rows.length)).reduce((a, b) => Math.max(a, b), 0)
  out.push({
    id: 'performance', name: 'Performance Shield', status: biggest > 30_000 && mode !== 'lite' ? 'warn' : 'ok',
    summary: `${modeLabel(mode)} mode${ui.perfMode === 'auto' ? ' (automatic)' : ''}`,
    detail: `Recommended for this device: ${modeLabel(rec.mode)}${rec.reasons.length ? ` — ${rec.reasons.join(', ')}` : ''}. Largest sheet: ${biggest.toLocaleString()} rows${biggest > 30_000 ? '; Lite mode keeps scrolling smooth on very large sheets' : ''}.`,
  })

  // Connection
  if (mode === 'offline') out.push({ id: 'connection', name: 'Connection Shield', status: 'off', summary: 'Offline mode: no internet use', detail: 'Everything you do is saved on this device. Cloud sync, accounts and community features wait until you leave Offline mode.' })
  else if (!navigator.onLine) out.push({ id: 'connection', name: 'Connection Shield', status: 'warn', summary: 'No internet connection', detail: 'You can keep working; changes stay on this device and sync later.' })
  else {
    const t0 = performance.now()
    try {
      await api('/health')
      out.push({ id: 'connection', name: 'Connection Shield', status: 'ok', summary: `SheetEase server reachable (${Math.round(performance.now() - t0)} ms)` })
    } catch {
      out.push({ id: 'connection', name: 'Connection Shield', status: 'unavailable', summary: 'The SheetEase server could not be reached', detail: 'Local features keep working. Accounts, sync and community need the server.' })
    }
  }

  // Cost
  try {
    const cfg = await api<{ costShield?: { paused: boolean; reason?: string } }>('/config')
    out.push(cfg.costShield?.paused
      ? { id: 'cost', name: 'Cost Shield', status: 'warn', summary: 'Cloud saves are paused for today', detail: cfg.costShield.reason }
      : { id: 'cost', name: 'Cost Shield', status: 'ok', summary: 'Within the free plan', detail: 'SheetEase runs on free plans only. If daily cloud use nears the free limit, cloud saves pause until the next day instead of costing money; your work stays on your device.' })
  } catch {
    out.push({ id: 'cost', name: 'Cost Shield', status: 'unavailable', summary: 'Server status unavailable', detail: 'SheetEase never turns on paid services by itself.' })
  }
  return out
}

export const modeLabel = (m: string) => ({ ultra: 'Ultra', balanced: 'Balanced', lite: 'Lite', offline: 'Offline', auto: 'Automatic' } as Record<string, string>)[m] ?? m

export const MODE_INFO: Record<string, string> = {
  auto: 'Picks Ultra, Balanced or Lite from this device’s memory, processor, connection and motion settings.',
  ultra: 'All glass effects and animations. On-device AI is offered when the browser supports WebGPU.',
  balanced: 'All features with standard effects. Good for most phones and laptops.',
  lite: 'No blur or animations, and photos are saved smaller (quality up to 60%). Best for older phones and very large sheets.',
  offline: 'Lite, plus no internet use at all: no sync, accounts or community until you switch back.',
}
