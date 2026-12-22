// Small client for the SheetEase API (Cloudflare Worker on the same origin).
export class ApiError extends Error {
  constructor(message: string, public status: number, public body?: unknown) { super(message) }
}

/** Guardian's Offline mode: no network calls at all. Read from storage to avoid an import cycle. */
function offlineMode() {
  try { return JSON.parse(localStorage.getItem('sheetease.ui') ?? '{}')?.state?.perfMode === 'offline' } catch { return false }
}

const base = () => import.meta.env.VITE_API_BASE ?? ''

/** Asked when the server wants a fresh sign-in for a sensitive action; resolves true once confirmed. */
let reauth: (() => Promise<boolean>) | null = null
export function setReauthHandler(fn: (() => Promise<boolean>) | null) { reauth = fn }

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}, retried = false): Promise<T> {
  const { json, ...rest } = init
  if (offlineMode()) throw new ApiError('Offline mode is on, so SheetEase is not using the internet. Turn it off in Guardian to use cloud features.', 0)
  let res: Response
  try {
    res = await fetch(base() + '/api' + path, {
      credentials: 'include',
      ...rest,
      headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    })
  } catch {
    throw new ApiError('You seem to be offline. Your work is safe on this device; try again when you are connected.', 0)
  }
  const text = await res.text()
  let body: unknown = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  if (res.status === 403 && (body as { code?: string })?.code === 'REAUTH' && reauth && !retried) {
    if (await reauth()) return api<T>(path, init, true)
  }
  if (!res.ok) throw new ApiError((body as { error?: string; message?: string })?.error ?? (body as { message?: string })?.message ?? `Request failed (${res.status})`, res.status, body)
  return body as T
}

export const apiGet = <T,>(path: string) => api<T>(path)
export const apiSend = <T,>(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', json?: unknown, headers?: Record<string, string>) => api<T>(path, { method, json, headers })
