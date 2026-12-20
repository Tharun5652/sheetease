import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { bodyLimit } from 'hono/body-limit'
import type { Env } from './env'
import { adminRoutes, cleanup } from './routes/admin'
import { publicRoutes } from './routes/public'
import { remoteRoutes } from './routes/remote'
import { syncRoutes } from './routes/sync'
import { signInWithLockout } from './lockout'
import { type AppEnv, costShield, withSession } from './util'

const app = new Hono<AppEnv>()

app.use('/api/*', secureHeaders({ crossOriginResourcePolicy: 'same-origin' }))
app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: 'Request too large' }, 413) }))
app.use('/api/*', async (c, next) => {
  // Same-origin API: reject cross-site writes (Better Auth also checks origins for its own routes).
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !c.req.path.startsWith('/api/auth/')) {
    const origin = c.req.header('origin')
    const allowed = [c.env.BETTER_AUTH_URL, ...(c.env.TRUSTED_ORIGINS ?? '').split(',').map((s) => s.trim())].filter(Boolean)
    if (origin && !allowed.includes(origin)) return c.json({ error: 'Cross-site request blocked' }, 403)
  }
  await next()
  c.header('cache-control', 'no-store')
})
app.use('/api/*', withSession)

for (const path of ['/api/sync/*', '/api/remote/*', '/api/feedback', '/api/telemetry', '/api/templates', '/api/templates/*', '/api/feature-requests', '/api/feature-requests/*']) app.use(path, costShield)

app.post('/api/auth/sign-in/email', signInWithLockout)
app.on(['GET', 'POST'], '/api/auth/*', (c) => c.get('auth').handler(c.req.raw))
app.route('/api', publicRoutes)
app.route('/api/admin', adminRoutes)
app.route('/api/sync', syncRoutes)
app.route('/api/remote', remoteRoutes)
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))
app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'Something went wrong on the server.' }, 500)
})

// Everything else is the app itself (static assets with single-page fallback).
app.all('*', (c) => (c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.text('Not found', 404)))

export default {
  fetch: app.fetch,
  scheduled: async (_e: ScheduledController, env: Env) => {
    await cleanup(env)
    await env.DB.prepare("insert into platform_counter (day, key, n) values ('last', 'cron', ?) on conflict(day, key) do update set n = excluded.n").bind(Date.now()).run()
  },
} satisfies ExportedHandler<Env>
