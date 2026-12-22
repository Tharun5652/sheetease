// Reads the text out of an uploaded file, in this browser. Nothing in a file is run: no macros,
// no scripts, no embedded objects. Each reader returns sections (heading + text) for review.
import { markdownSections, type Section } from './chunk'

export interface Extracted { kind: 'file' | 'workbook' | 'image' | 'audio' | 'video'; detail: string; sections: Section[]; notes: string[] }
export type Progress = (fraction: number, status: string) => void

export const MAX_FILE_MB = 25
export const ACCEPT = '.txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.ndjson,.pdf,.docx,.pptx,.xlsx,.xlsm,.png,.jpg,.jpeg,.webp,.mp3,.m4a,.wav,.ogg,.webm,.mp4,.mov'

const ext = (name: string) => name.toLowerCase().split('.').pop() ?? ''
const xmlText = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

async function unzip(file: Blob): Promise<Record<string, Uint8Array>> {
  const { unzipSync } = await import('fflate')
  return unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name.endsWith('.xml') && f.originalSize < 20_000_000 })
}
const dec = new TextDecoder()

/** Word: paragraphs in order; Heading styles start sections; tables become pipe rows. */
export async function docxSections(file: Blob): Promise<Section[]> {
  const files = await unzip(file)
  const doc = files['word/document.xml']
  if (!doc) throw new Error('This is not a Word document (no word/document.xml).')
  const xml = dec.decode(doc)
  const out: Section[] = [{ heading: '', text: '' }]
  for (const block of xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g) ?? []) {
    if (block.startsWith('<w:tbl>')) {
      const rows = (block.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []).map((tr) => (tr.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map((tc) => xmlText(tc.replace(/<\/w:p>/g, ' ')).trim()).join(' | '))
      out[out.length - 1].text += rows.join('\n') + '\n\n'
      continue
    }
    const text = xmlText(block.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n')).trim()
    if (!text) continue
    if (/<w:pStyle w:val="(Heading|Title)\d*"/i.test(block)) out.push({ heading: text.slice(0, 100), text: '' })
    else out[out.length - 1].text += (/<w:numPr>/.test(block) ? '• ' : '') + text + '\n'
  }
  return out
}

/** PowerPoint: one section per slide (its title, its text, and the speaker notes). */
export async function pptxSections(file: Blob): Promise<Section[]> {
  const files = await unzip(file)
  const num = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0)
  const slides = Object.keys(files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b))
  if (!slides.length) throw new Error('No slides found.')
  return slides.map((n) => {
    const xml = dec.decode(files[n])
    const paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) ?? []).map((p) => (p.match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map(xmlText).join('')).filter((t) => t.trim())
    const notesXml = files[`ppt/notesSlides/notesSlide${num(n)}.xml`]
    const notes = notesXml ? (dec.decode(notesXml).match(/<a:t>([\s\S]*?)<\/a:t>/g) ?? []).map(xmlText).filter((t) => t.trim() && !/^\d+$/.test(t.trim())).join(' ') : ''
    return { heading: `Slide ${num(n)}${paras[0] ? `: ${paras[0].slice(0, 80)}` : ''}`, text: paras.slice(1).join('\n') + (notes ? `\n\nSpeaker notes: ${notes}` : '') || paras[0] || '' }
  })
}

/** Excel: per sheet, its size, header row, sample rows and formulas (as text), plus defined names. Macros are never read or run. */
export async function xlsxSections(file: Blob, notes: string[]): Promise<Section[]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const buf = await file.arrayBuffer()
  await wb.xlsx.load(buf)
  const { unzipSync } = await import('fflate')
  try { if (Object.keys(unzipSync(new Uint8Array(buf), { filter: (f) => /vbaProject\.bin$/i.test(f.name) })).length) notes.push('This workbook contains macros (VBA). They were not read or run.') } catch { /* not a zip we can list */ }
  const out: Section[] = []
  const val = (v: unknown): string => v == null ? '' : typeof v === 'object' ? ('result' in (v as object) ? String((v as { result: unknown }).result ?? '') : 'text' in (v as object) ? String((v as { text: unknown }).text) : 'richText' in (v as object) ? (v as { richText: { text: string }[] }).richText.map((r) => r.text).join('') : v instanceof Date ? v.toISOString().slice(0, 10) : '') : String(v)
  wb.eachSheet((ws) => {
    const rows: string[] = []
    const formulas: string[] = []
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (cell) => {
        const f = (cell.value as { formula?: string; sharedFormula?: string } | null)?.formula
        if (f && formulas.length < 60) formulas.push(`${cell.address}: =${f}`)
        cells.push(val(cell.value).slice(0, 60))
      })
      if (r <= 21) rows.push(cells.join(' | '))
    })
    const text = [
      `${ws.rowCount} rows × ${ws.columnCount} columns.`,
      rows.length ? `First rows:\n${rows.join('\n')}` : 'Empty sheet.',
      formulas.length ? `Formulas:\n${formulas.join('\n')}` : '',
    ].filter(Boolean).join('\n\n')
    out.push({ heading: `Sheet “${ws.name}”`, text })
  })
  const names = (wb.definedNames as unknown as { model?: { name: string; ranges: string[] }[] }).model ?? []
  if (names.length) out.push({ heading: 'Named ranges', text: names.slice(0, 100).map((n) => `${n.name}: ${n.ranges.join(', ')}`).join('\n') })
  return out
}

