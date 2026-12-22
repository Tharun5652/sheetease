// AI Training Studio → Training (models, jobs, history) and Safety. Real data only: the models
// listed are the ones the app can actually use, and the training section says plainly that no
// training compute is connected and no model has been trained.
import { Download, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Empty, Pill, Skeleton, Stat } from '@/components/shared/ui'
import { api } from '@/services/api'
import { MODELS } from '@/services/localai'
import { ACTIONS } from '@/ai/actions'
import { buildDataset, DATASET_VERSION, type Example } from '@/ai/dataset'
import { toChatJsonl } from '@/ai/finetune'
import { timeAgo } from '@/utils/id'

const LICENCE: Record<string, { licence: string; note?: string }> = {
  voice: { licence: 'MIT' },
  translate: { licence: 'CC BY-NC 4.0', note: 'Non-commercial only. Kept optional and separate; switch it off if SheetEase is ever sold.' },
  assistant: { licence: 'Apache-2.0' },
  vision: { licence: 'MIT' },
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-ndjson' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function TrainingTab() {
  const builtIn = useMemo(() => buildDataset(), [])
  const [busy, setBusy] = useState(false)
  const exportChat = async () => {
    setBusy(true)
    try {
      const curated = (await api<{ items: { text: string; lang: Example['lang']; intent: string | null; params: Record<string, unknown>; split: Example['split'] }[] }>('/admin/ai/examples?status=approved&limit=5000')).items
      const all = [...builtIn, ...curated]
      for (const sp of ['train', 'validation', 'eval'] as const) download(`${sp}.chat.jsonl`, toChatJsonl(all.filter((e) => e.split === sp)))
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4" data-testid="ai-training">
      <section className="panel space-y-2 p-4 text-[14px]">
        <p className="font-semibold">Models in use</p>
        <div className="space-y-2">
          <div className="rounded-xl border border-line p-3 text-[13.5px]">
            <div className="flex flex-wrap items-center gap-2"><b>SheetEase Intelligence Engine</b><Pill tone="good">default, always on</Pill><Pill>MIT</Pill></div>
            <p className="mt-1 text-muted">Rules, a multilingual lexicon and BM25 knowledge search, choosing one of {ACTIONS.length} registered actions. No weights; runs on every device in milliseconds.</p>
          </div>
          {Object.values(MODELS).map((m) => (
            <div key={m.key} className="rounded-xl border border-line p-3 text-[13.5px]">
              <div className="flex flex-wrap items-center gap-2"><b className="min-w-0 break-words">{m.title}</b><Pill>optional, on device</Pill><Pill tone={LICENCE[m.key]?.note ? 'warn' : 'neutral'}>{LICENCE[m.key]?.licence ?? 'see model card'}</Pill></div>
              <p className="mt-1 break-words text-muted">{m.purpose} {m.model}, {m.dtype}, about {m.sizeMB} MB, downloaded only after the person agrees.</p>
              {LICENCE[m.key]?.note && <p className="mt-1 text-[12.5px] text-warning">{LICENCE[m.key]!.note}</p>}
            </div>))}
        </div>
      </section>
      <section className="panel space-y-2 p-4 text-[14px]">
        <p className="font-semibold">Training jobs</p>
        <p className="text-muted">No training compute is connected, so no job can run here and none has. No model weights have been trained. Paid compute is never started from SheetEase.</p>
        <p className="text-[13.5px] text-muted">To fine-tune later at no cost, download the chat-format files and run the LoRA scripts in <code>training/lora/</code> on your own machine or a free notebook GPU. Then compare the result with the rules engine on the frozen challenge set before using it.</p>
        <button className="btn-plain border border-line !h-9 text-[13px]" disabled={busy} onClick={() => void exportChat()}><Download className="size-4" /> {busy ? 'Preparing…' : 'Download train, validation and eval (.chat.jsonl)'}</button>
        <p className="text-[12.5px] text-muted">{builtIn.length} built-in examples ({DATASET_VERSION}) plus every approved curated example.</p>
      </section>
      <section className="panel p-4 text-[14px]">
        <p className="font-semibold">Training history</p>
        <p className="mt-1 text-muted">Empty: nothing has been trained. Evaluation runs of the rules engine are listed in Evaluation.</p>
      </section>
    </div>
  )
}

interface Security { log: { at: string; actor: string | null; action: string; target: string | null }[]; counts: { flagged: number; drafts: number; imported: number; sources: number; sourcesInReview: number }; flagged: { id: string; title: string; flags: string; sourceId: string | null }[] }

export function SafetyTab() {
  const [data, setData] = useState<Security | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api<Security>('/admin/ai/security').then(setData, (e: Error) => setError(e.message)) }, [])
  if (error) return <p className="text-danger">{error}</p>
  if (!data) return <Skeleton className="h-40" />
  const c = data.counts
  return (
    <div className="space-y-4" data-testid="ai-safety">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Flagged entries" value={c.flagged} hint="instructions aimed at the AI; can't be published until cleared" />
        <Stat label="Drafts" value={c.drafts} hint="not on any device" />
        <Stat label="Imported sources" value={c.sources} hint={`${c.sourcesInReview} still in review`} />
        <Stat label="Imported pieces" value={c.imported} hint="each traced to its source" />
      </div>
      <section className="panel space-y-1.5 p-4 text-[13.5px] text-muted">
        <p className="flex items-center gap-1.5 font-semibold text-fg"><ShieldCheck className="size-4" /> Rules the assistant runs under</p>
        <p>It can only choose one of {ACTIONS.length} registered actions. Each one checks its parameters, shows a preview and saves a version before changing anything; actions that remove data need a second confirmation.</p>
        <p>It never runs JavaScript, SQL, shell commands, macros or code from imports, and it has no access to admin tools or the server.</p>
        <p>Imported text is reference text only. Pieces with secrets or personal data are refused on the device and again on the server. Text that tries to give the assistant instructions is flagged and blocked from publishing.</p>
        <p>It runs on the device by default. Nothing a person types to it is sent to SheetEase.</p>
      </section>
      {data.flagged.length > 0 && (
        <section className="space-y-2"><p className="font-semibold">Flagged, waiting for you</p>
          <ul className="space-y-1.5">{data.flagged.map((f) => <li key={f.id} className="panel flex flex-wrap items-center gap-2 p-3 text-[13.5px]"><b className="min-w-0 break-words">{f.title}</b>{f.flags.split(',').map((x) => <Pill key={x} tone="warn">{x === 'instructions' ? 'instructions to the AI' : x}</Pill>)}<span className="text-[12.5px] text-muted">Open Knowledge to read and clear it.</span></li>)}</ul>
        </section>
      )}
      <section className="space-y-2" aria-label="AI audit log">
        <p className="font-semibold">AI audit log</p>
        {!data.log.length ? <Empty title="No AI changes yet">Imports, edits, publishing, rollbacks and the emergency stop are recorded here.</Empty> : (
          <ul className="panel divide-y divide-line text-[13px]">{data.log.map((l, i) => <li key={i} className="flex flex-wrap gap-x-2 px-3 py-2"><code className="text-fg">{l.action}</code><span className="min-w-0 break-all text-muted">{l.target}</span><span className="ml-auto text-muted">{l.actor ?? 'system'} · {timeAgo(Date.parse(l.at))}</span></li>)}</ul>
        )}
      </section>
    </div>
  )
}
