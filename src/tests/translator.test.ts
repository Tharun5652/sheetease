import { describe, expect, it } from 'vitest'
import { detectLang, glossaryTranslate } from '@/engines/glossary'
import { translateSheet } from '@/engines/translator'
import { newColumn, newRow, newSheet } from '@/database/repo'

describe('glossary', () => {
  it('detects the script', () => {
    expect(detectLang('Rice')).toBe('en'); expect(detectLang('चावल')).toBe('hi'); expect(detectLang('ಅಕ್ಕಿ')).toBe('kn'); expect(detectLang('480')).toBeNull()
  })
  it('translates headings and phrases both ways', () => {
    expect(glossaryTranslate('Quantity', 'hi')).toBe('मात्रा')
    expect(glossaryTranslate('Unit price', 'kn')).toBe('ಘಟಕ ಬೆಲೆ')
    expect(glossaryTranslate('Damage reason', 'hi')).toBe('क्षति का कारण')
    expect(glossaryTranslate('ಹಾಜರು', 'en')).toBe('Present')
    expect(glossaryTranslate('चावल', 'kn')).toBe('ಅಕ್ಕಿ')
    expect(glossaryTranslate('Daily sales report', 'hi')).toBe('दैनिक बिक्री रिपोर्ट')
  })
  it('refuses text it does not know instead of guessing', () => {
    expect(glossaryTranslate('Teddy bear with red ribbon', 'hi')).toBeNull()
  })
})

describe('Excel Translator', () => {
  const item = newColumn('Item'), qty = newColumn('Quantity', 'number'), status = newColumn('Status', 'select', { options: ['Paid', 'Pending'] }), phone = newColumn('Phone', 'phone')
  const sheet = newSheet('Sales', [item, qty, status, phone], [newRow({ [item.id]: 'Rice', [qty.id]: 5, [status.id]: 'Paid', [phone.id]: '9876543210' }), newRow({ [item.id]: 'Teddy bear', [qty.id]: 2, [status.id]: 'Pending', [phone.id]: '9000000000' })])
  it('makes a translated copy, keeping numbers and phone numbers', async () => {
    const r = await translateSheet(sheet, { to: 'hi', headers: true, cells: true, output: 'copy' })
    expect(r.sheet.columns.map((c) => c.name)).toEqual(['वस्तु', 'मात्रा', 'स्थिति', 'फ़ोन'])
    const [c0, c1, c2, c3] = r.sheet.columns.map((c) => c.id)
    expect(r.sheet.rows[0].cells).toEqual({ [c0]: 'चावल', [c1]: 5, [c2]: 'भुगतान हुआ', [c3]: '9876543210' })
    expect(r.sheet.columns[2].options).toEqual(['भुगतान हुआ', 'लंबित'])
    expect(r.unknown).toEqual(['Teddy bear'])
    expect(r.sheet.rows[1].cells[c0]).toBe('Teddy bear')
  })
  it('uses the on-device model for text the glossary does not know', async () => {
    const ai = async (texts: string[]) => texts.map((t) => `[hi] ${t}`)
    const r = await translateSheet(sheet, { to: 'hi', headers: false, cells: true, output: 'columns' }, ai, ' (हिंदी)')
    expect(r.sheet.columns.map((c) => c.name)).toEqual(['Item', 'Item (हिंदी)', 'Quantity', 'Status', 'Status (हिंदी)', 'Phone'])
    expect(r.sheet.rows[1].cells[r.sheet.columns[1].id]).toBe('[hi] Teddy bear')
  })
})

describe('templates in Hindi and Kannada', () => {
  it('localises headings, choices and formulas that refer to them', async () => {
    const { localiseSheets } = await import('@/engines/translator')
    const q = newColumn('Quantity', 'number'), p = newColumn('Price', 'currency'), t = newColumn('Total', 'formula', { formula: '=[Quantity]*[Price]' }), st = newColumn('Status', 'select', { options: ['Paid', 'Pending'] })
    const [s] = localiseSheets([newSheet('Sales', [q, p, t, st])], 'kn')
    expect(s.name).toBe('ಮಾರಾಟ')
    expect(s.columns.map((c) => c.name)).toEqual(['ಪ್ರಮಾಣ', 'ಬೆಲೆ', 'ಒಟ್ಟು', 'ಸ್ಥಿತಿ'])
    expect(s.columns[2].formula).toBe('=[ಪ್ರಮಾಣ]*[ಬೆಲೆ]')
    expect(s.columns[3].options).toEqual(['ಪಾವತಿಸಲಾಗಿದೆ', 'ಬಾಕಿ'])
    const { computeSheet } = await import('@/engines/formula')
    const withRow = { ...s, rows: [newRow({ [s.columns[0].id]: 3, [s.columns[1].id]: 40 })] }
    expect(computeSheet(withRow).values[0][2]).toBe(120)
  })
})
