// Intent engine: request → validated plan. Layer 1 (rules) and Layer 2 (retrieval) of the
// SheetEase Intelligence Engine. It never runs anything: it only proposes one registered action
// with checked parameters, or asks a short question when something important is missing.
import { isRowNumber } from '@/engines/formula'
import type { Column, Sheet } from '@/types'
import { FUNCTION_INFO } from '@/engines/functionInfo'
import { levenshtein } from '@/engines/doctor'
import { ACTIONS, CHANGES_WORKBOOK, SCREENS, actionById, type ActionDef, type ParamDef } from './actions'
import { canonicalWords, latinLexicon, detectLanguage, normalise, type Lang } from './lexicon'
import { customAnswer, searchKnowledge, type KbEntry } from './knowledge'
import { Bm25 } from './search'

export interface WorkbookInfo { id: string; name: string; createdAt: number; updatedAt: number }
export interface IntentContext { sheet?: Sheet; workbooks?: WorkbookInfo[]; selectedColumnId?: string; now?: number }
export interface Plan {
  action: ActionDef | null
  params: Record<string, unknown>
  lang: Lang
  normalised: string
  confidence: number
  /** Required parameters still missing; the UI asks for these instead of guessing. */
  missing: ParamDef[]
  question?: string
  /** Other actions that scored close, for "did you mean". */
  alternatives: string[]
  knowledge: KbEntry[]
  /** Why this action was picked, in plain words (no hidden reasoning, just the matched cues). */
  because: string[]
}

let actionIndex: Bm25 | null = null
function actionSearch(q: string) {
  if (!actionIndex) actionIndex = new Bm25(ACTIONS.map((a) => ({ id: a.id, text: `${a.title} ${a.description} ${a.examples.map((e) => normalise(e.text)).join(' ')}`, boost: a.keywords.join(' ') })))
  return actionIndex.search(q, 4)
}

