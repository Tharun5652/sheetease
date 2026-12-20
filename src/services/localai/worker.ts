/// <reference lib="webworker" />
// Runs Transformers.js models off the main thread. Model files download from the Hugging Face
// Hub the first time (after the person agrees) and are kept in the browser's cache, so later
// runs work offline. Inputs (audio, text, photos) never leave the device.
import { env, pipeline } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true

type Req = { id: number; kind: 'load' | 'run'; task: string; model: string; dtype?: string; device?: 'webgpu' | 'wasm'; input?: unknown; options?: Record<string, unknown> }
const pipes = new Map<string, Promise<(input: unknown, options?: Record<string, unknown>) => Promise<unknown>>>()

function getPipe(r: Req) {
  const key = `${r.task}:${r.model}`
  let p = pipes.get(key)
  if (!p) {
    p = pipeline(r.task as never, r.model, {
      device: r.device ?? 'wasm',
      dtype: (r.dtype ?? 'q8') as never,
      progress_callback: (x: unknown) => postMessage({ id: r.id, progress: x }),
    }) as unknown as Promise<(input: unknown, options?: Record<string, unknown>) => Promise<unknown>>
    pipes.set(key, p)
    p.catch(() => pipes.delete(key))
  }
  return p
}

const plain = (x: unknown): unknown => {
  if (x && typeof x === 'object' && 'tolist' in (x as object) && typeof (x as { tolist: unknown }).tolist === 'function') return (x as { tolist: () => unknown }).tolist()
  if (Array.isArray(x)) return x.map(plain)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plain(v)]))
  return x
}

self.onmessage = async (e: MessageEvent<Req>) => {
  const r = e.data
  try {
    const pipe = await getPipe(r)
    if (r.kind === 'load') { postMessage({ id: r.id, result: true }); return }
    let input = r.input
    if (r.task === 'image-feature-extraction' && input instanceof Blob) {
      const { RawImage } = await import('@huggingface/transformers')
      input = await RawImage.fromBlob(input)
    }
    const out = await pipe(input, r.options)
    postMessage({ id: r.id, result: plain(out) })
  } catch (err) {
    postMessage({ id: r.id, error: (err as Error)?.message ?? String(err) })
  }
}
