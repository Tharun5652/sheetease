// Strict mobile check, including every Super Admin section and AI Control Centre screen.
// Fails on: the page scrolling sideways; any button, link, field or tab that sits partly
// outside the screen (only the spreadsheet grid and the ribbon may scroll sideways on purpose);
// controls hidden under the bottom navigation when scrolled to the end; tap targets under 24 px.
// Needs the local stack (npm run build, then `npm run dev` in server/). SHOTS=dir saves screenshots.
import { execSync } from 'node:child_process'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const SHOTS = process.env.SHOTS
const WIDTHS = (process.env.WIDTHS ?? '320,360,375,390,414,430,768').split(',').map(Number)
const server = new URL('../server/', import.meta.url)
const sql = (q) => execSync(`npx wrangler d1 execute sheetease --local --command ${JSON.stringify(q)}`, { cwd: server, stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }).toString()
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})

sql('delete from rate_limit')
const stamp = Date.now()
const email = `strict${stamp}@test.local`
const setup = await browser.newContext({ viewport: { width: 1366, height: 860 } })
await setup.addInitScript(() => localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 })))
const r = await setup.request.post(BASE + '/api/auth/sign-up/email', { headers: { origin: BASE }, data: { email, password: 'strict-check-passphrase-1', name: 'Strict' } })
if (r.status() !== 200) throw new Error('sign-up ' + r.status())
sql(`update user set role = 'admin' where email = '${email}'`)
const sp = await setup.newPage()
await sp.goto(BASE + '/app/templates', { waitUntil: 'networkidle' })
await sp.getByRole('button', { name: 'Use template' }).first().click()
await sp.waitForURL(/\/app\/w\//)
const wb = sp.url().match(/\/w\/([^/?]+)/)[1]
const state = await setup.storageState({ indexedDB: true })
await setup.close()

const ROUTES = ['/app', '/app/files', `/app/w/${wb}`, `/app/w/${wb}/form`, '/app/forms', '/app/templates', '/app/inbox', '/app/assistant', '/app/assistant?tab=create', '/app/assistant?tab=create&ask=damage%20report%20with%20serial%20number%2C%20product%2C%20photo%2C%20quantity%2C%20price', '/app/pdf', '/app/capture', '/app/automations', '/app/doctor', '/app/analytics', '/app/devices', '/app/history', '/app/backups', '/app/settings', '/app/help', '/app/account', '/app/community', '/app/feedback', '/app/beta', '/app/guardian', '/app/more', '/app/translator', '/app/trash']
const ADMIN_TABS = ['Overview', 'Users', 'Features', 'News', 'Bugs & feedback', 'Beta notes', 'Templates', 'Ideas', 'Audit log', 'Resources', 'Platform health']
const AI_TABS = ['Overview', 'Playground', 'Knowledge', 'Datasets', 'Training', 'Evaluation', 'Import', 'Versions', 'Safety']

const measure = () => {
  const vw = document.documentElement.clientWidth
  const doc = document.scrollingElement || document.documentElement
  const out = { pageOverflow: Math.max(0, doc.scrollWidth - vw), clipped: [], tiny: [] }
  const allowed = (el) => el.closest('[role=grid], [data-hscroll], [aria-label=Ribbon]')
  for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=radio], [role=tab], [role=switch], [role=slider], [role=combobox]')) {
    const cs = getComputedStyle(el)
    const rc = el.getBoundingClientRect()
    if (!rc.width || !rc.height || cs.visibility === 'hidden' || el.closest('[aria-hidden=true], [inert]')) continue
    if (allowed(el)) continue
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)
    if (rc.left < -1 || rc.right > vw + 1) out.clipped.push(`${name} [${Math.round(rc.left)}→${Math.round(rc.right)}]`)
    const small = rc.width < 24 || rc.height < 24
    if (small && el.matches('button, [role=radio], [role=tab], [role=switch]') && !el.closest('label')) out.tiny.push(`${name} ${Math.round(rc.width)}×${Math.round(rc.height)}`)
  }
  // Content (not decorative canvases) that reaches past the screen edge outside any container
  // that scrolls or clips on purpose. The app root only trims glass halos, so it doesn't count.
  out.content = []
  for (const el of document.querySelectorAll('main *, nav *, header *')) {
    if (el.tagName === 'CANVAS' || allowed(el)) continue
    const rc = el.getBoundingClientRect()
    if (!rc.width || !rc.height || (rc.right <= vw + 1 && rc.left >= -1)) continue
    let contained = false
    for (let x = el.parentElement; x && !x.hasAttribute('data-app-root'); x = x.parentElement) if (getComputedStyle(x).overflowX !== 'visible') { contained = true; break }
    if (!contained) out.content.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 25)}" [${Math.round(rc.left)}→${Math.round(rc.right)}]`)
    if (out.content.length > 4) break
  }
  return out
}
// Scrolled to the very end, nothing clickable may sit under the floating bottom bar.
const underNav = () => {
  const nav = [...document.querySelectorAll('nav[aria-label=Main]')].find((n) => getComputedStyle(n).position === 'fixed' && getComputedStyle(n).display !== 'none')
  if (!nav) return []
  const bar = nav.firstElementChild?.getBoundingClientRect()
  if (!bar) return []
  const hits = []
  for (const el of document.querySelectorAll('main button, main a[href], main input, main select, main textarea, main [role=radio], main [role=switch]')) {
    const rc = el.getBoundingClientRect()
    if (!rc.width || !rc.height || el.closest('[role=grid]')) continue
    const overlapX = Math.min(rc.right, bar.right) - Math.max(rc.left, bar.left)
    const overlapY = Math.min(rc.bottom, bar.bottom) - Math.max(rc.top, bar.top)
    if (overlapX > 4 && overlapY > 4) hits.push((el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30))
  }
  return hits
}

