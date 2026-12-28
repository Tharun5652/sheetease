import { BadgeCheck, CloudOff, Download, KeyRound, LogOut, Mail, MonitorSmartphone, ShieldCheck, Sparkles, Trash2, UserRound } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GlassActionButton, GlassButton } from '@/components/liquid-glass'
import { GlassInput } from '@/components/shared/Input'
import { GlassSelect } from '@/components/shared/Select'
import { Switch } from '@/components/shared/Controls'
import { confirm } from '@/components/shared/Confirm'
import { notify } from '@/components/shared/notify'
import { Turnstile } from '@/components/shared/Turnstile'
import { PageHeader, Pill } from '@/components/shared/ui'
import { db } from '@/database/db'
import { localDay } from '@/database/repo'
import { api } from '@/services/api'
import { authClient, passwordSignIn, signOut, useAccount, type AccountUser } from '@/services/account'
import { prompt } from '@/components/shared/Prompt'
import { TwoStep } from './TwoStep'
import { setConsent, telemetryState } from '@/services/telemetry'
import { deliver } from '@/services/files'
import { resolvedTheme, useUI } from '@/store/ui'

const BENEFITS = [
  'Unlimited projects (guests keep 2 active)',
  'Sync your workbooks across phone and computer',
  'Share a workbook with your team',
  'Use your phone as an Excel remote',
  'Publish templates and vote on new features',
]

