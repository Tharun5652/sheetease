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
}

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
}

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
