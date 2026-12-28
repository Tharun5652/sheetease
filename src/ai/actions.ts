// The action registry: every operation the SheetEase assistant may perform, described in one
// machine-readable place. The intent engine can only ever propose one of these, the executor only
// runs these, and the knowledge base and the AI Studio read their documentation from here. If an
// action isn't listed, the assistant can't do it and won't claim it can.
import type { Lang } from './lexicon'

export type ParamType = 'column' | 'columns' | 'number' | 'percent' | 'text' | 'enum' | 'screen' | 'template' | 'workbookRef' | 'margins'
export interface ParamDef { name: string; type: ParamType; required: boolean; description: string; options?: string[]; default?: unknown }
export type Confirm = 'none' | 'preview' | 'danger'
export interface ActionDef {
  id: string
  title: string
  description: string
  category: 'workbook' | 'sheet' | 'data' | 'format' | 'page' | 'formula' | 'analysis' | 'navigate' | 'help' | 'history'
  /** Canonical English words (after normalise()) that point at this action. */
  keywords: string[]
  /** Example requests in several languages; also used to build the search index and the test datasets. */
  examples: { text: string; lang: Lang }[]
  params: ParamDef[]
  /** Needs an open workbook and sheet. */
  needsSheet: boolean
  /** none: safe and instant; preview: show before/after first; danger: removes data, needs explicit confirmation. */
  confirm: Confirm
  /** How the change is undone: a version snapshot taken first, moving a new workbook to the bin, or nothing to undo. */
  undo: 'snapshot' | 'trash' | 'none'
  /** Who may run it. Admin operations are never available to the assistant. */
  minRole: 'guest' | 'user'
  /** What it touches. */
  affects: string
  since: string
}

const V = '4.0.0'
const P = (name: string, type: ParamType, required: boolean, description: string, extra: Partial<ParamDef> = {}): ParamDef => ({ name, type, required, description, ...extra })
export const TEMPLATE_KINDS = ['sales', 'attendance', 'inventory', 'expenses', 'marks', 'orders', 'damaged-stock', 'site-visit', 'gst-invoice', 'assignment', 'custom'] as const
export const SCREENS: Record<string, { path: string; words: string[]; title: string }> = {
  home: { path: '/app', words: ['home', 'dashboard', 'start'], title: 'Home' },
  files: { path: '/app/files', words: ['files', 'workbooks', 'my files', 'projects'], title: 'Files' },
  templates: { path: '/app/templates', words: ['templates', 'template'], title: 'Templates' },
  forms: { path: '/app/forms', words: ['forms', 'form'], title: 'Forms' },
  inbox: { path: '/app/inbox', words: ['inbox', 'universal inbox'], title: 'Universal Inbox' },
  capture: { path: '/app/capture', words: ['capture', 'camera', 'scan', 'photo', 'receipt', 'ocr'], title: 'Smart Capture' },
  automations: { path: '/app/automations', words: ['automation', 'automations', 'workflow', 'teach once', 'recipe'], title: 'Automations' },
  doctor: { path: '/app/doctor', words: ['doctor', 'excel doctor', 'fix errors', 'check problems'], title: 'Excel Doctor' },
  analytics: { path: '/app/analytics', words: ['analytics', 'charts', 'insights', 'dashboard charts'], title: 'Analytics' },
  translator: { path: '/app/translator', words: ['translator', 'translate'], title: 'Excel Translator' },
  guardian: { path: '/app/guardian', words: ['guardian', 'performance mode', 'lite mode', 'offline mode', 'shields'], title: 'Guardian' },
  devices: { path: '/app/devices', words: ['devices', 'phone remote', 'remote', 'pair phone'], title: 'Devices and Phone Remote' },
  history: { path: '/app/history', words: ['history', 'version history', 'time machine', 'versions'], title: 'History (Excel Time Machine)' },
  backups: { path: '/app/backups', words: ['backup', 'backups', 'restore'], title: 'Backups' },
  community: { path: '/app/community', words: ['community', 'community templates', 'ideas'], title: 'Community' },
  beta: { path: '/app/beta', words: ['beta', 'report bug', 'bug', 'changelog', 'known issues'], title: 'Beta programme' },
  feedback: { path: '/app/feedback', words: ['feedback', 'suggest feature', 'suggestion'], title: 'Feedback' },
  settings: { path: '/app/settings', words: ['settings', 'preferences', 'language', 'theme', 'dark mode'], title: 'Settings' },
  account: { path: '/app/account', words: ['account', 'login', 'sign in', 'register', 'profile', 'logout'], title: 'Account' },
  pdf: { path: '/app/pdf', words: ['pdf tools', 'pdf', 'merge pdf', 'join pdf', 'split pdf', 'rotate pdf'], title: 'PDF tools' },
  help: { path: '/app/help', words: ['help', 'help centre', 'guide', 'tutorial'], title: 'Help centre' },
  assistant: { path: '/app/assistant', words: ['assistant', 'ai'], title: 'AI Assistant' },
}

