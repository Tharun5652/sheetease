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
}
const usePrompt = create<{ req: PromptRequest | null }>(() => ({ req: null }))

/** Ask for one short value (a name, a passphrase) in a Liquid Glass dialog. */
export function prompt(opts: Omit<PromptRequest, 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => usePrompt.setState({ req: { ...opts, resolve } }))
}

export function PromptHost() {
  const req = usePrompt((s) => s.req)
  const done = (v: string | null) => {
    req?.resolve(v)
    usePrompt.setState({ req: null })
  }
  return (
    <GlassDialog open={!!req} onOpenChange={(open) => !open && req && done(null)}>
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
            autoComplete="off"
            className="-mx-2 h-12 rounded-full bg-current/8 px-5 outline-none placeholder:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A83B43]"
          />
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => done(null)}>Cancel</GlassDialogClose>
            <GlassDialogClose type="submit" variant="solid">
              {req?.confirmLabel ?? 'Save'}
            </GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  )
}
