import { saveAs } from 'file-saver'
import { safeFileName } from '@/utils/id'

/** Save a file, or hand it to the system share sheet where that's what the user asked for. */
export async function deliver(blob: Blob, name: string, how: 'download' | 'share' = 'download') {
  const fileName = safeFileName(name.replace(/\.[a-z0-9]+$/i, '')) + (name.match(/\.[a-z0-9]+$/i)?.[0] ?? '')
  if (how === 'share' && navigator.canShare) {
    const file = new File([blob], fileName, { type: blob.type })
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName })
        return 'shared'
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled'
      }
    }
  }
  if (__ARTIFACT__) return saveThroughHost(blob, fileName)
  saveAs(blob, fileName)
  return 'downloaded'
}

export const canShareFiles = () => typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [new File([''], 'x.txt', { type: 'text/plain' })] })

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.onchange = () => resolve([...(input.files ?? [])])
    input.addEventListener('cancel', () => resolve([]))
    input.click()
  })
}

export function fileKind(f: File): 'xlsx' | 'csv' | 'image' | 'pdf' | 'text' | 'backup' | 'other' {
  const n = f.name.toLowerCase()
  if (n.endsWith('.xlsx') || n.endsWith('.xlsm')) return 'xlsx'
  if (n.endsWith('.csv') || f.type === 'text/csv') return 'csv'
  if (n.endsWith('.sheetease')) return 'backup'
  if (f.type.startsWith('image/')) return 'image'
  if (n.endsWith('.pdf') || f.type === 'application/pdf') return 'pdf'
  if (f.type.startsWith('text/') || n.endsWith('.txt')) return 'text'
  return 'other'
}

// Hosted preview only: the page runs in a sandboxed frame, so files go through the host's
// download capability, which asks the viewer to confirm. Backups are ZIP files, so they are
// offered with a .zip ending there.
type HostDownloads = { save: (r: { filename: string; data: Blob }) => Promise<unknown> }
async function saveThroughHost(blob: Blob, fileName: string) {
  const host = (window as unknown as { claude?: { use: (n: string) => Promise<HostDownloads | null> } }).claude
  const downloads = host ? await host.use('downloads') : null
  if (!downloads) throw new Error('Downloads are not available in this preview. Install SheetEase from its own site to save files.')
  const name = /\.sheetease$/i.test(fileName) ? fileName + '.zip' : fileName
  try {
    await downloads.save({ filename: name, data: blob })
    return 'downloaded'
  } catch (e) {
    if ((e as { code?: string }).code === 'declined') return 'cancelled'
    throw new Error((e as { message?: string }).message ?? 'The file could not be saved.')
  }
}
