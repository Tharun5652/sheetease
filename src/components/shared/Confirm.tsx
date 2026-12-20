import { create } from 'zustand'
import { GlassSlideToConfirm } from '@/components/liquid-glass'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'

interface ConfirmRequest {
  title: string
  message?: string
  confirmLabel: string
  /** Require a deliberate slide for actions that can't be undone. */
  slide?: boolean
  resolve: (ok: boolean) => void
}

const useConfirm = create<{ req: ConfirmRequest | null }>(() => ({ req: null }))

export function confirm(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useConfirm.setState({ req: { ...opts, resolve } }))
}

export function ConfirmHost() {
  const req = useConfirm((s) => s.req)
  const done = (ok: boolean) => {
    req?.resolve(ok)
    useConfirm.setState({ req: null })
  }
  return (
    <GlassDialog alert open={!!req} onOpenChange={(open) => !open && req && done(false)}>
      <GlassDialogContent>
        <GlassDialogTitle>{req?.title ?? ''}</GlassDialogTitle>
        {req?.message ? <GlassDialogDescription>{req.message}</GlassDialogDescription> : null}
        {req?.slide ? (
          <div className="flex flex-col gap-3">
            <GlassSlideToConfirm size="md" pendingLabel="Working" successLabel="Done" fillClassName="bg-[#790B13]" onConfirm={async () => done(true)}>
              {`Slide to ${req.confirmLabel.toLowerCase()}`}
            </GlassSlideToConfirm>
            <GlassDialogFooter>
              <GlassDialogClose onClick={() => done(false)}>Cancel</GlassDialogClose>
            </GlassDialogFooter>
          </div>
        ) : (
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => done(false)}>Cancel</GlassDialogClose>
            <GlassDialogClose variant="solid" className="!bg-[#790B13] !text-[#FFF0DC] focus-visible:!outline-[#A83B43]" onClick={() => done(true)}>
              {req?.confirmLabel ?? 'Confirm'}
            </GlassDialogClose>
          </GlassDialogFooter>
        )}
      </GlassDialogContent>
    </GlassDialog>
  )
}
