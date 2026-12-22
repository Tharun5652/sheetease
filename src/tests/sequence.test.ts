import { describe, expect, it } from 'vitest'
import { prepareSequence, splitSteps } from '@/ai/execute'
import { understand } from '@/ai/intent'
import { evalSheet } from '@/ai/evaluate'
import type { Workbook } from '@/types'

function book(): Workbook {
  const sheet = evalSheet()
  sheet.rows = [['Ravi', 'Pen', 10, 20, 1200], ['Asha', 'Book', 2, 150, 800], ['Ravi', 'Bag', 1, 900, 900]].map(([cu, it, q, r, a], i) => ({ id: `r${i}`, createdAt: 1, updatedAt: 1, cells: { c_customer: cu, c_item: it, c_qty: q, c_rate: r, c_amount: a } }))
  return { id: 'w', name: 'Sales', sheets: [sheet], createdAt: 1, updatedAt: 1 } as Workbook
}
const ask = (step: string, sheet: Workbook['sheets'][number]) => understand(step, { sheet, workbooks: [] })

describe('multi-step requests', () => {
  it('splits on then, semicolons and Hindi/Kannada joiners, but not inside words', () => {
    expect(splitSteps('Sort by amount, largest first, then add 18% GST to rate')).toEqual(['Sort by amount, largest first', 'add 18% GST to rate'])
    expect(splitSteps('sort by amount; filter Ravi')).toEqual(['sort by amount', 'filter Ravi'])
    expect(splitSteps('amount se sort karo phir total karo')).toHaveLength(2)
    expect(splitSteps('Sort by amount, largest first')).toHaveLength(1)
    expect(splitSteps('फिरोज़ का total')).toHaveLength(1)
  })
  it('plans every step against the sheet the earlier steps leave, as one preview', () => {
    const wb = book()
    const seq = prepareSequence('Sort by amount, largest first, then add 18% GST to rate', ask, { wb, sheetId: wb.sheets[0].id, workbooks: [] })
    expect(seq.steps.map((s) => s.plan.action?.id)).toHaveLength(2)
    expect(seq.preview.title).toBe('2 steps')
    expect(seq.preview.lines).toHaveLength(2)
    // Nothing changed yet: the original workbook is untouched until Apply.
    expect(wb.sheets[0].rows[0].cells.c_amount).toBe(1200)
  })
  it('names the step that cannot be done and changes nothing', () => {
    const wb = book()
    expect(() => prepareSequence('Sort by amount, then blorp the flibber', ask, { wb, sheetId: wb.sheets[0].id, workbooks: [] })).toThrow(/Step 2/)
  })
})
