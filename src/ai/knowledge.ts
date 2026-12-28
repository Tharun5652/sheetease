// SheetEase knowledge base: original, version-controlled explanations of spreadsheet concepts and
// of every released SheetEase screen, plus entries generated from the code itself (the function
// list, the error help, the action registry and the screen list), so the assistant's knowledge
// changes automatically when features change. Super Admins can add published entries from the AI
// Studio; those are merged in at runtime. All text here was written for SheetEase.
import { ERROR_HELP, FUNCTION_INFO } from '@/engines/functionInfo'
import { ACTIONS, SCREENS } from './actions'
import { EXCEL_HOWTO } from './knowledgeExcel'
import { Bm25, tokens } from './search'

export const KB_VERSION = '4.1.0-kb.1'
export type KbCategory = 'excel' | 'formula' | 'error' | 'app' | 'ribbon' | 'action' | 'custom'
export interface KbEntry { id: string; title: string; category: KbCategory; body: string; keywords?: string; source: string }

const excel = (id: string, title: string, body: string, keywords = ''): KbEntry => ({ id: 'excel.' + id, title, category: 'excel', body, keywords, source: 'SheetEase original' })
const app = (id: string, title: string, body: string, keywords = ''): KbEntry => ({ id: 'app.' + id, title, category: 'app', body, keywords, source: 'SheetEase original' })
const ribbon = (id: string, title: string, body: string): KbEntry => ({ id: 'ribbon.' + id, title, category: 'ribbon', body, keywords: 'ribbon tab toolbar ' + id, source: 'SheetEase original' })