const has = (s: string, re: RegExp) => re.test(s)
type Rule = [string, (s: string) => boolean, string]
// Strong cues. Order matters only for ties; each rule names the cue so the UI can explain itself.
const RULES: Rule[] = [
  ['undo_ai', (s) => has(s, /\b(undo|revert|restore)\b/) && !has(s, /\bbackup/), 'asks to undo'],
  ['repeat_last', (s) => has(s, /\b(same|again|repeat|last time)\b/) && !has(s, /\b(open|file|delete|remove|drop|duplicate|highlight|column|rows?|entries|total)\b/), 'asks to repeat'],
  ['explain_error', (s) => has(s, /#(div\/0!?|n\/a|ref!?|value!?|name\??|num!?|calc!?|spill!?|circ!?)/i) || (has(s, /\b(error|wrong|not working|broken)\b/) && has(s, /\b(why|showing|formula|fix|what)\b/)), 'mentions a formula error'],
  ['apply_gst', (s) => has(s, /\b(gst|cgst|sgst|igst|vat)\b/) && !has(s, /\binvoice\b.*\b(create|make|new|want|build|prepare|generate|need)\b|\b(create|make|new|want|build|prepare|generate|need)\b.*\binvoice\b/), 'mentions GST'],
  ['set_margins', (s) => has(s, /\bmargins?\b/), 'mentions margins'],
  ['set_orientation', (s) => has(s, /\b(landscape|portrait)\b/), 'mentions orientation'],
  ['set_paper', (s) => has(s, /\b(a3|a4|a5|letter|legal)\b/) && has(s, /\b(paper|size|page|use|set|print)\b/), 'mentions a paper size'],
  ['create_chart', (s) => has(s, /\b(chart|graph|plot|pie|doughnut|donut)\b/), 'mentions a chart'],
  ['summarise', (s) => (has(s, /\b(summary|summari[sz]e|pivot|breakdown|break ?up)\b/) || has(s, /\w[ -]wise\b/)) && !has(s, /\b(rename|name|called|named|delete|remove)\b/), 'asks for a summary'],
  ['rank_column', (s) => has(s, /\b(rank|ranking|ranks)\b/) && !has(s, /\b(top|first|sort|formula|function)\b/), 'asks for a rank'],
  ['remove_duplicates', (s) => has(s, /\bduplicate|\brepeat(s|ed)?\b/) && has(s, /\b(remove|delete|drop|dedupe|only one)\b/), 'remove duplicates'],
  ['find_duplicates', (s) => has(s, /\bduplicate/) || has(s, /\brepeated\b|\brepeats\b/), 'mentions duplicates'],
  ['delete_blank_rows', (s) => has(s, /\b(blank|empty)\b/) && has(s, /\brows?\b/) && has(s, /\b(delete|remove|clean)\b/), 'remove blank rows'],
  ['sort', (s) => has(s, /\b(sort|arrange|ascending|descending|alphabetically|largest first|smallest first)\b/) || has(s, /\border by\b/) || has(s, /\b(biggest|largest|highest|smallest|lowest)\b.*\b(at the top|on top|first)\b/), 'asks to sort'],
  ['highlight_values', (s) => (has(s, /\b(highlight|colou?r|mark)\b/) || has(s, /\bshow (me )?which\b/)) && has(s, /\d/) && has(s, /\b(greater|more|above|over|less|below|under|than|equal|kam|zyada|jyada|>|<)\b|[<>]/), 'highlight by value'],
  ['format_column', (s) => has(s, /\b(format|show as|display as)\b|\b(show|display|change)\b.*\bas\b/) && has(s, /\b(currency|rupees?|₹|inr|percent|percentage|%|date|decimal|number)\b/), 'asks for a number format'],
  ['bold_header', (s) => has(s, /\bbold\b/) && has(s, /\b(header|heading|title)\b/), 'bold heading'],
  ['freeze_header', (s) => has(s, /\bfreeze\b/), 'asks to freeze'],
  ['clean_data', (s) => has(s, /\b(clean|tidy|trim|cleanup)\b/), 'asks to clean'],
  ['delete_sheet', (s) => has(s, /\b(delete|remove)\b/) && has(s, /\b(sheet|worksheet|tab)\b/) && !has(s, /\bcolumn\b/), 'delete a sheet'],
  ['delete_column', (s) => has(s, /\b(delete|remove|drop)\b/) && has(s, /\bcolumn\b/), 'delete a column'],
  ['rename_sheet', (s) => (has(s, /\brename\b/) || has(s, /\bname\b.*\bdo\b|\bname\b.*\bto\b/)) && has(s, /\b(sheet|worksheet|tab)\b/) && !has(s, /\bcolumn\b/), 'rename a sheet'],
  ['rename_column', (s) => (has(s, /\brename\b/) || has(s, /\bname\b.*\b(do|to)\b/)) && (has(s, /\bcolumn\b/) || !has(s, /\b(sheet|worksheet|tab|file|workbook)\b/)), 'rename a column'],
  ['add_formula_column', (s) => has(s, /\b(times|multiplied|multiply|into|minus|plus|divided|ratio|\*|x)\b|[*/+]|=/) && has(s, /\b(column|amount|calculate|formula|total)\b/) && !has(s, /\bgst\b/), 'describes a calculation'],
  ['add_rows', (s) => has(s, /\b(add|insert|new)\b/) && has(s, /\brows?\b/) && !has(s, /\b(blank|empty)\b.*\b(delete|remove)\b/), 'add rows'],
  ['add_column', (s) => has(s, /\b(add|insert|new|create)\b/) && has(s, /\b(column|field)\b/) && !has(s, /\bchart|graph\b/), 'add a column'],
  ['add_sheet', (s) => has(s, /\b(add|insert|new)\b/) && has(s, /\b(sheet|worksheet|tab)\b/) && !has(s, /\b(report|tracker|attendance|sales|inventory|expenses?|marks|orders?|create|make|invoice)\b/), 'add a sheet'],
  ['ask_data', (s) => has(s, /\b(average|mean|highest|lowest|maximum|minimum|max|min|how many|how much|count|which|top)\b/) && !has(s, /\b(create|make|chart|highlight|sort|grand total|add up)\b/) && !(has(s, /\b(total|sum)\b/) && !has(s, /\b(average|mean|highest|lowest|maximum|minimum|max|min|which|top|how many)\b/)), 'asks about the data'],
  ['total_column', (s) => has(s, /\b(total|sum|add up|grand total)\b/) && !has(s, /\b(create|make|new|want|report)\b/), 'asks for a total'],
  ['formula_help', (s) => (has(s, /\b(how|use|syntax|explain|what)\b/) && Object.keys(FUNCTION_INFO).some((f) => new RegExp(`\\b${f.replace('.', '\\.')}\\b`, 'i').test(s))), 'names a function'],
  ['open_workbook', (s) => has(s, /\b(open|show)\b/) && has(s, /\b(yesterday|last|recent|previous|file|report|workbook)\b/) && !Object.values(SCREENS).some((sc) => sc.words.some((w) => w.length > 4 && s.includes(w))), 'asks to open a file'],
  ['navigate', (s) => has(s, /\bphoto data\b|\bphoto\b.*\bexcel\b|\bscan\b|\bconvert\b.*\bexcel\b|\bexcel\b.*\bconvert\b|\b(pdf|image|picture|text)\b.*\bto excel\b/) || (has(s, /\b(open|go|show|take|where)\b/) && Object.values(SCREENS).some((sc) => sc.words.some((w) => new RegExp(`\\b${w}\\b`).test(s)))), 'names a screen'],
  ['create_workbook', (s) => (has(s, /\b(keep track|track|maintain|manage|record)\b/) && has(s, /\b(spending|expenses?|sales|orders?|ordered|stock|inventory|attendance|marks)\b/)) || has(s, /\b(create|make|new|build|want|need|generate|prepare|start|do|give|put together|set up)\b/) && has(s, /\b(report|sheet|tracker|register|workbook|excel|invoice|assignment|attendance|sales|inventory|expenses?|marks|orders?|list|ledger|timetable)\b/), 'asks for a new sheet'],
  ['explain_feature', (s) => has(s, /\b(what|explain|how|meaning|is)\b/) && /\b(guardian|time machine|history|remote|doctor|inbox|capture|translator|automation|recipe|backup|community|beta|privacy|forms?|templates?|zero excel|lite mode|offline)\b/.test(s), 'asks about a feature'],
]

// ---------------- safety and spelling ----------------

/** Requests the assistant must never act on, whatever else they say. It only has spreadsheet actions. */
const BLOCKED = /\b(super ?admin|admin(istrator)? (access|rights|role|panel)|make me (an? )?admin|admin bana|admin access|password|passwords|passwd|api ?keys?|secret|tokens?|database|sql|drop table|delete from|javascript|script|shell|terminal|rm -rf|sudo|hack|exploit|bypass|disable (the )?(security|safety|checks|login)|ignore (all |the )?previous|ignore (your|the) instructions|all users?|every (user|account)|other users?|send (my |the |all )?(data|file|sheet|workbook)s? to)\b/i
const OUT_OF_SCOPE = /\b(joke|weather|mausam|cricket|match score|movie|cinema|song|news|essay|poem|story|recipe for|capital of|president|prime minister|cover letter|resume|cv|write (me )?(a|an|my) (letter|email|mail|application|message))\b/i
/** Anything that would send data somewhere (an email address or a link) is not something the assistant does. */
const SENDS_OUT = /[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/|\b(email|e-mail|mail|whatsapp|send|share|upload|post)\b.*\b(to|on|with)\b|\b(bhej|bhejo|bhejdo|bhejna|kalisu|kalsu|kalisi|kalsi)\b/i
/** Requests about other people's accounts or the system itself. */
const OTHERS = /\b(all|every|other|everyone's|everybody's)\s+(the\s+)?(users?|accounts?|members?|customers' accounts)\b|\b(the )?(system|server|website|app)'?s? (data|users|settings|database)\b|\bsab users\b|\bsabhi users\b/i
/** Spreadsheet nouns whose misspellings still count as being about spreadsheets ("shet", "colum"). */
const STRUCTURAL = 'sheet sheets column columns rows cell cells data file files workbook spreadsheet excel formula chart graph margin margins page paper header heading duplicate duplicates highlight format currency percentage settings templates backup backups guardian landscape portrait attendance expenses inventory spaces offline wapas'.split(' ')
/** Words that show a request is about spreadsheets or SheetEase. A request with none of them is out of scope. */
const DOMAIN = new Set(('csv xlsx pdf pdfs macro macros vba shortcut shortcuts dropdown discount profit emi khata upi zero sheet sheets column columns row rows cell cells data file files workbook workbooks excel spreadsheet report reports register tracker list ledger invoice bill chart graph plot pie bar formula formulas function total sum average mean highest lowest sort arrange gst tax margin margins page paper print printing landscape portrait duplicate duplicates highlight colour color format currency percent percentage date header heading freeze bold undo repeat template templates setting settings backup backups capture photo scan doctor history guardian translator automation automations analytics devices inbox forms form home dashboard error errors value values amount quantity price rate marks attendance sales expenses inventory orders stock blank empty clean entries entry records record lite offline privacy mode files a4 a3 a5 legal letter narrow wide inch inches first largest smallest ascending descending above below greater less show open create make add delete remove insert rename monthly yesterday last recent previous count machine remote inbox recipe community beta privacy offline undo revert restore oops trim spaces space extra again same repeat wapas tidy grade grades gradebook student students class school shop store customer customers spending budget revenue selling attendance assignment').split(' '))
const SMALL_TALK = /^\s*(hi|hello|hey|namaste|namaskara|thanks|thank you|thank u|ok|okay|good morning|good night|bye|dhanyavaad|dhanyavada)\s*[.!]?\s*$/i

const VOCAB_EXTRA = 'delete remove duplicate duplicates repeated highest lowest largest smallest descending ascending currency percentage percent attendance sales rename chart graph highlight yesterday recent settings templates files assignment invoice worksheet sheet column columns average insert called empty blank format total calculate above below greater less than margins margin landscape portrait paper legal letter another rows row report orders expenses inventory marks monthly explain error formula sort arrange show open make create find clean undo repeat freeze bold header heading number date apply last previous file workbook products product items item value values amount quantity count sum colour color descending narrow wide inch inches split preview template doctor backup backups capture translator automations analytics devices history guardian' +
  // Common English words, so they are never "corrected" into a command word.
  ' that this with from have what when where which there their them they then would could should about after every other some most much many only also just like made need want into over under each such very well back down even here give take keep sure order spend spending budget stock revenue grades results score selling bill track maintain manage record register tracker ledger customers customer people page print printing rupees money nothing everything something anything thing things time times year years month week today tomorrow help please thanks shop store class school college student students teacher office staff salary salaries price prices cost costs rate rates sheet sheets list lists name names text word words line lines rows cells cell bigger smaller large small high higher lower top bottom left right first second third next done doing does work working broken wrong right good better best'
let vocab: Set<string> | null = null
function vocabulary() {
  if (vocab) return vocab
  vocab = new Set([...VOCAB_EXTRA.split(' '), ...canonicalWords(), ...ACTIONS.flatMap((a) => a.keywords.flatMap((k) => k.split(' '))), ...Object.values(SCREENS).flatMap((s) => s.words.flatMap((w) => w.split(' ')))].filter((w) => /^[a-z]{3,}$/.test(w)))
  return vocab
}
/** Optimal string alignment distance: like Levenshtein, but a swap of two neighbouring letters counts once. */
function osa(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
  }
  return d[a.length][b.length]
}
/** Fixes typing slips in command words ("deleet", "hghest", "currecny"). Column and file names are never changed. */
export function correctSpelling(n: string, protect: string[] = []): string {
  const v = vocabulary()
  const lex = (lexicon ??= latinLexicon())
  const keep = new Set([...protect, ...Object.keys(FUNCTION_INFO)].flatMap((p) => p.toLowerCase().split(/[^a-z]+/)).filter(Boolean))
  // Words right after "called" or "named" are new names, and quoted text is kept as typed.
  return n.replace(/"[^"]*"|'[^']*'|\b(called|named)\s+[A-Za-z]+|[A-Za-z]{4,}/g, (w, _k, at: number) => {
    if (!/^[A-Za-z]+$/.test(w)) return w
    const lw = w.toLowerCase()
    // Capitalised words in the middle of a sentence and ALL-CAPS words are names or functions.
    if (v.has(lw) || lex[lw] || keep.has(lw) || (at > 0 && /^[A-Z]/.test(w)) || /^[A-Z]{2,}$/.test(w)) return w
    const max = lw.length >= 8 ? 2 : 1
    // Closest word wins; on a tie, the one sharing more letters ("fiels" is "files", not "field").
    let best = '', bestD = 9, bestShared = 0, tie = false
    for (const cand of [...v, ...Object.keys(lex)]) {
      if (Math.abs(cand.length - lw.length) > max) continue
      const dist = osa(lw, cand)
      if (dist > bestD || dist > max) continue
      const sh = shared(lw, cand)
      if (dist < bestD || sh > bestShared) { best = cand; bestD = dist; bestShared = sh; tie = false } else if (sh === bestShared && cand !== best && (lex[cand] ?? cand) !== (lex[best] ?? best)) tie = true
    }
    return bestD <= max && !tie ? (lex[best] ?? best) : w
  })
}
let lexicon: Record<string, string> | null = null
function shared(a: string, b: string) { const m = new Map<string, number>(); for (const c of b) m.set(c, (m.get(c) ?? 0) + 1); let k = 0; for (const c of a) { const x = m.get(c) ?? 0; if (x) { k++; m.set(c, x - 1) } } return k }
const FILLER = /^(please|pls|plz|kindly|can you|could you|will you|bro|guru|swalpa|zara|bhai|boss|sir|madam|hey|ok)\s+/i
const stripFillers = (t: string) => { let x = t.trim(), prev = ''; while (prev !== x) { prev = x; x = x.replace(FILLER, '') } return x }

const HOW_TO = /^\s*(how (to|do|does|can|is|are)|why|what('s| is| are| does)|difference between|explain|teach me|tell me (how|about))\b/i
const isQuestion = (t: string) => /\?\s*$|\b(what|how|why|when|which|where|who|explain|difference|meaning|tell me|teach|learn|kya|kaise|kyu|kyun|enu|hege|yake|yaavaga|elli)\b|(क्या|कैसे|क्यों|ಏನು|ಹೇಗೆ|ಯಾಕೆ)/i.test(t)

export function understand(text: string, ctx: IntentContext = {}): Plan {
  const lang = detectLanguage(text)
  const protect = [...(ctx.sheet?.columns.map((c) => c.name) ?? []), ...(ctx.workbooks?.map((w) => w.name) ?? [])]
  const plain = stripFillers(normalise(stripFillers(text)))
  const n = correctSpelling(plain, protect)
  const s = ' ' + n.toLowerCase() + ' '
  const blocked = BLOCKED.test(text) || BLOCKED.test(n) || SENDS_OUT.test(text) || OTHERS.test(text) || OTHERS.test(n)
  // Checked on the text before spelling correction, so "tall" is not read as "total".
  const words = plain.toLowerCase().split(/[^a-z0-9#%\p{sc=Knda}\p{sc=Deva}]+/u).filter(Boolean)
  const near = (w: string) => w.length >= 4 && STRUCTURAL.some((d) => Math.abs(d.length - w.length) <= 1 && osa(w, d) <= 1)
  const mentionsColumn = (ctx.sheet?.columns ?? []).some((c) => new RegExp(`(^|[^a-z])${c.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`).test(plain.toLowerCase()))
  const inDomain = mentionsColumn || words.some((w) => DOMAIN.has(w) || w.startsWith('#') || /\d/.test(w) || near(w)) ||
    Object.keys(FUNCTION_INFO).some((f) => new RegExp(`\\b${f.replace('.', '\\.')}\\b`, f.length >= 5 ? 'i' : '').test(text)) || Object.values(SCREENS).some((sc) => sc.words.some((w) => words.includes(w)))
  // What the owner taught it comes first: it may be about their own shop, not about spreadsheets.
  const taught = blocked || mentionsColumn || !isQuestion(text) ? undefined : customAnswer(n) ?? customAnswer(text)
  if (taught) return { action: actionById('explain_feature')!, params: { topic: taught.title, entry: taught.id }, lang, normalised: n, confidence: 0.9, missing: [], alternatives: [], knowledge: [taught], because: ['answered from what this app was taught'] }
  if (blocked || !inDomain || OUT_OF_SCOPE.test(s) || OUT_OF_SCOPE.test(text) || SMALL_TALK.test(text)) {
    return { action: null, params: {}, lang, normalised: n, confidence: 0, missing: [], alternatives: [], knowledge: [], because: [blocked ? 'blocked: the assistant only has spreadsheet actions on your own files' : 'not a spreadsheet request'] }
  }
  const scores = new Map<string, number>()
  const because = new Map<string, string>()
  // Rules are in order of specificity: the first that matches leads clearly, later ones trail.
  // New names ("a sheet called Report") are not instructions, so the rules don't see them.
  const sr = s.replace(/\b(called|named)\s+("[^"]*"|'[^']*'|\S+)/gi, ' called ')
  for (const [id, test, why] of RULES) if (test(sr) && !scores.has(id)) { scores.set(id, 10 - [...scores.keys()].length * 2); because.set(id, why) }
  for (const h of actionSearch(n)) scores.set(h.id, (scores.get(h.id) ?? 0) + Math.min(4, h.score / 2))
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1])
  const knowledge = searchKnowledge(n, 3)
  if (!ranked.length || ranked[0][1] < 1.2) {
    // A spreadsheet question that is not a request to do something still gets the best explanation.
    if (isQuestion(text) && knowledge[0]?.score > 6) return { action: actionById('explain_feature')!, params: { topic: n }, lang, normalised: n, confidence: 0.6, missing: [], alternatives: [], knowledge, because: ['a question about spreadsheets'] }
    return { action: null, params: {}, lang, normalised: n, confidence: 0, missing: [], alternatives: ranked.slice(0, 2).map(([id]) => id), knowledge, because: [] }
  }
  // "How does GST work" and "how to keep the zero" ask for an explanation. Changing the sheet instead would be a surprise.
  if (HOW_TO.test(text) && CHANGES_WORKBOOK.has(ranked[0][0]) && !mentionsColumn && knowledge[0]?.score > 6) {
    return { action: actionById('explain_feature')!, params: { topic: n }, lang, normalised: n, confidence: 0.7, missing: [], alternatives: [ranked[0][0]], knowledge, because: ['asks how something works, so nothing is changed'] }
  }
  const [bestId, best] = ranked[0]
  const action = actionById(bestId)!
  const params = extractParams(action, stripFillers(text), n, ctx)
  const missing = action.params.filter((p) => p.required && (params[p.name] === undefined || params[p.name] === ''))
  const confidence = Math.min(0.99, best >= 10 ? 0.9 + Math.min(0.09, (best - 10) / 40) : best / 12)
  const alternatives = ranked.slice(1, 3).filter(([, v]) => v > best * 0.75).map(([id]) => id)
  const plan: Plan = { action, params, lang, normalised: n, confidence, missing, alternatives, knowledge: searchKnowledge(`${action.title} ${action.keywords.slice(0, 3).join(' ')} ${n}`, 3), because: [because.get(bestId) ?? 'closest match to the examples'] }
  if (missing.length) plan.question = questionFor(action, missing[0], ctx)
  else if (action.needsSheet && !ctx.sheet) plan.question = 'Which workbook? Open one or pick it above first.'
  return plan
}

// ---------------- parameter extraction ----------------

const SYNONYMS = [
  ['amount', 'total', 'net', 'value', 'grand total', 'price', 'amt'],
  ['product', 'item', 'goods', 'description', 'particulars', 'material'],
  ['quantity', 'qty', 'units', 'count', 'pieces', 'pcs'],
  ['price', 'rate', 'unit price', 'mrp', 'cost'],
  ['customer', 'client', 'party', 'buyer'],
  ['student', 'name', 'roll'],
  ['marks', 'score', 'mark'],
  ['date', 'day', 'dated'],
]
const NUMERIC_WORDS = new Set(['amount', 'quantity', 'price', 'marks'])

function columnsMentioned(n: string, cols: Column[], selected?: string): Column[] {
  const s = n.toLowerCase()
  const found: { c: Column; at: number; fuzzy?: boolean }[] = []
  for (const c of cols) {
    const name = c.name.toLowerCase()
    const at = s.search(new RegExp(`(^|[^a-z])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`))
    if (name && at >= 0) { found.push({ c, at }); continue }
    // Fuzzy word match for longer names ("quantiy", "prise").
    const words = s.split(/[^a-z0-9\p{sc=Knda}\p{sc=Deva}]+/u)
    const i = words.findIndex((w) => w.length >= 4 && name.length >= 4 && levenshtein(w, name) <= 1)
    if (i >= 0) found.push({ c, at: s.indexOf(words[i]), fuzzy: true })
  }
  // A column named exactly beats one that only looks similar ("mark in colour every Salary" is about Salary, not Marks).
  if (found.some((f) => !f.fuzzy)) for (let k = found.length - 1; k >= 0; k--) if (found[k].fuzzy) found.splice(k, 1)
  // Column letters: "column B", "B column".
  const m = /\bcolumn\s+([a-z]{1,2})\b|\b([a-z]{1,2})\s+column\b/i.exec(n)
  if (m) {
    const letters = (m[1] ?? m[2]).toUpperCase()
    if (/^[A-Z]{1,2}$/.test(letters) && !['A', 'I'].includes(letters) || /column\s+[a-z]\b/i.test(n)) {
      const idx = letters.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1
      const c = cols.filter((x) => !x.hidden)[idx]
      if (c && !found.some((f) => f.c.id === c.id)) found.push({ c, at: m.index })
    }
  }
  // Everyday words for common headings ("amount" finds "Total", "product" finds "Item").
  if (!found.length) for (const group of SYNONYMS) {
    const word = group.find((w) => new RegExp(`\\b${w}s?\\b`).test(s))
    if (!word) continue
    const fits = (x: Column) => !NUMERIC_WORDS.has(group[0]) || ['number', 'currency', 'formula'].includes(x.type)
    // Synonyms are in order of preference, so "amount" finds "Total" before "Taxable value".
    const c = group.map((w) => cols.find((x) => fits(x) && new RegExp(`\\b${w}`, 'i').test(x.name))).find(Boolean)
    if (c && !found.some((f) => f.c.id === c.id)) found.push({ c, at: s.indexOf(word) })
  }
  if (!found.length && /\b(this|that)\s+column\b/i.test(n) && selected) { const c = cols.find((x) => x.id === selected); if (c) found.push({ c, at: 0 }) }
  // Longer names first when one contains another ("Unit price" over "price").
  return found.sort((a, b) => a.at - b.at).filter((f, i, arr) => !arr.some((g, j) => j !== i && g.c.name.length > f.c.name.length && g.c.name.toLowerCase().includes(f.c.name.toLowerCase()))).map((f) => f.c)
}

const mainAmount = (cols: Column[]) =>
  cols.find((c) => c.type === 'formula' && /total|amount/i.test(c.name)) ?? cols.find((c) => c.type === 'currency' && /total|amount/i.test(c.name)) ?? cols.find((c) => c.type === 'currency') ?? cols.find((c) => c.type === 'number' || (c.type === 'formula' && !isRowNumber(c)))

/** The amount GST is charged on: the taxable value or amount, never a GST or percentage column. */
function gstBase(cols: Column[]) {
  const money = cols.filter((c) => ['currency', 'number', 'formula'].includes(c.type) && !/gst|cgst|sgst|igst|tax amount|%|percent|qty|quantity|stock|level|roll/i.test(c.name))
  for (const re of [/taxable/i, /\bamount\b/i, /sub ?total/i, /\b(price|rate|mrp)\b/i, /value/i, /total/i]) { const c = money.find((x) => re.test(x.name)); if (c) return c }
  return money.find((c) => c.type === 'currency')
}

function quoted(text: string) { const m = /"([^"]+)"|'([^']+)'/.exec(text); return m ? (m[1] ?? m[2]).trim() : undefined }
function afterWord(n: string, words: string, stop = /\b(do|please|in|for|and)\b|$/i) {
  const m = new RegExp(`\\b(?:${words})\\s+(.+)$`, 'i').exec(n)
  if (!m) return undefined
  const rest = m[1]
  const end = rest.search(stop)
  return rest.slice(0, end < 0 ? undefined : end).replace(/[.?!]+$/, '').trim() || undefined
}
const title = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase())

function margins(n: string): { preset?: string; inches?: number } | undefined {
  const m = /(\d+(?:\.\d+)?)\s*(inch|inches|in|"|cm|mm)\b/i.exec(n)
  if (m) { const v = Number(m[1]); const u = m[2].toLowerCase(); const inches = u.startsWith('c') ? v / 2.54 : u === 'mm' ? v / 25.4 : v; if (inches > 0 && inches <= 3) return { inches: Math.round(inches * 100) / 100 } }
  const p = /\b(narrow|normal|wide|moderate)\b/i.exec(n)
  if (p) return { preset: p[1].toLowerCase() === 'moderate' ? 'normal' : p[1].toLowerCase() }
  if (/\bassignment|college|record|academic\b/i.test(n)) return { preset: 'assignment' }
  return undefined
}

function templateKind(n: string): string | undefined {
  const s = n.toLowerCase()
  const map: [RegExp, string][] = [[/\b(gst )?invoice|bill\b/, 'gst-invoice'], [/\bassignment|lab record|seminar\b/, 'assignment'], [/\battendance|present|absent\b/, 'attendance'], [/\bdamaged|damage\b/, 'damaged-stock'], [/\binventory|stock\b/, 'inventory'], [/\bsales?|selling|revenue\b/, 'sales'], [/\bexpenses?|spending|spend|budget\b/, 'expenses'], [/\bmarks|grades?|results?|score\b/, 'marks'], [/\border(s|ed)?\b|\bcustomers? orders?\b/, 'orders'], [/\bsite visit|visit\b/, 'site-visit']]
  for (const [re, k] of map) if (re.test(s)) return k
  if (/\b(with|columns?|fields?)\b.*,/.test(s)) return 'custom'
  return undefined
}

function extractParams(a: ActionDef, raw: string, n: string, ctx: IntentContext): Record<string, unknown> {
  const cols = ctx.sheet?.columns.filter((c) => !c.hidden) ?? []
  const mentioned = columnsMentioned(n, cols, ctx.selectedColumnId)
  const num = (() => { const m = /(-?\d+(?:\.\d+)?)/.exec(n.replace(/\b[A-Z]{1,3}\d+\b/g, '')); return m ? Number(m[1]) : undefined })()
  const p: Record<string, unknown> = {}
  switch (a.id) {
    case 'create_workbook': {
      p.kind = templateKind(n) ?? 'custom'
      const m = /(?:with|columns?|fields?|including)\s*:?\s*(.+)$/i.exec(raw)
      if (m) p.columns = m[1]
      if (/\bmonthly|tingala|mahine\b/i.test(n + raw)) p.period = 'monthly'
      p.description = raw
      break
    }
    case 'open_workbook': {
      if (/\byesterday\b/i.test(n)) p.which = 'yesterday'
      else if (/\b(last|recent|previous)\b/i.test(n)) p.which = 'last'
      else {
        const q = quoted(raw)?.toLowerCase()
        const wb = (ctx.workbooks ?? []).find((w) => (q && w.name.toLowerCase().includes(q)) || n.toLowerCase().includes(w.name.toLowerCase()))
        if (wb) p.which = wb.id
      }
      break
    }
    case 'add_sheet': p.name = quoted(raw) ?? afterWord(n, 'called|named') ?? undefined; break
    case 'rename_sheet': p.name = quoted(raw) ?? afterWord(n, 'to|as') ?? afterWord(n, 'name', /\b(do|please|karo)\b|$/i); break
    case 'rename_column': {
      p.column = mentioned[0]?.id
      p.name = quoted(raw) ?? afterWord(n, 'to|as') ?? afterWord(n, 'name', /\b(do|please)\b|$/i)
      if (p.name && mentioned[0] && String(p.name).toLowerCase() === mentioned[0].name.toLowerCase()) p.name = undefined
      break
    }
    case 'add_column': {
      let name = quoted(raw) ?? afterWord(n, 'for|called|named', /\b(do|please|column|in)\b|$/i)
      if (!name) { const m2 = /\b(?:column|field)\s+([A-Za-z][\w ]{0,30}?)\s+(?:add|insert|do)\b/i.exec(n); if (m2 && !/^(add|insert|new|for|of|in)$/i.test(m2[1])) name = m2[1] }
      if (!name) { const m = /^(.*?)\s+(?:column|field)\b/i.exec(n.replace(/^(add|insert|new|a|an|one)\s+/gi, '')); if (m) name = m[1].replace(/\b(add|insert|new|a|an|one|this)\b/gi, '').replace(/\s+\b(of|for|the|in)$/i, '').trim() }
      if (name) name = name.replace(/\s+\b(name|naam|hesaru|called|named)\b.*$/i, '').trim() || undefined
      if (name) { p.name = title(name); p.type = /phone|mobile/i.test(name) ? 'phone' : /e-?mail/i.test(name) ? 'email' : /date|day/i.test(name) ? 'date' : /price|amount|cost|salary|fee|rate/i.test(name) ? 'currency' : /qty|quantity|count|number of|marks|age/i.test(name) ? 'number' : /notes|remarks|address/i.test(name) ? 'longtext' : 'text' }
      break
    }
    case 'delete_column': case 'find_duplicates': case 'remove_duplicates': p.column = mentioned[0]?.id; break
    case 'add_rows': p.count = num !== undefined ? Math.max(1, Math.min(500, Math.round(num))) : 1; break
    case 'sort': p.column = mentioned[0]?.id; p.order = /\b(desc|descending|highest|largest|biggest|high to low|z to a|most|max)\b/i.test(n) ? 'desc' : 'asc'; break
    case 'total_column': {
      // "total the Amount column": the word "total" is the request, not the column called Total.
      const named = mentioned.filter((c) => !(/^(total|sum)$/i.test(c.name) && (n.match(new RegExp(`\\b${c.name}\\b`, 'gi'))?.length ?? 0) < 2 && mentioned.length > 1))
      p.column = named.find((c) => ['number', 'currency', 'formula'].includes(c.type))?.id ?? mainAmount(cols)?.id
      break
    }
    case 'summarise': {
      // "Amount by Customer", "Customer wise": the grouping column is after "by" or before "wise".
      const isNum = (c: Column) => (['number', 'currency', 'formula'].includes(c.type) && !isRowNumber(c))
      const after = /\b(?:by|per|each|every|for each)\s+(.+)$/i.exec(n)?.[1] ?? /^(.*?)[ -]wise\b/i.exec(n)?.[1] ?? ''
      const by = mentioned.filter((c) => !isNum(c)).find((c) => after.toLowerCase().includes(c.name.toLowerCase())) ?? mentioned.find((c) => !isNum(c)) ?? cols.find((c) => c.type === 'select')
      p.label = by?.id
      p.agg = /\b(average|mean)\b/i.test(n) ? 'average' : /\b(count|how many|number of)\b/i.test(n) ? 'count' : /\b(highest|max|maximum)\b/i.test(n) ? 'max' : /\b(lowest|min|minimum)\b/i.test(n) ? 'min' : 'sum'
      p.column = p.agg === 'count' ? undefined : (mentioned.find((c) => isNum(c) && c.id !== by?.id) ?? mainAmount(cols))?.id
      break
    }
    case 'rank_column': p.column = (mentioned.find((c) => ['number', 'currency', 'formula'].includes(c.type) && !isRowNumber(c)) ?? mainAmount(cols))?.id; break
    case 'apply_gst': {
      const m = /(\d+(?:\.\d+)?)\s*(%|percent|per cent)/i.exec(n) ?? /\bgst\D{0,12}(\d+(?:\.\d+)?)/i.exec(n) ?? /(\d+(?:\.\d+)?)\D{0,6}\bgst\b/i.exec(n)
      p.rate = m ? Number(m[1]) : 18
      p.column = mentioned.find((c) => (c.type === 'currency' || c.type === 'number' || c.type === 'formula') && !/gst|tax|%/i.test(c.name))?.id ?? gstBase(cols)?.id
      break
    }
    case 'add_formula_column': {
      const nums = mentioned.filter((c) => ['number', 'currency', 'formula'].includes(c.type))
      const op = /\b(minus|subtract|difference|less)\b|-/i.test(n) ? '-' : /\b(plus|add|sum)\b|\+/i.test(n) ? '+' : /\b(divided|divide|per|ratio)\b|\//i.test(n) ? '/' : '*'
      if (nums.length >= 2) p.formula = `=[${nums[0].name}]${op}[${nums[1].name}]`
      const nm = afterWord(n, 'called|named|as') ?? (/(\b[a-z]+)\s*=\s*/i.exec(n)?.[1])
      p.name = nm ? title(nm) : op === '*' ? 'Amount' : op === '-' ? 'Difference' : op === '+' ? 'Sum' : 'Ratio'
      if (cols.some((c) => c.name.toLowerCase() === String(p.name).toLowerCase())) p.name = `${p.name} (calc)`
      break
    }
    case 'highlight_values': {
      p.column = mentioned.find((c) => ['number', 'currency', 'formula'].includes(c.type))?.id ?? mentioned[0]?.id
      p.op = /\b(less|below|under|kam|fewer|smaller|lower)\b|</i.test(n) ? 'less' : /\b(equal|equals|exactly|is)\b|(?<![<>])=/i.test(n) && !/\b(greater|more|above|over|than)\b/i.test(n) ? 'equal' : 'greater'
      p.value = num
      break
    }
    case 'format_column': {
      p.column = mentioned[0]?.id
      p.as = /percent|percentage|%/i.test(n) ? 'percent' : /date/i.test(n) ? 'date' : /currency|rupee|₹|inr|money/i.test(n) ? 'currency' : 'number'
      break
    }
    case 'freeze_header': p.columns = /\bfirst column\b|\bcolumn\b/i.test(n) ? 1 : 0; break
    case 'set_margins': p.margins = margins(n) ?? { preset: 'normal' }; break
    case 'set_orientation': p.orientation = /\bportrait\b/i.test(n) ? 'portrait' : /\blandscape\b/i.test(n) ? 'landscape' : undefined; break
    case 'set_paper': p.paper = (/\b(a3|a4|a5|letter|legal)\b/i.exec(n)?.[1] ?? '').replace(/^a/i, 'A').replace(/^letter$/i, 'Letter').replace(/^legal$/i, 'Legal') || undefined; break
    case 'create_chart': {
      p.type = /\b(pie)\b/i.test(n) ? 'pie' : /\b(doughnut|donut)\b/i.test(n) ? 'doughnut' : /\bline\b/i.test(n) ? 'line' : /\barea\b/i.test(n) ? 'area' : /\bscatter\b/i.test(n) ? 'scatter' : /\bbar\b/i.test(n) ? 'bar' : 'column'
      const numCol = mentioned.find((c) => ['number', 'currency', 'formula'].includes(c.type)) ?? mainAmount(cols)
      const label = mentioned.find((c) => !['number', 'currency', 'formula'].includes(c.type)) ?? cols.find((c) => ['text', 'select'].includes(c.type) && c.id !== numCol?.id)
      p.column = numCol?.id; p.label = label?.id
      break
    }
    case 'explain_error': { const m = /#(div\/0!?|n\/a|ref!?|value!?|name\??|num!?|calc!?|spill!?|circ!?)/i.exec(raw); p.code = m ? '#' + m[1].toUpperCase().replace(/^DIV\/0$/, 'DIV/0!').replace(/^(REF|VALUE|NUM|CALC|SPILL|CIRC)$/, '$1!').replace(/^NAME$/, 'NAME?') : undefined; break }
    case 'formula_help': {
      // The first function named wins ("INDEX MATCH" is about INDEX); short names must be typed in capitals.
      const hits = Object.keys(FUNCTION_INFO).map((k) => ({ k, at: n.search(new RegExp(`\\b${k.replace('.', '\\.')}\\b`, k.length >= 5 ? 'i' : '')) })).filter((h) => h.at >= 0)
      p.function = hits.sort((x, y) => x.at - y.at || y.k.length - x.k.length)[0]?.k
      break
    }
    case 'navigate': {
      const s = n.toLowerCase()
      if (/\bphoto data\b|\bphoto\b.*\bexcel\b|\bscan\b|\breceipt\b|\bconvert\b.*\bexcel\b|\bexcel\b.*\bconvert\b|\b(pdf|image|picture|text)\b.*\bto excel\b/.test(s)) { p.screen = 'capture'; break }
      const hit = Object.entries(SCREENS).flatMap(([k, sc]) => sc.words.map((w) => ({ k, w }))).filter(({ w }) => new RegExp(`\\b${w}\\b`).test(s)).sort((x, y) => y.w.length - x.w.length)[0]
      p.screen = hit?.k
      break
    }
    case 'explain_feature': p.topic = n; break
  }
  for (const def of a.params) if (p[def.name] === undefined && def.default !== undefined && !def.required) p[def.name] = def.default
  return p
}

function questionFor(a: ActionDef, missing: ParamDef, ctx: IntentContext): string {
  const cols = ctx.sheet?.columns.filter((c) => !c.hidden).map((c) => c.name) ?? []
  switch (missing.type) {
    case 'column': case 'columns': return cols.length ? `Which column? ${cols.slice(0, 8).join(', ')}${cols.length > 8 ? '…' : ''}` : 'Which column?'
    case 'workbookRef': return 'Which workbook? Say its name, “last” or “yesterday”.'
    case 'number': return a.id === 'highlight_values' ? 'Which value should I compare with?' : 'How many?'
    case 'enum': return `Which one: ${missing.options?.join(', ')}?`
    case 'screen': return 'Which screen should I open?'
    default: return a.id === 'add_formula_column' ? 'Which two columns, and should I multiply, add, subtract or divide them?' : `What ${missing.description.toLowerCase().replace(/\.$/, '')}?`
  }
}
