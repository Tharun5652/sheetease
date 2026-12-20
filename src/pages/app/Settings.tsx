import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { GlassTabs } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { db, storageEstimate } from '@/database/db'
import { resolvedTheme, useUI, type Lang, type ThemePref } from '@/store/ui'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { PageHeader } from '@/components/shared/ui'
import { formatBytes } from '@/utils/id'
import { useEditor } from '@/store/editor'
import { LocalModels } from '@/features/ai/LocalModels'

export default function Settings() {
  const ui = useUI()
  const theme = resolvedTheme(ui.theme)
  const [usage, setUsage] = useState(0)
  useEffect(() => void storageEstimate().then((s) => setUsage(s.usage)), [])
  const sw = (label: string, description: string, key: 'lightweight' | 'reduceMotion' | 'privacyShield' | 'accessibility' | 'fieldMemory' | 'beginner') => (
    <Switch theme={theme} label={label} description={description} checked={ui[key]} onChange={(v) => ui.set({ [key]: v })} color="#790B13" />
  )
  const wipe = async () => {
    if (!(await confirm({ title: 'Delete everything on this device?', message: 'All workbooks, photos, versions, recipes and settings will be erased. Make a backup first if you may need them. This can’t be undone.', confirmLabel: 'Erase all data', slide: true }))) return
    useEditor.setState({ wb: null })
    await db.delete()
    localStorage.clear()
    sessionStorage.clear()
    notify.success('All local data was deleted')
    setTimeout(() => location.assign(import.meta.env.BASE_URL), 800)
  }
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader eyebrow="Settings" title="Make SheetEase yours" />
      <section className="panel space-y-5 p-5">
        <h2 className="font-semibold">Appearance</h2>
        <GlassTabs<ThemePref> aria-label="Theme" size="md" value={ui.theme} onValueChange={(t) => ui.set({ theme: t })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'Automatic' }]} />
        <GlassSelect label="Language" className="w-full sm:w-72" value={ui.language} onValueChange={(v) => v && ui.set({ language: v as Lang })} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिंदी (Hindi)' }, { value: 'kn', label: 'ಕನ್ನಡ (Kannada)' }]} />
        <p className="text-[12px] text-faint">Hindi and Kannada cover navigation and common buttons; some screens are still in English.</p>
        {sw('Lightweight mode', 'Fewer effects for older phones and computers', 'lightweight')}
        {sw('Reduce motion', 'Replace movement with simple fades', 'reduceMotion')}
        {sw('Accessibility mode', 'Larger text and controls', 'accessibility')}
      </section>
      <section className="panel space-y-5 p-5">
        <h2 className="font-semibold">Working</h2>
        {sw('Remember field values', 'Suggest products, prices and names you typed before (stored only here)', 'fieldMemory')}
        {sw('Privacy Shield', 'Blur confidential columns while you share your screen', 'privacyShield')}
        {sw('Beginner tips', 'Show guidance in plain language', 'beginner')}
        <div>
          <RangeSlider theme={theme} label="Photo quality" value={ui.imageQuality} min={40} max={100} step={5} onChange={(v) => ui.set({ imageQuality: v })} color="#790B13" />
          <p className="mt-1 text-[12px] text-faint">Lower saves space; higher keeps more detail in Excel and PDF reports.</p>
        </div>
        <button className="btn-plain border border-line" onClick={() => ui.set({ onboarded: false })}>Show the welcome tour again</button>
        <button className="btn-plain border border-line" onClick={async () => { await db.memory.clear(); notify.success('Remembered values cleared') }}>Clear remembered values</button>
      </section>
      <LocalModels />
      <section className="panel space-y-3 border-danger/30 p-5">
        <h2 className="font-semibold">Data on this device</h2>
        <p className="text-[14px] text-muted">SheetEase uses {formatBytes(usage)}. Nothing is sent anywhere unless you export, share or turn on text reading or voice.</p>
        <button className="btn-plain text-danger" onClick={wipe}><Trash2 className="size-4" /> Delete all local data</button>
      </section>
    </div>
  )
}
