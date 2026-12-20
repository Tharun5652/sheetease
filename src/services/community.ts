// Community templates carry structure only: sheet and column names, types, choices, rules and
// formulas. Records, photos and file names are never included.
import { createWorkbook, newColumn, newSheet } from '@/database/repo'
import type { Column, Sheet, Workbook } from '@/types'
import { api, apiSend } from './api'
import { track } from './telemetry'

export interface TemplateColumnDef {
  name: string; type: Column['type']; options?: string[]; required?: boolean; unique?: boolean; formula?: string
  min?: number; max?: number; total?: boolean; hint?: string; defaultValue?: string | number | boolean; showIf?: { column: string; equals: string }
}
export interface TemplateDefinition { sheets: { name: string; showTotals?: boolean; columns: TemplateColumnDef[] }[] }
export interface CommunityTemplate {
  id: string; name: string; description: string; category: string; language: string; emoji: string | null
  authorName: string | null; votes: number; installs: number; status: string; rejectReason: string | null; createdAt: string; voted: boolean
  definition: TemplateDefinition
}
export const CATEGORIES = ['Retail', 'Business', 'Education', 'Personal', 'Field work', 'Health', 'Events', 'Other'] as const

export function workbookToDefinition(wb: Workbook): TemplateDefinition {
  return {
    sheets: wb.sheets.map((s) => ({
      name: s.name.slice(0, 60),
      showTotals: s.showTotals,
      columns: s.columns.slice(0, 60).map((c) => {
        const d: TemplateColumnDef = { name: c.name.slice(0, 60), type: c.type }
        if (c.options?.length) d.options = c.options.slice(0, 50).map((o) => o.slice(0, 60))
        if (c.required) d.required = true
        if (c.unique) d.unique = true
        if (c.formula) d.formula = c.formula.slice(0, 500)
        if (typeof c.min === 'number') d.min = c.min
        if (typeof c.max === 'number') d.max = c.max
        if (c.total !== undefined) d.total = c.total
        if (c.hint) d.hint = c.hint.slice(0, 120)
        // Only formula-style defaults such as =TODAY() or simple values are kept.
        if (c.defaultValue !== undefined && c.defaultValue !== null && ['string', 'number', 'boolean'].includes(typeof c.defaultValue)) d.defaultValue = typeof c.defaultValue === 'string' ? c.defaultValue.slice(0, 60) : c.defaultValue as number | boolean
        if (c.showIf) {
          const target = s.columns.find((x) => x.id === c.showIf!.columnId)
          if (target) d.showIf = { column: target.name, equals: c.showIf.equals }
        }
        return d
      }),
    })),
  }
}

export function definitionToSheets(def: TemplateDefinition): Sheet[] {
  return def.sheets.map((sd) => {
    const cols = sd.columns.map((c) => newColumn(c.name, c.type, {
      ...(c.options ? { options: c.options } : {}), ...(c.required ? { required: true } : {}), ...(c.unique ? { unique: true } : {}),
      ...(c.formula ? { formula: c.formula } : {}), ...(c.min !== undefined ? { min: c.min } : {}), ...(c.max !== undefined ? { max: c.max } : {}),
      ...(c.total !== undefined ? { total: c.total } : {}), ...(c.hint ? { hint: c.hint } : {}), ...(c.defaultValue !== undefined ? { defaultValue: c.defaultValue } : {}),
    }))
    sd.columns.forEach((c, i) => {
      if (!c.showIf) return
      const target = cols.find((x) => x.name === c.showIf!.column)
      if (target) cols[i].showIf = { columnId: target.id, equals: c.showIf.equals }
    })
    return { ...newSheet(sd.name, cols), showTotals: sd.showTotals ?? true }
  })
}

export const listTemplates = (q = '', sort: 'top' | 'new' = 'top') => api<{ items: CommunityTemplate[] }>(`/templates?sort=${sort}&q=${encodeURIComponent(q)}`)
export const myTemplates = () => api<{ items: CommunityTemplate[] }>('/templates/mine')
export const voteTemplate = (id: string) => apiSend<{ voted: boolean; votes: number }>(`/templates/${id}/vote`, 'POST', {})
export const deleteMyTemplate = (id: string) => apiSend(`/templates/${id}`, 'DELETE')

export async function publishTemplate(wb: Workbook, meta: { name: string; description: string; category: string; language: string; emoji?: string }) {
  const r = await apiSend<{ id: string; status: string }>('/templates', 'POST', { ...meta, emoji: meta.emoji || wb.emoji || undefined, definition: workbookToDefinition(wb) })
  track('template_published')
  return r
}

export async function installTemplate(t: CommunityTemplate) {
  const wb = await createWorkbook(t.name, definitionToSheets(t.definition), { emoji: t.emoji ?? '🌐', description: t.description, templateId: 'community:' + t.id })
  void apiSend(`/templates/${t.id}/install`, 'POST', {}).catch(() => {})
  track('community_template_installed')
  return wb
}
