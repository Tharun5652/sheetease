import { describe, expect, it } from 'vitest'
import { mergeWorkbookData, type SyncData } from '@/engines/merge'
import type { Row } from '@/types'

const row = (id: string, cells: Row['cells'], updatedAt = 1): Row => ({ id, cells, createdAt: 1, updatedAt })
const wb = (rows: Row[], name = 'Stock'): SyncData => ({ name, sheets: [{ id: 's1', name: 'Sheet 1', columns: [{ id: 'a', name: 'Item', type: 'text' }, { id: 'b', name: 'Qty', type: 'number' }], rows }] })
const rows = (d: SyncData) => d.sheets[0].rows

describe('three-way merge', () => {
  const base = wb([row('r1', { a: 'Rice', b: 5 }), row('r2', { a: 'Dal', b: 2 })])
  it('keeps edits to different cells from both sides', () => {
    const local = wb([row('r1', { a: 'Rice', b: 7 }, 2), row('r2', { a: 'Dal', b: 2 })])
    const remote = wb([row('r1', { a: 'Basmati rice', b: 5 }, 3), row('r2', { a: 'Dal', b: 2 })])
    const m = mergeWorkbookData(base, local, remote)
    expect(rows(m.data)[0].cells).toEqual({ a: 'Basmati rice', b: 7 })
    expect(m.conflicts).toBe(0)
  })
  it('keeps rows added on both sides', () => {
    const local = wb([...rows(base), row('r3', { a: 'Oil' })])
    const remote = wb([...rows(base), row('r4', { a: 'Salt' })])
    expect(rows(mergeWorkbookData(base, local, remote).data).map((r) => r.id)).toEqual(['r1', 'r2', 'r4', 'r3'])
  })
  it('applies deletions unless the other side edited the row', () => {
    const local = wb([row('r1', { a: 'Rice', b: 5 })])
    const remote = wb([row('r1', { a: 'Rice', b: 5 }), row('r2', { a: 'Dal', b: 2 })])
    expect(rows(mergeWorkbookData(base, local, remote).data).map((r) => r.id)).toEqual(['r1'])
    const remoteEdited = wb([row('r1', { a: 'Rice', b: 5 }), row('r2', { a: 'Dal', b: 9 }, 5)])
    expect(rows(mergeWorkbookData(base, local, remoteEdited).data).map((r) => r.id)).toEqual(['r1', 'r2'])
  })
  it('lets the newer edit win a real conflict and counts it', () => {
    const local = wb([row('r1', { a: 'Rice', b: 6 }, 10), row('r2', { a: 'Dal', b: 2 })])
    const remote = wb([row('r1', { a: 'Rice', b: 8 }, 20), row('r2', { a: 'Dal', b: 2 })])
    const m = mergeWorkbookData(base, local, remote)
    expect(rows(m.data)[0].cells.b).toBe(8)
    expect(m.conflicts).toBe(1)
  })
  it('merges a renamed workbook and new columns', () => {
    const local = wb(rows(base), 'Stock 2026')
    const remote = { ...wb(rows(base)), sheets: [{ ...wb(rows(base)).sheets[0], columns: [...wb([]).sheets[0].columns, { id: 'c', name: 'Price', type: 'currency' as const }] }] }
    const m = mergeWorkbookData(base, local, remote)
    expect(m.data.name).toBe('Stock 2026')
    expect(m.data.sheets[0].columns.map((c) => c.name)).toEqual(['Item', 'Qty', 'Price'])
  })
  it('works with no base (first sync of an existing copy)', () => {
    const m = mergeWorkbookData(null, wb([row('r1', { a: 'x' })]), wb([row('r2', { a: 'y' })]))
    expect(rows(m.data).map((r) => r.id)).toEqual(['r2', 'r1'])
  })
})
