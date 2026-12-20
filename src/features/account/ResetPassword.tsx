import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GlassButton } from '@/components/liquid-glass'
import { notify } from '@/components/shared/notify'
import { PageHeader } from '@/components/shared/ui'
import { authClient } from '@/services/account'

export default function ResetPassword() {
  const token = new URLSearchParams(location.search).get('token')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const save = async () => {
    if (!token) return
    if (pw.length < 10) { notify.error('Choose a longer password', 'At least 10 characters.'); return }
    setBusy(true)
    const { error } = await authClient.resetPassword({ newPassword: pw, token })
    setBusy(false)
    if (error) { notify.error('Password not changed', error.message ?? 'The link may have expired. Ask for a new one.'); return }
    notify.success('Password changed', 'Sign in with your new password.')
    nav('/app/account')
  }
  return (
    <div className="max-w-md space-y-5">
      <PageHeader eyebrow="Account" title="Choose a new password" />
      {!token ? <p className="panel p-5 text-[14px] text-muted">This link is incomplete. Ask for a new reset email from the sign-in screen.</p> : (
        <form className="panel space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <label className="block text-[14px] font-medium">New password<input className="field mt-1.5" type="password" autoComplete="new-password" minLength={10} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <GlassButton type="submit" size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</GlassButton>
        </form>
      )}
    </div>
  )
}
