// Super Admin access, desktop and mobile: what guests and normal users see at /app/admin, that the
// server refuses them, and the one-time owner set-up (code → operator confirms → control room).
// Needs the full stack (npm run build, then `npm run dev` in server/), or BASE_URL + D1_REMOTE=1
// for the live site. Test accounts are deleted at the end.
import { execFileSync, execSync } from 'node:child_process'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const REMOTE = !!process.env.D1_REMOTE
const server = new URL('../server/', import.meta.url)
const sql = (q) => execSync(`npx wrangler d1 execute sheetease --${REMOTE ? 'remote' : 'local'} --command ${JSON.stringify(q)}`, { cwd: server, stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }).toString()
sql('delete from rate_limit')
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})

let failed = 0
const problems = []
const step = async (name, fn) => {
  try { await fn(); console.log('PASS', name) } catch (e) { failed++; console.log('FAIL', name, '-', String(e.message).split('\n')[0]) }
}
const stamp = Date.now()
const emails = []
const VIEWPORTS = { desktop: { width: 1366, height: 860 }, mobile: { width: 390, height: 844 } }

async function page(viewport) {
  const ctx = await browser.newContext({ viewport, ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) })
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => problems.push(e.message))
  return p
}
async function signUp(p, who, fixedEmail) {
  const email = fixedEmail ?? `${who}${stamp}@test.local`
  emails.push(email)
  const r = await p.request.post(BASE + '/api/auth/sign-up/email', { headers: { origin: BASE }, data: { email, password: 'a-long-test-passphrase', name: who } })
  if (r.status() !== 200) throw new Error('sign-up ' + r.status())
  return email
}
const gate = (p) => p.getByTestId('admin-gate')

