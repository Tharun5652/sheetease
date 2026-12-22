import { useEffect, useState } from 'react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { Cpu, Download, Trash2 } from 'lucide-react'

import { Progress } from '@/components/shared/ui'
import { notify, errorMessage } from '@/components/shared/notify'
import { confirm } from '@/components/shared/Confirm'
import { getVoiceEngine, setVoiceEngine, type VoiceEngine } from '@/features/voice/dictation'
import { MODELS, ensureModel, hasWebGPU, isModelEnabled, removeModels, useModels, type ModelKey } from '@/services/localai'

/** Settings → On-device AI: download, check and remove the optional models. */
export function LocalModels() {
  const status = useModels((s) => s.status)
  const progress = useModels((s) => s.progress)
  const errors = useModels((s) => s.error)
  const [enabled, setEnabled] = useState<Partial<Record<ModelKey, boolean>>>({})
  const [voice, setVoice] = useState<VoiceEngine>('browser')
  const refresh = async () => setEnabled(Object.fromEntries(await Promise.all((Object.keys(MODELS) as ModelKey[]).map(async (k) => [k, await isModelEnabled(k)]))))
  useEffect(() => { void refresh(); void getVoiceEngine().then(setVoice) }, [])
  return (
    <section className="panel space-y-4 p-5" aria-label="On-device AI">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><Cpu className="size-4 text-accent" /> On-device AI</h2>
        <p className="mt-1 text-[13px] text-muted">Optional, free models that run on this device{hasWebGPU() ? ' (your browser supports WebGPU, so they run faster)' : ''}. Each downloads once from the Hugging Face Hub, then works offline. Nothing you type, say or photograph is uploaded.</p>
      </div>
      <div>
        <p className="mb-2 text-[14px] font-medium">Voice typing uses</p>
        <AdaptiveTabs<VoiceEngine> aria-label="Voice engine" size="md" value={voice} onValueChange={async (v) => { setVoice(v); await setVoiceEngine(v); notify.success(v === 'local' ? 'Voice stays on this device' : 'Using the browser’s speech recognition') }}
          options={[{ value: 'local', label: 'On-device (private)' }, { value: 'browser', label: 'Browser speech service' }]} />
      </div>
      <ul className="divide-y divide-line">
        {(Object.values(MODELS)).map((m) => (
          <li key={m.key} className="py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium">{m.title} <span className="text-muted">· about {m.sizeMB} MB</span></p>
                <p className="text-[13px] text-muted">{m.purpose}</p>
                {errors[m.key] && <p className="mt-1 text-[13px] text-danger">{errors[m.key]}</p>}
              </div>
              {status[m.key] === 'ready' ? <span className="text-[13px] font-medium text-primary">Ready</span>
                : status[m.key] === 'downloading' ? <span className="text-[13px] text-muted">Downloading…</span>
                : <button className="btn-plain border border-line" onClick={async () => { try { await ensureModel(m.key); await refresh() } catch (e) { notify.error('Model', errorMessage(e)) } }}><Download className="size-4" /> {enabled[m.key] ? 'Load' : 'Download'}</button>}
            </div>
            {status[m.key] === 'downloading' && <div className="mt-2"><Progress value={progress[m.key]} label={`${m.title} download`} /></div>}
          </li>
        ))}
      </ul>
      <button className="btn-plain text-danger" onClick={async () => { if (await confirm({ title: 'Remove downloaded AI models?', message: 'Frees the space they use. You can download them again any time.', confirmLabel: 'Remove' })) { await removeModels(); await refresh(); notify.success('Models removed') } }}><Trash2 className="size-4" /> Remove downloaded models</button>
    </section>
  )
}
