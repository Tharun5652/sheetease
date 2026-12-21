// Browser tests for the Beta programme, Guardian and admin access. Needs `wrangler dev` (API + app).
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
let failed = 0
const problems = []
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]) }
}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
await ctx.addInitScript(() => {
  try { localStorage.length } catch { return }
  if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
  if (!localStorage.getItem('sheetease.telemetry')) localStorage.setItem('sheetease.telemetry', JSON.stringify({ consent: 'denied', installationId: crypto.randomUUID(), counts: {} }))
})
const p = await ctx.newPage()
p.setDefaultTimeout(10000)
p.on('pageerror', (e) => problems.push(e.message))
const sent = []
p.on('request', (r) => { if (r.url().includes('/api/feedback') && r.method() === 'POST') sent.push(JSON.parse(r.postData() ?? '{}')) })

await step('Beta page welcomes testers and shows the changelog', async () => {
  await p.goto(BASE + '/app/beta', { waitUntil: 'load' })
  await p.getByText('Welcome to the SheetEase beta').waitFor()
  await p.getByRole('radio', { name: 'Changelog' }).click()
  await p.getByText('202 Excel functions').waitFor()
  await p.getByRole('radio', { name: 'Known issues' }).click()
  await p.getByText('Charts travel to Excel as pictures').waitFor()
})
await step('bug report sends the structured fields, without device details unless ticked', async () => {
  await p.getByRole('radio', { name: 'Report a bug' }).click()
  const form = p.getByRole('form', { name: 'Bug report' })
  await form.getByLabel('Title').fill('Browser test bug')
  await form.getByLabel('What went wrong?').fill('The browser test found a problem')
  await form.getByLabel('Steps to reproduce').fill('1. Run the test')
  await form.getByLabel('What did you expect?').fill('Nothing wrong')
  await form.getByLabel('What happened instead?').fill('A test bug')
  await form.getByText('High — blocks a task').click()
  await form.getByRole('button', { name: 'Send bug report' }).click()
  await p.getByText('Bug reported').waitFor()
  const b = sent.at(-1)
  if (!b || b.title !== 'Browser test bug' || b.severity !== 'high' || b.steps !== '1. Run the test') throw new Error(JSON.stringify(b))
  if ('device' in b && b.device) throw new Error('device details sent without consent')
})
await step('device details are sent only after ticking the box', async () => {
  const form = p.getByRole('form', { name: 'Bug report' })
  await form.getByLabel('Title').fill('Second test bug')
  await form.getByLabel('What went wrong?').fill('Checking device consent')
  await form.getByLabel(/Include device details/).check()
  await form.getByRole('button', { name: 'Send bug report' }).click()
  await p.waitForTimeout(800)
  const b = sent.at(-1)
  if (!b?.device || !JSON.parse(b.device).viewport) throw new Error('no device details')
})
await step('rating is sent', async () => {
  await p.getByRole('radio', { name: 'Rate' }).click()
  await p.getByRole('radio', { name: '4 stars' }).click()
  await p.getByRole('button', { name: 'Send rating' }).click()
  await p.getByText('Thanks for rating SheetEase').waitFor()
  if (sent.at(-1)?.rating !== 4) throw new Error('rating not sent')
})
await step('Guardian shows ten live shields', async () => {
  await p.goto(BASE + '/app/guardian', { waitUntil: 'load' })
  await p.getByTestId('shields').waitFor({ timeout: 20000 })
  const n = await p.locator('[data-shield]').count()
  if (n !== 10) throw new Error(`${n} shields`)
  if ((await p.locator('[data-shield="connection"]').getAttribute('data-status')) !== 'ok') throw new Error('server not reachable from Guardian')
  if ((await p.locator('[data-shield="export"]').getAttribute('data-status')) !== 'ok') throw new Error('export shield failed')
})
await step('Lite mode removes heavy effects; Offline mode stops network use', async () => {
  await p.getByRole('radiogroup', { name: 'Performance mode' }).getByRole('radio', { name: 'Lite' }).click()
  if (!(await p.evaluate(() => document.documentElement.classList.contains('lightweight')))) throw new Error('lightweight class missing')
  await p.getByRole('radiogroup', { name: 'Performance mode' }).getByRole('radio', { name: 'Offline' }).click()
  await p.locator('[data-shield="connection"][data-status="off"]').waitFor()
  await p.getByRole('radiogroup', { name: 'Performance mode' }).getByRole('radio', { name: 'Automatic' }).click()
  await p.locator('[data-shield="connection"][data-status="ok"]').waitFor({ timeout: 15000 })
})
await step('guests see the Super Admin sign-in screen, not admin data', async () => {
  await p.goto(BASE + '/app/admin', { waitUntil: 'load' })
  await p.getByText('Sign in with your Super Admin account').waitFor({ timeout: 15000 })
  const r = await p.evaluate(async () => (await fetch('/api/admin/health')).status)
  if (r !== 401) throw new Error('admin API answered ' + r)
})
await step('no page errors', async () => { if (problems.length) throw new Error(problems.join(' | ')) })
await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