export function Github({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  )
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export function SignInPanel({ compact = false }: { compact?: boolean }) {
  const { config, status } = useAccount()
  const [mode, setMode] = useState<'in' | 'up'>('up')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const siteKey = config?.auth.turnstileSiteKey ?? null
  const refresh = useAccount((s) => s.refresh)
  const nav = useNavigate()

  if (status === 'no-backend') {
    return (
      <div className="panel p-5 text-[14px] text-muted">
        <CloudOff className="mb-2 size-6 text-accent" />
        This copy of SheetEase runs without the online service, so accounts aren’t available. Everything else works, and your projects stay on this device.
      </div>
    )
  }
  const social = async (provider: 'google' | 'github') => {
    setBusy(provider)
    const { error } = await authClient.signIn.social({ provider, callbackURL: `${location.origin}/app/account?welcome=1`, errorCallbackURL: `${location.origin}/app/account` })
    if (error) { notify.error('Could not continue', error.message ?? 'Please try again.'); setBusy(null) }
  }
  const submit = async () => {
    if (siteKey && !token) { notify.error('One more step', 'Please wait for the security check to finish.'); return }
    setBusy('email')
    const fetchOptions = token ? { headers: { 'x-captcha-response': token } } : undefined
    const res = mode === 'up'
      ? await authClient.signUp.email({ name: name.trim() || email.split('@')[0], email: email.trim(), password, fetchOptions })
      : await passwordSignIn(email.trim(), password, () => prompt({ title: 'Enter the code from your authenticator app', label: '6-digit code (or a backup code)', value: '' }), fetchOptions).then((r) => ({ error: r.ok ? null : { message: r.error } }))
    setBusy(null)
    setResetKey((k) => k + 1)
    if (res.error) { notify.error(mode === 'up' ? 'Could not create the account' : 'Could not sign in', res.error.message ?? 'Check your details and try again.'); return }
    await refresh()
    notify.success(mode === 'up' ? 'Your free account is ready' : 'Welcome back', 'Your projects on this device are all still here.')
    if (!compact) nav('/app/account')
  }
  const forgot = async () => {
    if (!email.includes('@')) { notify.error('Enter your email first'); return }
    const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${location.origin}/app/reset-password`, fetchOptions: token ? { headers: { 'x-captcha-response': token } } : undefined })
    setResetKey((k) => k + 1)
    if (error) notify.error('Could not send the email', error.message ?? '')
    else notify.success('Check your inbox', 'If that email has an account, a reset link is on its way.')
  }
  const loading = !config
  return (
    <div className="panel space-y-4 p-5">
      <div className="grid gap-2 sm:grid-cols-2">
        <GlassButton size="lg" className="w-full bg-[#FFFAF3] text-[#28090C] dark:bg-[#2f070b] dark:text-[#FFF0DC]" disabled={loading || !config?.auth.google || !!busy} icon={<GoogleMark />} onClick={() => social('google')}>
          {busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
        </GlassButton>
        <GlassButton size="lg" className="w-full bg-[#FFFAF3] text-[#28090C] dark:bg-[#2f070b] dark:text-[#FFF0DC]" disabled={loading || !config?.auth.github || !!busy} icon={<Github />} onClick={() => social('github')}>
          {busy === 'github' ? 'Opening GitHub…' : 'Continue with GitHub'}
        </GlassButton>
      </div>
      {config && (!config.auth.google || !config.auth.github) && <p className="text-[12px] text-faint">{[!config.auth.google && 'Google', !config.auth.github && 'GitHub'].filter(Boolean).join(' and ')} sign-in isn’t set up on this server yet.</p>}
      <div className="flex items-center gap-3 text-[12px] text-faint"><span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" /></div>
      <AdaptiveTabs<'up' | 'in'> aria-label="Account" size="md" value={mode} onValueChange={setMode} options={[{ value: 'up', label: 'Create account' }, { value: 'in', label: 'Sign in' }]} />
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        {mode === 'up' && <label className="block text-[14px] font-medium">Your name<input className="field mt-1.5" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
        <label className="block text-[14px] font-medium">Email<input className="field mt-1.5" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block text-[14px] font-medium">Password<input className="field mt-1.5" type="password" required minLength={10} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {mode === 'up' && <p className="text-[12px] text-faint">At least 10 characters. A short sentence is easy to remember and hard to guess.</p>}
        {siteKey && <Turnstile siteKey={siteKey} onToken={setToken} action={mode === 'up' ? 'sign-up' : 'sign-in'} resetKey={resetKey} />}
        <div className="flex flex-wrap items-center gap-3">
          <GlassButton type="submit" size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" disabled={loading || !!busy}>{busy === 'email' ? 'Please wait…' : mode === 'up' ? 'Create free account' : 'Sign in'}</GlassButton>
          {mode === 'in' && config?.auth.emailDelivery && <button type="button" className="text-[13px] text-accent underline-offset-2 hover:underline" onClick={forgot}>Forgot password?</button>}
        </div>
      </form>
      <p className="text-[12px] text-faint">Free forever. Signing in never uploads your projects: they stay on this device unless you turn on sync for a workbook.</p>
    </div>
  )
}

export default function Account() {
  const { user, status, refresh } = useAccount()
  useEffect(() => {
    void refresh()
    const p = new URLSearchParams(location.search)
    if (p.get('welcome')) notify.success('You’re signed in', 'Your projects on this device are all still here.')
    if (p.get('error')) notify.error('Sign-in did not finish', p.get('error')!.replace(/_/g, ' '))
  }, [refresh])
  if (status === 'loading' && !user) return <div className="max-w-3xl"><PageHeader eyebrow="Account" title="Your account" /><div className="panel h-40 animate-pulse" /></div>
  if (!user) return <GuestAccount />
  return <SignedIn user={user} />
}

function GuestAccount() {
  const [count, setCount] = useState(0)
  useEffect(() => void db.workbooks.filter((w) => !w.deletedAt).count().then(setCount), [])
  const limit = useAccount((s) => s.config?.guestProjectLimit ?? 2)
  const hasBackend = useAccount((s) => s.hasBackend)
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_420px]">
      <div className="space-y-5">
        <PageHeader eyebrow="Account" title="You’re using SheetEase as a guest" subtitle="Everything works without an account. A free account unlocks the rest — and keeps everything you’ve already made." />
        {hasBackend && <div className="panel p-5"><p className="text-[14px] text-muted">Active projects</p><p className="font-display text-[34px] font-bold">{count} <span className="text-[18px] text-faint">of {limit}</span></p></div>}
        <ul className="panel space-y-3 p-5">
          {BENEFITS.map((b) => <li key={b} className="flex items-start gap-3 text-[15px]"><Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />{b}</li>)}
        </ul>
        <p className="flex items-start gap-2 text-[13px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" /><span>Your workbooks, photos and notes are never uploaded by signing in. See <Link to="/docs" className="text-accent">what the account stores</Link>.</span></p>
      </div>
      <SignInPanel />
    </div>
  )
}

function SignedIn({ user }: { user: AccountUser }) {
  const theme = resolvedTheme(useUI((s) => s.theme))
  const config = useAccount((s) => s.config)
  const refresh = useAccount((s) => s.refresh)
  const [name, setName] = useState(user.name)
  const [business, setBusiness] = useState(user.businessName ?? '')
  const [language, setLanguage] = useState(user.language ?? useUI.getState().language)
  const [providers, setProviders] = useState<string[]>([])
  const [consent, setConsentState] = useState(telemetryState().consent === 'granted')
  const [pw, setPw] = useState({ current: '', next: '' })
  const nav = useNavigate()
  useEffect(() => void authClient.listAccounts().then((r) => setProviders((r.data ?? []).map((a: { providerId: string }) => a.providerId))), [])
  const hasPassword = providers.includes('credential')

  const saveProfile = async () => {
    const { error } = await authClient.updateUser({ name: name.trim() || user.name, businessName: business.trim() || null, language } as never)
    if (error) throw new Error(error.message)
    if (language === 'en' || language === 'hi' || language === 'kn') useUI.getState().set({ language })
    await refresh()
  }
  const link = async (provider: 'google' | 'github') => {
    const { error } = await authClient.linkSocial({ provider, callbackURL: `${location.origin}/app/account` })
    if (error) notify.error('Could not connect', error.message ?? '')
  }
  const changePassword = async () => {
    if (pw.next.length < 10) { notify.error('Choose a longer password', 'At least 10 characters.'); return }
    const { error } = await authClient.changePassword({ currentPassword: pw.current, newPassword: pw.next, revokeOtherSessions: true })
    if (error) notify.error('Password not changed', error.message ?? '')
    else { notify.success('Password changed', 'Other devices were signed out.'); setPw({ current: '', next: '' }) }
  }
  const otherDevices = async () => {
    const { error } = await authClient.revokeOtherSessions()
    if (error) notify.error('Could not sign out other devices', error.message ?? '')
    else notify.success('Signed out everywhere else')
  }
  const exportData = async () => {
    const data = await api('/me/export')
    await deliver(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `SheetEase account data ${localDay()}.json`)
  }
  const del = async () => {
    const ok = await confirm({ title: 'Delete your SheetEase account?', message: 'Your account, synced copies of workbooks, shared-workbook access and votes are deleted from the server. Projects on this device are kept. This can’t be undone.', confirmLabel: 'Delete account', slide: true })
    if (!ok) return
    let password: string | undefined
    if (hasPassword) {

      password = (await prompt({ title: 'Confirm with your password', label: 'Password', value: '', type: 'password' })) ?? undefined
      if (!password) return
    }
    const { error } = await authClient.deleteUser(password ? { password } : {})
    if (error) { notify.error('Account not deleted', error.message?.includes('fresh') || error.status === 403 ? 'For safety, sign out and sign in again, then delete within a few minutes.' : (error.message ?? '')); return }
    await refresh()
    notify.success('Your account was deleted', 'Your projects are still on this device.')
    nav('/app')
  }
  const toggleConsent = async (v: boolean) => { setConsentState(v); await setConsent(v); notify.success(v ? 'Thanks for helping improve SheetEase' : 'Usage statistics turned off', v ? 'Only anonymous counts are shared.' : 'The server copy was deleted.') }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader eyebrow="Account" title={`Hello, ${user.name.split(' ')[0]}`} subtitle="Your projects stay on this device. This page manages your free SheetEase account." actions={user.role === 'admin' ? <Link to="/app/admin" className="btn-plain bg-primary !text-primary-ink"><ShieldCheck className="size-4" /> Super Admin</Link> : undefined} />
      <section className="panel space-y-4 p-5">
        <div className="flex items-center gap-4">
          {user.image ? <img src={user.image} alt="" className="size-14 rounded-full object-cover" referrerPolicy="no-referrer" /> : <span className="grid size-14 place-items-center rounded-full bg-primary text-[22px] font-bold text-primary-ink">{user.name.slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0">
            <p className="truncate font-semibold">{user.email}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {user.emailVerified ? <Pill tone="good"><BadgeCheck className="size-3.5" /> Verified</Pill> : <Pill tone="warn">Email not verified</Pill>}
              {user.role === 'admin' && <Pill tone="brand">Super Admin</Pill>}
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[14px] font-medium">Name<GlassInput className="mt-1.5" value={name} onValueChange={(v: string) => setName(v)} aria-label="Name" /></label>
          <label className="text-[14px] font-medium">Business or school (optional)<GlassInput className="mt-1.5" value={business} onValueChange={(v: string) => setBusiness(v)} aria-label="Business or school" /></label>
        </div>
        <GlassSelect label="Preferred language" className="w-full sm:w-72" value={language} onValueChange={(v) => v && setLanguage(v)} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिंदी (Hindi)' }, { value: 'kn', label: 'ಕನ್ನಡ (Kannada)' }]} />
        <GlassActionButton size="md" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" pendingLabel="Saving" successLabel="Saved" onAction={saveProfile}>Save profile</GlassActionButton>
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="size-4 text-accent" /> Sign-in methods</h2>
        <div className="flex flex-wrap gap-2">
          {providers.map((p) => <Pill key={p} tone="neutral">{p === 'credential' ? <><Mail className="size-3.5" /> Email and password</> : p === 'google' ? <><GoogleMark /> Google</> : p === 'github' ? <><Github className="size-3.5" /> GitHub</> : p}</Pill>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {config?.auth.google && !providers.includes('google') && <button className="btn-plain border border-line" onClick={() => link('google')}><GoogleMark /> Connect Google</button>}
          {config?.auth.github && !providers.includes('github') && <button className="btn-plain border border-line" onClick={() => link('github')}><Github className="size-4" /> Connect GitHub</button>}
        </div>
        {hasPassword && (
          <form className="grid gap-2 pt-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); void changePassword() }}>
            <input className="field" type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} aria-label="Current password" />
            <input className="field" type="password" placeholder="New password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} aria-label="New password" />
            <button className="btn-plain border border-line" type="submit">Change password</button>
          </form>
        )}
        {hasPassword && <TwoStep enabled={!!user.twoFactorEnabled} />}
        <div className="flex flex-wrap gap-2 pt-1">
          <button className="btn-plain border border-line" onClick={otherDevices}><MonitorSmartphone className="size-4" /> Sign out other devices</button>
          <button className="btn-plain border border-line" onClick={async () => { await signOut(); notify.success('Signed out', 'Your projects are still on this device.') }}><LogOut className="size-4" /> Sign out</button>
        </div>
      </section>

      <section className="panel space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><UserRound className="size-4 text-accent" /> Privacy</h2>
        <Switch theme={theme} label="Share anonymous usage statistics" description="Counts such as “2 Excel exports today” and your project count. Never file names, records, photos or what you type." checked={consent} onChange={(v) => void toggleConsent(v)} color="#790B13" />
        <div className="flex flex-wrap gap-2">
          <button className="btn-plain border border-line" onClick={exportData}><Download className="size-4" /> Download my account data</button>
          <button className="btn-plain text-danger" onClick={del}><Trash2 className="size-4" /> Delete account</button>
        </div>
      </section>
    </div>
  )
}
