// On-device assistant rules: create a sheet from a description, and answer questions about data.
import type { Column, FieldType, Sheet } from '@/types'
import { newColumn } from '@/database/repo'
import { computeSheet, formatValue } from './formula'
import { levenshtein } from './doctor'
import { TEMPLATES } from './templates'
import Decimal from 'decimal.js'

const TYPE_HINTS: [RegExp, FieldType, Partial<Column>?][] = [
  [/\b(date|day|when|dob|deadline|due)\b/i, 'date'],
  [/\b(photo|picture|image|receipt|proof|evidence|selfie)\b/i, 'photo'],
  [/\b(price|rate|cost|amount|mrp|salary|fee|fees|total|balance|paid|value|expense|income|revenue|budget)\b/i, 'currency'],
  [/\b(qty|quantity|count|units|number of|stock|marks|score|age|hours|weight|km)\b/i, 'number'],
  [/\b(phone|mobile|contact number|whatsapp)\b/i, 'phone'],
  [/\b(e-?mail)\b/i, 'email'],
  [/\b(barcode|sku|qr|code)\b/i, 'barcode'],
  [/\b(status|stage|category|type|mode|reason|priority|grade|department|payment)\b/i, 'select'],
  [/\b(present|done|paid\?|completed|approved|yes\/no)\b/i, 'checkbox'],
  [/\b(notes|remarks|comments|description|details|address|feedback)\b/i, 'longtext'],
]
const OPTIONS: [RegExp, string[]][] = [
  [/status|stage/i, ['New', 'In progress', 'Done']],
  [/priority/i, ['High', 'Medium', 'Low']],
  [/payment|mode/i, ['Cash', 'UPI', 'Card', 'Bank transfer']],
  [/reason/i, ['Damaged', 'Expired', 'Returned', 'Other']],
  [/grade/i, ['A', 'B', 'C', 'D']],
  [/category|type/i, ['General', 'Other']],
]

export function sheetFromDescription(text: string): { name: string; columns: Column[]; template?: string } {
  const lower = text.toLowerCase()
  const tmpl = TEMPLATES.find((t) => t.name.toLowerCase().split(/\s+/).filter((w) => w.length > 4).some((w) => lower.includes(w)) && lower.split(/\s+/).length < 6)
  if (tmpl) return { name: tmpl.name, columns: tmpl.build()[0].columns, template: tmpl.id }
  const m = /(?:with|columns?|fields?|including|for)\s*:?\s*(.+)$/i.exec(text)
  const listPart = m ? m[1] : text
  const name = (m ? text.slice(0, m.index) : 'New sheet').replace(/^(create|make|build|i need|track|a|an|the|sheet|spreadsheet|to|for|my)\s+/gi, '').trim() || 'New sheet'
  const parts = listPart.split(/,|\band\b|;|\n|\+/i).map((p) => p.trim().replace(/^(the|a|an|their|its)\s+/i, '')).filter((p) => p && p.length < 40)
  const columns: Column[] = []
  for (const p of parts) {
    const label = p.charAt(0).toUpperCase() + p.slice(1)
    const hint = TYPE_HINTS.find(([re]) => re.test(p))
    const col = newColumn(label, hint?.[1] ?? 'text')
    if (col.type === 'select') col.options = OPTIONS.find(([re]) => re.test(p))?.[1] ?? ['Option 1', 'Option 2']
    if (col.type === 'date' && /^date$/i.test(p)) col.defaultValue = '=TODAY()'
    if (col.type === 'text' && !columns.some((c) => c.required)) col.required = true
    columns.push(col)
  }
  const qty = columns.find((c) => c.type === 'number' && /qty|quantity|units|count/i.test(c.name))
  const price = columns.find((c) => c.type === 'currency' && /price|rate|cost|mrp/i.test(c.name))
  if (qty && price && !columns.some((c) => /^total|amount$/i.test(c.name))) columns.push(newColumn('Total', 'formula', { formula: `=[${qty.name}]*[${price.name}]`, total: true }))
  return { name: name.charAt(0).toUpperCase() + name.slice(1), columns }
}

function findColumn(sheet: Sheet, words: string): Column | undefined {
  const w = words.toLowerCase().trim().replace(/\b(the|of|by|in|for|all|total|column)\b/g, '').trim()
  if (!w) return undefined
  return (
    sheet.columns.find((c) => c.name.toLowerCase() === w) ??
    sheet.columns.find((c) => w.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(w)) ??
    sheet.columns.map((c) => ({ c, d: levenshtein(c.name.toLowerCase(), w) })).sort((a, b) => a.d - b.d).find((x) => x.d <= 2)?.c
  )
}

export interface Answer { text: string; table?: { label: string; value: string }[]; unknown?: boolean }