const EXCEL: KbEntry[] = [
  excel('workbook', 'Workbooks and worksheets', 'A workbook is one file. It holds one or more worksheets (tabs). Each worksheet is a grid of cells in rows (numbered) and columns (lettered). In SheetEase each worksheet also has named columns, so you can refer to [Quantity] instead of C2.', 'file tab sheet'),
  excel('cell', 'Cells and ranges', 'A cell is one box, named by column letter and row number, like B3. A range is a rectangle of cells written first:last, like A2:C10. A whole column is A:A.', 'range address'),
  excel('references', 'Relative and absolute references', 'A relative reference (A1) shifts when a formula is copied down or across. An absolute reference ($A$1) never shifts. Mixed references ($A1 or A$1) lock only the column or only the row. Press F4 in the formula bar to cycle through them.', 'dollar $ lock f4 copy formula'),
  excel('cross-sheet', 'Cross-sheet references', "To use a cell on another sheet, write the sheet name, an exclamation mark and the cell: Sheet2!B4. If the name has spaces use quotes: 'March sales'!B4.", 'other sheet another tab'),
  excel('named-ranges', 'Named ranges', 'A named range gives a range a readable name, such as Prices for Stock!C2:C50, so formulas read =SUM(Prices). Create them in Formulas → Named ranges.', 'define name'),
  excel('data-types', 'Data types', 'Cells hold numbers, text, dates (stored as day numbers), logical TRUE/FALSE values, or errors. Numbers typed as text (for example with spaces or a leading apostrophe) do not add up; Clean data or Excel Doctor converts them.', 'number text date boolean'),
  excel('number-formats', 'Number formats', 'A number format changes how a value looks, not the value: currency (₹1,234.00), percentage (18%), dates, decimals, or custom codes like 0.00 or #,##0. Set it in Home → Number.', 'currency percent decimal custom format'),
  excel('dates', 'Dates and times', 'Spreadsheets store dates as serial numbers (days since 30 Dec 1899) so they can be subtracted. TODAY() gives today, DATE(y,m,d) builds a date, and DATEDIF or NETWORKDAYS count days between dates.', 'date serial today'),
  excel('formulas', 'Writing formulas', 'A formula starts with =. It can use numbers, cell references, operators (+ - * / ^ &) and functions such as SUM(A2:A10). SheetEase recalculates every formula when a value changes.', 'equals operator calculate'),
  excel('operators', 'Operators and order', 'Formulas follow the usual order: brackets, then ^, then * and /, then + and -. & joins text. Comparisons (=, <>, <, >, <=, >=) give TRUE or FALSE.', 'precedence brackets'),
  excel('conditional-formatting', 'Conditional formatting', 'Conditional formatting colours cells by rule: greater than, less than, between, duplicates, top or bottom values, data bars and colour scales. Values are not changed. Find it in Home → Styles.', 'highlight colour rule'),
  excel('sorting', 'Sorting', 'Sorting reorders records by one or more columns, A→Z or Z→A. SheetEase keeps each record together and can sort by several columns in Data → Sort.', 'order ascending descending'),
  excel('filtering', 'Filtering', 'A filter hides records that do not match a condition, without deleting them. Advanced filters combine several conditions. Clear the filter to see everything again.', 'hide condition'),
  excel('validation', 'Data validation', 'Data validation limits what can be typed: a list of choices, a number range, a date range or required values. In SheetEase set it on a column (minimum, maximum, required, choices).', 'dropdown list restrict'),
  excel('lookup', 'Lookups', 'Lookups find a value in a table. XLOOKUP(key, look-in, return) is the simplest and matches exactly by default. VLOOKUP(key, table, column, FALSE) searches the first column; without FALSE it expects a sorted first column and returns the closest smaller match. INDEX with MATCH works in any direction.', 'vlookup xlookup index match find'),
  excel('pivot', 'Pivot tables', 'A pivot table summarises records: group by one column and total, count or average another. In SheetEase use Insert → Pivot table; the summary is rebuilt from the data.', 'summary group by'),
  excel('charts', 'Charts', 'Charts show numbers as pictures: column and bar charts compare, line and area charts show change over time, pie and doughnut show parts of a whole, scatter shows a relationship. Insert → Charts.', 'graph plot'),
  excel('dynamic-arrays', 'Dynamic arrays and spills', 'Functions such as FILTER, SORT, UNIQUE and SEQUENCE return several values that spill into the cells below and to the right. If those cells are not empty you get #SPILL!.', 'spill filter sort unique sequence'),
  excel('financial', 'Financial functions', 'PMT gives a loan instalment, FV and PV future and present value, NPV and IRR evaluate cash flows. Rates are per period: divide an annual rate by 12 for monthly payments.', 'loan emi interest npv irr pmt'),
  excel('statistics', 'Statistical functions', 'AVERAGE, MEDIAN and MODE describe the centre of data; STDEV and VAR its spread; COUNTIF, SUMIF and AVERAGEIF work on matching records.', 'average median mode stdev'),
  excel('errors', 'Formula errors', 'Errors start with #: #DIV/0! (division by zero), #N/A (not found), #REF! (missing reference), #VALUE! (wrong type), #NAME? (unknown name), #NUM! (bad number), #SPILL! (blocked spill), #CIRC! (circular). IFERROR(formula, alternative) replaces any error.', 'iferror error'),
  excel('print', 'Print and page setup', 'Page setup controls paper size (A4, A3, A5, Letter, Legal), orientation, margins (Normal 0.75", Narrow 0.5", Wide 1"), scaling, print titles, gridlines, headers and footers and page breaks. SheetEase applies the same settings to PDF and Excel exports.', 'margins paper landscape portrait'),
  excel('gst', 'GST calculations', 'GST on an amount is amount × rate. Since 22 September 2025 the main Indian GST rates are 5% and 18%, with 40% for some luxury and sin goods; older records may use 12% or 28%. Within a state it is split equally into CGST and SGST; between states it is IGST. Total with GST = amount × (1 + rate).', 'tax cgst sgst igst'),
  excel('attendance', 'Attendance sheets', 'An attendance sheet has one record per person per day (or one column per day). COUNTIF counts presents; percentage = presents ÷ working days.', 'present absent'),
  excel('inventory', 'Inventory and stock', 'Stock on hand = opening stock + received − sold − damaged. A low-stock alert highlights items below a reorder level with conditional formatting.', 'stock reorder'),
  excel('compatibility', 'Excel compatibility', 'SheetEase exports .xlsx files that open in Microsoft Excel, LibreOffice and Google Sheets, with formulas, formats, merges, conditional formatting, page setup, named ranges and charts. Features Excel files cannot hold are listed before export.', 'xlsx export import'),
  excel('cleaning', 'Cleaning data', 'Cleaning removes extra spaces, fixes numbers stored as text, standardises names and dates, and finds duplicates and blanks. Excel Doctor finds these problems and fixes them with a preview.', 'trim spaces duplicates blanks'),
]

