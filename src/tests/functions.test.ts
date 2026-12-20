import { describe, expect, it } from 'vitest'
import { evaluate, parse, toExcelFormula } from '@/engines/formula'

const ctx = { cell: () => null, columnIndex: () => -1, currentRow: 2, lastRow: 1 }
const ev = (f: string) => evaluate(parse(f), ctx)

describe('more Excel functions', () => {
  it('conditional and logical', () => {
    expect(ev('=IFS(1>2,"a",2>1,"b")')).toBe('b')
    expect(ev('=SWITCH(2,1,"one",2,"two","other")')).toBe('two')
    expect(ev('=SWITCH(9,1,"one","other")')).toBe('other')
    expect(ev('=IFNA(MATCH(5,1,0),"none")')).toBe('none')
    expect(ev('=ISNUMBER(4)')).toBe(true)
    expect(ev('=ISTEXT("x")')).toBe(true)
    expect(ev('=ISBLANK("")')).toBe(true)
    expect(ev('=ISERROR(1/0)')).toBe(true)
  })
  it('numbers', () => {
    expect(ev('=MEDIAN(3,1,2,10)')).toBe(2.5)
    expect(ev('=LARGE(4,1)')).toBe(4)
    expect(ev('=CEILING(23,5)')).toBe(25)
    expect(ev('=FLOOR(23,5)')).toBe(20)
    expect(ev('=VALUE("₹1,250.50")')).toBe(1250.5)
    expect(ev('=SUMPRODUCT(2,3)')).toBe(6)
  })
  it('text', () => {
    expect(ev('=SUBSTITUTE("a-b-c","-","/")')).toBe('a/b/c')
    expect(ev('=SUBSTITUTE("a-b-c","-","/",2)')).toBe('a-b/c')
    expect(ev('=FIND("b","abc")')).toBe(2)
    expect(ev('=SEARCH("B","abc")')).toBe(2)
    expect(ev('=REPT("*",3)')).toBe('***')
    expect(ev('=TEXT(1234.5,"#,##0.00")')).toBe('1,234.50')
    expect(ev('=TEXT(0.256,"0%")')).toBe('26%')
    expect(ev('=TEXT("2026-12-20","dd-mmm-yyyy")')).toBe('20-Dec-2026')
  })
  it('dates', () => {
    expect(ev('=DATE(2026,2,30)')).toBe('2026-03-02')
    expect(ev('=EDATE("2026-01-31",1)')).toBe('2026-02-28')
    expect(ev('=EOMONTH("2026-02-10",0)')).toBe('2026-02-28')
    expect(ev('=WEEKDAY("2026-12-20")')).toBe(1)
    expect(ev('=NETWORKDAYS("2026-12-14","2026-12-20")')).toBe(5)
    expect(ev('=DATEDIF("2020-05-10","2026-05-09","Y")')).toBe(5)
  })
  it('exports newer functions with the _xlfn prefix', () => {
    expect(toExcelFormula('=IFS(A1>1,"x",TRUE,"y")', [], 2)).toBe('_xlfn.IFS(A1>1,"x",TRUE,"y")')
  })
})

describe('Excel compatibility on import', () => {
  it('keeps drop-down lists, money columns, widths and frozen columns', async () => {
    const ExcelJS = (await import('exceljs')).default
    const book = new ExcelJS.Workbook()
    const ws = book.addWorksheet('Stock', { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] })
    ws.columns = [{ header: 'Item', key: 'a', width: 30 }, { header: 'Price', key: 'b', width: 12 }, { header: 'Status', key: 'c', width: 14 }]
    ws.addRow({ a: 'Rice', b: 480, c: 'Paid' }); ws.addRow({ a: 'Dal', b: 260, c: 'Due' })
    for (const r of [2, 3]) { ws.getCell(`B${r}`).numFmt = '"₹"#,##0.00'; ws.getCell(`C${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Paid,Due,Cancelled"'] } }
    const blob = new Blob([await book.xlsx.writeBuffer()])
    const { xlsxToSheets } = await import('@/engines/excel')
    const back = (await xlsxToSheets(blob)).sheets[0]
    expect(back.frozenColumns).toBe(1)
    expect(back.columns[0].width).toBe(210)
    expect(back.columns[1].type).toBe('currency')
    expect(back.columns[2]).toMatchObject({ type: 'select', options: ['Paid', 'Due', 'Cancelled'] })
  })
})
