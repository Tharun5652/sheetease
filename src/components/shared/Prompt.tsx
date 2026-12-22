import { create } from 'zustand'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'

interface PromptRequest {
  title: string
  message?: string
  label: string
  value?: string
  confirmLabel?: string
  type?: 'text' | 'password'
  resolve: (v: string | null) => void
  openedAt?: number
}
const usePrompt = create<{ req: PromptRequest | null }>(() => ({ req: null }))

/** Ask for one short value (a name, a passphrase) in a Liquid Glass dialog. */
export function prompt(opts: Omit<PromptRequest, 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => usePrompt.setState({ req: { ...opts, resolve, openedAt: Date.now() } }))
}

export function PromptHost() {
  const req = usePrompt((s) => s.req)
  // Only the request that is showing can be answered. A close event that arrives late from the
  // previous dialog (when one prompt follows another) must not cancel the new one.
  const done = (v: string | null) => {
    const current = usePrompt.getState().req
    if (!current) return
    current.resolve(v)
    usePrompt.setState({ req: null })
  }
  return (
    <GlassDialog open={!!req} onOpenChange={(open) => { const cur = usePrompt.getState().req; if (!open && cur && Date.now() - (cur.openedAt ?? 0) > 300) done(null) }}>
      <GlassDialogContent>
        <GlassDialogTitle>{req?.title ?? ''}</GlassDialogTitle>
        {req?.message ? <GlassDialogDescription>{req.message}</GlassDialogDescription> : null}
        <form
          method="dialog"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            const v = String(new FormData(e.currentTarget).get('value') ?? '').trim()
            done(v || null)
          }}
        >
          <input
            key={req?.title}
            name="value"
            aria-label={req?.label}
            placeholder={req?.label}
            defaultValue={req?.value}
            type={req?.type ?? 'text'}
            required
            autoFocus
            autoComplete={req?.type === 'password' ? 'current-password' : 'off'}
            className="-mx-2 h-12 rounded-full bg-current/8 px-5 outline-none placeholder:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A83B43]"
          />
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => done(null)}>Cancel</GlassDialogClose>
            <GlassDialogClose
              type="submit"
              // Answer on click: the dialog's own close event comes before the form's submit event.
              onClick={(e) => { const f = (e.currentTarget as HTMLButtonElement).form; const v = f ? String(new FormData(f).get('value') ?? '').trim() : ''; if (v) done(v) }}
              variant="solid" className="!bg-[#790B13] !text-[#FFF0DC] focus-visible:!outline-[#A83B43]">
              {req?.confirmLabel ?? 'Save'}
            </GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  )
}
