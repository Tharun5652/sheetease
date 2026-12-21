// Confirms an owner set-up code and makes that account the first Super Admin.
// The owner signs in on the live site, opens /app/admin and presses "Get a set-up code".
// Then, from server/:  npm run admin:claim -- ABCDE-FGHJK          (add --local for wrangler dev)
// Needs wrangler to be signed in to the Cloudflare account (npx wrangler login, or CLOUDFLARE_API_TOKEN).
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const local = args.includes('--local')
const code = (args.find((a) => !a.startsWith('--')) ?? '').trim().toUpperCase()
if (!/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/.test(code)) {
  console.error('Usage: npm run admin:claim -- ABCDE-FGHJK [--local]')
  process.exit(1)
}
const run = (sql) => {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'sheetease', local ? '--local' : '--remote', '--json', '--command', sql], { encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
  return JSON.parse(out)[0]
}
const now = Date.now()
const found = run(`select substr(identifier, 13) as id from verification where identifier like 'admin-claim:%' and value = '${code}' and expires_at > ${now}`).results
if (found.length !== 1) { console.error('That code is unknown or has expired. Ask for a new one on /app/admin.'); process.exit(1) }
if (run("select count(*) as n from user where role = 'admin'").results[0].n > 0) { console.error('A Super Admin already exists. Make further admins from the admin panel.'); process.exit(1) }
const id = String(found[0].id).replace(/[^A-Za-z0-9_-]/g, '')
const u = run(`select name, email from user where id = '${id}' and (banned is null or banned = 0)`).results[0]
if (!u) { console.error('That account no longer exists or is suspended.'); process.exit(1) }
run(`update user set role = 'admin', updated_at = ${now} where id = '${id}'`)
run(`insert into audit_log (id, actor_id, actor_email, action, target, detail, at) values ('al_claim_${now}', null, null, 'admin.owner-claim', '${id}', '{"via":"set-up code"}', ${now})`)
run(`delete from verification where identifier = 'admin-claim:${id}'`)
console.log(`Done: ${u.name || 'that account'} is now the Super Admin. Reload /app/admin.`)
