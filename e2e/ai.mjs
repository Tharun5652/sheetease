// Browser test for "Ask SheetEase" (the Intelligence Engine): multilingual requests, preview
// before change, Apply, Undo, clarifying questions and the extra confirmation for deleting.
// Runs on desktop and phone sizes. BASE_URL defaults to http://127.0.0.1:8787.
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
let failed = 0
const problems = []
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]) }
}

for (const [label, viewport, mobile] of [['desktop', { width: 1366, height: 900 }, false], ['phone', { width: 360, height: 780 }, true]]) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile })
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
    if (!localStorage.getItem('sheetease.telemetry')) localStorage.setItem('sheetease.telemetry', JSON.stringify({ consent: 'denied', installationId: crypto.randomUUID(), counts: {} }))
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => problems.push(`${label}: ${e.message}`))
  const ask = async (text) => {
    await p.getByTestId('ai-command').fill(text)
    await p.getByTestId('ai-command').press('Enter')
    return p.getByTestId('ai-turn').first()
  }
  const headers = () => p.evaluate(async () => {
    const req = indexedDB.open('sheetease')
    const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error) })
    const all = await new Promise((res) => { const r = db.transaction('workbooks').objectStore('workbooks').getAll(); r.onsuccess = () => res(r.result) })
    db.close()
    const wb = all.filter((w) => !w.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    return wb ? wb.sheets[0].columns.map((c) => c.name) : []
  })

  await p.goto(BASE + '/app/assistant', { waitUntil: 'load' })

  await step(`${label}: Hinglish request creates a monthly sales report after Apply`, async () => {
    const t = await ask('Mujhe monthly sales report chahiye')
    await t.getByText('Hinglish').waitFor()
    await t.getByText(/Create “.*sales/i).waitFor()
    await t.getByTestId('ai-apply').click()
    await p.waitForURL(/\/app\/w\//)
  })

  await p.goto(BASE + '/app/assistant', { waitUntil: 'load' })
  await p.locator('[data-testid=ai-command]:not([data-workbook=""])').waitFor()

  await step(`${label}: GST is not added twice to a sheet that already calculates it`, async () => {
    const t = await ask('Yella products ge GST haki')
    await t.getByTestId('ai-question').getByText(/already calculates GST/).waitFor()
  })

  await step(`${label}: Kannada (English letters) creates an orders sheet`, async () => {
    const t = await ask('Nange ondh orders sheet beku')
    await t.getByTestId('ai-apply').click()
    await p.waitForURL(/\/app\/w\//)
    await p.goto(BASE + '/app/assistant', { waitUntil: 'load' })
    await p.locator('[data-testid=ai-command]:not([data-workbook=""])').waitFor()
  })

  await step(`${label}: Kannada (English letters) GST request shows a preview and changes nothing yet`, async () => {
    const before = await headers()
    const t = await ask('Yella products ge GST haki')
    await t.getByText('Kannada (English letters)').waitFor()
    await t.getByText(/Add 18% GST on “Amount”/).waitFor()
    if ((await headers()).join() !== before.join()) throw new Error('changed before Apply')
    await t.getByTestId('ai-apply').click()
    await t.getByTestId('ai-answer').waitFor()
    const after = await headers()
    if (!after.includes('GST 18%') || !after.includes('Total with GST')) throw new Error(`columns: ${after.join(', ')}`)
  })

  await step(`${label}: Undo restores the previous version`, async () => {
    const t = await ask('undo')
    await t.getByText(/Undo: Add 18% GST/).waitFor()
    await t.getByTestId('ai-apply').click()
    await t.getByTestId('ai-answer').waitFor()
    const cols = await headers()
    if (cols.includes('GST 18%')) throw new Error('GST column still there')
  })

  await step(`${label}: Kannada script total uses the formula engine`, async () => {
    const t = await ask('ಒಟ್ಟು ಲೆಕ್ಕ ಮಾಡು')
    await t.getByText('Kannada', { exact: true }).waitFor()
    await t.getByText(/Total:/).waitFor()
    await t.getByRole('button', { name: /Cancel|ರದ್ದು/ }).click()
    await t.getByText('Cancelled. Nothing changed.').waitFor()
  })

  await step(`${label}: an unclear request gets a question, not a guess`, async () => {
    const t = await ask('Ee column delete madu')
    await t.getByTestId('ai-question').getByText(/Which column/).waitFor()
    if (await t.getByTestId('ai-apply').count()) throw new Error('offered to apply without a column')
  })

  await step(`${label}: deleting asks for a second confirmation`, async () => {
    const t = await ask('delete the phone column')
    await t.getByText(/Deletes “Phone”/).waitFor()
    await t.getByTestId('ai-apply').click()
    await p.getByRole('alertdialog').waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('alertdialog').waitFor({ state: 'detached' })
    if (!(await headers()).includes('Phone')) throw new Error('deleted without confirmation')
  })

  await step(`${label}: help answers in place (formula error, function help)`, async () => {
    let t = await ask('#N/A error kyu aa raha hai')
    await t.getByTestId('ai-answer').getByText(/#N\/A/).waitFor()
    t = await ask('what is vlookup')
    await t.getByTestId('ai-answer').getByText(/VLOOKUP\(/).waitFor()
  })

  await step(`${label}: Ask in the editor runs several steps as one preview, one Apply and one Undo`, async () => {
    const id = await p.evaluate(async () => {
      const req = indexedDB.open('sheetease')
      const db = await new Promise((res) => { req.onsuccess = () => res(req.result) })
      const all = await new Promise((res) => { const r = db.transaction('workbooks').objectStore('workbooks').getAll(); r.onsuccess = () => res(r.result) })
      db.close()
      return all.filter((w) => !w.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0].id
    })
    await p.goto(`${BASE}/app/w/${id}`, { waitUntil: 'load' })
    await p.getByTestId('editor-ask').click()
    const panel = p.getByTestId('editor-assistant')
    await panel.getByTestId('ai-command').fill('Yella products ge GST haki, then sort by amount, largest first')
    await panel.getByTestId('ai-command').press('Enter')
    const t = panel.getByTestId('ai-turn').first()
    await t.getByText('2 steps').first().waitFor()
    await t.getByText(/^1\. Add 18% GST/).waitFor()
    await t.getByText(/^2\. Sort/).waitFor()
    if ((await headers()).includes('GST 18%')) throw new Error('changed before Apply')
    await t.getByTestId('ai-apply').click()
    await t.getByTestId('ai-answer').waitFor()
    if (!(await headers()).includes('GST 18%')) throw new Error('GST not added')
    await panel.getByTestId('ai-command').fill('undo')
    await panel.getByTestId('ai-command').press('Enter')
    const u = panel.getByTestId('ai-turn').first()
    await u.getByTestId('ai-apply').click()
    await u.getByTestId('ai-answer').waitFor()
    if ((await headers()).includes('GST 18%')) throw new Error('undo did not restore')
    await p.keyboard.press('Escape')
    await p.goto(BASE + '/app/assistant', { waitUntil: 'load' })
  })

  await step(`${label}: memory stays on the device and can be cleared`, async () => {
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('sheetease.ai.memory') ?? '{}').turns?.length ?? 0)
    if (!stored) throw new Error('nothing remembered')
    await p.getByTestId('ai-memory').getByRole('button', { name: 'Clear' }).click()
    const after = await p.evaluate(() => JSON.parse(localStorage.getItem('sheetease.ai.memory') ?? '{}').turns?.length ?? 0)
    if (after) throw new Error('not cleared')
  })

  if (mobile) await step('phone: no sideways scrolling on the assistant', async () => {
    const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (o > 1) throw new Error(`page is ${o}px too wide`)
  })
  await ctx.close()
}

await step('no uncaught page errors', async () => { if (problems.length) throw new Error(problems.slice(0, 3).join(' | ')) })
await browser.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASSED')
process.exit(failed ? 1 : 0)