const APP: KbEntry[] = [
  app('home', 'Home', 'Home shows recent workbooks, quick actions (new workbook, import Excel, scan, templates) and reminders: low stock, overdue and coming due dates, backups and drafts.'),
  app('workspace', 'Workspace', 'Workspace groups your workbooks, forms and recent activity in one place.'),
  app('files', 'Files', 'Files lists every workbook on this device: open, rename, duplicate, pin, move to the bin, restore, or export as Excel, CSV or PDF. Guests can keep two active projects; registered users have no limit.'),
  app('editor', 'Spreadsheet editor', 'The editor is a full spreadsheet grid with a formula bar and an eight-tab ribbon (File, Home, Insert, Page Layout, Formulas, Data, Review, View). Every change saves automatically and can be undone.', 'grid ribbon'),
  app('forms', 'Forms', 'Forms turn any sheet into a simple data-entry form, with validation, choices, photos and barcodes. Records go straight into the sheet.'),
  app('templates', 'Templates', 'Templates start a ready-made workbook: damaged stock, inventory, sales, expenses, attendance, marks, site visit, orders, GST bill items, khata (credit book), salary and monthly budget, plus community templates.'),
  app('bills', 'Bills and GST invoices', 'To make a bill or GST invoice, tick one or more records and choose Make a bill (also in the editor menu and on each record). SheetEase works out CGST and SGST or IGST, adds a UPI QR code for the amount due, numbers the bill and saves or shares a PDF. GST is added only when your GSTIN is filled in.', 'invoice bill gst upi qr receipt whatsapp share'),
  app('import-rows', 'Add records from a file', 'To add records from a CSV or Excel file to a sheet you already have, open the editor menu and choose Add records from a file. SheetEase matches the columns, converts dates and numbers, and leaves out records that are already there.', 'import append merge csv'),
  app('inbox', 'Universal Inbox', 'The Universal Inbox collects photos, PDFs, shared files and phone-remote entries in one queue so you can sort them into the right workbook.'),
  app('assistant', 'AI Assistant', 'The AI Assistant understands requests in English, Kannada, Hindi and mixed language, proposes a validated action with a preview, and applies it only when you confirm. It runs on this device; calculations always use the formula engine.'),
  app('capture', 'Smart Capture', 'Smart Capture reads receipts, invoices, labels and printed tables from photos or PDFs with on-device OCR, shows the confidence of each value, and lets you correct it before adding to a sheet.', 'ocr scan photo receipt'),
  app('automations', 'Automations (Teach Once, Work Forever)', 'Automations record steps you do once (import, clean, calculate, export) and replay them as a recipe. Recipes can be dry-run before they change anything.', 'workflow recipe'),
  app('doctor', 'Excel Doctor', 'Excel Doctor scans a sheet for errors, numbers stored as text, duplicates, blanks, inconsistent spellings and broken formulas, and fixes them with a preview.', 'check problems'),
  app('analytics', 'Analytics', 'Analytics builds charts and insights from a sheet: totals, averages, counts, trends by day, week, month or year, any period, top items and outliers.'),
  app('devices', 'Devices and Phone Remote', 'Phone as Excel Remote pairs a phone with a computer through a short code, so you can scan barcodes or take photos on the phone and they arrive in the open workbook.'),
  app('history', 'History (Excel Time Machine)', 'History keeps versions of each workbook. Open a version to compare it or restore it. The assistant saves a version before every change it makes.', 'version time machine restore'),
  app('backups', 'Backups', 'Backups export everything on this device to one file and restore it later or on another device. Guardian reminds you when a backup is due.'),
  app('translator', 'Excel Translator', 'The Translator translates headings and text cells between English, Kannada and Hindi, into a copy or into new columns. Formulas are never translated.'),
  app('guardian', 'Guardian', 'Guardian watches ten shields (AutoSave, Formula, Duplicate, Storage, Privacy, Export, Recovery, Performance, Connection, Cost) and offers Ultra, Balanced and Lite performance modes plus Offline mode.', 'shield performance lite offline'),
  app('community', 'Community', 'Community shares templates (structure only, never your data), feature ideas and votes.'),
  app('beta', 'Beta programme', 'The Beta page has the changelog, known issues, the roadmap and the bug-report form with optional, consented device details and screenshot.'),
  app('settings', 'Settings', 'Settings changes language (English, ಕನ್ನಡ, हिन्दी), theme, number style, privacy and telemetry consent, AI model downloads and AI memory.'),
  app('account', 'Account', 'Account lets you sign in or register (email, and Google or GitHub when enabled), sync workbooks, download your data and delete your account. Guest work is kept when you register.'),
  app('help', 'Help centre', 'The Help centre explains every screen and has the Formula Academy, keyboard shortcuts and guides.'),
  app('privacy', 'Privacy', 'Workbooks, photos and AI conversations stay on this device unless you choose to sync or share. Usage statistics are only sent with consent and never contain content. Administrators cannot read private workbooks or AI history.', 'data private'),
]

