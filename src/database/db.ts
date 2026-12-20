import Dexie, { type Table } from 'dexie'
import type { ActivityEntry, Attachment, Draft, ExportProfile, FieldMemory, InboxItem, Recipe, RecipeRun, Version, Workbook } from '@/types'

export interface SettingRow {
  key: string
  value: unknown
}

export class SheetEaseDB extends Dexie {
  workbooks!: Table<Workbook, string>
  attachments!: Table<Attachment, string>
  versions!: Table<Version, string>
  inbox!: Table<InboxItem, string>
  recipes!: Table<Recipe, string>
  recipeRuns!: Table<RecipeRun, string>
  activity!: Table<ActivityEntry, string>
  profiles!: Table<ExportProfile, string>
  memory!: Table<FieldMemory, string>
  drafts!: Table<Draft, string>
  settings!: Table<SettingRow, string>

  constructor(name = 'sheetease') {
    super(name)
    this.version(1).stores({
      workbooks: 'id, updatedAt, pinned, favourite, deletedAt, name',
      attachments: 'id, workbookId, rowId, kind, createdAt',
      versions: 'id, workbookId, createdAt',
      inbox: 'id, createdAt, status, kind',
      recipes: 'id, createdAt, workbookId',
      recipeRuns: 'id, recipeId, at',
      activity: 'id, at, workbookId, action',
      profiles: 'id, name',
      memory: 'id, field, count, lastUsed',
      drafts: 'id, updatedAt',
      settings: 'key',
    })
  }
}

export const db = new SheetEaseDB()

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return (row?.value as T) ?? fallback
}

export const setSetting = (key: string, value: unknown) => db.settings.put({ key, value })

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.()
    return { usage: e?.usage ?? 0, quota: e?.quota ?? 0, persisted: (await navigator.storage?.persisted?.()) ?? false }
  } catch {
    return { usage: 0, quota: 0, persisted: false }
  }
}
