export type FieldType =
  | 'text'
  | 'longtext'
  | 'number'
  | 'currency'
  | 'date'
  | 'select'
  | 'checkbox'
  | 'photo'
  | 'barcode'
  | 'formula'
  | 'phone'
  | 'email'

export type CellValue = string | number | boolean | null

export interface Column {
  id: string
  name: string
  type: FieldType
  /** For select fields. */
  options?: string[]
  required?: boolean
  /** Row formula, e.g. "=[Quantity]*[Price]" or an A1 formula. */
  formula?: string
  width?: number
  defaultValue?: CellValue
  /** Remember the last values typed here and suggest them. */
  remember?: boolean
  /** Hidden while Privacy Shield is on. */
  confidential?: boolean
  /** Show only when another field has a value. */
  showIf?: { columnId: string; equals: string }
  /** Duplicate prevention key. */
  unique?: boolean
  min?: number
  max?: number
  /** Include a total of this column in the totals row. */
  total?: boolean
  hint?: string
  /** Hidden in the grid and in exported files (View → Hide column). */
  hidden?: boolean
}

export type RowSource = 'manual' | 'import' | 'ocr' | 'voice' | 'command' | 'barcode' | 'remote'

export interface Row {
  id: string
  cells: Record<string, CellValue>
  createdAt: number
  updatedAt: number
  source?: RowSource
  /** Columns whose values were extracted automatically and still need a human check. */
  unverified?: string[]
}

export interface Sheet {
  id: string
  name: string
  columns: Column[]
  rows: Row[]
  showTotals?: boolean
  frozenColumns?: number
  /** Records frozen under the heading row (View → Freeze rows). */
  frozenRows?: number
  /** Cell formatting keyed by `${rowId}|${colId}`; the heading row uses `h|${colId}`. */
  styles?: Record<string, CellStyle>
  merges?: MergeRange[]
  rowHeights?: Record<string, number>
  headerHeight?: number
  hiddenRows?: string[]
  notes?: Record<string, CellNote>
  links?: Record<string, string>
  conditional?: CondRule[]
  page?: PageSetup
  protection?: SheetProtection
  charts?: ChartSpec[]
  /** Outline groups of records that can be collapsed (Data → Group). */
  groups?: RowGroup[]
  showGridlines?: boolean
  zoom?: number
  /** Sheet tab colour. */
  tabColor?: string
}

export type BorderStyle = 'thin' | 'medium' | 'thick' | 'dashed' | 'dotted' | 'double'
export interface BorderSide { style: BorderStyle; color: string }
export interface CellStyle {
  font?: string
  size?: number
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  color?: string
  fill?: string
  h?: 'left' | 'center' | 'right' | 'justify'
  v?: 'top' | 'middle' | 'bottom'
  wrap?: boolean
  /** Degrees, -90 to 90. */
  rotate?: number
  indent?: number
  /** Excel number format, e.g. '#,##0.00', '0%', 'dd-mm-yyyy'. */
  numFmt?: string
  border?: { top?: BorderSide; right?: BorderSide; bottom?: BorderSide; left?: BorderSide }
  /** Cells are locked by default when the sheet is protected; false lets people edit them. */
  locked?: boolean
}
/** A merged block, by the ids of its corner rows and columns (in sheet order). */
export interface MergeRange { r1: string; c1: string; r2: string; c2: string }
export interface CellNote { text: string; author?: string; at: number }
export type CondType = 'greater' | 'less' | 'between' | 'equal' | 'contains' | 'duplicate' | 'unique' | 'top' | 'bottom' | 'blank' | 'notblank' | 'dataBar' | 'colorScale'
export interface CondRule {
  id: string
  colIds: string[]
  type: CondType
  value?: string
  value2?: string
  style: Pick<CellStyle, 'fill' | 'color' | 'bold' | 'italic'>
}
export type PaperSize = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal'
export interface PageSetup {
  paper: PaperSize
  orientation: 'portrait' | 'landscape'
  /** Inches, as in Excel. */
  margins: { top: number; bottom: number; left: number; right: number; header: number; footer: number }
  centerH?: boolean
  centerV?: boolean
  /** 'none' uses scale; 'page' fits the sheet on one page; 'width' fits all columns across. */
  fit: 'none' | 'page' | 'width'
  scale: number
  header?: { left?: string; center?: string; right?: string }
  footer?: { left?: string; center?: string; right?: string }
  /** Repeat the heading row at the top of every printed page. */
  printTitles?: boolean
  gridlines?: boolean
  /** Column ids and row ids bounding the print area. */
  printArea?: MergeRange
  /** Start a new page before these rows. */
  pageBreaks?: string[]
  /** Optional title block for reports and assignments. */
  title?: string
  subtitle?: string
  logoId?: string
  signatures?: string[]
}
export interface SheetProtection { on: boolean; allowFormat?: boolean; allowInsertRows?: boolean; allowSort?: boolean }
export type ChartType = 'bar' | 'column' | 'line' | 'pie' | 'doughnut' | 'area' | 'scatter'
export interface ChartSpec { id: string; type: ChartType; title: string; labelColId: string; seriesColIds: string[]; createdAt: number }
export interface RowGroup { id: string; rowIds: string[]; collapsed: boolean }

