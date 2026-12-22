import { useEffect, useMemo, useState } from 'react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Languages } from 'lucide-react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/shared/Select'
import { PageHeader } from '@/components/shared/ui'
import { notify, errorMessage } from '@/components/shared/notify'
import { db } from '@/database/db'
import { saveWorkbook, snapshot } from '@/database/repo'
import { LANG_NAMES, type Lang } from '@/engines/glossary'
import { textsToTranslate, translateSheet, type TranslateOptions } from '@/engines/translator'
import { track } from '@/services/telemetry'
import { clientFeatureBlocked } from '@/services/account'

const SUFFIX: Record<Lang, string> = { en: ' (English)', hi: ' (हिंदी)', kn: ' (ಕನ್ನಡ)' }

export default function Translator() {
  const nav = useNavigate()
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [], [])
  const [target, setTarget] = useState('')
  const [to, setTo] = useState<Lang>('hi')
  const [headers, setHeaders] = useState(true)
  const [cells, setCells] = useState(true)
  const [output, setOutput] = useState<'copy' | 'columns'>('copy')
  const [useAi, setUseAi] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!target && workbooks[0]) setTarget(`${workbooks[0].id}:${workbooks[0].sheets[0].id}`) }, [workbooks, target])
  const [wid, sid] = (target || ':').split(':')
  const wb = workbooks.find((w) => w.id === wid)
  const sheet = wb?.sheets.find((s) => s.id === sid)
  const opts: TranslateOptions = { to, headers, cells, output }
  const pending = useMemo(() => (sheet ? textsToTranslate(sheet, opts) : []), [sheet, to, headers, cells, output]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!wb || !sheet) return
    const blocked = clientFeatureBlocked('translator')
    if (blocked) { notify.info('Excel Translator', blocked); return }
    setBusy(true)
    try {
      let ai: ((t: string[], f: Lang, to: Lang) => Promise<string[]>) | undefined
      if (useAi) ai = (await import('@/services/localai')).translateText
      const r = await translateSheet(sheet, opts, ai, SUFFIX[to])
      await snapshot(wb, `Before translating “${sheet.name}”`)
      const fresh = (await db.workbooks.get(wb.id))!
      const sheets = output === 'copy' ? [...fresh.sheets, r.sheet] : fresh.sheets.map((s) => (s.id === sheet.id ? r.sheet : s))
      await saveWorkbook({ ...fresh, sheets })
      track('translate')
      notify.success(`Translated ${r.translated} text${r.translated === 1 ? '' : 's'}`, r.unknown.length ? `${r.unknown.length} left as they were (not in the built-in word list). Turn on the on-device model to translate them too.` : undefined)
      nav(`/app/w/${wb.id}?sheet=${r.sheet.id}`)
    } catch (e) { notify.error('Not translated', errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Excel Translator" title="Translate a sheet" subtitle="Headings, choices and text become Hindi, Kannada or English. Numbers, dates, formulas, phone numbers and photos stay exactly as they are. Everything happens on this device." />
      <div className="panel space-y-5 p-5">
        <GlassSelect label="Sheet" className="w-full" value={target} onValueChange={(v) => v && setTarget(v)} placeholder="Choose a sheet"
          options={workbooks.flatMap((w) => w.sheets.map((s) => ({ value: `${w.id}:${s.id}`, label: `${w.emoji ?? '📄'} ${w.name} › ${s.name}` })))} />
        <div>
          <p className="mb-2 text-[14px] font-medium">Translate into</p>
          <AdaptiveTabs<Lang> aria-label="Target language" size="md" value={to} onValueChange={setTo} options={(['hi', 'kn', 'en'] as Lang[]).map((l) => ({ value: l, label: LANG_NAMES[l] }))} />
        </div>
        <div className="flex flex-wrap gap-4 text-[14px]">
          <label className="flex items-center gap-2"><input type="checkbox" checked={headers} onChange={(e) => setHeaders(e.target.checked)} /> Column headings</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={cells} onChange={(e) => setCells(e.target.checked)} /> Text in records and choices</label>
        </div>
        <div>
          <p className="mb-2 text-[14px] font-medium">Result</p>
          <AdaptiveTabs<'copy' | 'columns'> aria-label="Result" size="md" value={output} onValueChange={setOutput} options={[{ value: 'copy', label: 'A translated copy of the sheet' }, { value: 'columns', label: 'Translated columns beside the originals' }]} />
        </div>
        <label className="flex items-start gap-2 text-[14px]"><input className="mt-1" type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} /> <span>Translate sentences too, with the on-device translation model <span className="text-muted">(free, downloads about 620 MB once; without it, only words in the built-in list of about 250 shop, school and office terms are translated)</span></span></label>
        {sheet && <p className="text-[13px] text-muted" aria-live="polite">{pending.length} different text{pending.length === 1 ? '' : 's'} to translate in “{sheet.name}”.</p>}
        <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Languages />} iconPosition="start" disabled={!sheet || busy || (!headers && !cells)} onClick={run}>{busy ? 'Translating…' : 'Translate'}</GlassButton>
        <p className="text-[12px] text-muted">A version is saved first, so you can undo this from Version History.</p>
      </div>
    </div>
  )
}
