// Two-step sign-in with an authenticator app (TOTP), from Better Auth's two-factor plugin.
// Recommended for Super Admins. Backup codes are shown once; only hashes are kept on the server.
import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { prompt } from '@/components/shared/Prompt'
import { notify } from '@/components/shared/notify'
import { Pill } from '@/components/shared/ui'
import { authClient, useAccount } from '@/services/account'

export function TwoStep({ enabled }: { enabled: boolean }) {
  const [setup, setSetup] = useState<{ uri: string; secret: string; qr: string; backup: string[] } | null>(null)
  const [code, setCode] = useState('')
  const refresh = useAccount((s) => s.refresh)
  const start = async () => {
    const password = await prompt({ title: 'Confirm with your password', label: 'Password', value: '', type: 'password' })
    if (!password) return
    const { data, error } = await authClient.twoFactor.enable({ password, issuer: 'SheetEase' })
    if (error || !data || data.method !== 'totp') { notify.error('Could not start', error?.message ?? ''); return }
    const { toDataURL } = await import('qrcode')
    const secret = new URL(data.totpURI).searchParams.get('secret') ?? ''
    setSetup({ uri: data.totpURI, secret, qr: await toDataURL(data.totpURI, { margin: 1, width: 200 }), backup: data.backupCodes })
  }
  const verify = async () => {
    const { error } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s+/g, '') })
    if (error) { notify.error('That code didn’t work', 'Check the time on your phone and try the next code.'); return }
    setSetup(null); setCode(''); notify.success('Two-step sign-in is on', 'You’ll be asked for a code from your app when you sign in.'); await refresh()
  }
  const disable = async () => {
    const password = await prompt({ title: 'Turn off two-step sign-in?', label: 'Password', value: '', type: 'password' })
    if (!password) return
    const { error } = await authClient.twoFactor.disable({ password })
    if (error) notify.error('Not changed', error.message ?? ''); else { notify.success('Two-step sign-in is off'); await refresh() }
  }
  return (
    <div className="space-y-2 rounded-2xl border border-line p-3 text-[14px]" data-testid="two-step">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="size-4 text-accent" /><b>Two-step sign-in</b>
        <Pill tone={enabled ? 'good' : 'neutral'}>{enabled ? 'On' : 'Off'}</Pill>
      </div>
      <p className="text-muted">Asks for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 2FAS…) after your password. Strongly recommended for Super Admin accounts.</p>
      {!setup && <button className="btn-plain border border-line" onClick={() => void (enabled ? disable() : start())}>{enabled ? 'Turn off' : 'Turn on'}</button>}
      {setup && (
        <div className="space-y-2">
          <p>1. Scan this with your authenticator app, or type the key.</p>
          <img src={setup.qr} alt="QR code for your authenticator app" className="size-44 rounded-xl bg-white p-1" />
          <code className="block break-all rounded-lg bg-fg/5 p-2 text-[13px]" data-testid="two-step-secret">{setup.secret}</code>
          <p>2. Save these backup codes somewhere safe. Each works once if you lose your phone. They are not shown again.</p>
          <code className="block rounded-lg bg-fg/5 p-2 text-[13px] leading-6">{setup.backup.join('  ')}</code>
          <p>3. Enter the 6-digit code your app shows now.</p>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void verify() }}>
            <input className="field !w-40" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Code from your app" />
            <button className="btn-plain border border-line" type="submit">Turn on</button>
            <button className="btn-plain" type="button" onClick={() => setSetup(null)}>Cancel</button>
          </form>
        </div>
      )}
    </div>
  )
}
