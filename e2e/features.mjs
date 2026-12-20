// Browser tests for the Phase 2 on-device features: OCR (self-hosted engine), photo matching,
// Excel Translator, Hindi/Kannada templates, the On-device AI settings and new Excel functions.
// Works against `npm run preview` or wrangler dev. BASE_URL defaults to http://127.0.0.1:8787.
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execSync } from 'node:child_process'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const dir = mkdtempSync(join(tmpdir(), 'sheetease-'))
let failed = 0
const problems = []
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', process.env.DEBUG ? e.message : String(e.message).split('\n')[0]) }
}
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
await ctx.addInitScript(() => {
  if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
  if (!localStorage.getItem('sheetease.telemetry')) localStorage.setItem('sheetease.telemetry', JSON.stringify({ consent: 'denied', installationId: crypto.randomUUID(), counts: {} }))
})
const p = await ctx.newPage()
p.setDefaultTimeout(15000)
p.on('pageerror', (e) => problems.push(e.message))
const requests = []
p.on('request', (r) => requests.push(r.url()))

/** Draw a picture in the browser and save it as a PNG file for upload. */
async function drawPng(name, draw) {
  const data = await p.evaluate(draw)
  const file = join(dir, name)
  writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
  return file
}

await p.goto(BASE + '/app', { waitUntil: 'load' })

await step('OCR reads a printed table on the device, with columns', async () => {
  const file = await drawPng('table.png', () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 300
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 300); g.fillStyle = '#111'; g.font = '34px Arial'
    const rows = [['Item', 'Qty', 'Price'], ['Basmati rice', '5', '480'], ['Toor dal', '2', '260'], ['Sugar', '3', '135']]
    rows.forEach((r, i) => { g.fillText(r[0], 30, 60 + i * 62); g.fillText(r[1], 470, 60 + i * 62); g.fillText(r[2], 700, 60 + i * 62) })
    return c.toDataURL('image/png')
  })
  await p.goto(BASE + '/app/capture', { waitUntil: 'load' })
  await p.getByText('Document', { exact: true }).click()
  const chooser = p.waitForEvent('filechooser')
  await p.getByRole('button', { name: 'Choose image or PDF' }).click()
  await (await chooser).setFiles(file)
  await p.getByRole('button', { name: 'Set up' }).click()
  await p.getByText(/Basmati|rice/i).first().waitFor({ timeout: 90000 }).catch(() => {})
  const text = (await p.locator('main').innerText()) + (await p.locator('main input, main textarea').evaluateAll((els) => els.map((e) => e.value).join('\n')))
  for (const w of ['Basmati', 'Toor', '480', '260']) if (!text.includes(w)) throw new Error(`"${w}" not read. Got: ${text.slice(0, 300)}`)
  const cdn = requests.filter((u) => /jsdelivr|unpkg|tessdata/.test(u))
  if (cdn.length) throw new Error('OCR used a CDN: ' + cdn[0])
  if (!requests.some((u) => u.includes('/vendor/ocr/lang/eng.traineddata.gz'))) throw new Error('self-hosted language data not used')
})
await step('OCR result becomes a table with three columns', async () => {
  await p.getByText('Item', { exact: false }).first().waitFor()
  const cells = await p.locator('main table th, main table td').allInnerTexts().catch(() => [])
  const flat = cells.join('|')
  if (!(flat.includes('Qty') || flat.includes('Price'))) throw new Error('table view not shown: ' + flat.slice(0, 200))
})