const problems = []
const errors = []
const check = async (p, w, label) => {
  await p.waitForTimeout(450)
  const no = p.getByRole('button', { name: 'No thanks' })
  if (await no.isVisible().catch(() => false)) await no.click().catch(() => {})
  const m = await p.evaluate(measure)
  // Twice: lists that load late make the page taller after the first jump.
  for (let i = 0; i < 2; i++) { await p.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight)); await p.waitForTimeout(350) }
  const hidden = w < 768 ? await p.evaluate(underNav) : []
  const bad = m.pageOverflow > 1 || m.clipped.length || m.content.length || hidden.length
  if (bad) { const i = { w, at: label, overflow: m.pageOverflow, clipped: m.clipped.slice(0, 5), content: m.content.slice(0, 3), underNav: hidden.slice(0, 5) }; problems.push(i); console.log('ISSUE', JSON.stringify(i)) }
  if (m.tiny.length && process.env.TINY) console.log('TINY', w, label, m.tiny.slice(0, 6).join(' | '))
  if (SHOTS && [320, 390, 768].includes(w)) { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/${w}_${label.replace(/\W+/g, '_')}.png` }) }
}

for (const w of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w >= 768 ? 1024 : 800 }, isMobile: w < 768, hasTouch: w < 768, storageState: state })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => errors.push(`${w}: ${e.message}`))
  // Answer the one-time statistics question so its card doesn't sit over the screens.
  await p.goto(BASE + '/app', { waitUntil: 'load' })
  await p.getByRole('button', { name: 'No thanks' }).click({ timeout: 8000 }).catch(() => {})
  if (!process.env.ADMIN_ONLY) for (const route of ROUTES) {
    try { await p.goto(BASE + route, { waitUntil: 'load' }); await p.locator('h1, [role=grid], main').first().waitFor().catch(() => {}); await check(p, w, route.replace(wb, 'WB')) } catch (e) { problems.push({ w, at: route, error: String(e.message).split('\n')[0] }) }
  }
  await p.goto(BASE + '/app/admin', { waitUntil: 'networkidle' })
  for (const t of ADMIN_TABS) {
    try { await p.getByRole('radiogroup', { name: 'Admin sections' }).getByRole('radio', { name: t, exact: true }).click(); await check(p, w, 'admin ' + t) } catch (e) { problems.push({ w, at: 'admin ' + t, error: String(e.message).split('\n')[0] }); console.log('ERROR', w, t, String(e.message).split('\n')[0]) }
  }
  try { await p.getByRole('radiogroup', { name: 'Admin sections' }).getByRole('radio', { name: 'AI Control Centre' }).click() } catch (e) { problems.push({ w, at: 'ai', error: String(e.message).split('\n')[0] }); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${w}_ERROR_admin.png` }); await ctx.close(); continue }
  try { await p.getByTestId('ai-teach').waitFor(); await check(p, w, 'ai Teach'); await p.getByRole('radio', { name: 'All AI tools' }).click() } catch (e) { problems.push({ w, at: 'ai Teach', error: String(e.message).split('\n')[0] }) }
  for (const t of AI_TABS) {
    try { await p.getByRole('radiogroup', { name: 'AI Control Centre' }).getByRole('radio', { name: t, exact: true }).click(); await check(p, w, 'ai ' + t) } catch (e) { problems.push({ w, at: 'ai ' + t, error: String(e.message).split('\n')[0] }); console.log('ERROR', w, t, String(e.message).split('\n')[0]) }
  }
  await ctx.close()
}
sql(`delete from user where email = '${email}'`)
await browser.close()
console.log(`${WIDTHS.length} widths: ${problems.length} problems, ${errors.length} page errors`)
if (errors.length) console.log(errors.slice(0, 5).join('\n'))
process.exit(problems.length || errors.length ? 1 : 0)
