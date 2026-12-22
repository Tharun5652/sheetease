// Data safety across tabs: a workbook open in one tab picks up a change saved in another tab
// (here by Ask SheetEase), instead of saving its stale copy over it later.
import { chromium } from 'playwright'
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } })
await ctx.addInitScript(() => localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 })))
let failed = 0
const errors = []
const step = async (name, fn) => { try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]) } }
const a = await ctx.newPage(), b = await ctx.newPage()
for (const p of [a, b]) { p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.message)) }
await a.goto(BASE + '/app/templates', { waitUntil: 'networkidle' })
await a.getByRole('button', { name: 'Use template' }).first().click()
await a.waitForURL(/\/app\/w\//)
const wb = a.url().match(/\/w\/([^/?]+)/)[1]
await b.goto(BASE + `/app/w/${wb}`, { waitUntil: 'networkidle' })
await b.getByRole('radio', { name: 'Grid' }).click().catch(() => {})
await step('a change saved in another tab appears in the open workbook', async () => {
  await a.goto(BASE + '/app/assistant', { waitUntil: 'networkidle' })
  await a.locator(`[data-testid=ai-command][data-workbook="${wb}"]`).waitFor()
  await a.getByTestId('ai-command').fill('add a column called Tabcheck')
  await a.getByTestId('ai-command').press('Enter')
  await a.getByTestId('ai-apply').click()
  await a.getByTestId('ai-turn').last().filter({ hasText: /Done|Applied|added/i }).waitFor().catch(() => {})
  await b.getByText('Tabcheck').first().waitFor({ timeout: 10000 })
})
await step('no page errors', async () => { if (errors.length) throw new Error(errors.join(' | ')) })
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
