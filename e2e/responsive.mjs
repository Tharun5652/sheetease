// Responsive audit: every screen at phone, tablet and desktop widths (portrait and landscape).
// Fails when the page scrolls sideways or a visible element pokes out of the viewport (outside
// containers that are meant to scroll, like the spreadsheet grid). SHOTS=dir saves screenshots.
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787'
const SHOTS = process.env.SHOTS
const WIDTHS = (process.env.WIDTHS ?? '320,360,375,390,393,414,430,480,768,1024,1366').split(',').map(Number)
const LANDSCAPE = [[844, 390], [932, 430]]
const ROUTES = ['/', '/app', '/app/files', 'WB', 'WB/form', '/app/forms', '/app/templates', '/app/inbox', '/app/assistant', '/app/capture', '/app/automations', '/app/doctor', '/app/analytics', '/app/devices', '/app/history', '/app/backups', '/app/settings', '/app/help', '/app/account', '/app/community', '/app/feedback', '/app/beta', '/app/guardian', '/app/admin', '/app/translator', '/app/more', '/remote']

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const issues = []
const errors = []

async function context(width, height) {
  const mobile = width < 900
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: SHOTS ? 2 : 1 })
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('sheetease.ui')) localStorage.setItem('sheetease.ui', JSON.stringify({ state: { onboarded: true }, version: 0 }))
  })
  return ctx
}

// One workbook to open in the editor and the form.
const setup = await context(1366, 860)
const sp = await setup.newPage()
await sp.goto(BASE + '/app/templates', { waitUntil: 'networkidle' })
await sp.getByRole('button', { name: 'Use template' }).first().click()
await sp.waitForURL(/\/app\/w\//)
const wb = sp.url().match(/\/w\/([^/?]+)/)[1]
// indexedDB: true carries the workbook itself into every later context (it lives in IndexedDB).
const state = await setup.storageState({ indexedDB: true })
await setup.close()

const measure = () => {
  const vw = window.innerWidth
  const doc = document.scrollingElement || document.documentElement
  const out = { pageOverflow: Math.max(0, doc.scrollWidth - vw), offenders: [] }
  const scrollsX = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const cs = getComputedStyle(e); if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && e !== document.body && e !== document.documentElement) return true } return false }
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    // Liquid Glass refraction canvases are drawn slightly larger than their control on purpose and never take clicks; real overflow still shows up as pageOverflow.
    if (el.tagName === 'CANVAS' && getComputedStyle(el).pointerEvents === 'none') continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed' && r.right <= vw + 1) continue
    if ((r.right > vw + 1 || r.left < -1) && !scrollsX(el)) {
      out.offenders.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ').slice(0, 3).join('.')} [${Math.round(r.left)}→${Math.round(r.right)}] "${(el.textContent || '').trim().slice(0, 30)}"`)
      if (out.offenders.length > 4) break
    }
  }
  return out
}

const sizes = [...WIDTHS.map((w) => [w, w >= 1024 ? 860 : w >= 768 ? 1024 : 780]), ...(process.env.WIDTHS ? [] : LANDSCAPE)]
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, storageState: state })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`${w}px: ${e.message}`))
  for (const route of ROUTES) {
    const path = route.startsWith('WB') ? `/app/w/${wb}${route.slice(2)}` : route
    try {
      await p.goto(BASE + path, { waitUntil: 'load', timeout: 30000 })
      await p.locator('h1, [role=grid], main').first().waitFor({ timeout: 10000 }).catch(() => {})
      await p.waitForTimeout(600)
      if (route.startsWith('WB') && await p.getByText('This workbook isn’t here').count()) throw new Error('workbook missing in this context')
      const m = await p.evaluate(measure)
      if (m.pageOverflow > 1 || m.offenders.length) { const i = { size: `${w}x${h}`, path: route, overflow: m.pageOverflow, offenders: m.offenders }; issues.push(i); console.log('ISSUE', JSON.stringify(i)) }
      if (SHOTS && [320, 390, 768, 1366, 844].includes(w)) await p.screenshot({ path: `${SHOTS}/${w}x${h}${route.replace(/\W+/g, '_') || '_home'}.png` })
    } catch (e) { const i = { size: `${w}x${h}`, path: route, error: String(e.message).split('\n')[0] }; issues.push(i); console.log('ISSUE', JSON.stringify(i)) }
  }
  await ctx.close()
}
await browser.close()

for (const e of [...new Set(errors)].slice(0, 10)) console.log('PAGE ERROR', e)
console.log(`${sizes.length} sizes × ${ROUTES.length} screens: ${issues.length} issues, ${errors.length} page errors`)
process.exit(issues.length || errors.length ? 1 : 0)
