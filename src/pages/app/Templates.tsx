import { ArrowRight } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { TEMPLATES, type Template } from '@/engines/templates'
import { createWorkbook, logActivity } from '@/database/repo'
import { localiseSheets } from '@/engines/translator'
import { glossaryTranslate } from '@/engines/glossary'
import { useUI } from '@/store/ui'
import { GuestLimitError } from '@/services/account'
import { notify } from '@/components/shared/notify'
import { PageHeader } from '@/components/shared/ui'
import { FIELD_TYPES } from '@/features/excel/ColumnEditor'
import { track } from '@/services/telemetry'

type Cat = 'All' | Template['category']

export default function Templates() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [cat, setCat] = useState<Cat>('All')
  const [busy, setBusy] = useState<string | null>(null)
  const use = async (t: Template) => {
    setBusy(t.id)
    try {
      // In Hindi or Kannada, headings and choices come in that language where the word list knows them.
      const lang = useUI.getState().language
      const sheets = lang === 'en' ? t.build() : localiseSheets(t.build(), lang)
      const name = lang === 'en' ? t.name : glossaryTranslate(t.name, lang, 'en') ?? t.name
      const wb = await createWorkbook(name, sheets, { templateId: t.id, emoji: t.emoji, description: t.description })
      track('template_used')
      await logActivity('Used template', t.name, wb.id)
      nav(`/app/w/${wb.id}/form?sheet=${wb.sheets[0].id}`)
    } catch (e) { if (!(e instanceof GuestLimitError)) notify.error('Could not create the workbook', (e as Error).message) } finally { setBusy(null) }
  }
  useEffect(() => {
    const id = params.get('use')
    const t = TEMPLATES.find((x) => x.id === id)
    if (t) { params.delete('use'); setParams(params, { replace: true }); void use(t) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const cats: Cat[] = ['All', 'Retail', 'Business', 'Education', 'Personal', 'Field work']
  const list = TEMPLATES.filter((t) => cat === 'All' || t.category === cat)
  return (
    <div>
      <PageHeader eyebrow="Template library" title="Start with a proven layout" subtitle="Each template has the right columns, choices, validation and calculations. Use it as it is, or change any column after." />
      <div className="mb-6 min-w-0">
        <AdaptiveTabs<Cat> aria-label="Template category" size="md" value={cat} onValueChange={setCat} options={cats.map((c) => ({ value: c, label: c }))} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((t, i) => {
          const cols = t.build()[0].columns
          return (
            <article key={t.id} className="panel rise-in flex flex-col p-5" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-start justify-between">
                <span className="text-3xl">{t.emoji}</span>
                <span className="eyebrow">{t.category}</span>
              </div>
              <h2 className="font-display mt-3 text-[18px] font-bold tracking-tight">{t.name}</h2>
              <p className="mt-1 text-[14px] text-muted">{t.description}</p>
              <ul className="mt-4 flex flex-wrap gap-1.5">
                {cols.slice(0, 3).map((c) => <li key={c.id} className="rounded-md bg-fg/5 px-2 py-0.5 text-[12px] text-muted" title={FIELD_TYPES.find((f) => f.value === c.type)?.label}>{c.name}</li>)}
                {cols.length > 3 && <li className="px-1 py-0.5 text-[12px] text-muted" title={cols.slice(3).map((c) => c.name).join(', ')}>+{cols.length - 3} more</li>}
              </ul>
              <div className="mt-auto pt-5">
                <GlassButton size="md" material="tinted" className="w-full bg-[#790B13] text-[#FFF0DC]" icon={<ArrowRight />} disabled={!!busy} onClick={() => use(t)}>{busy === t.id ? 'Creating…' : 'Use template'}</GlassButton>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
