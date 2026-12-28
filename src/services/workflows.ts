// High-level actions shared by the UI, the command centre and automation recipes.
import { db } from '@/database/db'
import { addAttachment, attachmentValue, createWorkbook, localDay, logActivity, saveWorkbook, snapshot } from '@/database/repo'
import { workbookToXlsx, xlsxToSheets } from '@/engines/excel'
import { csvToSheet, sheetToCsv } from '@/engines/csv'
import { workbookToPdf } from '@/engines/pdf'
import { createBackup } from '@/engines/backup'
import { applyFixes, diagnose } from '@/engines/doctor'
import { computeSheet } from '@/engines/formula'
import type { ExportProfile, Recipe, RecipeStep, Sheet, Workbook } from '@/types'
import { deliver } from './files'
import { uid } from '@/utils/id'
import { useEditor } from '@/store/editor'
import { useUI } from '@/store/ui'
import { track } from './telemetry'

const loadPhoto = (id: string) => db.attachments.get(id)
const stamp = () => localDay()

export async function exportXlsx(wb: Workbook, opts: { profile?: ExportProfile; how?: 'download' | 'share'; onProgress?: (d: number, t: number) => void; signal?: AbortSignal; record?: boolean } = {}) {
  const blob = await workbookToXlsx(wb, { profile: opts.profile, loadPhoto, onProgress: opts.onProgress, signal: opts.signal })
  await deliver(blob, `${wb.name} ${stamp()}.xlsx`, opts.how)
  track('export_xlsx')
  if (opts.record !== false) await logActivity('Exported Excel', wb.name + (opts.profile ? ` · ${opts.profile.name}` : ''), wb.id, { type: 'export-xlsx', profileId: opts.profile?.id })
  return blob
}

export async function exportPdf(wb: Workbook, opts: { profile?: ExportProfile; how?: 'download' | 'share'; record?: boolean } = {}) {
  const blob = await workbookToPdf(wb, { profile: opts.profile, loadPhoto })
  await deliver(blob, `${wb.name} ${stamp()}.pdf`, opts.how)
  track('export_pdf')
  if (opts.record !== false) await logActivity('Exported PDF', wb.name, wb.id, { type: 'export-pdf', profileId: opts.profile?.id })
  return blob
}

export async function exportCsv(wb: Workbook, sheet: Sheet, record = true) {
  const blob = new Blob([sheetToCsv(sheet, undefined, wb)], { type: 'text/csv;charset=utf-8' })
  await deliver(blob, `${wb.name} - ${sheet.name} ${stamp()}.csv`)
  track('export_csv')
  if (record) await logActivity('Exported CSV', `${wb.name} · ${sheet.name}`, wb.id, { type: 'export-csv' })
}

export async function backupNow(pass?: string) {
  const { blob, summary } = await createBackup(pass)
  await deliver(blob, `SheetEase backup ${stamp()}${pass ? ' (encrypted)' : ''}.sheetease`)
  useUI.getState().set({ lastBackupAt: Date.now() })
  track('backup')
  await logActivity('Created backup', `${summary.workbooks} workbooks · ${summary.photos} photos${pass ? ' · encrypted' : ''}`, undefined, { type: 'backup' })
  return summary
}

/** Import a spreadsheet as a new workbook. The original file is kept untouched alongside it. */
export async function importSpreadsheet(file: File) {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.xls')) throw new Error('Old .xls files are not supported. Open the file in Excel or LibreOffice and save it as .xlsx first.')
  let sheets: Sheet[]
  let warnings: string[]
  let images: Awaited<ReturnType<typeof xlsxToSheets>>['images'] = []
  let names: Awaited<ReturnType<typeof xlsxToSheets>>['names'] = []
  if (lower.endsWith('.csv') || file.type === 'text/csv') {
    if (file.size > 30 * 1024 * 1024) throw new Error('This CSV file is larger than 30 MB.')
    const r = csvToSheet(await file.text(), file.name.replace(/\.csv$/i, ''))
    sheets = [r.sheet]
    warnings = r.warnings
  } else {
    const r = await xlsxToSheets(file)
    sheets = r.sheets
    warnings = r.warnings
    images = r.images
    names = r.names
  }
  const wb = await createWorkbook(file.name.replace(/\.(xlsx|xlsm|csv)$/i, ''), sheets, { importWarnings: warnings, emoji: '📥', ...(names.length ? { names } : {}) })
  const original = await addAttachment({ workbookId: wb.id, name: file.name, type: file.type || 'application/octet-stream', size: file.size, blob: file, kind: 'original-file' })
  for (const im of images) {
    const sheet = wb.sheets[im.sheetIndex]
    const row = sheet.rows[im.rowIndex]
    const col = sheet.columns[im.colIndex]
    if (!row || !col) continue
    const att = await addAttachment({ workbookId: wb.id, rowId: row.id, name: `${col.name}.${im.blob.type.split('/')[1] ?? 'jpg'}`, type: im.blob.type, size: im.blob.size, blob: im.blob, kind: 'photo' })
    const prev = typeof row.cells[col.id] === 'string' && String(row.cells[col.id]).startsWith('att:') ? String(row.cells[col.id]) + '|' : ''
    row.cells[col.id] = prev + attachmentValue([att.id])
  }
  const final = { ...wb, sourceFileId: original.id }
  await db.workbooks.put(final)
  track('import')
  await logActivity('Imported', `${file.name} · ${sheets.reduce((n, s) => n + s.rows.length, 0)} rows`, wb.id)
  return { wb: final, warnings }
}

