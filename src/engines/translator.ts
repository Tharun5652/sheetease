// Excel Translator: translates a sheet's headings, choices and text cells between English, Hindi
// and Kannada. The built-in glossary works instantly and offline; text it doesn't know can be
// sent to the optional on-device translation model. Numbers, dates, formulas, phone numbers,
// emails, barcodes and photos are never changed.
import type { CellValue, Column, Sheet } from '@/types'
import { uid } from '@/utils/id'
import { detectLang, glossaryTranslate, type Lang } from './glossary'

export interface TranslateOptions { to: Lang; from?: Lang | null; headers: boolean; cells: boolean; output: 'copy' | 'columns' }
export interface TranslateResult { sheet: Sheet; translated: number; unknown: string[] }
type Ai = (texts: string[], from: Lang, to: Lang) => Promise<string[]>

const SKIP: Column['type'][] = ['number', 'currency', 'date', 'formula', 'photo', 'phone', 'email', 'barcode', 'checkbox']
const isText = (v: CellValue): v is string => typeof v === 'string' && v.trim() !== '' && !v.startsWith('att:') && !v.startsWith('=') && !/^[\d\s.,₹%:/-]+$/.test(v)

/** Every distinct piece of text the translation would touch. */
export function textsToTranslate(sheet: Sheet, o: TranslateOptions): string[] {
  const set = new Set<string>()
  for (const c of sheet.columns) {
    if (o.headers) set.add(c.name)
    if (!o.cells || SKIP.includes(c.type)) continue
    c.options?.forEach((x) => set.add(x))
    for (const r of sheet.rows) { const v = r.cells[c.id]; if (isText(v)) set.add(v) }
  }
  return [...set].filter((t) => { const l = o.from ?? detectLang(t); return l !== null && l !== o.to })
}

export async function translateSheet(sheet: Sheet, o: TranslateOptions, ai?: Ai, suffix = ''): Promise<TranslateResult> {
  const texts = textsToTranslate(sheet, o)
  const map = new Map<string, string>()
  const unknown: string[] = []
  for (const t of texts) {
    const g = glossaryTranslate(t, o.to, o.from)
    if (g !== null) map.set(t, g)
    else unknown.push(t)
  }
  if (ai && unknown.length) {
    // Group by source language so the model gets the right one.
    const byLang = new Map<Lang, string[]>()
    for (const t of unknown) { const l = o.from ?? detectLang(t) ?? 'en'; byLang.set(l, [...(byLang.get(l) ?? []), t]) }
    for (const [from, list] of byLang) {
      const out = await ai(list, from, o.to)
      list.forEach((t, i) => map.set(t, out[i] ?? t))
    }
    unknown.length = 0
  }
  const tr = (t: string) => map.get(t) ?? t
  const translateCell = (c: Column, v: CellValue): CellValue => (!o.cells || SKIP.includes(c.type) || !isText(v) ? v : tr(v))

  if (o.output === 'copy') {
    const idMap = new Map(sheet.columns.map((c) => [c.id, uid('c')]))
    const columns = sheet.columns.map((c) => ({
      ...c, id: idMap.get(c.id)!, name: o.headers ? tr(c.name) : c.name,
      options: c.options && o.cells && !SKIP.includes(c.type) ? c.options.map(tr) : c.options,
      // Row formulas refer to columns by name: rename the references too.
      formula: c.formula && o.headers ? c.formula.replace(/\[([^\]]+)\]/g, (_, n: string) => `[${tr(n)}]`) : c.formula,
      showIf: c.showIf ? { columnId: idMap.get(c.showIf.columnId) ?? c.showIf.columnId, equals: o.cells ? tr(c.showIf.equals) : c.showIf.equals } : c.showIf,
    }))
    const rows = sheet.rows.map((r) => ({ ...r, id: uid('r'), cells: Object.fromEntries(sheet.columns.map((c) => [idMap.get(c.id)!, translateCell(c, r.cells[c.id] ?? null)])) }))
    return { sheet: { ...sheet, id: uid('s'), name: `${sheet.name}${suffix}`, columns, rows }, translated: map.size, unknown }
  }
  // Add a translated column next to each text column that changes.
  const columns: Column[] = []
  const added = new Map<string, string>()
  for (const c of sheet.columns) {
    columns.push(c)
    const changes = o.cells && !SKIP.includes(c.type) && sheet.rows.some((r) => { const v = r.cells[c.id]; return isText(v) && tr(v) !== v })
    if (changes) {
      const id = uid('c')
      added.set(c.id, id)
      columns.push({ id, name: `${o.headers ? tr(c.name) : c.name}${suffix}`, type: c.type === 'select' ? 'select' : 'text', options: c.options?.map(tr) })
    }
  }
  const rows = sheet.rows.map((r) => {
    const cells = { ...r.cells }
    for (const [src, id] of added) cells[id] = translateCell(sheet.columns.find((c) => c.id === src)!, r.cells[src] ?? null)
    return { ...r, cells }
  })
  return { sheet: { ...sheet, columns, rows }, translated: map.size, unknown }
}

/** Put a template's headings, sheet names and choices into Hindi or Kannada where the glossary knows them. */
export function localiseSheets(sheets: Sheet[], to: Lang): Sheet[] {
  if (to === 'en') return sheets
  const tr = (t: string) => glossaryTranslate(t, to, 'en') ?? t
  return sheets.map((s) => {
    const names = new Map(s.columns.map((c) => [c.name, tr(c.name)]))
    return {
      ...s,
      name: tr(s.name),
      columns: s.columns.map((c) => ({
        ...c,
        name: names.get(c.name)!,
        options: c.options?.map(tr),
        formula: c.formula?.replace(/\[([^\]]+)\]/g, (m, n: string) => (names.has(n) ? `[${names.get(n)}]` : m)),
        showIf: c.showIf ? { ...c.showIf, equals: tr(c.showIf.equals) } : c.showIf,
        defaultValue: typeof c.defaultValue === 'string' && c.options?.includes(c.defaultValue) ? tr(c.defaultValue) : c.defaultValue,
      })),
      rows: s.rows.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, typeof v === 'string' && s.columns.find((c) => c.id === k)?.options?.includes(v) ? tr(v) : v])) })),
    }
  })
}
