// Runs an understood request. Every action goes through the registry in actions.ts and a
// handler written here: the assistant cannot run arbitrary code, SQL or admin operations.
// Changes are shown first (prepare), applied only when the person presses Apply (run), and a
// version is saved before each change so "undo" restores exactly what was there.
import { db } from '@/database/db'
import { createWorkbook, logActivity, moveToTrash, restoreVersion, saveWorkbook, snapshot } from '@/database/repo'
import { answer } from '@/engines/assistant'
import { diagnose } from '@/engines/doctor'
import { computeSheet } from '@/engines/formula'
import { ERROR_HELP, FUNCTION_INFO } from '@/engines/functionInfo'
import type { Workbook } from '@/types'
import { CHANGES_WORKBOOK, SCREENS, actionById } from './actions'
import type { Plan } from './intent'
import { excerpt, searchKnowledge } from './knowledge'
import { say } from './lexicon'
import { newWorkbookFor, PlanError, transform, type Preview } from './transforms'
import { lastAiChange, recordAiChange, forgetAiChange } from './memory'

export interface Outcome {
  /** Text shown to the person (already in their language where we have the phrase). */
  message: string
  /** Where to go next, if anywhere. */
  navigate?: string
  table?: { label: string; value: string }[]
  workbookId?: string
}
export interface Prepared {
  preview?: Preview
  /** True when nothing changes, so the answer is shown straight away. */
  instant: boolean
  run: () => Promise<Outcome>
}
export interface RunContext {
  wb?: Workbook
  sheetId?: string
  workbooks: Workbook[]
  now?: number
}

const dayStart = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }

function findWorkbook(which: unknown, list: Workbook[], now: number): Workbook | undefined {
  const live = list.filter((w) => !w.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)
  if (which === 'last') return live[0]
  if (which === 'yesterday') {
    const from = dayStart(now) - 86_400_000, to = dayStart(now)
    return live.find((w) => (w.createdAt >= from && w.createdAt < to)) ?? live.find((w) => w.updatedAt >= from && w.updatedAt < to)
  }
  return live.find((w) => w.id === which)
}

