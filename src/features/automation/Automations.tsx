import { GripVertical, History, Play, Plus, Sparkles, Trash2, Workflow, X, GraduationCap, SlidersHorizontal } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/shared/Select'
import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion'
import { db } from '@/database/db'
import { runRecipe, STEP_LABEL } from '@/services/workflows'
import type { ExportProfile, Recipe, RecipeStep } from '@/types'
import { Empty, PageHeader, Pill, Section } from '@/components/shared/ui'
import { prompt } from '@/components/shared/Prompt'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { timeAgo, uid } from '@/utils/id'

type Tab = 'recipes' | 'teach' | 'library' | 'profiles'

const LIBRARY: { name: string; description: string; steps: RecipeStep[] }[] = [
  { name: 'One-Tap Daily Closing', description: 'Save a version, tidy the data, export today’s Excel and PDF, then back up everything.', steps: [{ type: 'snapshot', label: 'Daily closing' }, { type: 'doctor' }, { type: 'filter-today', columnId: '' }, { type: 'export-xlsx' }, { type: 'export-pdf' }, { type: 'backup' }] },
  { name: 'Weekly report for the manager', description: 'Clean up, then export a PDF and an Excel file.', steps: [{ type: 'doctor' }, { type: 'export-pdf' }, { type: 'export-xlsx' }] },
  { name: 'Safety backup', description: 'A version in history plus a full workspace backup.', steps: [{ type: 'snapshot' }, { type: 'backup' }] },
  { name: 'Send to accountant', description: 'Sorted by date, exported as CSV and Excel.', steps: [{ type: 'sort', columnId: '', dir: 'asc' }, { type: 'export-csv' }, { type: 'export-xlsx' }] },
]

export default function Automations() {
  const [tab, setTab] = useState<Tab>('recipes')
  return (
    <div>
      <PageHeader eyebrow="Automations" title="Teach Once, Work Forever" subtitle="Turn the steps you repeat into a recipe you run with one tap. Recipes only use actions you can see and undo: versions, Excel Doctor’s safe fixes, exports and backups." />
      <div className="mb-6 min-w-0">
        <AdaptiveTabs<Tab> aria-label="Automations" size="lg" value={tab} onValueChange={setTab} options={[{ value: 'recipes', label: 'My recipes', icon: <Workflow /> }, { value: 'teach', label: 'Teach Once', icon: <GraduationCap /> }, { value: 'library', label: 'Library', icon: <Sparkles /> }, { value: 'profiles', label: 'Export profiles', icon: <SlidersHorizontal /> }]} />
      </div>
      {tab === 'recipes' ? <Recipes /> : tab === 'teach' ? <Teach onSaved={() => setTab('recipes')} /> : tab === 'library' ? <Library onAdded={() => setTab('recipes')} /> : <Profiles />}
    </div>
  )
}

