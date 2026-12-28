// End-to-end smoke test. Start the app first (`npm run build && npm run preview`), then `npm run test:e2e`.
// BASE_URL defaults to http://localhost:4173. Set CHROME_PATH to use an installed Chrome instead of
// Playwright's bundled browser (`npx playwright install chromium`).
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const problems = []
let failed = 0
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]) }
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await ctx.addInitScript(() => { if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 })) })
const p = await ctx.newPage()
p.on('pageerror', (e) => problems.push(e.message))
p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })

await step('landing page renders', async () => { await p.goto(BASE + '/', { waitUntil: 'networkidle' }); await p.getByText('Without the Excel work.').first().waitFor() })
let wb = ''
await step('create workbook from template', async () => {
  await p.goto(BASE + '/app/templates', { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'Use template' }).first().click()
  await p.waitForURL(/\/app\/w\//)
  wb = p.url().match(/\/w\/([^/?]+)/)[1]
})
await step('save a record through the form', async () => {
  await p.goto(`${BASE}/app/w/${wb}/form`, { waitUntil: 'networkidle' })
  await p.getByLabel(/^Product/).fill('Teddy bear')
  await p.getByLabel(/^Quantity/).fill('5')
  await p.getByLabel(/^Unit price/).fill('499')
  await p.getByRole('radio', { name: 'Broken' }).click()
  await p.getByRole('button', { name: /Save record/ }).click()
  // "Record saved" is a promise: the next step leaves the page at once and must still find the record.
  await p.getByText('Record saved', { exact: true }).first().waitFor({ timeout: process.env.CI ? 15000 : 5000 })
})
await step('record and formula appear in the sheet', async () => {
  await p.goto(`${BASE}/app/w/${wb}`, { waitUntil: 'networkidle' })
  await p.getByText('Teddy bear').first().waitFor({ timeout: process.env.CI ? 15000 : 5000 })
  await p.getByText('₹2,495.00').first().waitFor({ timeout: process.env.CI ? 15000 : 5000 })
})
await step('export a real .xlsx', async () => {
  await p.getByRole('button', { name: /Export/ }).first().click()
  const dl = p.waitForEvent('download', { timeout: 20000 })
  await p.getByText('Excel workbook (.xlsx)').click()
  const d = await dl
  if (!d.suggestedFilename().endsWith('.xlsx')) throw new Error('unexpected file ' + d.suggestedFilename())
})
for (const r of ['files', 'forms', 'inbox', 'assistant', 'capture', 'automations', 'doctor', 'analytics', 'devices', 'history', 'backups', 'settings', 'help']) {
  await step(`screen /app/${r} loads`, async () => { await p.goto(`${BASE}/app/${r}`, { waitUntil: 'networkidle' }); await p.locator('h1').first().waitFor({ timeout: process.env.CI ? 15000 : 5000 }) })
}
await step('download a backup', async () => {
  await p.goto(BASE + '/app/backups', { waitUntil: 'networkidle' })
  const dl = p.waitForEvent('download', { timeout: 20000 })
  await p.getByRole('button', { name: /Back up now/i }).first().click()
  const d = await dl
  if (!d.suggestedFilename().endsWith('.sheetease')) throw new Error('unexpected file ' + d.suggestedFilename())
})
await step('sidebar groups fold, keep the current page and are remembered', async () => {
  const side = p.locator('aside nav[aria-label=Main]')
  const safety = side.getByRole('button', { name: 'Safety' })
  await p.goto(BASE + '/app/backups', { waitUntil: 'networkidle' })
  if (await safety.getAttribute('aria-expanded') !== 'false') throw new Error('Safety should start folded')
  await side.getByRole('link', { name: 'Backups' }).waitFor()
  if (await side.getByRole('link', { name: 'Version History' }).count()) throw new Error('a folded group shows other links')
  await safety.press('Enter')
  await side.getByRole('link', { name: 'Version History' }).waitFor()
  await p.reload({ waitUntil: 'networkidle' })
  if (await safety.getAttribute('aria-expanded') !== 'true') throw new Error('the open group was not remembered')
})
await step('search names its layers as text chips', async () => {
  const box = p.getByRole('combobox', { name: 'Search SheetEase' })
  if (await p.locator('header [data-glass-drop]').count()) throw new Error('icon-only layer buttons are back')
  await box.fill('report')
  await p.locator('header button', { hasText: 'Actions' }).waitFor()
  await p.locator('header button', { hasText: 'Files' }).click()
  await p.getByRole('button', { name: 'Files', pressed: true }).waitFor()
})
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
await m.addInitScript(() => localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 })))
const mp = await m.newPage()
mp.on('pageerror', (e) => problems.push('mobile: ' + e.message))
await step('mobile bottom navigation', async () => { await mp.goto(BASE + '/app', { waitUntil: 'networkidle' }); await mp.getByRole('navigation', { name: 'Main' }).waitFor() })

await browser.close()
// NO_API=1: the app is served without its online service (static preview), so failed /api calls are expected.
const real = problems.filter((t) => !/GL Driver|GPU stall/.test(t) && !(process.env.NO_API && /Failed to load resource/.test(t)))
if (real.length) { console.log('\nPage errors:\n' + real.join('\n')); failed++ }
console.log(failed ? `\n${failed} problem(s)` : '\nAll smoke checks passed')
process.exit(failed ? 1 : 0)
