// Pure workbook changes for the assistant. Each takes a workbook and a validated plan and returns
// the changed copy plus a preview of what will happen. Nothing is saved here (see execute.ts), so
// every change can be shown first, tested in isolation and undone from the version saved before it.
import type { CellValue, ChartSpec, Column, PageSetup, Row, Sheet, Workbook } from '@/types'
import { newColumn, newRow, newSheet } from '@/database/repo'
import { computeSheet, formatValue, isError } from '@/engines/formula'
import { applyStyle, deleteColumnsKeepingRefs, deleteRowsKeepingRefs, insertRows, newCondRule } from '@/engines/sheetformat'
import { TEMPLATES } from '@/engines/templates'
import { sheetFromDescription } from '@/engines/assistant'
import { designSheet, templateFor } from '@/engines/designer'
import { buildPivot, type PivotSpec } from '@/engines/pivot'
import { colLetter, uid } from '@/utils/id'
import type { Plan } from './intent'

export interface Preview {
  title: string
  lines: string[]
  /** Up to five rows of the result, already formatted. */
  sample?: { headers: string[]; rows: string[][] }
  /** Set for changes that remove data; the UI then asks for explicit confirmation. */
  danger?: string
}
export interface Change { next: Workbook; preview: Preview; sheetId: string }
export class PlanError extends Error {}

const MARGIN_PRESETS: Record<string, PageSetup['margins']> = {
  normal: { top: 0.75, bottom: 0.75, left: 0.7, right: 0.7, header: 0.3, footer: 0.3 },
  narrow: { top: 0.75, bottom: 0.75, left: 0.25, right: 0.25, header: 0.3, footer: 0.3 },
  wide: { top: 1, bottom: 1, left: 1, right: 1, header: 0.5, footer: 0.5 },
  assignment: { top: 1, bottom: 1, left: 1.5, right: 1, header: 0.5, footer: 0.5 },
}
const DEFAULT_PAGE: PageSetup = { paper: 'A4', orientation: 'portrait', margins: MARGIN_PRESETS.normal, fit: 'none', scale: 100, printTitles: true, gridlines: false }
const pageOf = (s: Sheet): PageSetup => ({ ...DEFAULT_PAGE, ...(s.page ?? {}), margins: { ...DEFAULT_PAGE.margins, ...(s.page?.margins ?? {}) } })

const numeric = (c?: Column) => !!c && ['number', 'currency', 'formula'].includes(c.type)
const isBlank = (v: CellValue | undefined) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function withSheet(wb: Workbook, sheetId: string, fn: (s: Sheet) => Sheet): Workbook {
  return { ...wb, sheets: wb.sheets.map((s) => (s.id === sheetId ? fn(s) : s)) }
}
export function sampleOf(sheet: Sheet, wb?: Workbook, n = 5): Preview['sample'] {
  const cols = sheet.columns.filter((c) => !c.hidden)
  const comp = computeSheet(sheet, wb)
  const idx = cols.map((c) => sheet.columns.indexOf(c))
  return { headers: cols.map((c) => c.name), rows: comp.values.slice(0, n).map((r) => idx.map((i) => formatValue(r[i], sheet.columns[i]))) }
}
function col(sheet: Sheet, id: unknown, what = 'column'): Column {
  const c = sheet.columns.find((x) => x.id === id)
  if (!c) throw new PlanError(`I couldn't find that ${what} in “${sheet.name}”.`)
  return c
}
function validSheetName(name: string, wb: Workbook, except?: string) {
  const n = name.trim()
  if (!n || n.length > 31 || /[[\]:*?/\\]/.test(n)) throw new PlanError('Sheet names need 1–31 characters and cannot use [ ] : * ? / \\')
  if (wb.sheets.some((s) => s.id !== except && s.name.toLowerCase() === n.toLowerCase())) throw new PlanError(`There is already a sheet called “${n}”.`)
  return n
}
function renameInFormulas(wb: Workbook, from: RegExp, to: string): Workbook {
  const fix = (v: CellValue) => (typeof v === 'string' && v.startsWith('=') ? v.replace(from, to) : v)
  return { ...wb, sheets: wb.sheets.map((s) => ({ ...s, columns: s.columns.map((c) => (c.formula ? { ...c, formula: String(fix(c.formula)) } : c)), rows: s.rows.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, fix(v)])) })) })) }
}

