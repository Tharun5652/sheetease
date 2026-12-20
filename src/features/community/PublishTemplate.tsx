import { useState } from 'react'
import { create } from 'zustand'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { notify } from '@/components/shared/notify'
import { featureState, useAccount } from '@/services/account'
import { CATEGORIES, publishTemplate, workbookToDefinition } from '@/services/community'
import type { Workbook } from '@/types'

const usePublish = create<{ wb: Workbook | null }>(() => ({ wb: null }))
export function openPublishTemplate(wb: Workbook) {
  const s = featureState('community')
  if (!useAccount.getState().user) { notify.info('Create a free account to share templates', 'Your projects stay on this device.'); return }
  if (!s.allowed) { notify.error('Not available', s.reason ?? ''); return }
  usePublish.setState({ wb })
}

export function PublishTemplateHost() {
  const wb = usePublish((s) => s.wb)
  return wb ? <PublishForm key={wb.id} wb={wb} /> : null
}

function PublishForm({ wb }: { wb: Workbook }) {
  const [name, setName] = useState(wb.name)
  const [description, setDescription] = useState(wb.description ?? '')
  const [category, setCategory] = useState<string>('Other')
  const [language, setLanguage] = useState<string>('en')
  const [busy, setBusy] = useState(false)
  const def = workbookToDefinition(wb)
  const cols = def.sheets.reduce((n, s) => n + s.columns.length, 0)
  const close = () => usePublish.setState({ wb: null })
  const submit = async () => {
    setBusy(true)
    try {
      await publishTemplate(wb, { name: name.trim(), description: description.trim(), category, language })
      notify.success('Template sent for review', 'It appears in Community once approved.')
      close()
    } catch (e) { notify.error('Not shared', (e as Error).message) } finally { setBusy(false) }
  }
  return (
    <GlassDialog open onOpenChange={(o) => !o && close()}>
      <GlassDialogContent>
        <GlassDialogTitle>Share as a community template</GlassDialogTitle>
        <GlassDialogDescription>Only the structure is shared: {def.sheets.length} sheet{def.sheets.length > 1 ? 's' : ''} and {cols} columns with their choices, rules and calculations. None of your {wb.sheets.reduce((n, s) => n + s.rows.length, 0)} records or photos are included.</GlassDialogDescription>
        <div className="space-y-3 px-1">
          <label className="block text-[14px] font-medium">Name<input className="field mt-1.5" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
          <label className="block text-[14px] font-medium">What is it for?<textarea className="field mt-1.5 !h-20 py-2" maxLength={400} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <GlassSelect label="Category" value={category} onValueChange={(v) => v && setCategory(v)} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
            <GlassSelect label="Language" value={language} onValueChange={(v) => v && setLanguage(v)} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिंदी' }, { value: 'kn', label: 'ಕನ್ನಡ' }]} />
          </div>
        </div>
        <GlassDialogFooter>
          <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
          <GlassDialogClose variant="solid" className="!bg-[#790B13] !text-[#FFF0DC]" disabled={busy || name.trim().length < 3} onClick={(e) => { e.preventDefault(); void submit() }}>{busy ? 'Sharing…' : 'Share'}</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
