// Browser tests for the Excel-style editor: ribbon formatting, range selection, undo, formula
// autocomplete, find, insert rows, page setup + PDF preview, XLSX export of formats and page
// setup, and sheet duplication. Works against `npm run preview` (BASE_URL, default :4173).
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import ExcelJS from 'exceljs'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
let failed = 0
const problems = []
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]) }
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await ctx.addInitScript(() => {
  try { localStorage.length } catch { return } // the PDF viewer frame has no storage
  if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
  if (!localStorage.getItem('sheetease.telemetry')) localStorage.setItem('sheetease.telemetry', JSON.stringify({ consent: 'denied', installationId: crypto.randomUUID(), counts: {} }))
})
const p = await ctx.newPage()
p.setDefaultTimeout(process.env.CI ? 20000 : 8000)
p.on('pageerror', (e) => { problems.push(e.message); if (process.env.DEBUG) console.log(e.stack) })
const cell = (a) => p.locator(`[data-cell="${a}"]`)
const heavy = (a) => cell(a).evaluate((el) => [el, ...el.querySelectorAll('*')].some((n) => Number(getComputedStyle(n).fontWeight) >= 700))
const bg = (a) => cell(a).evaluate((el) => getComputedStyle(el).backgroundColor)
const tab = (t) => p.getByTestId('ribbon').getByRole('radiogroup', { name: 'Ribbon' }).getByRole('radio', { name: t, exact: true })
const rowsShown = () => p.locator('[data-cell^="A"]').count()

await p.goto(BASE + '/app/templates', { waitUntil: 'networkidle' })
await p.getByRole('button', { name: 'Use template' }).first().click()
await p.waitForURL(/\/app\/w\//, { timeout: 45000 })
await p.goto(p.url().replace('/form', ''), { waitUntil: 'load' })
// Add three records in plain words so the grid has cells to work on.
for (const t of ['Pens 10', 'Books 4', 'Bags 2']) {
  await p.getByLabel('Add a record in plain words').fill(t)
  await p.getByLabel('Add a record in plain words').press('Enter')
}
await cell('A4').waitFor({ timeout: 30000 })

await step('ribbon shows all eight tabs', async () => {
  await p.getByTestId('ribbon').waitFor({ timeout: 30000 })
  for (const t of ['File', 'Home', 'Insert', 'Page Layout', 'Formulas', 'Data', 'Review', 'View']) await tab(t).waitFor()
})
await step('Bold from the ribbon formats the selected cell', async () => {
  await tab('Home').click()
  await cell('A2').click()
  const before = await heavy('A2')
  await p.getByTestId('rb-bold').click()
  if ((await heavy('A2')) === before) throw new Error('weight did not change')
  if (before) await p.getByTestId('rb-bold').click()
})
await step('Shift+click selects a range; the name box shows the active cell (as in Excel)', async () => {
  await cell('A2').click()
  await cell('B3').click({ modifiers: ['Shift'] })
  const box = await p.getByLabel('Name box: cell address or range name').inputValue()
  if (box !== 'A2') throw new Error('name box says ' + box)
})
await step('Fill colour applies to the whole range, and Undo removes it', async () => {
  const before = await bg('B3')
  await p.getByTestId('rb-fill').click()
  await p.getByRole('dialog', { name: 'Fill colour' }).locator('button').first().click()
  const a = await bg('A2'), b = await bg('B3')
  if (a === before || b === before) throw new Error(`fill not applied (${a}, ${b})`)
  await p.keyboard.press('Control+z')
  await p.waitForTimeout(200)
  if ((await bg('B3')) !== before) throw new Error('undo did not remove the fill')
})
await step('formula bar suggests functions while typing', async () => {
  await cell('A2').click()
  const bar = p.getByLabel('Cell value or formula')
  await bar.click()
  await bar.fill('=SU')
  await p.getByText('SUMIFS', { exact: false }).first().waitFor()
  await bar.press('Escape')
})
await step('Ctrl+F opens Find and Replace', async () => {
  await cell('A2').click()
  await p.keyboard.press('Control+f')
  await p.getByRole('dialog').getByText(/Find/).first().waitFor()
  await p.keyboard.press('Escape')
})
await step('Insert rows below adds a row; Undo takes it away', async () => {
  await cell('A2').click()
  const n = await rowsShown()
  await p.getByTestId('rb-insert').click()
  await p.getByRole('menuitem', { name: 'Insert rows below' }).click()
  await p.waitForTimeout(200)
  if ((await rowsShown()) !== n + 1) throw new Error(`rows ${n} → ${await rowsShown()}`)
  await p.keyboard.press('Control+z')
  await p.waitForTimeout(200)
  if ((await rowsShown()) !== n) throw new Error('undo did not remove the row')
})
await step('Page setup (A3 landscape) shows a real PDF preview', async () => {
  await tab('Home').click()
  await cell('A2').click()
  if (!(await heavy('A2'))) await p.getByTestId('rb-bold').click() // A2 bold for the export check
  await tab('Page Layout').click()
  await p.getByTestId('rb-size').click()
  await p.getByRole('menuitem', { name: 'A3' }).click()
  await p.getByTestId('rb-orientation').click()
  await p.getByRole('menuitem', { name: /Landscape/ }).click()
  await p.getByTestId('ribbon').getByRole('button', { name: 'Print preview' }).click()
  const frame = p.getByTestId('print-preview')
  await frame.waitFor({ timeout: 30000 })
  const src = await frame.getAttribute('src')
  if (!src?.startsWith('blob:')) throw new Error('no PDF in preview')
  const size = await p.evaluate(async (u) => { const b = await (await fetch(u)).blob(); const t = new TextDecoder().decode(await b.slice(0, 2000).arrayBuffer()); return { n: b.size, head: t.slice(0, 5), box: /MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(new TextDecoder().decode(await b.arrayBuffer()))?.slice(1) } }, src)
  if (size.head !== '%PDF-') throw new Error('not a PDF')
  if (!size.box || Number(size.box[0]) < 1150 || Number(size.box[1]) > 850) throw new Error('page is not A3 landscape: ' + size.box)
  await p.keyboard.press('Escape')
})
await step('Excel export keeps bold and A3 landscape', async () => {
  await tab('File').click()
  const dl = p.waitForEvent('download', { timeout: 30000 })
  await p.getByTestId('ribbon').getByRole('button', { name: 'Excel (.xlsx)' }).click()
  const file = await (await dl).path()
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(readFileSync(file))
  const ws = book.worksheets[0]
  if (!ws.getCell('A2').font?.bold) throw new Error('A2 not bold in file')
  if (ws.pageSetup.paperSize !== 8 || ws.pageSetup.orientation !== 'landscape') throw new Error(`page setup ${ws.pageSetup.paperSize} ${ws.pageSetup.orientation}`)
})
await step('Duplicate sheet adds a full copy', async () => {
  const n = await p.getByTestId('sheet-tab').count()
  await p.getByRole('button', { name: 'Sheet actions' }).click()
  await p.getByRole('menuitem', { name: 'Duplicate sheet' }).click()
  await p.waitForTimeout(200)
  if ((await p.getByTestId('sheet-tab').count()) !== n + 1) throw new Error('no new tab')
  if (!(await p.getByTestId('sheet-tab').nth(1).innerText()).includes('(copy)')) throw new Error('copy not next to original')
})
await step('no page errors', async () => { if (problems.length) throw new Error(problems.join(' | ')) })

await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