// ---------- Teach Once recipes ----------

export const STEP_LABEL: Record<RecipeStep['type'], string> = {
  snapshot: 'Save a version',
  doctor: 'Run Excel Doctor and apply safe fixes',
  sort: 'Sort records',
  'filter-today': 'Keep only today’s records in the export',
  'export-xlsx': 'Export Excel (.xlsx)',
  'export-csv': 'Export CSV',
  'export-pdf': 'Export PDF report',
  backup: 'Create a workspace backup',
}

export async function runRecipe(recipe: Recipe, workbookId: string | null, log: (line: string) => void) {
  track('recipe_run')
  const lines: string[] = []
  const say = (s: string) => { lines.push(s); log(s) }
  // Edits still waiting to be saved in the open workbook come first.
  await useEditor.getState().flush()
  let wb = workbookId ? await db.workbooks.get(workbookId) : undefined
  // "Only today's records" narrows the exports, never the saved workbook.
  let only: { columnId: string; day: string } | null = null
  const view = () => {
    const f = only
    return f ? { ...wb!, sheets: wb!.sheets.map((s) => (s.columns.some((c) => c.id === f.columnId) ? { ...s, rows: s.rows.filter((r) => String(r.cells[f.columnId] ?? '').slice(0, 10) === f.day) } : s)) } : wb!
  }
  const needColumn = (id: string) => {
    if (!wb!.sheets.some((s) => s.columns.some((c) => c.id === id))) throw new Error('The column this step uses is not in the workbook any more. Edit the recipe and choose a column.')
  }
  let ok = true
  try {
    for (const step of recipe.steps) {
      if (step.type !== 'backup' && !wb) throw new Error('Choose a workbook for this recipe.')
      switch (step.type) {
        case 'snapshot':
          await snapshot(wb!, step.label ?? `Recipe: ${recipe.name}`)
          say('Saved a version in Version History.')
          break
        case 'doctor': {
          let fixed = 0
          const sheets = wb!.sheets.map((s) => {
            const safe = diagnose(s, wb).filter((i) => i.fix && 'value' in i.fix && ['whitespace', 'type', 'option'].includes(i.kind))
            fixed += safe.length
            return safe.length ? applyFixes(s, safe) : s
          })
          if (fixed) {
            await snapshot(wb!, 'Before recipe fixes')
            wb = { ...wb!, sheets, updatedAt: Date.now() }
            await saveWorkbook(wb)
          }
          const remaining = wb!.sheets.reduce((n, s) => n + diagnose(s, wb).filter((i) => i.severity === 'error').length, 0)
          say(`Excel Doctor applied ${fixed} safe fix${fixed === 1 ? '' : 'es'}; ${remaining} problem${remaining === 1 ? '' : 's'} need${remaining === 1 ? 's' : ''} a person.`)
          break
        }
        case 'sort': {
          needColumn(step.columnId)
          wb = { ...wb!, sheets: wb!.sheets.map((s) => sortSheet(s, step.columnId, step.dir, wb)) }
          await saveWorkbook(wb)
          say('Sorted the records.')
          break
        }
        case 'filter-today': {
          needColumn(step.columnId)
          only = { columnId: step.columnId, day: localDay() }
          say(`Kept today’s records for the following exports (${view().sheets.reduce((n, s) => n + s.rows.length, 0)}). The workbook itself is unchanged.`)
          break
        }
        case 'export-xlsx': {
          const profile = step.profileId ? await db.profiles.get(step.profileId) : undefined
          await exportXlsx(view(), { profile, record: false })
          say('Exported the Excel file.')
          break
        }
        case 'export-pdf': {
          const profile = step.profileId ? await db.profiles.get(step.profileId) : undefined
          await exportPdf(view(), { profile, record: false })
          say('Exported the PDF report.')
          break
        }
        case 'export-csv':
          for (const s of view().sheets) await exportCsv(view(), s, false)
          say('Exported CSV.')
          break
        case 'backup': {
          const s = await backupNow()
          say(`Backed up ${s.workbooks} workbooks and ${s.photos} photos.`)
          break
        }
      }
    }
  } catch (e) {
    ok = false
    say(`Stopped: ${(e as Error).message}`)
  }
  await db.recipeRuns.put({ id: uid('run'), recipeId: recipe.id, at: Date.now(), ok, log: lines })
  await db.recipes.update(recipe.id, { lastRunAt: Date.now(), runs: (recipe.runs ?? 0) + 1 })
  await logActivity(ok ? 'Ran automation' : 'Automation stopped', recipe.name, workbookId ?? undefined)
  return ok
}

export function sortSheet(s: Sheet, columnId: string, dir: 'asc' | 'desc', wb?: Workbook): Sheet {
  const ci = s.columns.findIndex((c) => c.id === columnId)
  if (ci < 0) return s
  const { values } = computeSheet(s, wb)
  const order = s.rows.map((r, i) => ({ r, v: values[i][ci] }))
  order.sort((a, b) => {
    const x = a.v, y = b.v
    if (x === null || x === '') return 1
    if (y === null || y === '') return -1
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' })
    return dir === 'asc' ? c : -c
  })
  return { ...s, rows: order.map((o) => o.r) }
}