// ---------- new workbooks ----------
function gstInvoice(): Sheet[] {
  const qty = newColumn('Quantity', 'number', { required: true, min: 0 })
  const rate = newColumn('Rate', 'currency', { required: true, min: 0 })
  const gst = newColumn('GST %', 'number', { defaultValue: 18, min: 0, max: 28 })
  const cols: Column[] = [newColumn('Item', 'text', { required: true }), newColumn('HSN/SAC', 'text'), qty, rate,
    newColumn('Taxable value', 'formula', { formula: '=[Quantity]*[Rate]', total: true }), gst,
    newColumn('GST amount', 'formula', { formula: '=[Taxable value]*[GST %]/100', total: true }),
    newColumn('Total', 'formula', { formula: '=[Taxable value]+[GST amount]', total: true })]
  return [{ ...newSheet('Invoice', cols, [newRow({})]), showTotals: true, page: { ...DEFAULT_PAGE, margins: MARGIN_PRESETS.wide, centerH: true, fit: 'width', title: 'Your business name', subtitle: 'Tax invoice', signatures: ['Authorised signatory'], footer: { center: 'Thank you for your business' } } }]
}
function assignment(): Sheet[] {
  const cols: Column[] = [newColumn('Q. No', 'number'), newColumn('Question', 'longtext', { required: true }), newColumn('Answer', 'longtext'), newColumn('Marks', 'number', { total: true })]
  return [{ ...newSheet('Assignment', cols, [newRow({})]), showTotals: true, page: { ...DEFAULT_PAGE, margins: MARGIN_PRESETS.assignment, fit: 'width', title: 'Assignment title', subtitle: 'Student name · USN · Department · Subject · Semester · Faculty · Submission date', footer: { center: 'Page &[Page] of &[Pages]' }, signatures: ['Student signature', 'Faculty signature'] } }]
}
export function newWorkbookFor(plan: Plan, now = new Date()): { name: string; sheets: Sheet[]; templateId?: string; preview: Preview } {
  const kind = String(plan.params.kind ?? 'custom')
  // Columns the person named are what they get, even when a ready template has the same subject.
  const designed = plan.params.description ? designSheet(String(plan.params.description)) : undefined
  const month = now.toLocaleString('en-IN', { month: 'long', year: 'numeric' })
  let name: string, sheets: Sheet[], templateId: string | undefined
  if (designed && designed.asked >= 2 && kind !== 'gst-invoice' && kind !== 'assignment') {
    name = designed.name; sheets = [newSheet(designed.name.slice(0, 30), designed.columns, Array.from({ length: Math.max(1, designed.rows) }, () => newRow({})))]
  } else if (kind === 'gst-invoice') { name = 'GST invoice'; sheets = gstInvoice() }
  else if (kind === 'assignment') { name = 'Assignment'; sheets = assignment() }
  else if (kind !== 'custom' && TEMPLATES.some((t) => t.id === kind)) {
    const t = TEMPLATES.find((x) => x.id === kind)!
    name = plan.params.period === 'monthly' ? `${t.name} – ${month}` : t.name
    sheets = t.build(); templateId = t.id
  } else if (designed?.columns.length) {
    const t = TEMPLATES.find((x) => x.id === templateFor(designed))
    if (t) { name = t.name; sheets = t.build(); templateId = t.id }
    else { name = designed.name; sheets = [newSheet(designed.name.slice(0, 30), designed.columns, Array.from({ length: Math.max(1, designed.rows) }, () => newRow({})))] }
  } else {
    const d = sheetFromDescription(String(plan.params.columns ? `sheet with ${plan.params.columns}` : plan.params.description ?? 'New sheet'))
    if (d.template) { const t = TEMPLATES.find((x) => x.id === d.template)!; name = t.name; sheets = t.build(); templateId = t.id }
    else { name = d.name; sheets = [newSheet('Sheet 1', d.columns, [newRow({})])] }
  }
  const s = sheets[0]
  return { name, sheets, templateId, preview: { title: `Create “${name}”`, lines: [`${sheets.length} sheet${sheets.length > 1 ? 's' : ''}: ${sheets.map((x) => x.name).join(', ')}`, `Columns: ${s.columns.map((c) => c.name + (c.formula ? ` (${c.formula})` : '')).join(', ')}`, s.page?.title ? `Page layout ready for printing: ${s.page.paper}, ${s.page.orientation}` : ''].filter(Boolean), sample: { headers: s.columns.map((c) => c.name), rows: [] } } }
}

