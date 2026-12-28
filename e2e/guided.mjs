// The guided flows and the menus: make a sheet by describing it, PDF tools, how GST works, teach the
// AI (needs the full stack), and that the options of every menu can be read when the glass effect is
// off (no WebGL), in light and dark. PART=sheet,pdf,gst,menus,teach runs some of it; NO_API=1 skips
// what needs the server.
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const PARTS = (process.env.PART ?? 'sheet,pdf,gst,menus,teach').split(',').filter((p) => p !== 'teach' || !process.env.NO_API)
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
let failed = 0
const errors = []
const must = (ok, msg) => { if (!ok) throw new Error(msg) }
const step = async (name, fn) => { try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n').slice(0, 14).join(' | ')) } }
const noGlass = () => { for (const C of [HTMLCanvasElement, globalThis.OffscreenCanvas].filter(Boolean)) { const get = C.prototype.getContext; C.prototype.getContext = function (t, ...a) { return String(t).includes('webgl') ? null : get.call(this, t, ...a) } } }
async function open(viewport, { theme = 'light', glass = true, state } = {}) {
  const phone = viewport.width < 768
  const ctx = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true, storageState: state })
  await ctx.addInitScript((t) => localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true, theme: t }, version: 0 })), theme)
  if (!glass) await ctx.addInitScript(noGlass)
  const p = await ctx.newPage()
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(BASE + '/app', { waitUntil: 'load' })
  await p.getByRole('button', { name: 'No thanks' }).click({ timeout: 4000 }).catch(() => {})
  return { p, ctx }
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const PHONE = { width: 390, height: 844 }, DESK = { width: 1366, height: 860 }
const heads = (p) => p.getByTestId('design-preview').locator('th').allInnerTexts()

if (PARTS.includes('sheet')) for (const [name, vp, theme] of [['phone', PHONE, 'dark'], ['desktop', DESK, 'light']]) {
  const { p, ctx } = await open(vp, { theme })
  await step(`${name}: Home takes a plain request to a finished design`, async () => {
    await shot(p, `${name}-home`)
    await p.getByTestId('home-make').fill('create a excel for the damage report, serial number product photo image')
    await p.getByRole('button', { name: 'Make it' }).click()
    await p.getByTestId('design-preview').waitFor()
    must((await heads(p)).join() === 'Serial number,Product,Photo', (await heads(p)).join())
    await shot(p, `${name}-check`)
  })
  await step(`${name}: the design changes by asking, and Undo goes back`, async () => {
    const ask = async (t) => { await p.getByLabel('Want something different?').fill(t); await p.getByRole('button', { name: 'Change', exact: true }).click() }
    await ask('add price and quantity after product')
    must((await heads(p)).join() === 'Serial number,Product,Price,Quantity,Total,Photo' || (await heads(p)).join() === 'Serial number,Product,Price,Quantity,Photo,Total', (await heads(p)).join())
    await ask('rename product to toy name')
    must((await heads(p)).includes('Toy name'), (await heads(p)).join())
    await ask('fly to the moon')
    await p.getByText(/didn’t understand|no column called/).waitFor()
    await p.getByRole('button', { name: 'Undo' }).click()
    must((await heads(p)).includes('Product'), 'undo: ' + (await heads(p)).join())
    await p.getByRole('button', { name: /^Add Damage reason/ }).click()
    must((await heads(p)).includes('Damage reason'), 'suggestion')
    await shot(p, `${name}-changed`)
  })
  await step(`${name}: a column can be edited by hand`, async () => {
    await p.getByTestId('design-columns').getByRole('button', { name: /Price/ }).first().click()
    await p.getByTestId('design-columns').getByLabel('Name').fill('Selling price')
    must((await heads(p)).includes('Selling price'), (await heads(p)).join())
  })
  await step(`${name}: the sheet is made and opens with the same columns`, async () => {
    await p.getByRole('button', { name: 'Create this sheet' }).click()
    await p.getByTestId('sheet-ready').waitFor()
    await shot(p, `${name}-ready`)
    await p.getByRole('button', { name: /Fill a form/ }).click()
    await p.waitForURL(/\/form/)
    await p.getByText('Selling price').first().waitFor()
  })
  await step(`${name}: the assistant answers a how-to question without changing anything`, async () => {
    await p.goto(BASE + '/app/assistant', { waitUntil: 'load' })
    await p.getByTestId('ai-command').fill('how does gst work on a bill?')
    await p.keyboard.press('Enter')
    must(/CGST ₹90/.test(await p.getByTestId('ai-answer').first().innerText()), 'answer')
  })
  await ctx.close()
}