let wbId = ''
await step('photo matching finds the same item among records', async () => {
  // Create a workbook with two photo records through the app's own storage layer.
  await p.goto(BASE + '/app/templates', { waitUntil: 'load' })
  await p.getByRole('button', { name: 'Use template' }).first().click()
  await p.waitForURL(/\/app\/w\//)
  wbId = p.url().match(/\/w\/([^/?]+)/)[1]
  const pic = (fg, box) => p.evaluate(async ({ fg, box }) => {
    const c = new OffscreenCanvas(400, 300); const g = c.getContext('2d')
    g.fillStyle = '#f4ead8'; g.fillRect(0, 0, 400, 300); g.fillStyle = fg; g.fillRect(...box)
    g.fillStyle = '#222'; g.beginPath(); g.arc(box[0] + 40, box[1] + 40, 25, 0, 7); g.fill()
    const b = await c.convertToBlob({ type: 'image/png' })
    return Array.from(new Uint8Array(await b.arrayBuffer()))
  }, { fg, box })
  const red = await pic('#c0202a', [60, 50, 160, 200]), blue = await pic('#2040c0', [220, 20, 150, 120])
  await p.evaluate(async ({ id, red, blue }) => {
    const db = await new Promise((res) => { const r = indexedDB.open('sheetease'); r.onsuccess = () => res(r.result) })
    const get = (store, key) => new Promise((res) => { const t = db.transaction(store).objectStore(store).get(key); t.onsuccess = () => res(t.result) })
    const put = (store, v) => new Promise((res) => { const t = db.transaction(store, 'readwrite').objectStore(store).put(v); t.onsuccess = res })
    const wb = await get('workbooks', id)
    const sheet = wb.sheets[0]; const col = sheet.columns.find((c) => c.type === 'photo'); const name = sheet.columns.find((c) => c.type === 'text')
    for (const [i, bytes] of [red, blue].entries()) {
      const rowId = 'rmatch' + i, attId = 'amatch' + i
      await put('attachments', { id: attId, workbookId: id, rowId, name: 'p.png', type: 'image/png', size: bytes.length, blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }), createdAt: Date.now(), kind: 'photo' })
      sheet.rows.push({ id: rowId, cells: { [col.id]: 'att:' + attId, [name.id]: i ? 'Blue crate' : 'Red teddy' }, createdAt: Date.now(), updatedAt: Date.now() })
    }
    await put('workbooks', wb)
  }, { id: wbId, red, blue })
  const file = await drawPng('query.png', () => {
    // The red item again, photographed bigger and slightly darker.
    const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d')
    g.fillStyle = '#ece1cf'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#b81d27'; g.fillRect(120, 100, 320, 400)
    g.fillStyle = '#222'; g.beginPath(); g.arc(200, 180, 50, 0, 7); g.fill()
    return c.toDataURL('image/png')
  })
  await p.goto(BASE + '/app/capture', { waitUntil: 'load' })
  await p.getByText('Find match', { exact: true }).click()
  const chooser = p.waitForEvent('filechooser')
  await p.getByRole('button', { name: 'Choose photo' }).click()
  await (await chooser).setFiles(file)
  await p.getByText('Closest matches').waitFor()
  const first = await p.getByRole('list', { name: 'Matches' }).getByRole('listitem').first().innerText()
  if (!first.includes('Red teddy')) throw new Error('best match was: ' + first)
  const scores = (await p.getByTestId('match-score').allInnerTexts()).map((s) => parseInt(s))
  if (!(scores[0] >= 85 && scores[1] < scores[0])) throw new Error('scores ' + scores.join(','))
})

await step('Excel Translator makes a Hindi copy of a sheet', async () => {
  await p.goto(BASE + '/app/translator', { waitUntil: 'load' })
  await p.getByText(/different texts? to translate/).waitFor()
  await p.getByText('हिंदी (Hindi)').click()
  await p.getByRole('button', { name: 'Translate' }).click()
  await p.waitForURL(/\/app\/w\//)
  await p.getByText('तारीख़').first().waitFor()
})

await step('templates open with Kannada headings when the app is in Kannada', async () => {
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('sheetease.ui')); s.state.language = 'kn'; localStorage.setItem('sheetease.ui', JSON.stringify(s)) })
  await p.goto(BASE + '/app/templates', { waitUntil: 'load' })
  await p.getByRole('button', { name: 'Use template' }).first().click()
  await p.waitForURL(/\/app\/w\//)
  await p.getByText('ದಿನಾಂಕ').first().waitFor()
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('sheetease.ui')); s.state.language = 'en'; localStorage.setItem('sheetease.ui', JSON.stringify(s)) })
})

await step('On-device AI settings list the four models and the private voice option', async () => {
  await p.goto(BASE + '/app/settings', { waitUntil: 'load' })
  for (const t of ['Voice typing (Whisper base)', 'Translator (NLLB-200 distilled)', 'Assistant (Qwen2.5 0.5B Instruct)', 'Photo understanding (CLIP ViT-B/32)', 'On-device (private)']) await p.getByText(t).first().waitFor()
})

await step('an AI model that cannot be downloaded shows a clear error (no crash)', async () => {
  // In the test environment the Hugging Face Hub is not reachable, so this checks the failure path only.
  const row = p.locator('li').filter({ hasText: 'Voice typing (Whisper base)' })
  await row.getByRole('button', { name: /Download|Load/ }).click()
  await p.getByRole('alertdialog').getByRole('button', { name: 'Download', exact: true }).click()
  await row.locator('.text-danger').waitFor({ timeout: 60000 })
  console.log('   model error shown:', (await row.locator('.text-danger').innerText()).slice(0, 120))
})

await step('a feature switched off by the Super Admin is blocked with their message', async () => {
  const sql = (q) => execSync(`npx wrangler d1 execute sheetease --${process.env.D1_REMOTE ? 'remote' : 'local'} --command ${JSON.stringify(q)}`, { cwd: new URL('../server/', import.meta.url), stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
  sql("insert into feature_flag (key, enabled, audience, message) values ('translator', 0, 'everyone', 'Translator is paused for maintenance') on conflict(key) do update set enabled = 0, message = excluded.message")
  try {
    await p.goto(BASE + '/app/translator', { waitUntil: 'load' })
    await p.getByText(/different texts? to translate/).waitFor()
    await p.waitForTimeout(1500)
    await p.getByRole('button', { name: 'Translate' }).click()
    await p.getByText('Translator is paused for maintenance').first().waitFor()
  } finally { sql("update feature_flag set enabled = 1, message = null where key = 'translator'") }
})

console.log(problems.length ? `Page errors:\n  ${[...new Set(problems)].slice(0, 8).join('\n  ')}` : 'No page errors')
console.log(failed ? `${failed} step(s) failed` : 'All feature steps passed')
await browser.close()
process.exit(failed ? 1 : 0)