function Recipes() {
  const recipes = useLiveQuery(() => db.recipes.orderBy('createdAt').reverse().toArray(), [], [])
  const runs = useLiveQuery(() => db.recipeRuns.orderBy('at').reverse().limit(20).toArray(), [], [])
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [], [])
  const [editing, setEditing] = useState<string | null>(null)
  const [log, setLog] = useState<Record<string, string[]>>({})
  const [running, setRunning] = useState<string | null>(null)
  const run = async (r: Recipe) => {
    setRunning(r.id)
    setLog((l) => ({ ...l, [r.id]: [] }))
    const ok = await runRecipe(r, r.workbookId ?? null, (line) => setLog((l) => ({ ...l, [r.id]: [...(l[r.id] ?? []), line] })))
    setRunning(null)
    if (ok) notify.success(`“${r.name}” finished`)
    else notify.error(`“${r.name}” stopped`, 'See the log for the step that failed.')
  }
  if (!recipes.length) return <Empty icon={<Workflow />} title="No recipes yet">Start from the Library, or use Teach Once to save the steps you just did.</Empty>
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        {recipes.map((r) => {
          const wb = workbooks.find((w) => w.id === r.workbookId)
          return (
            <article key={r.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-[17px] font-semibold tracking-[-0.01em]">{r.name}</h2>
                  <p className="text-[13px] text-muted">{r.steps.length} steps · {wb ? wb.name : 'no workbook chosen'}{r.lastRunAt ? ` · last run ${timeAgo(r.lastRunAt)}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  <GlassButton size="md" onClick={() => setEditing(editing === r.id ? null : r.id)}>{editing === r.id ? 'Close' : 'Edit'}</GlassButton>
                  <GlassButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Play />} iconPosition="start" disabled={running !== null} onClick={() => run(r)}>{running === r.id ? 'Running…' : 'Run'}</GlassButton>
                </div>
              </div>
              {editing === r.id ? <RecipeEditor recipe={r} /> : (
                <ol className="mt-3 flex flex-wrap gap-1.5 text-[12px]">{r.steps.map((s, i) => <li key={i} className="rounded-full bg-fg/6 px-2.5 py-1">{i + 1}. {STEP_LABEL[s.type]}</li>)}</ol>
              )}
              {log[r.id]?.length ? <ul className="mt-3 space-y-1 rounded-xl bg-fg/4 p-3 font-mono text-[12px]">{log[r.id].map((l, i) => <li key={i}>› {l}</li>)}</ul> : null}
            </article>
          )
        })}
      </div>
      <Section className="!mb-0" title={<span className="flex items-center gap-2"><History aria-hidden className="size-[18px]" /> Run history</span>}>
        <ul className="panel divide-y divide-line text-[14px]">
          {runs.length === 0 && <li className="px-5 py-4 text-muted">No runs yet.</li>}
          {runs.map((x) => (
            <li key={x.id} className="px-5 py-3">
              <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{recipes.find((r) => r.id === x.recipeId)?.name ?? 'Deleted recipe'}</span><Pill tone={x.ok ? 'good' : 'bad'}>{x.ok ? 'OK' : 'Stopped'}</Pill></div>
              <p className="text-[12px] text-faint">{timeAgo(x.at)} · {x.log.length} steps logged</p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

function SortableStep({ id, step, onRemove, children }: { id: string; step: RecipeStep; onRemove: () => void; children?: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex items-center gap-2 rounded-xl border border-line bg-surface p-2.5 ${isDragging ? 'z-10 shadow-lift' : ''}`}>
      <button className="cursor-grab touch-none rounded p-1 text-faint active:cursor-grabbing" aria-label="Drag to reorder" {...attributes} {...listeners}><GripVertical className="size-4" /></button>
      <span className="flex-1 text-[14px]">{STEP_LABEL[step.type]}</span>
      {children}
      <button className="btn-plain !h-8 !px-2" aria-label="Remove step" onClick={onRemove}><X className="size-4" /></button>
    </li>
  )
}

function RecipeEditor({ recipe }: { recipe: Recipe }) {
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [], [])
  const profiles = useLiveQuery(() => db.profiles.toArray(), [], [])
  const wb = workbooks.find((w) => w.id === recipe.workbookId)
  const cols = wb?.sheets[0]?.columns ?? []
  const ids = useMemo(() => recipe.steps.map((_, i) => `s${i}`), [recipe.steps])
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const save = (patch: Partial<Recipe>) => db.recipes.update(recipe.id, patch)
  const setStep = (i: number, s: RecipeStep) => save({ steps: recipe.steps.map((x, k) => (k === i ? s : x)) })
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    save({ steps: arrayMove(recipe.steps, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))) })
  }
  return (
    <div className="mt-4 space-y-3">
      <GlassSelect label="Workbook" className="w-full" value={recipe.workbookId ?? null} onValueChange={(v) => save({ workbookId: v })} placeholder="Choose the workbook this recipe works on" options={workbooks.map((w) => ({ value: w.id, label: w.name }))} />
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-2">
            {recipe.steps.map((s, i) => (
              <SortableStep key={ids[i]} id={ids[i]} step={s} onRemove={() => save({ steps: recipe.steps.filter((_, k) => k !== i) })}>
                {(s.type === 'filter-today' || s.type === 'sort') && (
                  <select className="field !h-8 !w-40 !text-[13px]" value={s.columnId} onChange={(e) => setStep(i, { ...s, columnId: e.target.value })} aria-label="Column">
                    <option value="">Choose column</option>
                    {cols.filter((c) => s.type === 'sort' || c.type === 'date').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                {(s.type === 'export-xlsx' || s.type === 'export-pdf') && profiles.length > 0 && (
                  <select className="field !h-8 !w-40 !text-[13px]" value={s.profileId ?? ''} onChange={(e) => setStep(i, { ...s, profileId: e.target.value || undefined })} aria-label="Export profile">
                    <option value="">Everything</option>
                    {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
              </SortableStep>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(STEP_LABEL) as RecipeStep['type'][]).map((t) => (
          <button key={t} className="rounded-full border border-line px-3 py-1.5 text-[12px] hover:bg-fg/5" onClick={() => save({ steps: [...recipe.steps, t === 'sort' ? { type: 'sort', columnId: '', dir: 'asc' } : t === 'filter-today' ? { type: 'filter-today', columnId: '' } : ({ type: t } as RecipeStep)] })}>
            <Plus className="mr-1 inline size-3" />{STEP_LABEL[t]}
          </button>
        ))}
      </div>
      <div className="flex justify-between">
        <button className="btn-plain" onClick={async () => { const n = await prompt({ title: 'Rename Recipe', label: 'Name', value: recipe.name }); if (n) void save({ name: n }) }}>Rename</button>
        <button className="btn-plain text-danger" onClick={async () => { if (await confirm({ title: `Delete “${recipe.name}”?`, confirmLabel: 'Delete' })) await db.recipes.delete(recipe.id) }}><Trash2 className="size-4" /> Delete recipe</button>
      </div>
    </div>
  )
}

function Teach({ onSaved }: { onSaved: () => void }) {
  const recent = useLiveQuery(() => db.activity.orderBy('at').reverse().filter((a) => !!a.step).limit(15).toArray(), [], [])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const save = async () => {
    const chosen = [...recent].reverse().filter((a) => picked.has(a.id))
    if (!chosen.length) return
    const name = await prompt({ title: 'Name This Recipe', label: 'Recipe name', value: 'My routine', confirmLabel: 'Save Recipe' })
    if (!name) return
    await db.recipes.put({ id: uid('rc'), name, steps: chosen.map((a) => a.step!), workbookId: chosen.find((a) => a.workbookId)?.workbookId ?? null, createdAt: Date.now() })
    notify.success('Recipe saved', 'Run it any time from My recipes.')
    onSaved()
  }
  return (
    <div className="max-w-2xl">
      <div className="panel mb-4 p-5 text-[14px]">
        <p className="font-semibold">SheetEase has been watching what you repeat — only on this device.</p>
        <p className="mt-1 text-muted">Tick the steps you’d like to repeat, oldest first, and save them as a recipe. Next time it’s one tap.</p>
      </div>
      {recent.length === 0 ? <Empty icon={<GraduationCap />} title="Nothing to learn yet">Export an Excel file or a PDF, or make a backup. Those steps appear here.</Empty> : (
        <>
          <ul className="panel divide-y divide-line">
            {recent.map((a) => (
              <li key={a.id}>
                <label className="flex cursor-pointer items-center gap-3 p-3.5">
                  <input type="checkbox" className="size-4 accent-[#790B13]" checked={picked.has(a.id)} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n })} />
                  <span className="flex-1"><span className="block text-[14px] font-medium">{STEP_LABEL[a.step!.type]}</span><span className="block text-[12px] text-muted">{a.detail} · {timeAgo(a.at)}</span></span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4"><GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" disabled={!picked.size} onClick={save}>Save {picked.size || ''} step{picked.size === 1 ? '' : 's'} as a recipe</GlassButton></div>
        </>
      )}
    </div>
  )
}

function Library({ onAdded }: { onAdded: () => void }) {
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [], [])
  const add = async (l: (typeof LIBRARY)[number]) => {
    const wb = workbooks[0]
    const date = wb?.sheets[0]?.columns.find((c) => c.type === 'date')
    const steps = l.steps.map((s) => (s.type === 'filter-today' || s.type === 'sort' ? { ...s, columnId: date?.id ?? '' } : s)).filter((s) => !((s.type === 'filter-today') && !date))
    await db.recipes.put({ id: uid('rc'), name: l.name, description: l.description, steps, workbookId: wb?.id ?? null, createdAt: Date.now() })
    notify.success(`Added “${l.name}”`, wb ? `It works on “${wb.name}”. Change that in Edit.` : 'Choose a workbook in Edit before running it.')
    onAdded()
  }
  return (
    <GlassAccordion variant="tiles" defaultValue={[LIBRARY[0].name]} className="max-w-2xl">
      {LIBRARY.map((l) => (
        <GlassAccordionItem key={l.name} value={l.name}>
          <GlassAccordionTrigger>{l.name}</GlassAccordionTrigger>
          <GlassAccordionContent>
            <p>{l.description}</p>
            <ol className="mt-2 list-decimal pl-5 text-[14px] opacity-80">{l.steps.map((s, i) => <li key={i}>{STEP_LABEL[s.type]}</li>)}</ol>
            <button className="mt-3 rounded-full bg-[#790B13] px-4 py-2 text-[14px] font-medium text-[#FFF0DC]" onClick={() => add(l)}>Add to my recipes</button>
          </GlassAccordionContent>
        </GlassAccordionItem>
      ))}
    </GlassAccordion>
  )
}

/** Intelligent Export Profiles: save what different people should see. */
function Profiles() {
  const profiles = useLiveQuery(() => db.profiles.toArray(), [], [])
  const workbooks = useLiveQuery(() => db.workbooks.filter((w) => !w.deletedAt).toArray(), [], [])
  const allCols = useMemo(() => { const m = new Map<string, string>(); workbooks.forEach((w) => w.sheets.forEach((s) => s.columns.forEach((c) => m.set(c.id, `${c.name} (${w.name})`)))); return [...m.entries()] }, [workbooks])
  const add = async () => {
    const name = await prompt({ title: 'New Export Profile', message: 'For example: Manager, Customer, Accountant.', label: 'Profile name', confirmLabel: 'Create' })
    if (!name) return
    const p: ExportProfile = { id: uid('p'), name, hiddenColumnIds: [], includePhotos: true, includeTotals: true, orientation: 'landscape' }
    await db.profiles.put(p)
  }
  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-[14px] text-muted">A profile hides the columns one audience shouldn’t see (for example cost prices for customers) and remembers photo, totals and page settings. Pick a profile from the Export menu or in a recipe step.</p>
      <GlassButton size="md" icon={<Plus />} iconPosition="start" onClick={add}>New profile</GlassButton>
      {profiles.map((p) => (
        <details key={p.id} className="panel p-4">
          <summary className="cursor-pointer font-semibold">{p.name} <span className="text-[12px] font-normal text-muted">· hides {p.hiddenColumnIds.length} column{p.hiddenColumnIds.length === 1 ? '' : 's'}</span></summary>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <p className="mb-1 text-[13px] text-muted">Hide these columns</p>
              <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-line p-2">
                {allCols.map(([id, label]) => (
                  <label key={id} className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[#790B13]" checked={p.hiddenColumnIds.includes(id)} onChange={(e) => db.profiles.update(p.id, { hiddenColumnIds: e.target.checked ? [...p.hiddenColumnIds, id] : p.hiddenColumnIds.filter((x) => x !== id) })} />{label}</label>
                ))}
              </div>
            </div>
            <div className="space-y-2 text-[14px]">
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={p.includePhotos} onChange={(e) => db.profiles.update(p.id, { includePhotos: e.target.checked })} /> Include photos</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={p.includeTotals} onChange={(e) => db.profiles.update(p.id, { includeTotals: e.target.checked })} /> Include totals</label>
              <label className="flex flex-col gap-1"><span className="text-[13px] text-muted">PDF title</span><input className="field" value={p.title ?? ''} onChange={(e) => db.profiles.update(p.id, { title: e.target.value || undefined })} /></label>
              <label className="flex flex-col gap-1"><span className="text-[13px] text-muted">PDF pages</span><select className="field" value={p.orientation} onChange={(e) => db.profiles.update(p.id, { orientation: e.target.value as 'portrait' | 'landscape' })}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label>
              <button className="btn-plain text-danger" onClick={() => db.profiles.delete(p.id)}><Trash2 className="size-4" /> Delete profile</button>
            </div>
          </div>
        </details>
      ))}
    </div>
  )
}
