// The open workbook: edits go through here so undo/redo, autosave and the Teach Once
// recorder see every change.
import { create } from 'zustand'
import type { CellValue, Column, Row, Sheet, Workbook } from '@/types'
import { liveQuery, type Subscription } from 'dexie'
import { db } from '@/database/db'
import { mergeOpenWorkbook } from '@/engines/merge'
import { logActivity, newRow, snapshot, workbookChannel } from '@/database/repo'

const LIMIT = 100

interface EditorState {
  wb: Workbook | null
  /** The workbook as last read from or written to storage. What differs from it is not saved yet. */
  base: Workbook | null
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

/** Undo steps carried over when someone else's change is merged in. */
const REBASED_STEPS = 30

let saveTimer: ReturnType<typeof setTimeout> | undefined
let saving: Promise<void> | null = null
let watching: Subscription | null = null

const filing = (w: Workbook) => JSON.stringify([w.name, w.emoji, w.description, w.pinned, w.favourite, w.deletedAt, w.sync])
const tab = (wb: Workbook, current: string | null) => (wb.sheets.some((s) => s.id === current) ? current : wb.sheets[0]?.id ?? null)

export const useEditor = create<EditorState>((set, get) => {
  const schedule = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void get().flush(), 400)
  }
  /** Take a newer stored copy (another tab, sync, an automation, Files) into the open workbook. */
  const absorb = (stored: Workbook) => {
    const { wb, base, past, future, dirty, sheetId } = get()
    if (!wb || !base || wb.id !== stored.id || saving) return
    if (stored.updatedAt === base.updatedAt && filing(stored) === filing(base)) return
    // Undo steps are moved onto the new copy too, so undoing never removes the other change.
    const rebase = (w: Workbook) => mergeOpenWorkbook(base, w, stored)
    const next = dirty ? rebase(wb) : stored
    set({ wb: next, base: stored, sheetId: tab(next, sheetId), past: past.slice(-REBASED_STEPS).map(rebase), future: future.slice(0, REBASED_STEPS).map(rebase) })
  }
  const refresh = async () => {
    const id = get().wb?.id
    const stored = id ? await db.workbooks.get(id) : undefined
    if (stored) absorb(stored)
  }
  const watch = (id: string | null) => {
    watching?.unsubscribe()
    watching = id ? liveQuery(() => db.workbooks.get(id)).subscribe({ next: (w) => { if (w) absorb(w) }, error: () => undefined }) : null
  }
  const save = async () => {
    const { wb, base, dirty } = get()
    if (!wb || !dirty) return
    try {
      const from = base ?? wb
      const stored = await db.transaction('rw', db.workbooks, async () => {
        const cur = await db.workbooks.get(wb.id)
        // Deleted for good somewhere else: do not bring it back.
        if (!cur && base) return null
        const next = { ...(cur ? mergeOpenWorkbook(from, wb, cur) : wb), updatedAt: Math.max(Date.now(), (cur?.updatedAt ?? 0) + 1) }
        await db.workbooks.put(next)
        return { next, merged: !!cur && cur.updatedAt !== from.updatedAt }
      })
      const now = get()
      if (now.wb?.id !== wb.id) return
      if (!stored) { set({ dirty: false }); return }
      const { next, merged } = stored
      workbookChannel?.postMessage({ id: next.id, updatedAt: next.updatedAt })
      // Edits made while saving stay on top of what was saved.
      const typed = now.wb !== wb
      // What is new in `next` compared with what was sent to be saved is the other side's change.
      const sent = { ...wb, updatedAt: -1 }
      const rebase = (w: Workbook) => mergeOpenWorkbook(sent, w, next)
      const open = !merged ? now.wb : typed ? rebase(now.wb) : next
      set({
        wb: open, base: next, dirty: typed, lastSavedAt: Date.now(), saveError: null, sheetId: tab(open, now.sheetId),
        ...(merged ? { past: now.past.slice(-REBASED_STEPS).map(rebase), future: now.future.slice(0, REBASED_STEPS).map(rebase) } : {}),
      })
      if (typed) schedule()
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
  return {
    wb: null,
    base: null,
    sheetId: null,
    past: [],
    future: [],
    dirty: false,
    lastSnapshotAt: 0,
    lastSavedAt: null,
    saveError: null,
    async load(id) {
      await get().flush()
      if (get().wb?.id === id) { await refresh(); return get().wb }
      const wb = (await db.workbooks.get(id)) ?? null
      set({ wb, base: wb, sheetId: wb?.sheets[0]?.id ?? null, past: [], future: [], dirty: false, lastSnapshotAt: Date.now() })
      watch(wb?.id ?? null)
      return wb
    },
    close() {
      const { wb } = get()
      const done = () => { if (get().wb?.id === wb?.id && get().wb) { watch(null); set({ wb: null, base: null, sheetId: null, past: [], future: [], dirty: false }) } }
      void get().flush().then(done)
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
      // One save at a time; a second call waits and then saves whatever came in between.
      while (saving) await saving
      if (!get().dirty) return
      saving = save()
      try { await saving } finally { saving = null }
      await refresh()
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
  // Saved in another tab while something is waiting here: both sets of changes are merged on the
  // next save (see mergeOpenWorkbook). Say so once.
  let warned = ''
  workbookChannel?.addEventListener('message', (e: MessageEvent<{ id: string; updatedAt: number }>) => {
    const st = useEditor.getState()
    if (!st.wb || st.wb.id !== e.data?.id || !st.dirty || warned === st.wb.id) return
    warned = st.wb.id
    void import('@/components/shared/notify').then(({ notify }) => notify.info('This workbook is also open in another tab', 'Changes from both tabs are kept. If both changed the same cell, the newer edit wins.'))
  })
  document.addEventListener('visibilitychange', () => document.hidden && void useEditor.getState().flush())
}
