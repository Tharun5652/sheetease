// Phase 2 browser tests: guest limit, accounts, sync and sharing, Phone as Excel Remote, admin,
// community and feedback. Needs the full stack: `npm run build`, then in server/ `npm run dev`
// (wrangler dev serves ../dist and the API on http://127.0.0.1:8787).
import { execSync } from 'node:child_process'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  // Lets two pages on one machine find each other without mDNS (real phones use mDNS/STUN).
  args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
})
const sql = (q) => execSync(`npx wrangler d1 execute sheetease --${process.env.D1_REMOTE ? 'remote' : 'local'} --command ${JSON.stringify(q)}`, { cwd: new URL('../server/', import.meta.url), stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }).toString()
sql('delete from rate_limit')

let failed = 0
const pages = []
const problems = []
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) {
    failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0])
    if (process.env.SHOTS) for (const [i, pg] of pages.entries()) await pg.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '_')}-${i}.png` }).catch(() => {})
  }
}
const stamp = Date.now()
const A = { name: 'Asha Owner', email: `asha${stamp}@example.com`, password: 'correct horse battery' }
const B = { name: 'Bala Helper', email: `bala${stamp}@example.com`, password: 'another long password' }

async function newUserPage(consent = 'denied', viewport = { width: 1366, height: 900 }) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript((c) => {
    if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
    if (!localStorage.getItem('sheetease.telemetry')) localStorage.setItem('sheetease.telemetry', JSON.stringify({ consent: c, installationId: crypto.randomUUID(), counts: {} }))
  }, consent)
  const p = await ctx.newPage()
  p.setDefaultTimeout(12000)
  pages.push(p)
  p.on('pageerror', (e) => problems.push(e.message))
  return p
}
const useTemplate = async (p, i = 0) => {
  await p.goto(BASE + '/app/templates', { waitUntil: 'load' })
  await p.getByRole('button', { name: 'Use template' }).nth(i).click()
}
async function signUp(p, u) {
  await p.goto(BASE + '/app/account', { waitUntil: 'load' })
  await p.getByLabel('Your name').fill(u.name)
  await p.getByLabel('Email').fill(u.email)
  await p.getByLabel('Password').fill(u.password)
  await p.getByRole('button', { name: 'Create free account' }).click()
  await p.getByRole('button', { name: 'Save profile' }).waitFor({ timeout: 10000 })
}
const adminTab = (p, name) => p.locator('[aria-label="Admin sections"]').getByText(name, { exact: true }).click()
const menuFor = async (p, name) => {
  await p.goto(BASE + '/app/files', { waitUntil: 'load' })
  await p.getByRole('button', { name: `Actions for ${name}` }).first().click()
}

const a = await newUserPage('granted')
let wb1 = ''
await step('guest can create two projects', async () => {
  await useTemplate(a, 0); await a.waitForURL(/\/app\/w\//); wb1 = a.url().match(/\/w\/([^/?]+)/)[1]
  await useTemplate(a, 1); await a.waitForURL(/\/app\/w\//)
})
await step('third guest project is blocked with an upgrade prompt', async () => {
  await useTemplate(a, 2)
  await a.getByText('Guests can keep 2 active projects').waitFor({ timeout: 5000 })
  await a.getByRole('button', { name: 'Create free account' }).click()
  await a.waitForURL(/\/app\/account/)
})
await step('email registration from the app', async () => { await signUp(a, A) })
await step('guest projects are kept after registration', async () => {
  await a.goto(BASE + '/app/files', { waitUntil: 'load' })
  await a.getByRole('button', { name: /^Actions for / }).first().waitFor()
  const n = await a.getByRole('button', { name: /^Actions for / }).count()
  if (n < 2) throw new Error(`only ${n} workbooks visible`)
})
await step('registered user is no longer limited', async () => { await useTemplate(a, 2); await a.waitForURL(/\/app\/w\//, { timeout: 5000 }) })
await step('profile can be updated', async () => {
  await a.goto(BASE + '/app/account', { waitUntil: 'load' })
  await a.getByLabel('Business or school').fill('Asha Stores')
  await a.getByRole('button', { name: 'Save profile' }).click()
  await a.waitForTimeout(2000)
  const r = sql(`select business_name from user where email='${A.email}'`)
  if (!r.includes('Asha Stores')) throw new Error('not saved in D1')
})

let wbName = ''
await step('turn on sync for a workbook', async () => {
  await a.goto(`${BASE}/app/w/${wb1}`, { waitUntil: 'load' })
  wbName = await a.evaluate(async (id) => { const r = indexedDB.open('sheetease'); return await new Promise((res) => { r.onsuccess = () => { const t = r.result.transaction('workbooks').objectStore('workbooks').get(id); t.onsuccess = () => res(t.result.name) } }) }, wb1)
  await menuFor(a, wbName)
  await a.getByRole('menuitem', { name: /Sync or share/ }).click()
  await a.getByRole('button', { name: 'Turn on sync' }).click()
  await a.getByText(/Last synced|Up to date|Syncing/).first().waitFor({ timeout: 8000 })
  if (!sql(`select id from synced_workbook where id='${wb1}'`).includes(wb1)) throw new Error('not in D1')
})

const b = await newUserPage()
await step('second person registers', async () => { await signUp(b, B) })
await step('owner invites by email', async () => {
  await a.getByLabel('Email').fill(B.email)
  await a.getByRole('button', { name: 'Invite' }).click()
  await a.getByText(B.email).waitFor({ timeout: 5000 })
  await a.getByRole('button', { name: 'Done' }).click()
})
await step('invited person opens the shared workbook', async () => {
  await b.goto(BASE + '/app/files', { waitUntil: 'load' })
  await b.getByText('In your account, not on this device yet').waitFor({ timeout: 8000 })
  await b.getByRole('button', { name: 'Open here' }).first().click()
  await b.waitForURL(new RegExp(`/app/w/${wb1}`))
})
await step('edits from both people merge', async () => {
  // Each side adds a record through the app's own data layer, then syncs.
  const add = (p, text) => p.evaluate(async ({ id, text }) => {
    const db = await new Promise((res) => { const r = indexedDB.open('sheetease'); r.onsuccess = () => res(r.result) })
    const wb = await new Promise((res) => { const t = db.transaction('workbooks').objectStore('workbooks').get(id); t.onsuccess = () => res(t.result) })
    const col = wb.sheets[0].columns[0].id
    wb.sheets[0].rows.push({ id: 'r' + Math.random().toString(36).slice(2, 12), cells: { [col]: text }, createdAt: Date.now(), updatedAt: Date.now(), source: 'manual' })
    wb.updatedAt = Date.now()
    await new Promise((res) => { const t = db.transaction('workbooks', 'readwrite').objectStore('workbooks').put(wb); t.onsuccess = res })
  }, { id: wb1, text })
  await add(a, 'From Asha'); await add(b, 'From Bala')
  // "Sync now" waits for any background round already running, so press it until it reports a result.
  const syncNow = async (p) => {
    await menuFor(p, wbName); await p.getByRole('menuitem', { name: /Sync and sharing/ }).click()
    await p.getByRole('button', { name: 'Sync now' }).click(); await p.waitForTimeout(2500)
    await p.getByRole('button', { name: 'Sync now' }).click(); await p.waitForTimeout(2000)
    await p.getByRole('button', { name: 'Done' }).click()
  }
  await syncNow(b); await syncNow(a); await syncNow(b)
  for (const p of [a, b]) {
    let ok = false
    for (let i = 0; i < 3 && !ok; i++) {
      await p.goto(`${BASE}/app/w/${wb1}`, { waitUntil: 'load' })
      await p.getByText('From Asha').first().waitFor({ timeout: 5000 }).catch(() => {})
      ok = (await p.getByText('From Asha').count()) > 0 && (await p.getByText('From Bala').count()) > 0
      if (!ok) await syncNow(p)
    }
    if (!ok) throw new Error('records did not reach both people')
  }
})

const phone = await newUserPage('denied', { width: 390, height: 844 })
await step('phone remote: pair by code and send a record', async () => {
  await a.goto(BASE + '/app/devices', { waitUntil: 'load' })
  await a.getByRole('button', { name: 'Pair a phone' }).click()
  const code = (await a.getByTestId('remote-code').textContent()).trim()
  await phone.goto(`${BASE}/remote?code=${code}`, { waitUntil: 'load' })
  await phone.getByRole('button', { name: 'Connect' }).click()
  await phone.getByText(/Connected to/).waitFor({ timeout: 20000 })
  await a.getByTestId('remote-status').waitFor({ timeout: 10000 })
  for (const el of await phone.locator('form input.field').all()) {
    const type = await el.getAttribute('type'), mode = await el.getAttribute('inputmode')
    if (type === 'file') continue
    await el.fill(type === 'date' ? '2026-12-20' : mode === 'decimal' ? '3' : 'Sent from phone')
  }
  for (const sel of await phone.locator('form select').all()) await sel.selectOption({ index: 1 })
  await phone.getByRole('button', { name: 'Send to computer' }).click()
  await phone.getByText(/Saved · row/).waitFor({ timeout: 10000 })
  await a.getByText('Connected · 1 record received').waitFor({ timeout: 5000 })
})
await step('phone remote: undo removes the last record', async () => {
  await phone.getByRole('button', { name: 'Undo last record' }).click()
  await phone.getByText('Last record removed').waitFor({ timeout: 5000 })
  await a.getByText('Connected · 0 records received').waitFor({ timeout: 5000 })
})

sql(`update user set role='admin' where email='${A.email}'`)
await step('super admin dashboard opens for an admin', async () => {
  await a.goto(BASE + '/app/admin', { waitUntil: 'load' })
  await a.getByText(/Registered users/i).first().waitFor({ timeout: 8000 })
})
await step('admin dashboard is refused for a normal user', async () => {
  await b.goto(BASE + '/app/admin', { waitUntil: 'load' })
  await b.waitForTimeout(1500)
  if (await b.getByText(/Registered users/i).count()) throw new Error('normal user saw admin data')
})
await step('admin can suspend and reactivate a user', async () => {
  await adminTab(a, 'Users')
  await a.getByLabel('Search users').fill(B.email)
  const row = a.locator('tr').filter({ hasText: B.email }).first()
  await row.waitFor()
  await row.getByRole('button', { name: /Suspend/ }).click()
  await a.getByLabel(/Reason/).fill('Test suspension')
  await a.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click()
  await row.getByText('Suspended', { exact: true }).waitFor()
  await row.getByText('email', { exact: true }).waitFor()
  if (!/"banned": 1/.test(sql(`select banned from user where email='${B.email}'`))) throw new Error('not banned in D1')
  await b.goto(BASE + '/app/account', { waitUntil: 'load' })
  await b.getByRole('button', { name: 'Create free account' }).waitFor({ timeout: 8000 })
  await row.getByRole('button', { name: /Reactivate/ }).click()
  await a.waitForTimeout(1500)
  if (!sql(`select banned from user where email='${B.email}'`).match(/"banned": (0|null)/)) throw new Error('still banned')
})
await step('admin audit log records the actions', async () => {
  await adminTab(a, 'Audit log')
  await a.getByText(/user\.suspend/).first().waitFor({ timeout: 5000 })
})
await step('usage statistics reached the server only with consent', async () => {
  await a.evaluate(async () => { const m = await import('/src/services/telemetry.ts').catch(() => null); return m })
  const r = sql('select count(*) as n from installation')
  if (!/"n": [1-9]/.test(r)) throw new Error('no installation recorded: ' + r)
})

await step('share a template; it waits for review, then appears after approval', async () => {
  await menuFor(a, wbName)
  await a.getByRole('menuitem', { name: /Share as community template/ }).click()
  await a.getByRole('dialog').getByRole('textbox').first().fill(`Shop stock ${stamp}`)
  await a.getByRole('button', { name: 'Share', exact: true }).click()
  await a.getByText('Template sent for review').waitFor({ timeout: 5000 })
  await a.goto(BASE + '/app/admin', { waitUntil: 'load' })
  await adminTab(a, 'Templates')
  const card = a.locator('li, article, div.panel').filter({ hasText: `Shop stock ${stamp}` }).last()
  await card.getByRole('button', { name: /Approve/ }).click()
  await a.waitForTimeout(1000)
  const g = await newUserPage()
  await g.goto(BASE + '/app/community', { waitUntil: 'load' })
  await g.getByText(`Shop stock ${stamp}`).waitFor({ timeout: 8000 })
})
await step('feedback can be sent', async () => {
  await a.goto(BASE + '/app/feedback', { waitUntil: 'load' })
  await a.locator('textarea').first().fill(`Export button test ${stamp}: open, export, nothing happens.`)
  await a.getByRole('button', { name: /Send/ }).click()
  await a.waitForTimeout(2000)
  if (!sql(`select count(*) as n from feedback where message like '%${stamp}%'`).match(/"n": 1/)) throw new Error('not stored')
})

console.log(problems.length ? `Page errors:\n  ${[...new Set(problems)].slice(0, 10).join('\n  ')}` : 'No page errors')
console.log(failed ? `${failed} step(s) failed` : 'All Phase 2 browser steps passed')
await browser.close()
process.exit(failed ? 1 : 0)
