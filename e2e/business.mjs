// The features for running a small business, on a phone and on a desktop: bills with GST and a UPI
// QR, spreadsheet tools on a phone, adding records from a file, alerts on Home, Analytics by period.
import { chromium } from 'playwright'
import { readFileSync, mkdirSync } from 'node:fs'
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
let failed = 0
for (const [device, viewport] of [['phone', { width: Number(process.env.PHONE_WIDTH ?? 390), height: 800 }], ['desktop', { width: 1366, height: 860 }]]) {
  if (process.env.DEVICE && process.env.DEVICE !== device) continue
  const phone = device === 'phone'
  const ctx = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true })
  await ctx.addInitScript(() => localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 })))
  const p = await ctx.newPage()
  p.setDefaultTimeout(8000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const step = async (name, fn) => { try { await fn(); console.log('PASS', device, name) } catch (e) { failed++; console.log('FAIL', device, name, '-', String(e.message).split('\n').slice(0, 3).join(' ')); await p.screenshot({ path: `/tmp/business-${device}-${failed}.png` }).catch(() => {}) } }
  const shot = async (name) => { if (SHOTS) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/${device}-${name}.png` }) } }
  const must = (ok, msg) => { if (!ok) throw new Error(msg) }
  const fits = async () => { const over = await p.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('main button, main input, main select, main textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 1 && !e.closest('[role=grid], [data-hscroll]') }).map((e) => e.getAttribute('aria-label') || e.textContent || e.tagName) }); must(!over.length, 'past the screen edge: ' + over.join(', ')) }
  const add = async (text) => { await p.getByLabel('Add a record in plain words').fill(text); await p.getByLabel('Add a record in plain words').press('Enter') }
  const use = async (id) => { await p.goto(`${BASE}/app/templates?use=${id}`, { waitUntil: 'networkidle' }); await p.waitForURL(/\/app\/w\//); await p.goto(p.url().replace(/\/form.*$/, ''), { waitUntil: 'networkidle' }) }

  await p.goto(BASE + '/app', { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'No thanks' }).click().catch(() => {})
  await step('a typed sentence keeps its whole price', async () => {
    await use('sales')
    await add('2 shirts at 1,250 gst 5% for Ravi')
    await add('3 pens at 10')
    await p.getByRole('radio', { name: 'Cards' }).click().catch(() => {})
    await p.getByText('Shirts').first().waitFor()
    must(await p.getByText('₹1,250.00').first().isVisible(), 'price not shown')
  })
  await step('make a GST bill with a UPI QR from two records', async () => {
    for (const box of await p.getByLabel('Select record').all()) await box.check()
    await shot('records')
    await p.getByRole('button', { name: 'Make a bill' }).first().click()
    await p.waitForURL(/\/bill/)
    await p.getByLabel('Business name').fill('Asha Stores')
    await p.getByLabel(/^GSTIN/).fill('27AAPFU0939F1ZV')
    await p.getByLabel(/^UPI ID/).fill('asha@okbank')
    await p.getByLabel('Address', { exact: true }).fill('12 Market Road\nPune 411001')
    const total = p.getByTestId('bill-total')
    // 2 × 1,250 + 5% = 2,625 and 3 × 10 + 18% = 35.40
    await total.getByText('₹2,660.40').waitFor()
    must(await total.getByText('CGST 2.5%').isVisible(), 'no CGST line')
    await p.getByAltText(/UPI QR code/).waitFor()
    await fits()
    await shot('bill-top')
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download PDF' }).click()])
    const path = SHOTS ? `${SHOTS}/${device}-bill.pdf` : await dl.path()
    if (SHOTS) await dl.saveAs(path)
    const pdf = readFileSync(path)
    must(pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 5000, 'not a PDF')
    must(/^Bill INV-1/.test(dl.suggestedFilename()), dl.suggestedFilename())
    await p.getByText('Bill INV-1 is ready').first().waitFor()
    await p.getByAltText(/UPI QR code/).scrollIntoViewIfNeeded()
    await shot('bill-total')
  })
  await step('the business details are remembered', async () => {
    await p.waitForTimeout(600)
    await p.getByRole('button', { name: 'Back' }).first().click()
    await p.getByText('Shirts').first().click()
    // On a phone the record opens with its own button; in the grid the command is in the menu.
    if (phone) await p.getByRole('button', { name: 'Make a bill' }).last().click()
    else { await p.getByRole('button', { name: 'More actions' }).click(); await p.getByRole('menuitem', { name: /Make a bill/ }).click() }
    await p.getByText('Asha Stores').first().waitFor()
    must(await p.getByLabel('Bill number').inputValue() === 'INV-2', 'number did not count on')
  })
  await step('add records from a CSV file, without the ones already there', async () => {
    await use('khata')
    await add('Ravi credit given: 500')
    await p.getByRole('button', { name: 'More actions' }).click()
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('menuitem', { name: 'Add records from a file' }).click()])
    const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}` }
    await chooser.setFiles({ name: 'dues.csv', mimeType: 'text/csv', buffer: Buffer.from(`Party name,Mobile,Credit given,Due date\nMeena,9000000001,"1,200",${day(-4)}\nAsha,9000000002,300,${day(2)}\n`) })
    await p.getByText('will be added').waitFor()
    await shot('import')
    must(await p.getByLabel('Where “Party name” goes').evaluate((s) => s.selectedOptions[0].text) === 'Customer', 'column not matched')
    await p.getByRole('button', { name: 'Add 2 records' }).click()
    await p.getByText('Added 2 records').first().waitFor()
    await p.getByText('Meena').first().waitFor()
  })
  await step(phone ? 'edit cells with the phone tools' : 'the full ribbon stays on a desktop', async () => {
    await p.getByRole('radio', { name: 'Grid' }).click()
    if (!phone) { await p.getByTestId('ribbon').waitFor(); must(!(await p.getByRole('toolbar', { name: 'Cell tools' }).count()), 'phone tools shown'); return }
    const cell = p.locator('[role=gridcell]').filter({ hasText: 'Meena' }).first()
    await cell.tap()
    const tools = p.getByRole('toolbar', { name: 'Cell tools' })
    await tools.getByRole('button', { name: 'Bold' }).tap()
    must(Number(await cell.evaluate((e) => getComputedStyle(e).fontWeight)) >= 600, 'not bold')
    await tools.getByRole('button', { name: 'Undo' }).tap()
    must(Number(await cell.evaluate((e) => getComputedStyle(e).fontWeight)) < 600, 'not undone')
    const bar = p.getByLabel('Cell value or formula')
    await bar.fill('Meena R'); await bar.press('Enter')
    await p.locator('[role=gridcell]').filter({ hasText: 'Meena R' }).waitFor()
    await fits()
    await shot('grid')
    await p.getByRole('button', { name: 'All tools' }).tap()
    await p.getByTestId('ribbon').waitFor()
    await shot('grid-all-tools')
    await p.getByRole('button', { name: 'Less' }).tap()
  })
  await step('Home shows what is overdue and what is due soon', async () => {
    await p.waitForTimeout(700)
    await p.goto(BASE + '/app/', { waitUntil: 'networkidle' })
    const item = p.getByRole('link', { name: /past the due date/ })
    await item.scrollIntoViewIfNeeded()
    must((await item.textContent()).includes('Meena'), 'name missing')
    await p.getByRole('link', { name: /due date is close/ }).waitFor()
    await shot('home')
    await item.click()
    await p.waitForURL(/\/app\/w\//)
    await p.getByText('Record', { exact: true }).first().waitFor()
  })
  await step('Analytics follows the period and counts records', async () => {
    const id = p.url().match(/\/w\/([^/?]+)/)[1]
    await p.goto(`${BASE}/app/analytics?w=${id}`, { waitUntil: 'networkidle' })
    const pick = async (label, option) => { await p.getByRole('combobox', { name: label }).or(p.getByLabel(label, { exact: true })).first().click(); await p.getByRole('option', { name: option }).click() }
    await pick('Measure', 'Number of records')
    await p.getByText('Records counted').waitFor()
    await pick('Period', 'Last month')
    await p.getByText('No records in this period.').waitFor()
    await pick('Period', 'All time')
    await fits()
    await shot('analytics')
  })
  await step('no page errors, nothing wider than the screen', async () => {
    must(!errors.length, errors.join(' | '))
    const over = await p.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth)
    must(over <= 0, `page is ${over}px too wide`)
  })
  await ctx.close()
}
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