export function csvSections(name: string, text: string): Section[] {
  const sep = ext(name) === 'tsv' ? '\t' : ','
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim())
  const head = lines[0]?.split(sep).map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase()) ?? []
  // A title/body file becomes one piece per row.
  const ti = head.indexOf('title'), bi = head.findIndex((h) => h === 'body' || h === 'text' || h === 'content')
  if (ti >= 0 && bi >= 0) {
    return lines.slice(1).map((l) => [...l.matchAll(/("([^"]|"")*"|[^,\t]*)([,\t]|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'))).map((c) => ({ heading: c[ti] ?? '', text: c[bi] ?? '' }))
  }
  return [{ heading: 'Table', text: `${lines.length - 1} rows. Columns: ${lines[0] ?? ''}\n\n${lines.slice(1, 31).join('\n')}` }]
}

export function jsonSections(name: string, text: string): Section[] {
  const values: unknown[] = /\.(jsonl|ndjson)$/i.test(name) ? text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)) : [JSON.parse(text)].flat()
  const isEntry = (v: unknown): v is { title: string; body: string } => !!v && typeof v === 'object' && typeof (v as { title?: unknown }).title === 'string' && typeof ((v as { body?: unknown }).body ?? (v as { text?: unknown }).text) === 'string'
  if (values.length && values.every(isEntry)) return values.map((v) => ({ heading: v.title, text: (v as { body?: string; text?: string }).body ?? (v as { text?: string }).text ?? '' }))
  return [{ heading: '', text: JSON.stringify(values.length === 1 ? values[0] : values, null, 2) }]
}

export async function extractFile(file: File, onProgress: Progress = () => {}, signal?: AbortSignal): Promise<Extracted> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`Larger than ${MAX_FILE_MB} MB. Split it into smaller files.`)
  const e = ext(file.name)
  const notes: string[] = []
  onProgress(0.05, 'Reading')
  if (['txt', 'md', 'markdown'].includes(e)) return { kind: 'file', detail: e, sections: markdownSections(await file.text()), notes }
  if (['csv', 'tsv'].includes(e)) return { kind: 'file', detail: e, sections: csvSections(file.name, await file.text()), notes }
  if (['json', 'jsonl', 'ndjson'].includes(e)) return { kind: 'file', detail: e, sections: jsonSections(file.name, await file.text()), notes }
  if (e === 'pdf') {
    const { pdfLines } = await import('@/services/pdfText')
    const lines = await pdfLines(file, 200)
    if (!lines.join('').trim()) notes.push('No text layer found: this PDF may be scanned. Save its pages as images and import those to read them with OCR.')
    return { kind: 'file', detail: 'pdf', sections: markdownSections(lines.join('\n').replace(/\n(?=[A-Z0-9][^\n]{2,70}\n)/g, '\n')), notes }
  }
  if (e === 'docx') return { kind: 'file', detail: 'docx', sections: await docxSections(file), notes }
  if (e === 'pptx') return { kind: 'file', detail: 'pptx', sections: await pptxSections(file), notes }
  if (e === 'xlsx' || e === 'xlsm') return { kind: 'workbook', detail: e, sections: await xlsxSections(file, notes), notes }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(e)) {
    const { ensureOcrConsent, recognise } = await import('@/services/ocr')
    if (!(await ensureOcrConsent())) throw new Error('Text recognition needs its language files. Allow the download to read images.')
    const r = await recognise(file, 'eng', (p, s) => onProgress(0.1 + p * 0.85, s), signal)
    notes.push(`Read with OCR on this device, ${Math.round(r.confidence)}% confidence. Check the text before importing.`)
    return { kind: 'image', detail: e, sections: markdownSections(r.text), notes }
  }
  if (['mp3', 'm4a', 'wav', 'ogg', 'webm', 'mp4', 'mov'].includes(e)) {
    const { toWhisperAudio, transcribe } = await import('@/services/localai')
    onProgress(0.1, 'Decoding the sound')
    const audio = await toWhisperAudio(file)
    if (audio.length > 16000 * 60 * 20) throw new Error('Longer than 20 minutes. Trim it first.')
    onProgress(0.2, 'Transcribing on this device')
    const text = await transcribe(audio, 'en')
    notes.push('Transcribed on this device with Whisper base. Nothing was uploaded. Check the words before importing.')
    return { kind: ['mp4', 'mov'].includes(e) ? 'video' : 'audio', detail: e, sections: [{ heading: 'Transcript', text }], notes }
  }
  throw new Error(`.${e} files can't be imported. Supported: ${ACCEPT.replaceAll(',', ' ')}`)
}
