import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Column, FieldType, Sheet } from '@/types'
import { Switch } from '@/components/shared/Controls'
import { GlassSelect } from '@/components/shared/Select'
import { useEditor } from '@/store/editor'
import { FormulaBuilder } from './FormulaBuilder'
import { resolvedTheme, useUI } from '@/store/ui'

export const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'longtext', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Money (₹)' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Choice list' },
  { value: 'checkbox', label: 'Yes / No' },
  { value: 'photo', label: 'Photo' },
  { value: 'barcode', label: 'Barcode / QR' },
  { value: 'phone', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'formula', label: 'Calculation' },
]

export function ColumnEditor({ sheet, col, onChange, onDelete, onMove }: { sheet: Sheet; col: Column; onChange: (p: Partial<Column>) => void; onDelete: () => void; onMove: (dir: -1 | 1) => void }) {
  const theme = resolvedTheme(useUI((s) => s.theme))
  const [builder, setBuilder] = useState(false)
  const others = sheet.columns.filter((c) => c.id !== col.id && c.type !== 'photo' && c.type !== 'formula')
  const sw = (label: string, key: keyof Column, description?: string) => (
    <Switch theme={theme} size="sm" label={label} description={description} checked={!!col[key]} onChange={(v) => onChange({ [key]: v } as Partial<Column>)} color="#790B13" />
  )
  return (
    <div className="space-y-4">
      <label className="flex flex-col gap-1 text-[13px]">
        <span className="text-muted">Column name</span>
        <input className="field" value={col.name} onChange={(e) => onChange({ name: e.target.value })} />
      </label>
      <GlassSelect label="Type" className="w-full" value={col.type} onValueChange={(v) => v && onChange({ type: v as FieldType })} options={FIELD_TYPES} />
      {col.type === 'select' && (
        <label className="flex flex-col gap-1 text-[13px]">
          <span className="text-muted">Choices (one per line)</span>
          <textarea className="field !h-28 py-2" value={(col.options ?? []).join('\n')} onChange={(e) => onChange({ options: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })} />
        </label>
      )}
      {col.type === 'formula' && (
        <div className="space-y-2">
          <label className="flex flex-col gap-1 text-[13px]">
            <span className="text-muted">Calculation for every record</span>
            <input className="field font-mono !text-[13px]" value={col.formula ?? ''} placeholder="=[Quantity]*[Price]" onChange={(e) => onChange({ formula: e.target.value })} />
          </label>
          <button type="button" className="btn-plain text-accent" onClick={() => setBuilder(!builder)}>{builder ? 'Hide' : 'Open'} Visual Formula Builder</button>
          {builder && <FormulaBuilder sheet={sheet} wb={useEditor.getState().wb ?? undefined} initial={col.formula} onUse={(f) => { onChange({ formula: f }); setBuilder(false) }} />}
        </div>
      )}
      {(col.type === 'number' || col.type === 'currency') && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[13px]"><span className="text-muted">Minimum</span><input className="field" inputMode="decimal" value={col.min ?? ''} onChange={(e) => onChange({ min: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
          <label className="flex flex-col gap-1 text-[13px]"><span className="text-muted">Maximum</span><input className="field" inputMode="decimal" value={col.max ?? ''} onChange={(e) => onChange({ max: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
        </div>
      )}
      {col.type !== 'formula' && col.type !== 'photo' && (
        <label className="flex flex-col gap-1 text-[13px]">
          <span className="text-muted">Default value {col.type === 'date' ? '(type =TODAY() for today)' : ''}</span>
          <input className="field" value={col.defaultValue === undefined || col.defaultValue === null ? '' : String(col.defaultValue)} onChange={(e) => onChange({ defaultValue: e.target.value === '' ? undefined : col.type === 'number' || col.type === 'currency' ? Number(e.target.value) || 0 : e.target.value })} />
        </label>
      )}
      <label className="flex flex-col gap-1 text-[13px]">
        <span className="text-muted">Help text in forms</span>
        <input className="field" value={col.hint ?? ''} onChange={(e) => onChange({ hint: e.target.value || undefined })} />
      </label>
      <div className="space-y-3 rounded-2xl border border-line p-3">
        {col.type !== 'formula' && sw('Required', 'required', 'Forms won’t save without it')}
        {col.type !== 'formula' && col.type !== 'photo' && sw('No duplicates', 'unique', 'Warn when a value is used twice')}
        {col.type !== 'formula' && col.type !== 'photo' && sw('Remember values', 'remember', 'Suggest what you typed before')}
        {(col.type === 'number' || col.type === 'currency' || col.type === 'formula') && sw('Show in totals', 'total')}
        {sw('Confidential', 'confidential', 'Hidden by Privacy Shield')}
      </div>
      {others.length > 0 && col.type !== 'formula' && (
        <div className="space-y-2 text-[13px]">
          <span className="text-muted">Only show this field when…</span>
          <div className="grid grid-cols-2 gap-2">
            <select className="field" value={col.showIf?.columnId ?? ''} onChange={(e) => onChange({ showIf: e.target.value ? { columnId: e.target.value, equals: col.showIf?.equals ?? '' } : undefined })}>
              <option value="">Always show</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            {col.showIf && (
              (() => {
                const dep = sheet.columns.find((c) => c.id === col.showIf!.columnId)
                return dep?.type === 'select' ? (
                  <select className="field" value={col.showIf!.equals} onChange={(e) => onChange({ showIf: { ...col.showIf!, equals: e.target.value } })}>
                    <option value="">—</option>
                    {dep.options?.map((o) => <option key={o}>{o}</option>)}
                  </select>
                ) : (
                  <input className="field" placeholder="equals…" value={col.showIf!.equals} onChange={(e) => onChange({ showIf: { ...col.showIf!, equals: e.target.value } })} />
                )
              })()
            )}
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
        <div className="flex gap-1">
          <button className="btn-plain" aria-label="Move column left" onClick={() => onMove(-1)}><ArrowLeft className="size-4" /></button>
          <button className="btn-plain" aria-label="Move column right" onClick={() => onMove(1)}><ArrowRight className="size-4" /></button>
        </div>
        <button className="btn-plain text-danger" onClick={onDelete}><Trash2 className="size-4" /> Delete column</button>
      </div>
    </div>
  )
}