if (PARTS.includes('pdf')) {
  const make = async (n, rows) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < n; i++) { const pg = d.addPage([420, 595]); (rows ?? [[`Page ${i + 1}`]]).forEach((r, y) => r.forEach((c, x) => pg.drawText(c, { x: 30 + x * 120, y: 540 - y * 22, size: 12, font: f }))) } return Buffer.from(await d.save()) }
  const { p, ctx } = await open(PHONE, { theme: 'dark' })
  const choose = async (button, files) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: button }).click()]); await c.setFiles(files) }
  await step('PDF tools join two files and a photo, turn and remove a page', async () => {
    await p.goto(BASE + '/app/pdf', { waitUntil: 'load' })
    await choose('Add PDF', [{ name: 'a.pdf', mimeType: 'application/pdf', buffer: await make(2) }, { name: 'b.pdf', mimeType: 'application/pdf', buffer: await make(1) }])
    await p.getByRole('button', { name: /^Page 3/ }).waitFor()
    await choose('Add photos', [{ name: 'photo.png', mimeType: 'image/png', buffer: await p.screenshot() }])
    await p.getByRole('button', { name: /^Page 4/ }).click()
    await p.getByRole('button', { name: 'Turn' }).click()
    await p.getByRole('button', { name: 'Earlier' }).click()
    await p.getByRole('button', { name: /^Page 3: photo.png, turned 90/ }).click()
    await p.getByRole('button', { name: /^Page 1/ }).click()
    await shot(p, 'pdf')
    await p.getByRole('button', { name: 'Remove' }).click()
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save all 3 pages' }).click()])
    const out = await PDFDocument.load((await import('node:fs')).readFileSync(await file.path()))
    must(out.getPageCount() === 3 && out.getPages()[1].getRotation().angle === 90, `${out.getPageCount()} pages`)
  })
  await step('a table in a PDF becomes a sheet', async () => {
    await p.getByRole('radio', { name: 'PDF to Excel' }).click()
    await choose('Choose a PDF', [{ name: 'prices.pdf', mimeType: 'application/pdf', buffer: await make(1, [['Item', 'Qty', 'Price'], ['Teddy bear', '4', '499'], ['Pen', '20', '10']]) }])
    await p.getByText('2 rows and 3 columns').waitFor()
    await shot(p, 'pdf-table')
    await p.getByRole('button', { name: 'Make a sheet from it' }).click()
    await p.waitForURL(/\/app\/w\//)
    await p.getByText('Teddy bear').first().waitFor()
  })
  await ctx.close()
}

