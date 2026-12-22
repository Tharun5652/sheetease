import { Bug, Heart, Lightbulb, MessageSquare, Send } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { useState } from 'react'
import { GlassActionButton } from '@/components/liquid-glass'
import { notify } from '@/components/shared/notify'
import { Turnstile } from '@/components/shared/Turnstile'
import { PageHeader } from '@/components/shared/ui'
import { apiSend } from '@/services/api'
import { featureState, useAccount } from '@/services/account'
import { APP_VERSION, platformName, telemetryState, track } from '@/services/telemetry'

type Kind = 'bug' | 'idea' | 'praise' | 'other'

export default function Feedback() {
  const user = useAccount((s) => s.user)
  const siteKey = useAccount((s) => s.config?.auth.turnstileSiteKey ?? null)
  useAccount((s) => s.config)
  const [kind, setKind] = useState<Kind>('bug')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const avail = featureState('feedback')
  const from = new URLSearchParams(location.search).get('from') ?? undefined

  const send = async () => {
    if (message.trim().length < 5) throw new Error('Please write a few more words.')
    if (!user && siteKey && !token) throw new Error('Please wait for the security check.')
    await apiSend('/feedback', 'POST', {
      kind, message: message.trim(), contactEmail: user ? undefined : email.trim() || undefined, page: from,
      installationId: telemetryState().installationId, appVersion: APP_VERSION, platform: platformName(), turnstileToken: token ?? undefined,
    }).finally(() => setResetKey((k) => k + 1))
    track('feedback')
    setMessage('')
    notify.success('Thank you', kind === 'bug' ? 'We’ll look into it.' : 'Your message reached the SheetEase team.')
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader eyebrow="Feedback" title="Tell us what to fix or build" subtitle="Bug reports and ideas go straight to the SheetEase team." />
      {!avail.allowed ? <p className="panel p-5 text-[14px] text-muted">{avail.reason}</p> : (
        <form className="panel space-y-4 p-5" onSubmit={(e) => e.preventDefault()}>
          <AdaptiveTabs<Kind> aria-label="Type" size="md" value={kind} onValueChange={setKind} options={[{ value: 'bug', label: 'Bug', icon: <Bug /> }, { value: 'idea', label: 'Idea', icon: <Lightbulb /> }, { value: 'praise', label: 'Praise', icon: <Heart /> }, { value: 'other', label: 'Other', icon: <MessageSquare /> }]} />
          <label className="block text-[14px] font-medium">
            {kind === 'bug' ? 'What happened, and what did you expect?' : 'Your message'}
            <textarea className="field mt-1.5 !h-36 py-3" value={message} maxLength={4000} onChange={(e) => setMessage(e.target.value)} placeholder={kind === 'bug' ? 'I tapped Export on my phone and nothing downloaded…' : ''} />
          </label>
          {kind === 'bug' && <p className="text-[13px] text-muted">For a full report with steps, severity and a screenshot, use the <a className="text-accent underline" href="/app/beta?tab=bug">Beta bug form</a>.</p>}
          {!user && <label className="block text-[14px] font-medium">Email for a reply (optional)<input className="field mt-1.5" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>}
          <p className="text-[12px] text-faint">Sent with: app version {APP_VERSION}, device type ({platformName()}){from ? `, the screen you came from` : ''}{user ? ' and your account email' : ''}. Never your workbooks or photos — don’t paste private data here.</p>
          {!user && siteKey && <Turnstile siteKey={siteKey} onToken={setToken} action="feedback" resetKey={resetKey} />}
          <GlassActionButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" icon={<Send />} pendingLabel="Sending" successLabel="Sent" resetAfter={2000} onAction={send}>Send</GlassActionButton>
        </form>
      )}
    </div>
  )
}
