// Turns dataset examples into the chat format used by the offline LoRA scripts in training/.
// The model is taught one job: read a request and answer with a JSON plan naming one registered
// action and its parameters (or {"action": null} to refuse). SheetEase still validates every
// plan against the action registry before anything happens, whatever a model says.
import { ACTIONS } from './actions'
import type { Example } from './dataset'

export const SYSTEM_PROMPT = `You turn a spreadsheet request into a JSON plan for SheetEase. Reply with JSON only: {"action": "<id>", "params": {...}} using one of these actions, or {"action": null} when the request is unsafe, unclear or not about the spreadsheet. Actions: ${ACTIONS.map((a) => a.id).join(', ')}.`

export function toChatRecord(e: Pick<Example, 'text' | 'intent' | 'params' | 'lang'>) {
  return { messages: [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: e.text },
    { role: 'assistant', content: JSON.stringify(e.intent ? { action: e.intent, params: e.params ?? {} } : { action: null }) },
  ], lang: e.lang }
}

export const toChatJsonl = (list: Pick<Example, 'text' | 'intent' | 'params' | 'lang'>[]) => list.map((e) => JSON.stringify(toChatRecord(e))).join('\n') + '\n'