const RIBBON: KbEntry[] = [
  ribbon('file', 'File tab', 'File: save a copy, export to Excel (.xlsx), CSV or PDF, print preview, version history and workbook info.'),
  ribbon('home', 'Home tab', 'Home: clipboard (cut, copy, paste, paste special, format painter), font (family, size, bold, italic, underline, strikethrough, colours), alignment (horizontal, vertical, wrap, rotate, indent, merge and centre), number formats, cell styles, conditional formatting, cells (insert, delete, row height, column width, autofit, hide) and editing (fill, clear, find and replace).'),
  ribbon('insert', 'Insert tab', 'Insert: tables, pivot tables, charts (bar, column, line, pie, doughnut, area, scatter), images and logos, shapes and text boxes, QR codes and barcodes, hyperlinks, notes and signatures.'),
  ribbon('page-layout', 'Page Layout tab', 'Page Layout: margins (Normal, Narrow, Wide, custom), orientation, paper size, print area, page breaks, print titles, scale to fit, gridlines, headers and footers, page numbers and centring.'),
  ribbon('formulas', 'Formulas tab', 'Formulas: function library by category, AutoSum, named ranges, formula auditing (trace precedents and dependents, show formulas, error checking) and the Visual Formula Builder.'),
  ribbon('data', 'Data tab', 'Data: sort and filter, advanced filter, remove duplicates, text to columns, data validation, group and ungroup, what-if analysis (Goal Seek) and workbook comparison.'),
  ribbon('review', 'Review tab', 'Review: notes and comments, spelling check, protect sheet and workbook, and accessibility checks.'),
  ribbon('view', 'View tab', 'View: freeze panes, zoom, gridlines and headings, hide and unhide rows or columns, Focus, Presentation and Rapid Entry modes.'),
]

/** Everything the assistant may cite. Generated parts come from the code, so they never describe features that don't exist. */
export function builtInKnowledge(): KbEntry[] {
  const fns = Object.values(FUNCTION_INFO).map((f): KbEntry => ({ id: 'fn.' + f.name, title: f.name, category: 'formula', body: `${f.syntax}: ${f.description} (${f.category})`, keywords: f.name + ' function formula ' + f.category, source: 'SheetEase function list' }))
  const errs = Object.entries(ERROR_HELP).map(([code, text]): KbEntry => ({ id: 'err.' + code, title: code + ' error', category: 'error', body: text, keywords: 'error ' + code, source: 'SheetEase error help' }))
  const acts = ACTIONS.map((a): KbEntry => ({ id: 'action.' + a.id, title: a.title, category: 'action', body: a.description, keywords: a.keywords.join(' '), source: 'SheetEase action registry' }))
  const screens = Object.entries(SCREENS).map(([k, s]): KbEntry => ({ id: 'screen.' + k, title: s.title, category: 'app', body: `${s.title} is at ${s.path}.`, keywords: s.words.join(' '), source: 'SheetEase navigation' }))
  return [...EXCEL, ...EXCEL_HOWTO.map((h) => excel('how.' + h.id, h.title, h.body, h.keywords)), ...APP, ...RIBBON, ...fns, ...errs, ...acts, ...screens]
}

