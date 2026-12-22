// The open workbook: edits go through here so undo/redo, autosave and the Teach Once
// recorder see every change.
import { create } from 'zustand'
import type { CellValue, Column, Row, Sheet, Workbook } from '@/types'
import { db } from '@/database/db'
import { logActivity, newRow, saveWorkbook, snapshot, workbookChannel } from '@/database/repo'

const LIMIT = 100

interface EditorState {
  wb: Workbook | null
  sheetId: string | null
  past: Workbook[]
  future: Workbook[]
  dirty: boolean
  lastSnapshotAt: number
  /** AutoSave Shield: when the open workbook last reached storage, and the last save problem. */
  lastSavedAt: number | null
  saveError: string | null
  load: (id: string) => Promise<Workbook | null>
  close: () => void
  setSheet: (id: string) => void
  /** Apply a change; `label` names it for history. */
  apply: (fn: (wb: Workbook) => Workbook, label?: string) => void
  updateSheet: (fn: (s: Sheet) => Sheet, label?: string) => void
  setCell: (rowId: string, colId: string, v: CellValue) => void
  addRows: (rows: Row[], label?: string) => void
  deleteRows: (ids: string[]) => void
  updateColumn: (id: string, patch: Partial<Column>) => void
  undo: () => void
  redo: () => void
  flush: () => Promise<void>
}

let saveTimer: ReturnType<typeof setTimeout> | undefined

export const useEditor = create<EditorState>((set, get) => {
  const schedule = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void get().flush(), 400)
  }
  return {
    wb: null,
    sheetId: null,
    past: [],
    future: [],
    dirty: false,
    lastSnapshotAt: 0,
    lastSavedAt: null,
    saveError: null,
    async load(id) {
      if (get().wb?.id === id) return get().wb
      await get().flush()
      const wb = (await db.workbooks.get(id)) ?? null
      set({ wb, sheetId: wb?.sheets[0]?.id ?? null, past: [], future: [], dirty: false, lastSnapshotAt: Date.now() })
      return wb
    },
    close() {
      void get().flush()
      set({ wb: null, sheetId: null, past: [], future: [] })
    },
    setSheet: (id) => set({ sheetId: id }),
    apply(fn, label) {
      const cur = get().wb
      if (!cur) return
      const next = { ...fn(cur), updatedAt: Date.now() }
      set({ wb: next, past: [...get().past.slice(-LIMIT + 1), cur], future: [], dirty: true })
      schedule()
      // A version every 10 minutes of editing, plus on named structural changes.
      if (label && Date.now() - get().lastSnapshotAt > 10 * 60 * 1000) {
        set({ lastSnapshotAt: Date.now() })
        void snapshot(next, `Autosave · ${label}`)
      }
    },
    updateSheet(fn, label) {
      const sid = get().sheetId
      get().apply((wb) => ({ ...wb, sheets: wb.sheets.map((s) => (s.id === sid ? fn(s) : s)) }), label)
    },
    setCell(rowId, colId, v) {
      get().updateSheet((s) => ({ ...s, rows: s.rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: v }, updatedAt: Date.now(), unverified: r.unverified?.filter((c) => c !== colId) } : r)) }), 'Edit cell')
    },
    addRows(rows, label = 'Add records') {
      get().updateSheet((s) => ({ ...s, rows: [...s.rows, ...rows] }), label)
      const wb = get().wb
      if (wb) void logActivity(label, `${rows.length} record${rows.length > 1 ? 's' : ''} · ${wb.name}`, wb.id)
    },
    deleteRows(ids) {
      const set_ = new Set(ids)
      get().updateSheet((s) => ({ ...s, rows: s.rows.filter((r) => !set_.has(r.id)) }), 'Delete records')
    },
    updateColumn(id, patch) {
      get().updateSheet((s) => ({ ...s, columns: s.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), 'Edit column')
    },
    undo() {
      const { past, wb, future } = get()
      if (!past.length || !wb) return
      const prev = past[past.length - 1]
      set({ wb: prev, past: past.slice(0, -1), future: [wb, ...future], dirty: true, sheetId: prev.sheets.some((s) => s.id === get().sheetId) ? get().sheetId : prev.sheets[0]?.id })
      schedule()
    },
    redo() {
      const { past, wb, future } = get()
      if (!future.length || !wb) return
      const next = future[0]
      set({ wb: next, past: [...past, wb], future: future.slice(1), dirty: true, sheetId: next.sheets.some((s) => s.id === get().sheetId) ? get().sheetId : next.sheets[0]?.id })
      schedule()
    },
    async flush() {
      clearTimeout(saveTimer)
      const { wb, dirty } = get()
      if (wb && dirty) {
        try {
          await saveWorkbook(wb)
          // Only clear the flag if nothing changed while saving.
          set({ dirty: get().wb !== wb, lastSavedAt: Date.now(), saveError: null })
          if (get().dirty) schedule()
        } catch (e) {
          // AutoSave Shield: keep the changes in memory, tell the user once, and try again.
          const msg = (e as Error)?.name === 'QuotaExceededError' ? 'This device is out of storage space.' : (e as Error)?.message || 'Saving failed.'
          const first = !get().saveError
          set({ saveError: msg })
          clearTimeout(saveTimer)
          saveTimer = setTimeout(() => void get().flush(), 3000)
          if (first) void import('@/components/shared/notify').then(({ notify }) => notify.error('Your latest changes are not saved yet', `${msg} SheetEase keeps them open and will keep trying. Export a copy if this continues.`))
        }
      }
    },
  }
})

export const blankRow = (columns: Column[]) => {
  const cells: Record<string, CellValue> = {}
  for (const c of columns) if (c.defaultValue !== undefined) cells[c.id] = resolveDefault(c.defaultValue)
  return newRow(cells)
}

export function resolveDefault(v: CellValue): CellValue {
  if (v === '=TODAY()') {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  return v
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void useEditor.getState().flush())
  // Closing the tab while a change is still on its way to storage (or failing to save): ask first.
  window.addEventListener('beforeunload', (e) => {
    const { dirty, saveError } = useEditor.getState()
    if (dirty || saveError) { void useEditor.getState().flush(); e.preventDefault() }
  })
  // The same workbook saved in another tab: take that version if nothing is waiting here,
  // otherwise say so (the newer save wins; Version History keeps earlier states).
  let warned = ''
  workbookChannel?.addEventListener('message', (e: MessageEvent<{ id: string; updatedAt: number }>) => {
    const st = useEditor.getState()
    if (!st.wb || st.wb.id !== e.data?.id) return
    if (!st.dirty) {
      void db.workbooks.get(e.data.id).then((fresh) => {
        const now = useEditor.getState()
        if (!fresh || now.wb?.id !== fresh.id || now.dirty) return
        useEditor.setState({ wb: fresh, sheetId: fresh.sheets.some((s) => s.id === now.sheetId) ? now.sheetId : fresh.sheets[0]?.id ?? null, past: [...now.past, now.wb].slice(-LIMIT), future: [] })
      })
    } else if (warned !== st.wb.id) {
      warned = st.wb.id
      void import('@/components/shared/notify').then(({ notify }) => notify.info('This workbook is also open in another tab', 'Changes made here and there replace each other. Keep editing in one tab; Version History has earlier states.'))
    }
  })
  document.addEventListener('visibilitychange', () => document.hidden && void useEditor.getState().flush())
}