// ---------- changes to an open workbook ----------
export function transform(plan: Plan, wb: Workbook, sheetId: string): Change {
  const a = plan.action
  if (!a) throw new PlanError('Nothing to do.')
  const sheet = wb.sheets.find((s) => s.id === sheetId)
  if (!sheet) throw new PlanError('That sheet no longer exists.')
  if (sheet.protection?.on && !['set_margins', 'set_orientation', 'set_paper', 'create_chart'].includes(a.id)) throw new PlanError(`“${sheet.name}” is protected. Unprotect it in Review → Protect first.`)
  const p = plan.params
  const done = (next: Workbook, title: string, lines: string[], danger?: string, sid = sheetId): Change => {
    const ns = next.sheets.find((s) => s.id === sid)
    return { next, sheetId: sid, preview: { title, lines, danger, sample: ns ? sampleOf(ns, next) : undefined } }
  }
  switch (a.id) {
    case 'add_sheet': {
      const name = validSheetName(String(p.name ?? `Sheet ${wb.sheets.length + 1}`), wb)
      const s = newSheet(name, [newColumn('Item'), newColumn('Quantity', 'number'), newColumn('Notes')])
      return done({ ...wb, sheets: [...wb.sheets, s] }, `Add the sheet “${name}”`, ['A new empty sheet with Item, Quantity and Notes columns.'], undefined, s.id)
    }
    case 'rename_sheet': {
      const name = validSheetName(String(p.name ?? ''), wb, sheetId)
      let next = withSheet(wb, sheetId, (s) => ({ ...s, name }))
      next = renameInFormulas(next, new RegExp(`'${escapeRe(sheet.name)}'!|\\b${escapeRe(sheet.name)}!`, 'g'), /\s/.test(name) ? `'${name}'!` : `${name}!`)
      return done(next, `Rename “${sheet.name}” to “${name}”`, ['Formulas that point at this sheet are updated.'])
    }
    case 'delete_sheet': {
      if (wb.sheets.length < 2) throw new PlanError('A workbook needs at least one sheet, so this one can’t be deleted.')
      const rest = wb.sheets.filter((s) => s.id !== sheetId)
      return done({ ...wb, sheets: rest }, `Delete the sheet “${sheet.name}”`, [`${sheet.rows.length} records and ${sheet.columns.length} columns will be removed.`, 'A version is saved first, so you can restore it from History.'], `Deletes “${sheet.name}” and its ${sheet.rows.length} records.`, rest[0].id)
    }
    case 'add_column': {
      const name = String(p.name ?? '').trim()
      if (!name || name.length > 60) throw new PlanError('Give the new column a name (up to 60 characters).')
      if (sheet.columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new PlanError(`There is already a column called “${name}”.`)
      const c = newColumn(name, (p.type as Column['type']) ?? 'text')
      return done(withSheet(wb, sheetId, (s) => ({ ...s, columns: [...s.columns, c] })), `Add the column “${name}”`, [`Kind of value: ${c.type}.`])
    }
    case 'delete_column': {
      const c = col(sheet, p.column)
      const filled = sheet.rows.filter((r) => !isBlank(r.cells[c.id])).length
      const usedBy = sheet.columns.filter((x) => x.formula?.includes(`[${c.name}]`)).map((x) => x.name)
      return done(deleteColumnsKeepingRefs(wb, sheetId, [c.id]), `Delete the column “${c.name}”`, [`${filled} filled cells will be removed.`, usedBy.length ? `Used by: ${usedBy.join(', ')} — those formulas will show #REF!.` : 'No other column uses it.'], `Deletes “${c.name}” and ${filled} values.`)
    }
    case 'rename_column': {
      const c = col(sheet, p.column)
      const name = String(p.name ?? '').trim()
      if (!name) throw new PlanError('What should the new heading be?')
      if (sheet.columns.some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) throw new PlanError(`There is already a column called “${name}”.`)
      let next = withSheet(wb, sheetId, (s) => ({ ...s, columns: s.columns.map((x) => (x.id === c.id ? { ...x, name } : x)) }))
      next = renameInFormulas(next, new RegExp(`\\[${escapeRe(c.name)}\\]`, 'g'), `[${name}]`)
      return done(next, `Rename “${c.name}” to “${name}”`, ['Formulas that use this column are updated.'])
    }
    case 'add_rows': {
      const n = Math.max(1, Math.min(500, Number(p.count) || 1))
      return done(insertRows(wb, sheetId, sheet.rows.length, Array.from({ length: n }, () => newRow({}))), `Add ${n} empty row${n > 1 ? 's' : ''}`, [`At the end of “${sheet.name}”.`])
    }
    case 'delete_blank_rows': {
      const blank = sheet.rows.filter((r) => sheet.columns.every((c) => c.type === 'formula' || isBlank(r.cells[c.id])))
      if (!blank.length) throw new PlanError('There are no completely empty rows.')
      return done(deleteRowsKeepingRefs(wb, sheetId, blank.map((r) => r.id)), `Delete ${blank.length} empty row${blank.length > 1 ? 's' : ''}`, ['Only rows with no values at all are removed.'], `Removes ${blank.length} empty rows.`)
    }
    case 'sort': {
      const c = col(sheet, p.column)
      const ci = sheet.columns.indexOf(c)
      const vals = computeSheet(sheet, wb).values
      const order = sheet.rows.map((r, i) => ({ r, v: vals[i]?.[ci] }))
      const dir = p.order === 'desc' ? -1 : 1
      order.sort((x, y) => {
        const a1 = x.v, b1 = y.v
        if (isBlank(a1 as CellValue) && isBlank(b1 as CellValue)) return 0
        if (isBlank(a1 as CellValue)) return 1
        if (isBlank(b1 as CellValue)) return -1
        if (typeof a1 === 'number' && typeof b1 === 'number') return (a1 - b1) * dir
        return String(a1).localeCompare(String(b1), undefined, { numeric: true, sensitivity: 'base' }) * dir
      })
      return done(withSheet(wb, sheetId, (s) => ({ ...s, rows: order.map((o) => o.r) })), `Sort by “${c.name}”, ${dir > 0 ? 'smallest first' : 'largest first'}`, [`${sheet.rows.length} records are reordered; each record stays together.`])
    }
    case 'total_column': {
      const c = col(sheet, p.column)
      if (!numeric(c)) throw new PlanError(`“${c.name}” holds ${c.type}, not numbers, so it can’t be totalled.`)
      const next = withSheet(wb, sheetId, (s) => ({ ...s, showTotals: true, columns: s.columns.map((x) => (x.id === c.id ? { ...x, total: true } : x)) }))
      const ns = next.sheets.find((s) => s.id === sheetId)!
      const total = computeSheet(ns, next).totals[ns.columns.findIndex((x) => x.id === c.id)]
      return done(next, `Total of “${c.name}”`, [`Total: ${formatValue(total ?? 0, c)} (calculated by the formula engine over ${sheet.rows.length} records).`, 'The totals row now shows it.'])
    }
    case 'summarise': {
      const by = col(sheet, p.label, 'column to group by')
      const y = p.column ? col(sheet, p.column) : undefined
      const agg = (y ? String(p.agg ?? 'sum') : 'count') as PivotSpec['agg']
      if (y && agg !== 'count' && !numeric(y)) throw new PlanError(`“${y.name}” has no numbers to add up.`)
      const made = buildPivot(sheet, { rowColId: by.id, valueColId: y?.id, agg }, wb)
      const taken = new Set(wb.sheets.map((s) => s.name.toLowerCase()))
      const base = `${by.name} summary`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28)
      let name = base
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} ${i}`
      return done({ ...wb, sheets: [...wb.sheets, { ...made, name }] }, `Add a summary by ${by.name}`, [`${made.rows.length} ${by.name} value${made.rows.length === 1 ? '' : 's'}, with the ${agg === 'sum' ? 'total' : agg} of ${y?.name ?? 'records'} for each.`, `It is a new sheet called “${name}”. Your records do not change.`], undefined, made.id)
    }
    case 'rank_column': {
      const c = col(sheet, p.column, 'number column')
      if (!numeric(c)) throw new PlanError(`“${c.name}” has no numbers to rank.`)
      const letter = colLetter(sheet.columns.indexOf(c))
      let name = 'Rank'
      for (let i = 2; sheet.columns.some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `Rank ${i}`
      const f = `=IF([${c.name}]="","",RANK([${c.name}],${letter}:${letter}))`
      const next = withSheet(wb, sheetId, (s) => ({ ...s, columns: [...s.columns, newColumn(name, 'formula', { formula: f, total: false })] }))
      return done(next, `Rank by ${c.name}`, ['1 is the highest. Equal values share a rank.', 'It updates by itself when values change.'])
    }
    case 'add_formula_column': {
      const f = String(p.formula ?? '')
      if (!/^=/.test(f)) throw new PlanError('I need a formula such as =[Quantity]*[Price].')
      for (const ref of f.match(/\[[^\]]+\]/g) ?? []) if (!sheet.columns.some((c) => `[${c.name}]` === ref)) throw new PlanError(`The formula uses ${ref}, which isn’t a column here.`)
      const name = String(p.name ?? 'Amount')
      const c = newColumn(name, 'formula', { formula: f, total: true })
      const next = withSheet(wb, sheetId, (s) => ({ ...s, columns: [...s.columns, c] }))
      const ns = next.sheets.find((s) => s.id === sheetId)!
      const vals = computeSheet(ns, next).values.map((r) => r[ns.columns.length - 1])
      const errs = vals.filter((v) => isError(v)).length
      return done(next, `Add the calculated column “${name}”`, [`Formula on every row: ${f}`, errs ? `${errs} rows give an error; check those values.` : 'Checked: no errors on the current rows.'])
    }
    case 'apply_gst': {
      const c = col(sheet, p.column, 'amount column')
      if (!numeric(c)) throw new PlanError(`“${c.name}” isn’t a number column, so GST can’t be applied to it.`)
      const rate = Number(p.rate)
      if (!(rate > 0 && rate <= 100)) throw new PlanError('The GST rate should be between 0 and 100%.')
      const existing = sheet.columns.find((x) => x.type === 'formula' && /\b(c|s|i)?gst\b/i.test(x.name))
      if (existing) throw new PlanError(`“${sheet.name}” already calculates GST in “${existing.name}”${sheet.columns.some((x) => /gst\s*%/i.test(x.name)) ? '. Change the GST % on each row to change the rate' : ''}. Adding it again would charge GST twice.`)
      const gstName = `GST ${rate}%`
      if (sheet.columns.some((x) => x.name === gstName)) throw new PlanError(`“${gstName}” is already there.`)
      const g = newColumn(gstName, 'formula', { formula: `=[${c.name}]*${rate}/100`, total: true })
      const t = newColumn(sheet.columns.some((x) => x.name === 'Total with GST') ? `Total with GST ${rate}%` : 'Total with GST', 'formula', { formula: `=[${c.name}]+[${gstName}]`, total: true })
      const next = withSheet(wb, sheetId, (s) => ({ ...s, showTotals: true, columns: [...s.columns, g, t] }))
      return done(next, `Add ${rate}% GST on “${c.name}”`, [`${gstName} = ${c.name} × ${rate}%`, `${t.name} = ${c.name} + ${gstName}`, rate === 18 ? 'Within a state this is 9% CGST + 9% SGST.' : `Within a state this splits equally into CGST and SGST (${rate / 2}% each).`])
    }
    case 'find_duplicates': {
      const c = col(sheet, p.column)
      const seen = new Map<string, number>()
      for (const r of sheet.rows) { const v = r.cells[c.id]; if (!isBlank(v)) { const k = String(v).trim().toLowerCase(); seen.set(k, (seen.get(k) ?? 0) + 1) } }
      const dupes = [...seen.values()].filter((n) => n > 1).reduce((s, n) => s + n, 0)
      return done(withSheet(wb, sheetId, (s) => ({ ...s, conditional: [...(s.conditional ?? []), newCondRule([c.id], 'duplicate')] })), `Highlight duplicates in “${c.name}”`, [dupes ? `${dupes} cells share a value with another row and will be highlighted.` : 'No duplicates right now; new ones will be highlighted as you type.', 'Nothing is deleted.'])
    }
    case 'remove_duplicates': {
      const c = col(sheet, p.column)
      const seen = new Set<string>()
      const drop: string[] = []
      for (const r of sheet.rows) { const v = r.cells[c.id]; if (isBlank(v)) continue; const k = String(v).trim().toLowerCase(); if (seen.has(k)) drop.push(r.id); else seen.add(k) }
      if (!drop.length) throw new PlanError(`No repeated values in “${c.name}”.`)
      return done(deleteRowsKeepingRefs(wb, sheetId, drop), `Remove ${drop.length} duplicate record${drop.length > 1 ? 's' : ''}`, [`Keeps the first record for each “${c.name}” value.`], `Deletes ${drop.length} records.`)
    }
    case 'clean_data': {
      let trimmed = 0, converted = 0
      const rows: Row[] = sheet.rows.map((r) => {
        const cells = { ...r.cells }
        for (const c of sheet.columns) {
          const v = cells[c.id]
          if (typeof v !== 'string' || v.startsWith('=')) continue
          const t = v.replace(/\s+/g, ' ').trim()
          if ((c.type === 'number' || c.type === 'currency') && /^[-₹$]?\s*[\d,]+(\.\d+)?$/.test(t)) { cells[c.id] = Number(t.replace(/[₹$,\s]/g, '')); converted++; continue }
          if (t !== v) { cells[c.id] = t; trimmed++ }
        }
        return { ...r, cells }
      })
      if (!trimmed && !converted) throw new PlanError('The data is already clean: no extra spaces or numbers stored as text.')
      return done(withSheet(wb, sheetId, (s) => ({ ...s, rows })), 'Clean the data', [`${trimmed} cells lose extra spaces.`, `${converted} numbers stored as text become real numbers.`])
    }
    case 'highlight_values': {
      const c = col(sheet, p.column)
      const v = Number(p.value)
      if (!Number.isFinite(v)) throw new PlanError('Which value should I compare with?')
      const op = p.op === 'less' ? 'less' : p.op === 'equal' ? 'equal' : 'greater'
      return done(withSheet(wb, sheetId, (s) => ({ ...s, conditional: [...(s.conditional ?? []), newCondRule([c.id], op, String(v))] })), `Highlight “${c.name}” ${op === 'less' ? 'below' : op === 'equal' ? 'equal to' : 'above'} ${v}`, ['Colours change automatically when values change.'])
    }
    case 'format_column': {
      const c = col(sheet, p.column)
      const fmt = p.as === 'percent' ? '0.00%' : p.as === 'date' ? 'dd-mm-yyyy' : p.as === 'currency' ? '"₹"#,##0.00' : '#,##0.00'
      const next = withSheet(wb, sheetId, (s) => applyStyle(s, { rowIds: s.rows.map((r) => r.id), colIds: [c.id] }, { numFmt: fmt }))
      return done(next, `Show “${c.name}” as ${p.as}`, [`Number format ${fmt}. Values are not changed.`])
    }
    case 'bold_header':
      return done(withSheet(wb, sheetId, (s) => applyStyle(s, { rowIds: [], colIds: s.columns.map((c) => c.id) }, { bold: true, fill: '#790B13', color: '#FFF0DC' }, true)), 'Style the heading row', ['Bold, SheetEase burgundy with cream text. Exported to Excel too.'])
    case 'freeze_header': {
      const n = Math.max(0, Math.min(5, Number(p.columns) || 0))
      return done(withSheet(wb, sheetId, (s) => ({ ...s, frozenColumns: n })), n ? `Freeze the heading row and ${n} column${n > 1 ? 's' : ''}` : 'Keep the heading row visible', ['The heading row always stays at the top while you scroll.', n ? `The first ${n} column${n > 1 ? 's stay' : ' stays'} visible when scrolling sideways.` : ''].filter(Boolean))
    }
    case 'set_margins': {
      const m = p.margins as { preset?: string; inches?: number } | undefined
      const margins = m?.inches ? { ...pageOf(sheet).margins, top: m.inches, bottom: m.inches, left: m.inches, right: m.inches } : MARGIN_PRESETS[m?.preset ?? 'normal'] ?? MARGIN_PRESETS.normal
      const label = m?.inches ? `${m.inches}" on every side` : m?.preset === 'assignment' ? 'assignment (1.5" left for binding, 1" elsewhere)' : `${m?.preset ?? 'normal'}`
      return done(withSheet(wb, sheetId, (s) => ({ ...s, page: { ...pageOf(s), margins } })), `Set margins: ${label}`, [`Top ${margins.top}", bottom ${margins.bottom}", left ${margins.left}", right ${margins.right}".`, 'Used for printing, PDF and Excel export.'])
    }
    case 'set_orientation': {
      const o = p.orientation === 'portrait' ? 'portrait' : 'landscape'
      return done(withSheet(wb, sheetId, (s) => ({ ...s, page: { ...pageOf(s), orientation: o } })), `Print in ${o}`, ['Used for printing, PDF and Excel export.'])
    }
    case 'set_paper': {
      const paper = String(p.paper) as PageSetup['paper']
      if (!['A4', 'A3', 'A5', 'Letter', 'Legal'].includes(paper)) throw new PlanError('Paper size can be A4, A3, A5, Letter or Legal.')
      return done(withSheet(wb, sheetId, (s) => ({ ...s, page: { ...pageOf(s), paper } })), `Use ${paper} paper`, ['Used for printing, PDF and Excel export.'])
    }
    case 'create_chart': {
      const y = col(sheet, p.column, 'number column')
      if (!numeric(y)) throw new PlanError(`“${y.name}” has no numbers to chart.`)
      const x = p.label ? col(sheet, p.label, 'label column') : undefined
      if (!x) throw new PlanError('Which column has the labels (for example the product names)?')
      const spec: ChartSpec = { id: uid('ch'), type: (p.type as ChartSpec['type']) ?? 'column', title: `${y.name} by ${x.name}`, labelColId: x.id, seriesColIds: [y.id], createdAt: Date.now() }
      return done(withSheet(wb, sheetId, (s) => ({ ...s, charts: [...(s.charts ?? []), spec] })), `Add a ${spec.type} chart: ${spec.title}`, ['It appears under the sheet and is exported to Excel and PDF.'])
    }
  }
  throw new PlanError(`“${a.title}” doesn’t change the workbook.`)
}