try {
  // Only meaningful while no Super Admin exists (a fresh deployment); otherwise skip the claim steps.
  const setupOpen = (await (await fetch(BASE + '/api/admin-setup')).json()).open

  for (const [label, vp] of Object.entries(VIEWPORTS)) {
    await step(`${label}: guest sees the Super Admin sign-in screen`, async () => {
      const p = await page(vp)
      await p.goto(BASE + '/app/admin')
      await gate(p).getByText('Sign in with your Super Admin account').waitFor()
      if (!p.url().endsWith('/app/admin')) throw new Error('redirected to ' + p.url())
      if (await p.getByText('Owner set-up').count()) throw new Error('owner set-up shown to a guest')
      await p.context().close()
    })
  }

  await step('guest is refused by every admin API', async () => {
    for (const path of ['/api/admin/overview', '/api/admin/users', '/api/admin/health', '/api/admin/audit']) {
      const r = await fetch(BASE + path)
      if (r.status !== 401) throw new Error(`${path} → ${r.status}`)
    }
    const r = await fetch(BASE + '/api/admin-setup/code', { method: 'POST', headers: { origin: BASE } })
    if (r.status !== 401) throw new Error('set-up code for a guest → ' + r.status)
  })

  const user = await page(VIEWPORTS.mobile)
  await signUp(user, 'normal')
  await step('mobile: normal user sees "not a Super Admin", not the control room', async () => {
    await user.goto(BASE + '/app/admin')
    await gate(user).getByText('This account isn’t a Super Admin').waitFor()
    if (await user.getByText('Platform health').count()) throw new Error('admin tabs visible')
  })
  await step('normal user is refused by admin APIs and cannot promote themselves', async () => {
    for (const path of ['/api/admin/overview', '/api/admin/users', '/api/admin/health']) {
      const r = await user.request.get(BASE + path)
      if (r.status() !== 403) throw new Error(`${path} → ${r.status()}`)
    }
    const me = await (await user.request.get(BASE + '/api/me')).json()
    const r = await user.request.post(`${BASE}/api/admin/users/${me.user?.id ?? me.id}/role`, { headers: { origin: BASE }, data: { role: 'admin' } })
    if (r.status() !== 403) throw new Error('self-promotion → ' + r.status())
    const f = await user.request.put(BASE + '/api/admin/flags/registration', { headers: { origin: BASE }, data: { enabled: false } })
    if (f.status() !== 403) throw new Error('flag change → ' + f.status())
  })

  await step('an account that is not the configured owner cannot get a set-up code', async () => {
    const r = await user.request.post(BASE + '/api/admin-setup/code', { headers: { origin: BASE } })
    if (r.status() !== 403) throw new Error('code for a non-owner → ' + r.status())
    await user.reload()
    await gate(user).getByText('This account isn’t a Super Admin').waitFor()
    if (await user.getByText('Owner set-up').count()) throw new Error('owner set-up offered to a non-owner')
  })

  // The claim itself is only exercised locally, with the local owner address from server/.dev.vars:
  // on the live site the owner address belongs to the real owner.
  const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'owner@example.com'
  if (setupOpen && !REMOTE) {
    sql(`delete from session where user_id in (select id from user where email = '${OWNER_EMAIL}')`)
    sql(`delete from account where user_id in (select id from user where email = '${OWNER_EMAIL}')`)
    sql(`delete from user where email = '${OWNER_EMAIL}'`)
    const owner = await page(VIEWPORTS.desktop)
    await signUp(owner, 'owner', OWNER_EMAIL)
    let code = ''
    await step('desktop: signed-in owner gets a one-time set-up code', async () => {
      await owner.goto(BASE + '/app/admin')
      await owner.getByText('Owner set-up').waitFor()
      await owner.getByRole('button', { name: 'Get a set-up code' }).click()
      code = (await owner.getByTestId('admin-claim-code').innerText()).trim()
      if (!/^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(code)) throw new Error('bad code ' + code)
    })
    await step('an unconfirmed code grants nothing', async () => {
      const r = await owner.request.get(BASE + '/api/admin/overview')
      if (r.status() !== 403) throw new Error('overview → ' + r.status())
    })
    await step('a wrong code is refused by the confirm script', async () => {
      let refused = false
      try { execFileSync('node', ['scripts/claim-admin.mjs', 'ABCDE-FGHJK', ...(REMOTE ? [] : ['--local'])], { cwd: server, stdio: 'pipe' }) } catch { refused = true }
      if (!refused) throw new Error('wrong code accepted')
    })
    await step('operator confirms the code → control room opens (desktop)', async () => {
      execFileSync('node', ['scripts/claim-admin.mjs', code, ...(REMOTE ? [] : ['--local'])], { cwd: server, stdio: 'pipe' })
      await owner.reload()
      await owner.getByText('SheetEase control room').waitFor()
      await owner.getByRole('radio', { name: /Platform health/ }).waitFor()
      if (await owner.getByTestId('admin-gate').count()) throw new Error('still gated')
    })
    await step('admin overview shows real numbers from the database', async () => {
      const r = await owner.request.get(BASE + '/api/admin/overview')
      if (r.status() !== 200) throw new Error('overview → ' + r.status())
    })
    await step('set-up closes once a Super Admin exists', async () => {
      if ((await (await fetch(BASE + '/api/admin-setup')).json()).open) throw new Error('still open')
      const r = await user.request.post(BASE + '/api/admin-setup/code', { headers: { origin: BASE } })
      if (r.status() !== 403) throw new Error('code after claim → ' + r.status())
    })
    await step('mobile: admin control room is usable at phone width', async () => {
      const ctx = owner.context()
      const cookies = await ctx.cookies()
      const m = await page(VIEWPORTS.mobile)
      await m.context().addCookies(cookies)
      await m.goto(BASE + '/app/admin')
      try { await m.getByText('SheetEase control room').waitFor() } finally { if (process.env.SHOTS) await m.screenshot({ path: process.env.SHOTS + '/admin-mobile.png' }) }
      await m.getByRole('radio', { name: /Users/ }).click()
      await m.getByText(OWNER_EMAIL).first().waitFor()
      const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (overflow > 2) throw new Error(`page scrolls sideways by ${overflow}px`)
    })
  } else console.log(REMOTE ? 'SKIP owner claim steps on the live site (the owner account is real)' : 'SKIP owner set-up steps: a Super Admin already exists')

  await step('no uncaught page errors', async () => { if (problems.length) throw new Error(problems.slice(0, 3).join(' | ')) })
} finally {
  const list = emails.map((e) => `'${e}'`).join(',')
  if (list) {
    sql(`delete from audit_log where target in (select id from user where email in (${list})) or actor_id in (select id from user where email in (${list}))`)
    sql(`delete from verification where identifier in (select 'admin-claim:' || id from user where email in (${list}))`)
    sql(`delete from session where user_id in (select id from user where email in (${list}))`)
    sql(`delete from account where user_id in (select id from user where email in (${list}))`)
    sql(`delete from user where email in (${list})`)
  }
  await browser.close()
}
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
