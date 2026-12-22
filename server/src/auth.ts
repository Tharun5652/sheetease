import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin, captcha, twoFactor } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import type { Env } from './env'
import * as schema from './schema'

export const db = (env: Env) => drizzle(env.DB, { schema })

const superAdmins = (env: Env) => (env.SUPER_ADMIN_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)

async function sendEmail(env: Env, to: string, subject: string, text: string) {
  if (!env.RESEND_API_KEY) throw new Error('Email is not configured on this server.')
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM ?? 'SheetEase <onboarding@resend.dev>', to, subject, text }),
  })
  if (!res.ok) throw new Error(`Email failed (${res.status})`)
}

export function createAuth(env: Env) {
  const d = db(env)
  const social: Record<string, { clientId: string; clientSecret: string }> = {}
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) social.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) social.github = { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET }
  const emailOn = !!env.RESEND_API_KEY

  /**
   * Promote configured Super Admin emails only for a provider-verified identity: the account must
   * have a Google or GitHub sign-in with that email, and no password sign-in that was set up before
   * it (which could be someone who registered the address first, hoping it would be promoted).
   */
  const promote = async (u: { id: string; email: string; emailVerified: boolean; role?: string | null }) => {
    if (!u.emailVerified || u.role === 'admin' || !superAdmins(env).includes(u.email.toLowerCase())) return
    const accounts = await d.select({ providerId: schema.account.providerId, createdAt: schema.account.createdAt }).from(schema.account).where(eq(schema.account.userId, u.id))
    const oauth = accounts.filter((a) => a.providerId === 'google' || a.providerId === 'github').sort((a, b) => +a.createdAt - +b.createdAt)[0]
    if (!oauth) return
    const earlierPassword = accounts.some((a) => a.providerId === 'credential' && +a.createdAt < +oauth.createdAt)
    if (earlierPassword) {
      console.warn('Super Admin promotion skipped: a password sign-in existed before the verified provider was linked')
      return
    }
    await d.update(schema.user).set({ role: 'admin' }).where(eq(schema.user.id, u.id))
  }

  return betterAuth({
    appName: 'SheetEase',
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.BETTER_AUTH_URL, ...(env.TRUSTED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)],
    database: drizzleAdapter(d, {
      provider: 'sqlite',
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, rateLimit: schema.rateLimit, twoFactor: schema.twoFactor },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
      ...(emailOn ? { sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => sendEmail(env, user.email, 'Reset your SheetEase password', `Open this link to choose a new password:\n\n${url}\n\nIf you didn't ask for this, ignore this email.`) } : {}),
    },
    emailVerification: emailOn
      ? { sendOnSignUp: true, sendVerificationEmail: async ({ user, url }: { user: { email: string }; url: string }) => sendEmail(env, user.email, 'Confirm your SheetEase email', `Confirm your email address:\n\n${url}`) }
      : undefined,
    socialProviders: social,
    account: { accountLinking: { enabled: true, trustedProviders: ['google', 'github'] } },
    user: {
      additionalFields: {
        businessName: { type: 'string', required: false, input: true },
        language: { type: 'string', required: false, input: true },
      },
      deleteUser: {
        enabled: true,
        // Workbooks the person synced, their votes and memberships cascade with the user row.
        // Feedback and templates they wrote stay, without their name.
        beforeDelete: async (u) => {
          await d.update(schema.communityTemplate).set({ authorName: null }).where(eq(schema.communityTemplate.authorId, u.id))
          await d.delete(schema.workbookMember).where(eq(schema.workbookMember.email, u.email.toLowerCase()))
        },
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    // Reading the session isn't limited: every page load asks for it, and a refusal made the app
    // look signed out after about 60 page loads a minute. Each limited call also costs a D1 write.
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 60, customRules: { '/get-session': false, '/sign-in/email': { window: 60, max: 8 }, '/sign-up/email': { window: 300, max: 5 }, '/request-password-reset': { window: 300, max: 3 } } },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] }, cookiePrefix: 'sheetease', useSecureCookies: env.BETTER_AUTH_URL.startsWith('https://') },
    databaseHooks: {
      user: {
        create: {
          before: async (u) => {
            // The Super Admin can pause new registrations from Feature controls.
            const [flag] = await d.select().from(schema.featureFlag).where(eq(schema.featureFlag.key, 'registration'))
            if (flag && !flag.enabled && !superAdmins(env).includes(String(u.email).toLowerCase())) throw new APIError('FORBIDDEN', { message: flag.message ?? 'New registrations are paused right now. Please try again later.' })
            return { data: u }
          },
          after: async (u) => promote(u as never),
        },
      },
      session: {
        create: {
          after: async (s) => {
            const [u] = await d.select().from(schema.user).where(eq(schema.user.id, s.userId))
            if (u) await promote(u)
          },
        },
      },
    },
    plugins: [
      admin({ adminRoles: ['admin'], defaultRole: 'user', bannedUserMessage: 'This account is suspended. Contact the SheetEase team if you think this is a mistake.' }),
      // Authenticator-app codes as a second step at sign-in (optional for everyone, recommended for Super Admins).
      twoFactor({ issuer: 'SheetEase', backupCodeOptions: { amount: 8, length: 10 } }),
      ...(env.TURNSTILE_SECRET_KEY ? [captcha({ provider: 'cloudflare-turnstile', secretKey: env.TURNSTILE_SECRET_KEY, endpoints: ['/sign-up/email', '/sign-in/email', '/request-password-reset'] })] : []),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>
