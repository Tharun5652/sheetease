import { afterEach, describe, expect, it } from 'vitest'
import { understand } from '@/ai/intent'
import { searchKnowledge, setCustomKnowledge } from '@/ai/knowledge'
import { EXCEL_HOWTO } from '@/ai/knowledgeExcel'
import { FUNCTION_INFO } from '@/engines/functionInfo'
import { parse } from '@/engines/formula'

afterEach(() => setCustomKnowledge([]))
describe('Excel knowledge', () => {
  it('names only functions the formula engine has', () => {
    const used = new Set(EXCEL_HOWTO.flatMap((h) => [...h.body.matchAll(/\b([A-Z][A-Z0-9.]+)\(/g)].map((m) => m[1])))
    expect(used.size).toBeGreaterThan(30)
    expect([...used].filter((f) => !FUNCTION_INFO[f])).toEqual([])
  })
  it('gives example formulas that the engine can read', () => {
    // "=" to the closing bracket that matches, or a simple sum of cells.
    const bad: string[] = []
    let n = 0
    for (const h of EXCEL_HOWTO) for (const m of h.body.matchAll(/(?:^|[\s(])(?==[A-Z(])/g)) {
      const rest = h.body.slice(m.index + m[0].length)
      // Up to the end of the sentence, outside quotes and brackets.
      let f = '', depth = 0, text = false
      for (const [i, c] of [...rest].entries()) {
        if (c === '"') text = !text
        else if (!text && c === '(') depth++
        else if (!text && c === ')' && --depth < 0) break
        else if (!text && depth === 0 && i > 0 && (/[\s,;:]/.test(c) || (c === '.' && !/\d/.test(rest[i + 1] ?? '')))) break
        f += c
      }
      if (/…|what|where to|when true|your formula|yearly/.test(f)) continue
      n++; try { parse(f) } catch { bad.push(`${h.id}: ${f}`) }
    }
    expect(n).toBeGreaterThan(50); expect(bad).toEqual([])
  })
  it('has complete, unique entries', () => {
    expect(new Set(EXCEL_HOWTO.map((h) => h.id)).size).toBe(EXCEL_HOWTO.length)
    for (const h of EXCEL_HOWTO) { expect(h.title, h.id).toBeTruthy(); expect(h.body.length, h.id).toBeGreaterThan(60) }
  })
  it.each([
    ['how to calculate age from date of birth', 'age'], ['how to keep zero at the start of phone number', 'leading-zeros'], ['how do I split first and last name', 'split-names'], ['how to calculate loan emi', 'emi'],
    ['how to print all columns on one page', 'print-fit'], ['how does gst work on a bill', 'gst-how'], ['how to join two pdf files', 'pdf-tools'], ['what is a running total', 'running-total'], ['how to make a drop down list', 'dropdown-how'], ['why is my sum showing 0', 'number-as-text'],
  ])('finds the answer to “%s”', (q, id) => { expect(searchKnowledge(q, 3).map((k) => k.id)).toContain('excel.how.' + id) })
  it.each(['how to calculate age from date of birth', 'how to keep zero at the start of a phone number', 'how does gst work', 'what is a macro in excel', 'difference between csv and xlsx'])('answers the question “%s”', (q) => {
    expect(understand(q).action?.id).toMatch(/explain_feature|formula_help/)
  })
  it('answers from what the owner taught, and only when it fits', () => {
    setCustomKnowledge([{ id: 'c1', title: 'Return policy', category: 'custom', body: 'Damaged toys can be returned within 7 days with the bill.', keywords: 'refund exchange', source: 'x' }])
    const p = understand('what is our return policy?')
    expect(p.action?.id).toBe('explain_feature'); expect(p.params.entry).toBe('c1')
    expect(understand('who won the cricket match?').action).toBeNull()
    expect(understand('what is the admin password for returns?').action).toBeNull()
  })
})