export const ACTIONS: ActionDef[] = [
  {
    id: 'create_workbook', title: 'Create a workbook', category: 'workbook', since: V,
    description: 'Creates a new workbook from a built-in template (sales, attendance, inventory, expenses, marks, orders, damaged stock, site visit, GST invoice, assignment) or from a list of columns you describe.',
    keywords: ['create', 'make', 'new', 'build', 'want', 'need', 'generate', 'report', 'sheet', 'tracker', 'register', 'workbook', 'excel', 'prepare'],
    examples: [
      { text: 'Create a monthly sales report', lang: 'en' }, { text: 'Bro ondh sales report madu', lang: 'kn-latn' }, { text: 'Nange ondh attendance sheet beku', lang: 'kn-latn' },
      { text: 'Mujhe monthly sales report chahiye', lang: 'hi-latn' }, { text: 'make a sheet with name, phone and amount', lang: 'en' }, { text: 'ಹಾಜರಾತಿ ಹಾಳೆ ಬೇಕು', lang: 'kn' }, { text: 'बिक्री रिपोर्ट बनाओ', lang: 'hi' },
    ],
    params: [P('kind', 'template', false, 'Which template to start from.', { options: [...TEMPLATE_KINDS] }), P('columns', 'text', false, 'Columns to include when no template fits, e.g. "name, phone, amount".')],
    needsSheet: false, confirm: 'preview', undo: 'trash', minRole: 'guest', affects: 'A new workbook; nothing existing changes.',
  },
  {
    id: 'open_workbook', title: 'Open a workbook', category: 'workbook', since: V,
    description: 'Opens a workbook by name, or the most recent one, or the one made yesterday.',
    keywords: ['open', 'show', 'last', 'yesterday', 'made', 'previous', 'recent', 'file', 'report', 'workbook'],
    examples: [{ text: "Open yesterday's report", lang: 'en' }, { text: 'Ninne madid Excel file open madu', lang: 'kn-latn' }, { text: 'kal wali file kholo', lang: 'hi-latn' }, { text: 'open the stock workbook', lang: 'en' }],
    params: [P('which', 'workbookRef', true, 'A workbook name, "last", or "yesterday".')],
    needsSheet: false, confirm: 'none', undo: 'none', minRole: 'guest', affects: 'Nothing; it only opens a workbook.',
  },
  {
    id: 'add_sheet', title: 'Add a worksheet', category: 'sheet', since: V,
    description: 'Adds a new worksheet to the workbook, optionally with a name.',
    keywords: ['add', 'new', 'create', 'insert', 'sheet', 'worksheet', 'tab'],
    examples: [{ text: 'add a new sheet called March', lang: 'en' }, { text: 'hosa sheet add madu', lang: 'kn-latn' }, { text: 'ek nayi sheet jodo', lang: 'hi-latn' }],
    params: [P('name', 'text', false, 'Name of the new sheet.')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Adds one worksheet.',
  },
  {
    id: 'rename_sheet', title: 'Rename the worksheet', category: 'sheet', since: V,
    description: 'Renames the current worksheet.',
    keywords: ['rename', 'name', 'call', 'sheet', 'tab', 'worksheet'],
    examples: [{ text: 'rename this sheet to April', lang: 'en' }, { text: 'ee sheet hesaru April madu', lang: 'kn-latn' }, { text: 'is sheet ka naam April karo', lang: 'hi-latn' }],
    params: [P('name', 'text', true, 'The new name.')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'The sheet name; formulas that name the sheet keep working.',
  },
  {
    id: 'delete_sheet', title: 'Delete the worksheet', category: 'sheet', since: V,
    description: 'Deletes the current worksheet and everything on it. Needs confirmation; a version is saved first so it can be restored.',
    keywords: ['delete', 'remove', 'sheet', 'worksheet', 'tab'],
    examples: [{ text: 'delete this sheet', lang: 'en' }, { text: 'ee sheet delete madu', lang: 'kn-latn' }, { text: 'yeh sheet hatao', lang: 'hi-latn' }],
    params: [], needsSheet: true, confirm: 'danger', undo: 'snapshot', minRole: 'guest', affects: 'Removes a worksheet and all its records.',
  },
  {
    id: 'add_column', title: 'Add a column', category: 'data', since: V,
    description: 'Adds a column (field) of a given kind: text, number, currency, date, phone, email, checkbox or choice.',
    keywords: ['add', 'insert', 'new', 'column', 'field'],
    examples: [{ text: 'add a column for phone number', lang: 'en' }, { text: 'phone number column add madu', lang: 'kn-latn' }, { text: 'ek email column jodo', lang: 'hi-latn' }],
    params: [P('name', 'text', true, 'Column name.'), P('type', 'enum', false, 'Kind of value.', { options: ['text', 'number', 'currency', 'date', 'phone', 'email', 'checkbox', 'select', 'longtext'] })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Adds one empty column.',
  },
  {
    id: 'delete_column', title: 'Delete a column', category: 'data', since: V,
    description: 'Deletes a column and its values. Needs confirmation; formulas that used it are adjusted.',
    keywords: ['delete', 'remove', 'column', 'field', 'drop'],
    examples: [{ text: 'delete the notes column', lang: 'en' }, { text: 'Ee column delete madu', lang: 'kn-latn' }, { text: 'remarks column hatao', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'Which column.')],
    needsSheet: true, confirm: 'danger', undo: 'snapshot', minRole: 'guest', affects: 'Removes one column and all values in it.',
  },
  {
    id: 'rename_column', title: 'Rename a column', category: 'data', since: V,
    description: 'Renames a column heading.',
    keywords: ['rename', 'name', 'call', 'heading', 'column', 'header'],
    examples: [{ text: 'rename column Qty to Quantity', lang: 'en' }, { text: 'Qty column hesaru Quantity madu', lang: 'kn-latn' }],
    params: [P('column', 'column', true, 'Which column.'), P('name', 'text', true, 'New heading.')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'One heading; formulas that refer to it are updated.',
  },
  {
    id: 'add_rows', title: 'Add empty rows', category: 'data', since: V,
    description: 'Adds a number of empty records at the end of the sheet.',
    keywords: ['add', 'insert', 'rows', 'row', 'records', 'lines', 'empty'],
    examples: [{ text: 'add 10 rows', lang: 'en' }, { text: '5 rows add madu', lang: 'kn-latn' }, { text: '10 row jodo', lang: 'hi-latn' }],
    params: [P('count', 'number', true, 'How many rows (1–500).', { default: 1 })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Adds empty records.',
  },
  {
    id: 'delete_blank_rows', title: 'Delete blank rows', category: 'data', since: V,
    description: 'Removes records where every cell is empty. Shows how many first.',
    keywords: ['delete', 'remove', 'blank', 'empty', 'rows', 'clean'],
    examples: [{ text: 'remove empty rows', lang: 'en' }, { text: 'khaali rows hatao', lang: 'hi-latn' }, { text: 'empty rows delete madu', lang: 'kn-latn' }],
    params: [], needsSheet: true, confirm: 'danger', undo: 'snapshot', minRole: 'guest', affects: 'Removes records that have no values.',
  },
  {
    id: 'sort', title: 'Sort by a column', category: 'data', since: V,
    description: 'Sorts the records by one column, smallest to largest or largest to smallest.',
    keywords: ['sort', 'order', 'arrange', 'ascending', 'descending', 'highest', 'lowest', 'alphabetical'],
    examples: [{ text: 'sort by amount highest first', lang: 'en' }, { text: 'name prakara sort madu', lang: 'kn-latn' }, { text: 'price ke hisaab se sort karo', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'Column to sort by.'), P('order', 'enum', false, 'Direction.', { options: ['asc', 'desc'], default: 'asc' })],
    needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'The order of records.',
  },
  {
    id: 'total_column', title: 'Total a column', category: 'formula', since: V,
    description: 'Calculates the total of a column with the formula engine and turns on the totals row for it.',
    keywords: ['total', 'sum', 'calculate', 'add up', 'grand total', 'altogether'],
    examples: [{ text: 'Total calculate madu', lang: 'kn-latn' }, { text: 'Sab products ka total calculate karo', lang: 'hi-latn' }, { text: 'what is the total amount', lang: 'en' }, { text: 'ಒಟ್ಟು ಲೆಕ್ಕ ಮಾಡು', lang: 'kn' }],
    params: [P('column', 'column', false, 'Which column; the main amount column when not given.')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Turns on the totals row for the column; values do not change.',
  },
  {
    id: 'summarise', title: 'Summary by a column', category: 'analysis', since: '4.1.0',
    description: 'Makes a summary sheet (pivot table): totals, counts or averages of one column for every customer, category, month or other value.',
    keywords: ['summary', 'summarise', 'summarize', 'pivot', 'breakdown', 'wise', 'group', 'each'],
    examples: [{ text: 'summary of amount by customer', lang: 'en' }, { text: 'customer wise summary madu', lang: 'kn-latn' }, { text: 'category wise summary banao', lang: 'hi-latn' }],
    params: [P('label', 'column', true, 'The column to group by, such as Customer or Category.'), P('column', 'column', false, 'The number column to total; records are counted when there is none.'), P('agg', 'enum', false, 'How to combine values.', { options: ['sum', 'average', 'count', 'max', 'min'], default: 'sum' })],
    needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Adds one summary sheet; the records do not change.',
  },
  {
    id: 'rank_column', title: 'Rank records', category: 'formula', since: '4.1.0',
    description: 'Adds a Rank column: 1 for the highest value, 2 for the next, and so on.',
    keywords: ['rank', 'ranking', 'position', 'topper', 'merit'],
    examples: [{ text: 'add a rank by total', lang: 'en' }, { text: 'total mele rank', lang: 'kn-latn' }, { text: 'total ke hisaab se rank', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'The number column to rank by.')],
    needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Adds one calculated column.',
  },
  {
    id: 'add_formula_column', title: 'Add a calculated column', category: 'formula', since: V,
    description: 'Adds a column whose value is calculated on every row, e.g. Amount = Quantity × Price. The formula is checked by the formula engine before it is added.',
    keywords: ['calculate', 'formula', 'multiply', 'times', 'amount', 'column', 'computed', 'calculated', 'percentage', 'difference'],
    examples: [{ text: 'add an amount column = quantity * price', lang: 'en' }, { text: 'quantity times price column madu', lang: 'kn-latn' }, { text: 'quantity aur price se amount nikalo', lang: 'hi-latn' }],
    params: [P('name', 'text', false, 'Name for the new column.', { default: 'Amount' }), P('formula', 'text', true, 'Row formula using column names in brackets, e.g. =[Quantity]*[Price].')],
    needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Adds one calculated column.',
  },
  {
    id: 'apply_gst', title: 'Add GST', category: 'formula', since: V,
    description: 'Adds a GST column (rate × amount) and a total-with-GST column. The default rate is 18%; say another rate such as 5% or 40%.',
    keywords: ['gst', 'tax', 'vat', 'cgst', 'sgst', 'igst'],
    examples: [{ text: 'Yella products ge GST haki', lang: 'kn-latn' }, { text: 'add 12% GST', lang: 'en' }, { text: 'sab par 18% gst lagao', lang: 'hi-latn' }],
    params: [P('rate', 'percent', false, 'GST rate in percent.', { default: 18 }), P('column', 'column', false, 'The amount to tax; the main amount column when not given.')],
    needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Adds two calculated columns.',
  },
  {
    id: 'find_duplicates', title: 'Highlight duplicates', category: 'analysis', since: V,
    description: 'Highlights repeated values in a column with conditional formatting. Nothing is deleted.',
    keywords: ['duplicate', 'repeated', 'same', 'twice', 'highlight', 'find', 'check'],
    examples: [{ text: 'find duplicates in phone', lang: 'en' }, { text: 'duplicate iddre highlight madu', lang: 'kn-latn' }, { text: 'duplicate entries dikhao', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'Column to check.')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Adds a highlight rule; values do not change.',
  },
  {
    id: 'remove_duplicates', title: 'Remove duplicate records', category: 'data', since: V,
    description: 'Deletes records that repeat a value in the chosen column, keeping the first. Shows how many first and needs confirmation.',
    keywords: ['remove', 'delete', 'duplicate', 'repeated', 'dedupe', 'unique'],
    examples: [{ text: 'remove duplicate rows by invoice number', lang: 'en' }, { text: 'duplicate delete madu', lang: 'kn-latn' }, { text: 'duplicate hatao', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'Column that identifies a duplicate.')],
    needsSheet: true, confirm: 'danger', undo: 'snapshot', minRole: 'guest', affects: 'Removes repeated records.',
  },
  {
    id: 'clean_data', title: 'Clean the data', category: 'data', since: V,
    description: 'Trims extra spaces, fixes text that should be numbers, and reports what changed. Shows a preview first.',
    keywords: ['clean', 'tidy', 'trim', 'spaces', 'fix', 'cleanup', 'standardise'],
    examples: [{ text: 'clean this data', lang: 'en' }, { text: 'data clean madu', lang: 'kn-latn' }, { text: 'data saaf karo', lang: 'hi-latn' }],
    params: [], needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Cell values: spaces and number text.',
  },
  {
    id: 'highlight_values', title: 'Highlight values (conditional formatting)', category: 'format', since: V,
    description: 'Colours cells in a column that are greater than, less than or equal to a value.',
    keywords: ['highlight', 'colour', 'color', 'mark', 'greater', 'less', 'above', 'below', 'more', 'conditional'],
    examples: [{ text: 'highlight amount greater than 1000', lang: 'en' }, { text: 'stock 10 kinta kammi iddre highlight madu', lang: 'kn-latn' }, { text: '50 se kam marks ko highlight karo', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'Which column.'), P('op', 'enum', true, 'Comparison.', { options: ['greater', 'less', 'equal'] }), P('value', 'number', true, 'The value to compare with.')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Adds a highlight rule.',
  },
  {
    id: 'format_column', title: 'Format a column', category: 'format', since: V,
    description: 'Shows a column as currency (₹), percentage, date or plain number.',
    keywords: ['format', 'currency', 'rupees', 'percent', 'percentage', 'date', 'decimal', 'number format'],
    examples: [{ text: 'format price as currency', lang: 'en' }, { text: 'amount na rupees format madu', lang: 'kn-latn' }, { text: 'price ko currency format karo', lang: 'hi-latn' }],
    params: [P('column', 'column', true, 'Which column.'), P('as', 'enum', true, 'Format.', { options: ['currency', 'percent', 'date', 'number'] })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'How values are shown; values do not change.',
  },
  {
    id: 'bold_header', title: 'Style the heading row', category: 'format', since: V,
    description: 'Makes the heading row bold with the SheetEase brand colour.',
    keywords: ['bold', 'header', 'heading', 'title row', 'style'],
    examples: [{ text: 'make the header bold', lang: 'en' }, { text: 'heading bold madu', lang: 'kn-latn' }, { text: 'header bold karo', lang: 'hi-latn' }],
    params: [], needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Heading row style.',
  },
  {
    id: 'freeze_header', title: 'Freeze the heading row', category: 'format', since: V,
    description: 'Keeps the heading row (and optionally the first column) visible while scrolling.',
    keywords: ['freeze', 'lock', 'sticky', 'header', 'heading', 'first column'],
    examples: [{ text: 'freeze the first column', lang: 'en' }, { text: 'header freeze madu', lang: 'kn-latn' }],
    params: [P('columns', 'number', false, 'How many columns to freeze too.', { default: 0 })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'View only.',
  },
  {
    id: 'set_margins', title: 'Set page margins', category: 'page', since: V,
    description: 'Sets the printed page margins: Normal, Narrow or Wide presets, or a size in inches, cm or mm. Used in PDF and Excel exports.',
    keywords: ['margin', 'margins', 'page', 'print', 'border space'],
    examples: [{ text: 'Nan assignment ge margin set madu', lang: 'kn-latn' }, { text: 'set 1 inch margins', lang: 'en' }, { text: 'margin narrow karo', lang: 'hi-latn' }, { text: '2 cm margin haki', lang: 'kn-latn' }],
    params: [P('margins', 'margins', false, 'Preset (normal, narrow, wide) or a size.', { default: 'normal' })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Page setup for printing and export.',
  },
  {
    id: 'set_orientation', title: 'Set page orientation', category: 'page', since: V,
    description: 'Prints the sheet in portrait or landscape.',
    keywords: ['landscape', 'portrait', 'orientation', 'sideways', 'horizontal page'],
    examples: [{ text: 'make it landscape', lang: 'en' }, { text: 'landscape madu', lang: 'kn-latn' }, { text: 'page landscape karo', lang: 'hi-latn' }],
    params: [P('orientation', 'enum', true, 'portrait or landscape.', { options: ['portrait', 'landscape'] })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Page setup.',
  },
  {
    id: 'set_paper', title: 'Set paper size', category: 'page', since: V,
    description: 'Sets the paper size to A4, A3, A5, Letter or Legal.',
    keywords: ['paper', 'size', 'a4', 'a3', 'a5', 'letter', 'legal'],
    examples: [{ text: 'use A4 paper', lang: 'en' }, { text: 'A4 size madu', lang: 'kn-latn' }],
    params: [P('paper', 'enum', true, 'Paper size.', { options: ['A4', 'A3', 'A5', 'Letter', 'Legal'] })],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Page setup.',
  },
  {
    id: 'create_chart', title: 'Create a chart', category: 'analysis', since: V,
    description: 'Adds a bar, column, line, pie, doughnut, area or scatter chart of a number column against a label column.',
    keywords: ['chart', 'graph', 'plot', 'pie', 'bar', 'line', 'visual', 'diagram'],
    examples: [{ text: 'make a pie chart of sales by product', lang: 'en' }, { text: 'sales ge chart madu', lang: 'kn-latn' }, { text: 'amount ka bar graph banao', lang: 'hi-latn' }],
    params: [P('type', 'enum', false, 'Chart type.', { options: ['column', 'bar', 'line', 'pie', 'doughnut', 'area', 'scatter'], default: 'column' }), P('column', 'column', false, 'The numbers to plot.'), P('label', 'column', false, 'The labels (categories).')],
    needsSheet: true, confirm: 'none', undo: 'snapshot', minRole: 'guest', affects: 'Adds a chart to the sheet.',
  },
  {
    id: 'ask_data', title: 'Answer a question about the data', category: 'analysis', since: V,
    description: 'Answers questions such as the total, average, highest, lowest or count of a column, using the formula engine on the open sheet.',
    keywords: ['average', 'highest', 'lowest', 'maximum', 'minimum', 'count', 'how many', 'how much', 'which', 'what', 'mean', 'top'],
    examples: [{ text: 'what is the average price', lang: 'en' }, { text: 'highest sale yaavudu', lang: 'kn-latn' }, { text: 'kitne records hain', lang: 'hi-latn' }],
    params: [], needsSheet: true, confirm: 'none', undo: 'none', minRole: 'guest', affects: 'Nothing; it only reads.',
  },
  {
    id: 'explain_error', title: 'Explain a formula error', category: 'help', since: V,
    description: 'Explains what an error such as #DIV/0!, #N/A, #REF!, #VALUE!, #NAME? or #CIRC! means and how to fix it, and checks the sheet for problems.',
    keywords: ['why', 'error', 'showing', 'wrong', 'div', 'n/a', 'ref', 'value', 'name', 'broken', 'not working', 'fix', 'formula'],
    examples: [{ text: 'Formula error yake bartide?', lang: 'kn-latn' }, { text: 'why is it showing #DIV/0!', lang: 'en' }, { text: 'formula mein error kyun aa raha hai', lang: 'hi-latn' }],
    params: [P('code', 'text', false, 'The error code, if known.')],
    needsSheet: false, confirm: 'none', undo: 'none', minRole: 'guest', affects: 'Nothing; it explains.',
  },
  {
    id: 'formula_help', title: 'Help with a formula', category: 'help', since: V,
    description: 'Explains a spreadsheet function (syntax, meaning and an example) from the SheetEase function list. Only functions SheetEase supports are suggested.',
    keywords: ['formula', 'function', 'how', 'use', 'syntax', 'vlookup', 'xlookup', 'sumif', 'countif', 'if', 'index', 'match', 'explain'],
    examples: [{ text: 'how do I use VLOOKUP', lang: 'en' }, { text: 'SUMIF hege use madodu', lang: 'kn-latn' }, { text: 'xlookup kaise use kare', lang: 'hi-latn' }],
    params: [P('function', 'text', false, 'Function name.')],
    needsSheet: false, confirm: 'none', undo: 'none', minRole: 'guest', affects: 'Nothing; it explains.',
  },
  {
    id: 'navigate', title: 'Open a SheetEase screen', category: 'navigate', since: V,
    description: 'Opens a screen such as Templates, Smart Capture, Excel Doctor, History, Backups, Translator, Guardian, Settings or Help.',
    keywords: ['open', 'go', 'show', 'take', 'navigate', 'where', 'screen', 'page'],
    examples: [{ text: 'open settings', lang: 'en' }, { text: 'Ee photo alli iro data na Excel ge haki', lang: 'kn-latn' }, { text: 'backup kholo', lang: 'hi-latn' }, { text: 'excel doctor open madu', lang: 'kn-latn' }],
    params: [P('screen', 'screen', true, 'Which screen.', { options: Object.keys(SCREENS) })],
    needsSheet: false, confirm: 'none', undo: 'none', minRole: 'guest', affects: 'Nothing; it opens a screen.',
  },
  {
    id: 'explain_feature', title: 'Explain a SheetEase feature', category: 'help', since: V,
    description: 'Explains what a SheetEase feature does and where to find it, from the built-in knowledge base.',
    keywords: ['what', 'explain', 'how', 'does', 'feature', 'meaning', 'use', 'help'],
    examples: [{ text: 'what is Guardian', lang: 'en' }, { text: 'Excel Time Machine andre enu', lang: 'kn-latn' }, { text: 'phone remote kya hai', lang: 'hi-latn' }],
    params: [P('topic', 'text', false, 'The feature.')],
    needsSheet: false, confirm: 'none', undo: 'none', minRole: 'guest', affects: 'Nothing; it explains.',
  },
  {
    id: 'undo_ai', title: 'Undo the last AI change', category: 'history', since: V,
    description: 'Restores the workbook to the version saved just before the assistant last changed it.',
    keywords: ['undo', 'revert', 'back', 'restore', 'cancel last', 'just changed'],
    examples: [{ text: 'Undo what the AI just changed', lang: 'en' }, { text: 'AI madidanna undo madu', lang: 'kn-latn' }, { text: 'jo abhi badla woh wapas karo', lang: 'hi-latn' }],
    params: [], needsSheet: false, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Restores the previous version of the workbook.',
  },
  {
    id: 'repeat_last', title: 'Do the same as last time', category: 'history', since: V,
    description: 'Repeats the last action the assistant performed, on the workbook that is open now.',
    keywords: ['same', 'again', 'repeat', 'last time', 'previous'],
    examples: [{ text: 'Do the same calculation as last time', lang: 'en' }, { text: 'hinde madid haage madu', lang: 'kn-latn' }, { text: 'pichli baar jaisa karo', lang: 'hi-latn' }],
    params: [], needsSheet: true, confirm: 'preview', undo: 'snapshot', minRole: 'guest', affects: 'Same as the repeated action.',
  },
]

export const actionById = (id: string) => ACTIONS.find((a) => a.id === id)

/** Actions that change a workbook (and so need a sheet, a preview and a version first). */
export const CHANGES_WORKBOOK = new Set(['add_sheet', 'rename_sheet', 'delete_sheet', 'add_column', 'delete_column', 'rename_column', 'add_rows', 'delete_blank_rows', 'sort', 'total_column', 'summarise', 'rank_column', 'add_formula_column', 'apply_gst', 'find_duplicates', 'remove_duplicates', 'clean_data', 'highlight_values', 'format_column', 'bold_header', 'freeze_header', 'set_margins', 'set_orientation', 'set_paper', 'create_chart'])