export function prepare(plan: Plan, ctx: RunContext): Prepared {
  const a = plan.action
  if (!a) throw new PlanError(say('unknown', plan.lang))
  if (plan.missing.length) throw new PlanError(plan.question ?? say('clarify', plan.lang))
  const now = ctx.now ?? Date.now()
  const p = plan.params
  const sheet = ctx.wb?.sheets.find((s) => s.id === ctx.sheetId) ?? ctx.wb?.sheets[0]
  const done = (o: Outcome): Prepared => ({ instant: true, run: async () => o })

  if (CHANGES_WORKBOOK.has(a.id)) {
    if (!ctx.wb || !sheet) throw new PlanError('Open or pick a workbook first.')
    const wb = ctx.wb
    const change = transform(plan, wb, sheet.id)
    return {
      instant: false,
      preview: change.preview,
      run: async () => {
        // Make sure nobody changed it in another tab since the preview was made.
        const fresh = await db.workbooks.get(wb.id)
        if (!fresh || fresh.updatedAt !== wb.updatedAt) throw new PlanError('The workbook changed since this preview. Ask again so the preview is up to date.')
        const v = await snapshot(wb, `Before AI: ${change.preview.title}`)
        await saveWorkbook(change.next)
        await logActivity(`AI: ${change.preview.title}`, plan.normalised, wb.id)
        recordAiChange({ at: Date.now(), workbookId: wb.id, versionId: v.id, title: change.preview.title, action: a.id, params: p })
        return { message: `${say('done', plan.lang)} ${change.preview.title}.`, workbookId: wb.id }
      },
    }
  }

  switch (a.id) {
    case 'create_workbook': {
      const made = newWorkbookFor(plan, new Date(now))
      return {
        instant: false,
        preview: made.preview,
        run: async () => {
          const wb = await createWorkbook(made.name, made.sheets, made.templateId ? { templateId: made.templateId } as Partial<Workbook> : {})
          await logActivity(`AI: created ${made.name}`, plan.normalised, wb.id)
          recordAiChange({ at: Date.now(), workbookId: wb.id, title: `Create “${made.name}”`, action: a.id, params: p, created: true })
          return { message: `${say('done', plan.lang)} “${made.name}” is ready.`, navigate: `/app/w/${wb.id}`, workbookId: wb.id }
        },
      }
    }
    case 'open_workbook': {
      const wb = findWorkbook(p.which, ctx.workbooks, now)
      if (!wb) throw new PlanError(p.which === 'yesterday' ? 'I couldn’t find a workbook you made or changed yesterday. Here are your files.' : 'I couldn’t find that workbook.')
      return done({ message: `Opening “${wb.name}”.`, navigate: `/app/w/${wb.id}`, workbookId: wb.id })
    }
    case 'navigate': {
      const sc = SCREENS[String(p.screen)]
      if (!sc) throw new PlanError('Which screen should I open?')
      return done({ message: `Opening ${sc.title}.`, navigate: sc.path })
    }
    case 'ask_data': {
      if (!sheet) throw new PlanError('Pick a workbook so I can look at its data.')
      const r = answer(plan.normalised, sheet)
      return done({ message: r.text, table: r.table })
    }
    case 'explain_error': {
      const code = p.code ? String(p.code).toUpperCase() : undefined
      if (code) {
        const key = Object.keys(ERROR_HELP).find((k) => k.replace(/[!?]/g, '') === code.replace(/[!?]/g, ''))
        if (key) return done({ message: `${key}: ${ERROR_HELP[key]}` })
      }
      if (sheet) {
        const comp = computeSheet(sheet, ctx.wb)
        const found: { label: string; value: string }[] = []
        comp.values.forEach((row, ri) => row.forEach((v, ci) => {
          if (found.length < 6 && typeof v === 'string' && /^#[A-Z/0!?]+/.test(v)) found.push({ label: `Row ${ri + 1}, ${sheet.columns[ci].name}`, value: `${v} — ${ERROR_HELP[v] ?? 'Check the values this formula uses.'}` })
        }))
        const issues = diagnose(sheet, ctx.wb).filter((i) => i.kind === 'formula').slice(0, 3)
        if (found.length || issues.length) return done({ message: `I found ${found.length || issues.length} problem${(found.length || issues.length) > 1 ? 's' : ''} in “${sheet.name}”.`, table: found.length ? found : issues.map((i) => ({ label: 'Formula', value: i.message })) })
        return done({ message: `No formula errors in “${sheet.name}” right now. Tell me the code you see (for example #N/A) and I’ll explain it.` })
      }
      return done({ message: Object.entries(ERROR_HELP).slice(0, 4).map(([k, v]) => `${k}: ${v}`).join('\n') })
    }
    case 'formula_help': {
      const f = FUNCTION_INFO[String(p.function ?? '').toUpperCase()]
      if (!f) { const k = searchKnowledge(plan.normalised, 1)[0]; return done({ message: k ? `${k.title}\n${k.body}` : 'Which function? For example VLOOKUP, SUMIF or XLOOKUP.' }) }
      const extra = searchKnowledge(`${f.name} example`, 3).find((k) => k.id.toLowerCase().includes(f.name.toLowerCase()) && k.category !== 'formula')
      return done({ message: `${/^[A-Z.0-9]+\(/.test(f.syntax) ? f.syntax : `${f.name}(${f.syntax})`}\n${f.description}${extra ? `\n\n${extra.body}` : ''}` })
    }
    case 'explain_feature': {
      const taught = p.entry ? plan.knowledge.find((k) => k.id === p.entry) : undefined
      if (taught) return done({ message: `${taught.title}\n${excerpt(taught.body, plan.normalised)}` })
      const hits = searchKnowledge(String(p.topic ?? plan.normalised), 2)
      if (!hits.length) throw new PlanError(say('unknown', plan.lang))
      return done({ message: hits.map((h) => `${h.title}\n${h.body}`).join('\n\n') })
    }
    case 'undo_ai': {
      const last = lastAiChange()
      if (!last) throw new PlanError('There is no assistant change to undo on this device.')
      return {
        instant: false,
        preview: { title: `Undo: ${last.title}`, lines: [last.created ? 'The workbook it created moves to the bin (you can restore it from Files → Bin).' : 'The workbook goes back to the version saved just before that change. The current state is saved as a version too.'] },
        run: async () => {
          if (last.created) await moveToTrash(last.workbookId)
          else {
            const v = last.versionId ? await db.versions.get(last.versionId) : undefined
            if (!v) throw new PlanError('That version is no longer available (it may have been pruned).')
            await restoreVersion(v)
          }
          forgetAiChange()
          await logActivity(`AI undo: ${last.title}`, undefined, last.workbookId)
          return { message: `${say('done', plan.lang)} Undone: ${last.title}.`, workbookId: last.workbookId }
        },
      }
    }
    case 'repeat_last': {
      const last = lastAiChange()
      if (!last || !CHANGES_WORKBOOK.has(last.action)) throw new PlanError('There is no earlier change to repeat.')
      if (!ctx.wb || !sheet) throw new PlanError('Pick the workbook to repeat it on.')
      return prepare({ ...plan, action: actionById(last.action) ?? null, params: last.params, missing: [] }, ctx)
    }
  }
  throw new PlanError(`“${a.title}” isn’t available yet.`)
}

// ── Multi-step requests ─────────────────────────────────────────────────────
// "Add a GST column, then sort by amount and total it": split into steps, understand each one
// against the sheet as the earlier steps leave it, and check them all before anything changes.
// The whole sequence is one preview, one Apply, one saved version and one Undo.
const STEP_SPLIT = /\s*(?:;|\n|,?\s+(?:and\s+)?then\s+|,?\s+after\s+that\s+|,?\s+next\s+|,?\s+phir\s+|,?\s+uske\s+baad\s+|,?\s+aamele\s+|,?\s+nantara\s+|\s+ನಂತರ\s+|\s+फिर\s+|\s+उसके\s+बाद\s+)\s*/i

export function splitSteps(text: string): string[] {
  return text.split(STEP_SPLIT).map((s) => s.trim()).filter((s) => s.length > 1).slice(0, 6)
}

export interface PreparedSequence { steps: { text: string; plan: Plan; preview: Preview }[]; preview: Preview; run: () => Promise<Outcome> }

/** Plan a request of 2–6 steps. Throws PlanError naming the step that can't be done. */
export function prepareSequence(text: string, understandStep: (step: string, sheet: Workbook['sheets'][number]) => Plan, ctx: RunContext & { wb: Workbook; sheetId: string }): PreparedSequence {
  const parts = splitSteps(text)
  if (parts.length < 2) throw new PlanError('That is one step.')
  let cur = ctx.wb
  const steps: PreparedSequence['steps'] = []
  parts.forEach((part, i) => {
    const sheet = cur.sheets.find((s) => s.id === ctx.sheetId) ?? cur.sheets[0]
    const plan = understandStep(part, sheet)
    if (!plan.action) throw new PlanError(`Step ${i + 1} (“${part}”) wasn't understood. Try saying it another way.`)
    if (plan.missing.length) throw new PlanError(`Step ${i + 1} (“${part}”): ${plan.question ?? say('clarify', plan.lang)}`)
    if (!CHANGES_WORKBOOK.has(plan.action.id)) throw new PlanError(`Step ${i + 1} (“${part}”) is “${plan.action.title}”, which can't be combined with other steps. Ask it on its own.`)
    const change = transform(plan, cur, sheet.id)
    cur = change.next
    steps.push({ text: part, plan, preview: change.preview })
  })
  const danger = steps.map((s) => s.preview.danger).filter(Boolean).join(' ')
  const last = steps.at(-1)!.preview
  const preview: Preview = { title: `${steps.length} steps`, lines: steps.map((s, i) => `${i + 1}. ${s.preview.title}`), sample: last.sample, danger: danger || undefined }
  const lang = steps[0].plan.lang
  const final = cur
  return {
    steps, preview,
    run: async () => {
      const fresh = await db.workbooks.get(ctx.wb.id)
      if (!fresh || fresh.updatedAt !== ctx.wb.updatedAt) throw new PlanError('The workbook changed since this preview. Ask again so the preview is up to date.')
      const v = await snapshot(ctx.wb, `Before AI: ${steps.length} steps`)
      await saveWorkbook(final)
      await logActivity(`AI: ${steps.map((s) => s.preview.title).join(' → ')}`, text, ctx.wb.id)
      recordAiChange({ at: Date.now(), workbookId: ctx.wb.id, versionId: v.id, title: steps.map((s) => s.preview.title).join(' → '), action: 'sequence', params: { steps: steps.map((s) => s.plan.action!.id) } })
      return { message: `${say('done', lang)} ${steps.length} steps.`, workbookId: ctx.wb.id }
    },
  }
}