if (PARTS.includes('gst')) {
  const { p, ctx } = await open(PHONE, { theme: 'dark' })
  await step('the bill screen explains GST with an example', async () => {
    await p.goto(BASE + '/app/templates?use=sales', { waitUntil: 'load' })
    await p.waitForURL(/\/app\/w\//)
    await p.goto(p.url().replace(/(\/w\/[^/?]+).*/, '$1'), { waitUntil: 'load' })
    const say = p.getByLabel('Add a record in plain words')
    await say.fill('2 shirts at 1,250 for Ravi'); await say.press('Enter')
    await p.getByLabel('Select record').first().check()
    await p.getByRole('button', { name: 'Make a bill' }).first().click()
    await p.waitForURL(/\/bill/)
    await p.getByText('How does GST work?').click()
    const box = p.getByTestId('gst-example')
    must(/CGST 9%[^]*₹90\.00[^]*SGST 9%[^]*₹90\.00[^]*₹1,180\.00/.test(await box.innerText()), await box.innerText())
    await p.getByRole('button', { name: 'Another state' }).click()
    must(/IGST 18%[^]*₹180\.00[^]*₹1,180\.00/.test(await box.innerText()), await box.innerText())
    await shot(p, 'gst')
  })
  await ctx.close()
}

// ── Accounts for the parts that need Super Admin ──
let admin, email
const server = new URL('../server/', import.meta.url)
const sql = (q) => execSync(`npx wrangler d1 execute sheetease --local --command ${JSON.stringify(q)}`, { cwd: server, stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }).toString()
if (!process.env.NO_API && PARTS.some((x) => x === 'teach' || x === 'menus')) {
  email = `guided${Date.now()}@test.local`
  const c = await browser.newContext()
  sql('delete from rate_limit')
  const r = await c.request.post(BASE + '/api/auth/sign-up/email', { headers: { origin: BASE }, data: { email, password: 'guided-test-passphrase-1', name: 'Guided' } })
  if (r.status() !== 200) throw new Error('sign-up ' + r.status())
  sql(`update user set role = 'admin' where email = '${email}'`)
  admin = await c.storageState()
  await c.close()
}

if (PARTS.includes('menus')) await Promise.all(['dark', 'light'].map(async (theme) => {
  const { p, ctx } = await open(PHONE, { theme, glass: false, state: admin })
  /** Every option of the open menu whose contrast with what is behind it is under 4.5 to 1. */
  const unreadable = () => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1
    const g = cv.getContext('2d', { willReadFrequently: true })
    const px = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
    const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1)
    const lum = (c) => [0, 1, 2].map((i) => c[i] / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
    const behind = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) stack.push(px(getComputedStyle(e).backgroundColor)); return stack.reverse().reduce((b, c) => over(c, b), px(getComputedStyle(document.body).backgroundColor)) }
    const popup = [...document.querySelectorAll('[data-glass-popup]')].at(-1)
    if (!popup) return null
    const items = [...popup.querySelectorAll('[role=option], [role^=menuitem]')].filter((e) => !e.matches('[data-disabled], [aria-disabled=true]'))
    return { n: items.length, off: popup.hasAttribute('data-glass-off'), bad: items.map((e) => { const bg = behind(e), fg = over(px(getComputedStyle(e).color), bg), a = lum(fg), b = lum(bg); return { t: e.textContent.trim().slice(0, 30), c: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 10) / 10 } }).filter((x) => x.c < 4.5) }
  }
  let opened = 0, options = 0
  const tryAll = async (where) => {
    const t = p.locator('[role=combobox], [aria-haspopup=listbox], [aria-haspopup=menu]').filter({ visible: true })
    for (let i = 0; i < Math.min(await t.count(), 6); i++) {
      if (!(await t.nth(i).isVisible())) continue
      await t.nth(i).scrollIntoViewIfNeeded(); await t.nth(i).click({ timeout: 3000 }).catch(() => {})
      await p.waitForTimeout(350)
      const r = await p.evaluate(unreadable)
      if (r?.n) { opened++; options += r.n; must(!r.bad.length, `${where}: ${JSON.stringify(r.bad.slice(0, 4))}`); if (where === 'features' && i === 0) await shot(p, `menu-${theme}`) }
      await p.keyboard.press('Escape'); await p.waitForTimeout(200)
    }
  }
  await step(`${theme}: menu options can be read without the glass effect`, async () => {
    await p.goto(BASE + '/app/templates?use=sales', { waitUntil: 'load' }); await p.waitForURL(/\/app\/w\//); await p.waitForTimeout(700); await tryAll('editor')
    for (const route of ['/app/settings', '/app/assistant', '/app/analytics', '/app/files', '/app/translator', '/app/guardian', '/app/beta', '/app/feedback']) { await p.goto(BASE + route, { waitUntil: 'load' }); await p.waitForTimeout(500); await tryAll(route) }
    if (admin) {
      await p.goto(BASE + '/app/admin', { waitUntil: 'load' })
      const tabs = p.getByRole('radiogroup', { name: 'Admin sections' })
      await tabs.getByRole('radio', { name: 'Features', exact: true }).click(); await p.waitForTimeout(700); await tryAll('features')
      await tabs.getByRole('radio', { name: 'Users', exact: true }).click(); await p.waitForTimeout(700); await tryAll('users')
    }
    must(opened >= 5, `only ${opened} menus opened`)
    console.log(`     ${theme}: ${opened} menus, ${options} options`)
  })
  await ctx.close()
}))