export function answer(question: string, sheet: Sheet): Answer {
  const q = question.trim().replace(/\?$/, '')
  const { values } = computeSheet(sheet)
  const idx = (c: Column) => sheet.columns.indexOf(c)
  const nums = (c: Column) => values.map((r) => r[idx(c)]).filter((v): v is number => typeof v === 'number')
  const fmt = (n: number, c?: Column) => formatValue(Math.round(n * 100) / 100, c && c.type !== 'formula' ? c : c?.type === 'formula' ? undefined : c)
  let m: RegExpExecArray | null

  if ((m = /^(?:how many|count)\s*(?:records|rows|entries|items)?\s*(?:where|with|have|has|are)?\s*(.*)$/i.exec(q))) {
    const rest = m[1].trim()
    if (!rest) return { text: `There are ${sheet.rows.length} records.` }
    const eq = /^(.+?)\s+(?:is|=|equals|are)\s+(.+)$/i.exec(rest)
    if (eq) {
      const c = findColumn(sheet, eq[1])
      if (c) {
        const n = values.filter((r) => formatValue(r[idx(c)], c).toLowerCase() === eq[2].toLowerCase().trim()).length
        return { text: `${n} record${n === 1 ? '' : 's'} where ${c.name} is “${eq[2]}”.` }
      }
    }
    const needle = rest.toLowerCase()
    const n = values.filter((r) => r.some((v, ci) => formatValue(v, sheet.columns[ci]).toLowerCase().includes(needle))).length
    return { text: `${n} record${n === 1 ? '' : 's'} mention “${rest}”.` }
  }
  if ((m = /^(?:what is the |what's the )?(total|sum|average|avg|mean|highest|max|maximum|lowest|min|minimum)\s+(?:of\s+)?(.+?)(?:\s+by\s+(.+))?$/i.exec(q))) {
    const op = m[1].toLowerCase()
    const c = findColumn(sheet, m[2])
    if (!c) return { text: `I couldn’t find a column called “${m[2]}”. Columns: ${sheet.columns.map((x) => x.name).join(', ')}.` }
    const by = m[3] ? findColumn(sheet, m[3]) : undefined
    const agg = (list: number[]) => {
      if (!list.length) return 0
      if (/total|sum/.test(op)) return list.reduce((s, n) => s.plus(n), new Decimal(0)).toNumber()
      if (/avg|average|mean/.test(op)) return list.reduce((s, n) => s.plus(n), new Decimal(0)).div(list.length).toNumber()
      if (/high|max/.test(op)) return Math.max(...list)
      return Math.min(...list)
    }
    if (by) {
      const groups = new Map<string, number[]>()
      values.forEach((r) => {
        const k = formatValue(r[idx(by)], by) || '(blank)'
        const v = r[idx(c)]
        if (typeof v === 'number') groups.set(k, [...(groups.get(k) ?? []), v])
      })
      const table = [...groups.entries()].map(([k, l]) => ({ label: k, n: agg(l) })).sort((a, b) => b.n - a.n)
      return { text: `${m[1][0].toUpperCase() + m[1].slice(1)} of ${c.name} by ${by.name}:`, table: table.map((t) => ({ label: t.label, value: fmt(t.n, c) })) }
    }
    const list = nums(c)
    if (!list.length) return { text: `${c.name} has no numbers yet.` }
    const v = agg(list)
    if (/high|max|low|min/.test(op)) {
      const ri = values.findIndex((r) => r[idx(c)] === v)
      const label = sheet.columns.find((x) => x.type === 'text')
      return { text: `The ${/high|max/.test(op) ? 'highest' : 'lowest'} ${c.name} is ${fmt(v, c)}${label && ri >= 0 ? ` (${formatValue(values[ri][idx(label)], label)}, row ${ri + 1})` : ''}.` }
    }
    return { text: `The ${/avg|average|mean/.test(op) ? 'average' : 'total'} ${c.name} is ${fmt(v, c)} across ${list.length} records.` }
  }
  if ((m = /^(?:top|best|most common)\s*(\d+)?\s*(.+?)(?:\s+by\s+(.+))?$/i.exec(q))) {
    const n = Number(m[1] ?? 5)
    const g = findColumn(sheet, m[2])
    const by = m[3] ? findColumn(sheet, m[3]) : undefined
    if (g) {
      const groups = new Map<string, number>()
      values.forEach((r) => {
        const k = formatValue(r[idx(g)], g)
        if (!k) return
        const add = by ? (typeof r[idx(by)] === 'number' ? (r[idx(by)] as number) : 0) : 1
        groups.set(k, (groups.get(k) ?? 0) + add)
      })
      const table = [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)
      return { text: `Top ${table.length} ${g.name.toLowerCase()}${by ? ` by ${by.name}` : ' by number of records'}:`, table: table.map(([k, v]) => ({ label: k, value: by ? fmt(v, by) : `${v}` })) }
    }
  }
  if (/missing|empty|blank|incomplete/i.test(q)) {
    const table = sheet.columns.filter((c) => c.type !== 'formula').map((c) => ({ label: c.name, value: String(sheet.rows.filter((r) => r.cells[c.id] === null || r.cells[c.id] === undefined || r.cells[c.id] === '').length) })).filter((x) => x.value !== '0')
    return table.length ? { text: 'Empty values per column:', table } : { text: 'No values are missing.' }
  }
  return { unknown: true, text: 'Try: “total Total loss”, “average Unit price by Damage reason”, “how many where Damage reason is Broken”, “top 5 Product by Total loss” or “what is missing”.' }
}

/** A compact, private description of a sheet for the on-device model: columns and up to 40 rows. */
export function sheetContext(sheet: Sheet, maxRows = 40): string {
  const { values } = computeSheet(sheet)
  const cols = sheet.columns.filter((c) => c.type !== 'photo')
  const idx = cols.map((c) => sheet.columns.indexOf(c))
  const esc = (v: unknown) => { const t = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
  const lines = [cols.map((c) => esc(c.name)).join(','), ...values.slice(0, maxRows).map((r) => idx.map((i) => esc(r[i])).join(','))]
  return `Sheet "${sheet.name}" has ${sheet.rows.length} records. Columns: ${cols.map((c) => `${c.name} (${c.type})`).join(', ')}.${sheet.rows.length > maxRows ? ` First ${maxRows} records` : ' Records'} as CSV:\n${lines.join('\n')}`
}