export interface Workbook {
  id: string
  name: string
  emoji?: string
  description?: string
  sheets: Sheet[]
  createdAt: number
  updatedAt: number
  pinned?: boolean
  favourite?: boolean
  deletedAt?: number | null
  templateId?: string
  /** For imported files: the attachment id of the untouched original. */
  sourceFileId?: string
  importWarnings?: string[]
  /** Optional cloud sync. Absent for workbooks that only live on this device. */
  sync?: WorkbookSync
  /** Named ranges, e.g. { name: 'Prices', ref: "'Stock'!C2:C50" }. */
  names?: NamedRange[]
  /** Reusable cell styles (Home → Cell styles). */
  cellStyles?: { name: string; style: CellStyle }[]
}

export interface NamedRange { name: string; ref: string; comment?: string }

export interface WorkbookSync {
  version: number
  syncedAt: number
  role: 'owner' | 'editor' | 'viewer'
  owner?: string
  lastError?: string | null
}

export interface Attachment {
  id: string
  workbookId: string
  rowId?: string
  name: string
  type: string
  size: number
  width?: number
  height?: number
  blob: Blob
  createdAt: number
  kind: 'photo' | 'original-file' | 'evidence'
  /** Cached visual signature for photo matching (computed on this device). */
  signature?: import('@/engines/imagematch').ImageSignature
}

export interface Version {
  id: string
  workbookId: string
  createdAt: number
  label: string
  data: string // JSON of Workbook
  rowCount: number
}

export interface InboxItem {
  id: string
  createdAt: number
  kind: 'image' | 'spreadsheet' | 'csv' | 'text' | 'pdf' | 'other'
  name: string
  text?: string
  blob?: Blob
  status: 'new' | 'done'
  note?: string
}

export type RecipeStep =
  | { type: 'snapshot'; label?: string }
  | { type: 'doctor' }
  | { type: 'sort'; columnId: string; dir: 'asc' | 'desc' }
  | { type: 'filter-today'; columnId: string }
  | { type: 'export-xlsx'; profileId?: string }
  | { type: 'export-csv' }
  | { type: 'export-pdf'; profileId?: string }
  | { type: 'backup' }

export interface Recipe {
  id: string
  name: string
  description?: string
  workbookId?: string | null
  steps: RecipeStep[]
  createdAt: number
  lastRunAt?: number
  runs?: number
}

export interface RecipeRun {
  id: string
  recipeId: string
  at: number
  ok: boolean
  log: string[]
}

export interface ActivityEntry {
  id: string
  at: number
  workbookId?: string
  action: string
  detail?: string
  step?: RecipeStep
}

export interface ExportProfile {
  id: string
  name: string
  hiddenColumnIds: string[]
  includePhotos: boolean
  includeTotals: boolean
  title?: string
  orientation: 'portrait' | 'landscape'
}

export interface FieldMemory {
  id: string // `${columnName.toLowerCase()}::${value}`
  field: string
  value: string
  count: number
  lastUsed: number
}

export interface Draft {
  id: string // `${workbookId}:${sheetId}`
  cells: Record<string, CellValue>
  updatedAt: number
}
