// Read-mostly checks against the live site that are safe to run any time: they never change
// switches, limits or real accounts. One throwaway account is created and deleted.
// API=https://… ORIGIN=https://… D1_REMOTE=1 node test/live.mjs  (deleting needs a D1 token)
import { execSync } from 'node:child_process'
import { createHmac } from 'node:crypto'

const BASE = process.env.API ?? 'https://sheetease.sheetease.workers.dev'
const ORIGIN = process.env.ORIGIN ?? BASE
let passed = 0, failed = 0
const ok = (name, cond, extra = '') => { if (cond) { passed++; console.log('PASS', name) } else { failed++; console.log('FAIL', name, extra) } }
function client() {
  const jar = new Map()
  const f = async (path, opts = {}) => {
    const headers = { origin: ORIGIN, ...(opts.body ? { 'content-type': 'application/json' } : {}) }
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(BASE + path, { ...opts, headers, redirect: 'manual' })
    for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); if (v) jar.set(k, v); else jar.delete(k) }
    const text = await res.text(); let body = null; try { body = JSON.parse(text) } catch { body = text || null }
    return { status: res.status, body, headers: res.headers }
  }
  return { f, json: (path, method, data) => f(path, { method, body: JSON.stringify(data) }) }
}
const totp = (secret) => {
  const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''
  for (const ch of secret.replace(/=+$/, '').toUpperCase()) bits += a.indexOf(ch).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac('sha1', key).update(c).digest(); const o = h[h.length - 1] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

const G = client()
let r = await G.f('/api/health'); ok('health', r.status === 200 && r.body.ok === true)
r = await G.f('/api/config'); ok('config has the assistant switch', r.status === 200 && 'ai-assistant' in (r.body.flags ?? {}), JSON.stringify(r.body?.flags))
r = await G.f('/api/ai/knowledge'); ok('published knowledge is public and read-only', r.status === 200 && Array.isArray(r.body.entries))
for (const p of ['/api/admin/overview', '/api/admin/ai/overview', '/api/admin/ai/examples', '/api/admin/users']) { r = await G.f(p); ok(`guest refused: ${p}`, r.status === 401) }
r = await G.f('/'); ok('app headers: CSP and frame denial', /frame-ancestors 'none'/.test(r.headers.get('content-security-policy') ?? '') || r.headers.get('x-frame-options') === 'DENY')

const U = client(), email = `live${Date.now()}@test.local`, pw = 'live-check-passphrase-7'
r = await U.json('/api/auth/sign-up/email', 'POST', { email, password: pw, name: 'Live check' }); ok('sign-up', r.status === 200, JSON.stringify(r.body))
for (const [p, m] of [['/api/admin/ai/overview', 'GET'], ['/api/admin/ai/examples', 'POST'], ['/api/admin/flags/ai-assistant', 'PUT']]) { r = await U.f(p, { method: m, ...(m !== 'GET' ? { body: '{}' } : {}) }); ok(`normal user refused: ${m} ${p}`, r.status === 403) }
r = await U.json('/api/auth/two-factor/enable', 'POST', { password: pw })
const secret = r.body?.totpURI ? new URL(r.body.totpURI).searchParams.get('secret') : null
ok('two-step sign-in can be turned on', !!secret && r.body.backupCodes?.length === 8, JSON.stringify(r.body))
r = await U.json('/api/auth/two-factor/verify-totp', 'POST', { code: totp(secret) }); ok('authenticator code accepted', r.status === 200, JSON.stringify(r.body))
const U2 = client()
r = await U2.json('/api/auth/sign-in/email', 'POST', { email, password: pw }); ok('password alone no longer signs in', r.body?.twoFactorRedirect === true, JSON.stringify(r.body))
r = await U2.f('/api/me'); ok('no session before the code', r.status === 401)
r = await U2.json('/api/auth/two-factor/verify-totp', 'POST', { code: totp(secret) }); r = await U2.f('/api/me')
ok('code completes sign-in', r.status === 200 && r.body.twoFactorEnabled === true, JSON.stringify(r.body))
r = await U2.json('/api/account/delete', 'POST', {})
if (process.env.D1_REMOTE) execSync(`npx wrangler d1 execute sheetease --remote --command ${JSON.stringify(`delete from user where email = '${email}'`)}`, { stdio: 'pipe', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
