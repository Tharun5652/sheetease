import { z } from 'zod'
import type { CellValue, Column, Row } from '@/types'

/** Build a zod schema for one record from its columns, so form checks and imports agree. */
export function recordSchema(columns: Column[], visible: (c: Column) => boolean) {
  const shape: Record<string, z.ZodType> = {}
  for (const c of columns) {
    if (c.type === 'formula') continue
    let s: z.ZodType
    const label = c.name
    switch (c.type) {
      case 'number':
      case 'currency': {
        let n = z.number({ message: `${label} must be a number` })
        if (c.min !== undefined) n = n.min(c.min, `${label} must be at least ${c.min}`)
        if (c.max !== undefined) n = n.max(c.max, `${label} must be at most ${c.max}`)
        s = n
        break
      }
      case 'email': s = z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, `${label} must be an email address`); break
      case 'phone': s = z.string().regex(/^\+?[\d\s()-]{7,16}$/, `${label} must be a phone number`); break
      case 'date': s = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be a date`); break
      case 'checkbox': s = z.boolean(); break
      case 'select': s = c.options?.length ? z.string().refine((v) => c.options!.includes(v), `${label}: choose one of the options`) : z.string(); break
      default: s = z.string().max(5000, `${label} is too long`)
    }
    const required = c.required && visible(c)
    shape[c.id] = required ? s : s.nullable().optional()
    if (required && c.type !== 'checkbox' && c.type !== 'number' && c.type !== 'currency') shape[c.id] = (s as z.ZodString).min ? (s as z.ZodString).min(1, `${label} is required`) : s
  }
  return z.object(shape)
}

export function normalise(cells: Record<string, CellValue>, columns: Column[]) {
  const out: Record<string, CellValue> = {}
  for (const c of columns) {
    let v = cells[c.id]
    if (v === '' || v === undefined) v = null
    if ((c.type === 'number' || c.type === 'currency') && typeof v === 'string') {
      const n = Number(v.replace(/[,₹\s]/g, ''))
      v = Number.isNaN(n) ? v : n
    }
    if (typeof v === 'string' && v.startsWith('=') && c.type !== 'formula') v = "'" + v // typed text never becomes a formula
    out[c.id] = v
  }
  return out
}

export function validate(cells: Record<string, CellValue>, columns: Column[], visible: (c: Column) => boolean): Record<string, string> {
  const schema = recordSchema(columns, visible)
  const data: Record<string, unknown> = {}
  for (const c of columns) {
    if (c.type === 'formula') continue
    const v = cells[c.id]
    if (c.type === 'photo') { data[c.id] = v ?? (c.required && visible(c) ? '' : null); continue }
    data[c.id] = v === null || v === undefined ? (c.required && visible(c) ? (c.type === 'number' || c.type === 'currency' ? undefined : c.type === 'checkbox' ? undefined : '') : null) : typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v
  }
  const res = schema.safeParse(data)
  const errors: Record<string, string> = {}
  if (!res.success) for (const issue of res.error.issues) {
    const key = String(issue.path[0])
    const col = columns.find((c) => c.id === key)
    errors[key] ??= issue.code === 'invalid_type' && col?.required ? `${col.name} is required` : issue.message
  }
  return errors
}

export function findDuplicate(cells: Record<string, CellValue>, columns: Column[], rows: Row[], exceptId?: string): { row: Row; column?: Column } | null {
  for (const c of columns.filter((x) => x.unique)) {
    const v = cells[c.id]
    if (v === null || v === undefined || v === '') continue
    const hit = rows.find((r) => r.id !== exceptId && String(r.cells[c.id] ?? '').trim().toLowerCase() === String(v).trim().toLowerCase())
    if (hit) return { row: hit, column: c }
  }
  const inputs = columns.filter((c) => c.type !== 'formula' && c.type !== 'photo' && c.type !== 'date')
  const sig = (r: Record<string, CellValue>) => inputs.map((c) => String(r[c.id] ?? '').trim().toLowerCase()).join('\u0001')
  const s = sig(cells)
  if (inputs.filter((c) => cells[c.id] !== null && cells[c.id] !== undefined && cells[c.id] !== '').length < 2) return null
  const exact = rows.find((r) => r.id !== exceptId && sig(r.cells) === s)
  return exact ? { row: exact } : null
}

export const isVisible = (c: Column, cells: Record<string, CellValue>) => !c.showIf || !c.showIf.columnId || String(cells[c.showIf.columnId] ?? '') === c.showIf.equals