let custom: KbEntry[] = []
let index: { bm: Bm25; byId: Map<string, KbEntry> } | null = null
/** Published entries from the AI Studio (Super Admin), merged on top of the built-in ones. */
export function setCustomKnowledge(entries: KbEntry[]) { custom = entries.map((e) => ({ ...e, category: e.category ?? 'custom' })); index = null }
export function allKnowledge() { return [...builtInKnowledge(), ...custom] }
export function searchKnowledge(query: string, limit = 4): (KbEntry & { score: number })[] {
  if (!index) {
    const all = allKnowledge()
    index = { bm: new Bm25(all.map((e) => ({ id: e.id, text: `${e.title} ${e.body}`, boost: `${e.title} ${e.keywords ?? ''}` }))), byId: new Map(all.map((e) => [e.id, e])) }
  }
  return index.bm.search(query, limit).map((h) => ({ ...index!.byId.get(h.id)!, score: h.score }))
}

const ASKING = new Set(['what', 'how', 'when', 'where', 'who', 'why', 'which', 'tell', 'explain', 'about', 'our', 'your', 'we', 'are', 'does', 'did', 'should', 'much', 'many', 'give', 'use', 'there', 'has', 'have', 'will',
  // Words about the open sheet: "what is the total" is about the data, not about a policy with "total" in it.
  'total', 'sum', 'average', 'highest', 'lowest', 'count', 'sheet', 'column', 'row', 'excel'].map((w) => tokens(w, true)[0]))
const askedWords = (q: string) => [...new Set(tokens(q))].filter((w) => !ASKING.has(w))
/**
 * The entry that answers a question in the owner's own words ("what is our return policy"), or nothing.
 * Half of the question's words must be in it, and one in its title or keywords; without that, nearly all
 * must be in the text. So an unrelated question is not answered with whatever happens to be closest.
 */
export function bestAnswer<T extends Pick<KbEntry, 'title' | 'body' | 'keywords'>>(entries: T[], question: string): T | undefined {
  const asked = askedWords(question)
  if (!asked.length) return undefined
  return entries.map((e) => {
    const top = new Set(tokens(`${e.title} ${e.keywords ?? ''}`)), all = new Set([...top, ...tokens(e.body)])
    return { e, share: asked.filter((w) => all.has(w)).length / asked.length, top: asked.filter((w) => top.has(w)).length }
  }).filter((x) => (x.top > 0 && x.share >= 0.5) || (asked.length >= 2 && x.share >= 0.75)).sort((a, b) => b.share - a.share || b.top - a.top)[0]?.e
}
export const customAnswer = (question: string): KbEntry | undefined => (custom.length ? bestAnswer(custom, question) : undefined)

/** The part of a long text that answers the question, in whole sentences. Short texts come back as they are. */
export function excerpt(body: string, question: string, max = 600): string {
  if (body.length <= max) return body
  const asked = new Set(askedWords(question))
  // Transcripts often have no full stops, so very long "sentences" are cut at a word.
  const parts = body.split(/(?<=[.!?।])\s+|\n+/).flatMap((s) => s.match(/.{1,220}(?:\s|$)/g) ?? [s]).map((s) => s.trim()).filter(Boolean)
  const score = parts.map((s) => new Set(tokens(s).filter((w) => asked.has(w))).size)
  let best = { at: 0, to: 1, n: -1 }
  for (let i = 0; i < parts.length; i++) {
    let len = 0, n = 0, j = i
    while (j < parts.length && len + parts[j].length + 1 <= max) { len += parts[j].length + 1; n += score[j] - (j - i) * 0.01; j++ }
    // Start at a sentence that matters, not at whatever happens to come before it.
    if (n + (score[i] ? 0.5 : 0) > best.n) best = { at: i, to: Math.max(j, i + 1), n: n + (score[i] ? 0.5 : 0) }
  }
  return `${best.at > 0 ? '… ' : ''}${parts.slice(best.at, best.to).join(' ')}${best.to < parts.length ? ' …' : ''}`
}
