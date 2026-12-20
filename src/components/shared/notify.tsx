import { toast } from '@/components/liquid-glass/glass-toast'

/** One place for notifications so every message uses the Liquid Glass toaster. */
export const notify = {
  success: (title: string, description?: string, action?: { label: string; onAction: () => unknown }) => toast.success(title, { description, action }),
  error: (title: string, description?: string) => toast.error(title, { description, duration: 8000 }),
  info: (title: string, description?: string, action?: { label: string; onAction: () => unknown }) => toast.info(title, { description, action }),
  warning: (title: string, description?: string) => toast.warning(title, { description, duration: 8000 }),
  promise: <T,>(p: Promise<T>, msgs: { loading: string; success: string | ((v: T) => string); error?: string | ((e: unknown) => string) }) =>
    toast.promise(p, {
      loading: msgs.loading,
      success: msgs.success as never,
      error: (msgs.error ?? ((e: unknown) => (e instanceof Error ? e.message : 'Something went wrong'))) as never,
    }),
  dismiss: (id?: string) => toast.dismiss(id as never),
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))
