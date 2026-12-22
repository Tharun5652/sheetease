// Accounts, server configuration and the guest project limit.
// SheetEase works without an account: guests keep up to GUEST_LIMIT active projects on the device.
// A free account unlocks unlimited projects, sync, sharing, the phone remote and community publishing.
// Projects always stay on the device; signing in or out never deletes them.
import { createAuthClient } from 'better-auth/react'
import { twoFactorClient } from 'better-auth/client/plugins'
import { create } from 'zustand'
import { db } from '@/database/db'
import { api } from './api'

export type Role = 'guest' | 'user' | 'admin'
export interface Flag { enabled: boolean; audience: string; message: string | null; allowed: boolean }
export interface ServerConfig {
  auth: { google: boolean; github: boolean; email: boolean; emailDelivery: boolean; turnstileSiteKey: string | null }
  role: Role
  guestProjectLimit: number
  flags: Record<string, Flag>
  announcements: { id: string; title: string; body: string; tone: 'info' | 'success' | 'warning' }[]
}
export interface AccountUser { id: string; name: string; email: string; image?: string | null; emailVerified: boolean; role?: string | null; businessName?: string | null; language?: string | null; twoFactorEnabled?: boolean }

export const authClient = createAuthClient({ baseURL: (import.meta.env.VITE_API_BASE || location.origin) + '/api/auth', plugins: [twoFactorClient()] })

const CACHE = 'sheetease.account'
type Cached = { hasBackend: boolean; user: AccountUser | null; config: ServerConfig | null }
const readCache = (): Cached => { try { return { hasBackend: false, user: null, config: null, ...JSON.parse(localStorage.getItem(CACHE) ?? '{}') } } catch { return { hasBackend: false, user: null, config: null } } }

interface AccountState extends Cached {
  status: 'loading' | 'ready' | 'offline' | 'no-backend'
  refresh: () => Promise<void>
}

export const useAccount = create<AccountState>((set) => ({
  ...readCache(),
  status: 'loading',
  refresh: async () => {
    try {
      const [config, session] = await Promise.all([
        api<ServerConfig>('/config'),
        // undefined = the check itself failed (busy server, flaky network): that is not a sign-out,
        // so the account already known on this device stays signed in until the next check.
        authClient.getSession().then((r) => (r.error ? undefined : ((r.data?.user as AccountUser | undefined) ?? null))).catch(() => undefined),
      ])
      const user = session === undefined ? (useAccount.getState().user ?? readCache().user ?? null) : session
      const next = { hasBackend: true, user, config }
      localStorage.setItem(CACHE, JSON.stringify(next))
      set({ ...next, status: 'ready' })
    } catch {
      const c = readCache()
      set({ ...c, status: c.hasBackend ? 'offline' : 'no-backend' })
    }
  },
}))

export const roleOf = (s: Pick<AccountState, 'user'>): Role => (!s.user ? 'guest' : s.user.role === 'admin' ? 'admin' : 'user')
export const isGuest = () => {
  const s = useAccount.getState()
  // A copy of SheetEase deployed without the API has no accounts, so no limit applies.
  return s.hasBackend && !s.user
}
/** Is a server feature available to this person right now? */
export function featureAllowed(key: string) {
  const s = useAccount.getState()
  const f = s.config?.flags?.[key]
  return f ? f.allowed : false
}
export function featureState(key: string): { allowed: boolean; reason: string | null } {
  const s = useAccount.getState()
  if (!s.hasBackend) return { allowed: false, reason: 'This feature needs the SheetEase online service, which this copy is not connected to.' }
  const f = s.config?.flags?.[key]
  if (!f) return { allowed: false, reason: 'Connect to the internet to use this.' }
  if (!f.enabled) return { allowed: false, reason: f.message ?? 'This feature is switched off right now.' }
  if (!f.allowed) return { allowed: false, reason: f.audience === 'registered' ? 'Create a free account to use this. Your projects stay on this device.' : 'Not available for your account.' }
  return { allowed: true, reason: null }
}

/**
 * For features that run on the device: blocked only when the Super Admin switched them off (or
 * limited them). Offline, or without the online service, they always work.
 */
export function clientFeatureBlocked(key: string): string | null {
  const s = useAccount.getState()
  if (!s.hasBackend) return null
  const f = s.config?.flags?.[key]
  if (!f) return null
  if (!f.enabled) return f.message ?? 'This feature is switched off right now.'
  if (!f.allowed) return f.audience === 'registered' ? 'Create a free account to use this. Your projects stay on this device.' : 'Not available for your account.'
  return null
}

export const GUEST_LIMIT_EVENT = 'sheetease:guest-limit'
export class GuestLimitError extends Error {
  constructor(limit: number) { super(`Guests can keep ${limit} active projects. Create a free account to unlock unlimited projects — everything you made stays.`) }
}

/** Call before anything creates or restores a workbook. */
export async function ensureProjectSlot() {
  if (!isGuest()) return
  const limit = useAccount.getState().config?.guestProjectLimit ?? 2
  const active = await db.workbooks.filter((w) => !w.deletedAt).count()
  if (active >= limit) {
    window.dispatchEvent(new CustomEvent(GUEST_LIMIT_EVENT, { detail: { limit, active } }))
    throw new GuestLimitError(limit)
  }
}

export async function signOut() {
  await authClient.signOut().catch(() => {})
  await useAccount.getState().refresh()
}

/**
 * Signs in with a password and, when the account uses an authenticator app, asks for its code.
 * Used by the sign-in form and to confirm sensitive Super Admin actions.
 */
export async function passwordSignIn(email: string, password: string, askCode: () => Promise<string | null>, fetchOptions?: { headers: Record<string, string> }): Promise<{ ok: boolean; error?: string }> {
  const res = await authClient.signIn.email({ email, password, fetchOptions })
  if (res.error) return { ok: false, error: res.error.message ?? 'Check your details and try again.' }
  if ((res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
    const code = (await askCode())?.replace(/\s+/g, '')
    if (!code) return { ok: false, error: 'Sign-in cancelled.' }
    const v = /^\d{6}$/.test(code) ? await authClient.twoFactor.verifyTotp({ code, trustDevice: false }) : await authClient.twoFactor.verifyBackupCode({ code })
    if (v.error) return { ok: false, error: v.error.message ?? 'That code didn’t work. Try the next one from your app.' }
  }
  return { ok: true }
}