if (PARTS.includes('teach')) {
  const stamp = Date.now()
  const { p, ctx } = await open(PHONE, { theme: 'dark', state: admin })
  const start = async () => { await p.goto(BASE + '/app/admin', { waitUntil: 'load' }); await p.getByRole('radio', { name: 'AI Control Centre' }).click(); await p.getByTestId('ai-teach').waitFor() }
  await step('teach: my own answer goes live and the assistant uses it', async () => {
    await start()
    await shot(p, 'teach-1')
    await p.getByRole('button', { name: /My own answer/ }).click()
    await p.getByLabel('When someone asks').fill(`What is the zorbling policy ${stamp}?`)
    await p.getByLabel('The AI should answer').fill('Zorbled toys can be returned within 7 days with the bill.')
    await p.getByRole('button', { name: 'Next' }).click()
    await p.getByRole('button', { name: 'Try', exact: true }).click()
    must(/within 7 days/.test(await p.getByTestId('teach-answer').innerText()), 'try')
    await p.getByRole('button', { name: 'Teach the AI' }).click()
    await p.getByTestId('teach-done').waitFor()
    await shot(p, 'teach-3')
    await p.goto(BASE + '/app/assistant', { waitUntil: 'networkidle' })
    await p.getByTestId('ai-command').fill('what is our zorbling policy?')
    await p.keyboard.press('Enter')
    must(/within 7 days/.test(await p.getByTestId('ai-answer').first().innerText()), 'assistant answer')
  })
  await step('teach: a YouTube link asks for the transcript, then shows the pieces', async () => {
    // YouTube itself is not called in a test.
    await p.route('**/api/admin/ai/video-info', (r) => r.fulfill({ json: { url: 'https://www.youtube.com/watch?v=abcdefghijk', title: `Excel basics ${stamp}`, author: 'A teacher' } }))
    await start()
    await p.getByLabel('Paste the link').fill('https://youtu.be/abcdefghijk')
    await p.getByRole('button', { name: 'Read it' }).click()
    await p.getByText('Show transcript').waitFor()
    await shot(p, 'teach-video')
    await p.getByLabel('Transcript').fill('0:00\nwelcome to this lesson about spreadsheets\n3:05\nto freeze the heading row open view and press freeze')
    await p.getByRole('button', { name: 'Next' }).click()
    await p.getByText(/from 3:05/).waitFor()
    await p.getByLabel('Try a question').fill('how to freeze the heading')
    await p.getByRole('button', { name: 'Try', exact: true }).click()
    must(/open view and press freeze/.test(await p.getByTestId('teach-answer').innerText()), await p.getByTestId('teach-answer').innerText())
    must(await p.getByRole('button', { name: 'Teach the AI' }).isDisabled(), 'needs permission first')
    await shot(p, 'teach-2')
  })
  await ctx.close()
  sql(`delete from ai_knowledge where source_id in (select id from ai_source where imported_by = '${email}')`); sql(`delete from ai_source where imported_by = '${email}'`); sql(`delete from ai_release where created_by = '${email}'`)
}
if (email) sql(`delete from user where email = '${email}'`)
await browser.close()
if (errors.length) console.log('page errors:', [...new Set(errors)].slice(0, 5).join('\n'))
console.log(failed || errors.length ? `${failed} failed, ${errors.length} page errors` : 'all passed')
process.exit(failed || errors.length ? 1 : 0)
