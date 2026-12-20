// Page Layout: margins, paper size, orientation, centring, scaling, headers and footers, print
// titles, gridlines, print area, page breaks, a title block with a logo, and signature lines.
// The same settings drive the PDF and are written into exported Excel files.
import { useEffect, useMemo, useState } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import type { PageSetup, PaperSize, Sheet, Workbook } from '@/types'
import { useEditor } from '@/store/editor'
import { addAttachment, getAttachment } from '@/database/repo'
import { workbookToPdf } from '@/engines/pdf'
import { pickFiles, deliver } from '@/services/files'
import { notify } from '@/components/shared/notify'
import { cn } from '@/utils/id'

export const DEFAULT_PAGE: PageSetup = {
  paper: 'A4', orientation: 'portrait',
  margins: { top: 0.75, bottom: 0.75, left: 0.7, right: 0.7, header: 0.3, footer: 0.3 },
  fit: 'width', scale: 100, printTitles: true, gridlines: true,
  footer: { center: 'Page &[Page] of &[Pages]' },
}
export const pageOf = (s: Sheet): PageSetup => ({ ...DEFAULT_PAGE, ...(s.page ?? {}), margins: { ...DEFAULT_PAGE.margins, ...(s.page?.margins ?? {}) } })

export const MARGINS = {
  normal: { top: 0.75, bottom: 0.75, left: 0.7, right: 0.7, header: 0.3, footer: 0.3 },
  narrow: { top: 0.75, bottom: 0.75, left: 0.25, right: 0.25, header: 0.3, footer: 0.3 },
  wide: { top: 1, bottom: 1, left: 1, right: 1, header: 0.5, footer: 0.5 },
}

/** Ready-made layouts for coursework and reports. */
export const PAGE_TEMPLATES: { id: string; name: string; description: string; page: Partial<PageSetup> }[] = [
  { id: 'assignment', name: 'College assignment', description: 'A4 portrait, 1-inch margins, title block with your name and roll number, page numbers', page: { paper: 'A4', orientation: 'portrait', margins: { top: 1, bottom: 1, left: 1, right: 1, header: 0.5, footer: 0.5 }, fit: 'width', title: 'Assignment title', subtitle: 'Name · Roll number · Course · Date', header: { right: '&[Date]' }, footer: { center: 'Page &[Page] of &[Pages]' }, printTitles: true, gridlines: true, signatures: ['Student', 'Faculty'] } },
  { id: 'academic', name: 'Academic report', description: 'A4 portrait, centred, institution header, page numbers and a guide signature', page: { paper: 'A4', orientation: 'portrait', margins: { top: 1, bottom: 1, left: 1.25, right: 1, header: 0.5, footer: 0.5 }, centerH: true, fit: 'width', title: 'Report title', subtitle: 'Department · Institution', header: { left: '&[File]', right: '&[Sheet]' }, footer: { center: '&[Page]' }, printTitles: true, gridlines: true, signatures: ['Prepared by', 'Guide', 'Head of department'] } },
  { id: 'business', name: 'Business report', description: 'A4 landscape, narrow margins, company header, confidential footer', page: { paper: 'A4', orientation: 'landscape', margins: MARGINS.narrow, fit: 'width', title: 'Company name', subtitle: 'Monthly report', header: { right: 'Generated &[Date]' }, footer: { left: 'Confidential', right: 'Page &[Page] of &[Pages]' }, printTitles: true, gridlines: false, signatures: ['Prepared by', 'Approved by'] } },
  { id: 'invoice', name: 'Invoice / bill', description: 'A4 portrait, wide margins, centred, totals and authorised signatory', page: { paper: 'A4', orientation: 'portrait', margins: MARGINS.wide, centerH: true, fit: 'width', title: 'Your business name', subtitle: 'Invoice', footer: { center: 'Thank you for your business' }, printTitles: true, gridlines: true, signatures: ['Authorised signatory'] } },
]

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-[13px]"><span className="text-muted">{label}</span>{children}</label>
}
const SOLID = '!bg-[#790B13] !text-[#FFF0DC]'

export function PageSetupDialog({ wb, sheet, close, onPreview }: { wb: Workbook; sheet: Sheet; close: () => void; onPreview: () => void }) {
  const [pg, setPg] = useState<PageSetup>(() => pageOf(sheet))
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  useEffect(() => {
    let url: string | null = null
    if (pg.logoId) void getAttachment(pg.logoId).then((a) => { if (a) { url = URL.createObjectURL(a.blob); setLogoUrl(url) } })
    else setLogoUrl(null)
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [pg.logoId])
  const set = (patch: Partial<PageSetup>) => setPg((p) => ({ ...p, ...patch }))
  const m = pg.margins
  const preset = (Object.entries(MARGINS).find(([, v]) => v.top === m.top && v.left === m.left && v.right === m.right && v.bottom === m.bottom)?.[0] ?? 'custom') as keyof typeof MARGINS | 'custom'
  const save = (thenPreview = false) => {
    useEditor.getState().updateSheet((s) => ({ ...s, page: pg }), 'Page setup')
    if (thenPreview) onPreview(); else close()
  }
  const pickLogo = async () => {
    const [f] = await pickFiles('image/png,image/jpeg')
    if (!f) return
    if (f.size > 2 * 1024 * 1024) return notify.warning('Choose a logo under 2 MB')
    const att = await addAttachment({ workbookId: wb.id, name: f.name, type: f.type, size: f.size, blob: f, kind: 'evidence' })
    set({ logoId: att.id })
  }
  const hf = (where: 'header' | 'footer', pos: 'left' | 'center' | 'right', v: string) => set({ [where]: { ...(pg[where] ?? {}), [pos]: v || undefined } } as Partial<PageSetup>)
  return (
    <GlassDialog open onOpenChange={(o) => { if (!o) close() }}>
      <GlassDialogContent className="max-h-[90dvh] overflow-y-auto! sm:!max-w-[820px]">
        <GlassDialogTitle>Page setup: {sheet.name}</GlassDialogTitle>
        <GlassDialogDescription>Used for printing and PDFs, and saved in exported Excel files.</GlassDialogDescription>
        <div className="space-y-4 text-[14px]">
          <section>
            <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-muted uppercase">Start from a layout</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {PAGE_TEMPLATES.map((t) => <button key={t.id} type="button" className="rounded-xl border border-line p-2.5 text-left hover:border-[#790B13] hover:bg-primary/5" onClick={() => setPg({ ...DEFAULT_PAGE, ...t.page, margins: { ...DEFAULT_PAGE.margins, ...(t.page.margins ?? {}) }, logoId: pg.logoId })}><b className="text-[13.5px]">{t.name}</b><p className="text-[12px] text-muted">{t.description}</p></button>)}
            </div>
          </section>
          <section className="grid gap-3 sm:grid-cols-3">
            <Field label="Paper size"><select className="field" aria-label="Paper size" value={pg.paper} onChange={(e) => set({ paper: e.target.value as PaperSize })}>{(['A4', 'A3', 'A5', 'Letter', 'Legal'] as PaperSize[]).map((p) => <option key={p}>{p}</option>)}</select></Field>
            <Field label="Orientation"><select className="field" aria-label="Orientation" value={pg.orientation} onChange={(e) => set({ orientation: e.target.value as PageSetup['orientation'] })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></Field>
            <Field label="Margins"><select className="field" aria-label="Margins" value={preset} onChange={(e) => e.target.value !== 'custom' && set({ margins: MARGINS[e.target.value as keyof typeof MARGINS] })}><option value="normal">Normal</option><option value="narrow">Narrow</option><option value="wide">Wide</option><option value="custom">Custom</option></select></Field>
          </section>
          <section className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {(['top', 'bottom', 'left', 'right', 'header', 'footer'] as const).map((k) => (
              <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} (in)`}><input className="field" aria-label={`${k} margin in inches`} type="number" step="0.05" min="0" max="4" value={m[k]} onChange={(e) => set({ margins: { ...m, [k]: Math.max(0, Math.min(4, Number(e.target.value) || 0)) } })} /></Field>
            ))}
          </section>
          <section className="grid gap-3 sm:grid-cols-3">
            <Field label="Scaling"><select className="field" aria-label="Scaling" value={pg.fit} onChange={(e) => set({ fit: e.target.value as PageSetup['fit'] })}><option value="width">Fit all columns on one page</option><option value="page">Fit sheet on one page</option><option value="none">Adjust to % of normal size</option></select></Field>
            {pg.fit === 'none' && <Field label="Scale (%)"><input className="field" type="number" min={10} max={400} value={pg.scale} onChange={(e) => set({ scale: Math.max(10, Math.min(400, Number(e.target.value) || 100)) })} /></Field>}
            <div className="flex flex-col justify-end gap-1.5 text-[13px]">
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={!!pg.centerH} onChange={(e) => set({ centerH: e.target.checked })} /> Centre horizontally</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={!!pg.centerV} onChange={(e) => set({ centerV: e.target.checked })} /> Centre vertically</label>
            </div>
          </section>
          <section className="flex flex-wrap gap-4 text-[13px]">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={pg.printTitles !== false} onChange={(e) => set({ printTitles: e.target.checked })} /> Repeat column headings on every page (print titles)</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#790B13]" checked={pg.gridlines !== false} onChange={(e) => set({ gridlines: e.target.checked })} /> Print gridlines</label>
            {pg.printArea && <button type="button" className="text-accent underline" onClick={() => set({ printArea: undefined })}>Clear print area</button>}
            {(pg.pageBreaks?.length ?? 0) > 0 && <button type="button" className="text-accent underline" onClick={() => set({ pageBreaks: [] })}>Remove {pg.pageBreaks!.length} page break{pg.pageBreaks!.length > 1 ? 's' : ''}</button>}
          </section>
          <section className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Header</p>
              {(['left', 'center', 'right'] as const).map((pos) => <input key={pos} className="field" aria-label={`Header ${pos}`} placeholder={`${pos === 'center' ? 'Centre' : pos[0].toUpperCase() + pos.slice(1)} text`} value={pg.header?.[pos] ?? ''} onChange={(e) => hf('header', pos, e.target.value)} />)}
            </div>
            <div className="space-y-2">
              <p className="text-[12px] font-semibold tracking-wide text-muted uppercase">Footer</p>
              {(['left', 'center', 'right'] as const).map((pos) => <input key={pos} className="field" aria-label={`Footer ${pos}`} placeholder={`${pos === 'center' ? 'Centre' : pos[0].toUpperCase() + pos.slice(1)} text`} value={pg.footer?.[pos] ?? ''} onChange={(e) => hf('footer', pos, e.target.value)} />)}
            </div>
            <p className="text-[12px] text-muted sm:col-span-2">Codes: &amp;[Page], &amp;[Pages], &amp;[Date], &amp;[Time], &amp;[File] (workbook name), &amp;[Sheet].</p>
          </section>
          <section className="grid gap-3 sm:grid-cols-2">
            <Field label="Title on the first page"><input className="field" aria-label="Report title" value={pg.title ?? ''} onChange={(e) => set({ title: e.target.value || undefined })} /></Field>
            <Field label="Subtitle (name, roll number, department…)"><input className="field" aria-label="Report subtitle" value={pg.subtitle ?? ''} onChange={(e) => set({ subtitle: e.target.value || undefined })} /></Field>
            <div className="flex items-center gap-3">
              {logoUrl ? <img src={logoUrl} alt="Logo" className="size-12 rounded-lg border border-line object-contain" /> : <span className="grid size-12 place-items-center rounded-lg border border-dashed border-line text-[11px] text-faint">Logo</span>}
              <button type="button" className="btn-plain border border-line" onClick={pickLogo}>{pg.logoId ? 'Change logo' : 'Add logo'}</button>
              {pg.logoId && <button type="button" className="btn-plain text-danger" onClick={() => set({ logoId: undefined })}>Remove</button>}
            </div>
            <Field label="Signature lines (comma-separated)"><input className="field" aria-label="Signature lines" value={(pg.signatures ?? []).join(', ')} onChange={(e) => set({ signatures: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="Prepared by, Approved by" /></Field>
          </section>
        </div>
        <GlassDialogFooter>
          <GlassDialogClose onClick={close}>Cancel</GlassDialogClose>
          <button type="button" className="btn-plain h-11 rounded-full border border-line px-4" onClick={() => save(true)}>Save and preview</button>
          <GlassDialogClose variant="solid" className={SOLID} onClick={() => save(false)}>Save</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}

/** The real PDF, shown before downloading: what you see is exactly what the file contains. */
export function PrintPreview({ wb, sheet, close, onSetup }: { wb: Workbook; sheet: Sheet; close: () => void; onSetup: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [err, setErr] = useState('')
  const pg = useMemo(() => pageOf(sheet), [sheet])
  useEffect(() => {
    let u: string | null = null
    workbookToPdf(wb, { loadPhoto: getAttachment, sheetIds: [sheet.id] })
      .then((b) => { setBlob(b); u = URL.createObjectURL(b); setUrl(u) })
      .catch((e) => setErr((e as Error).message))
    return () => { if (u) URL.revokeObjectURL(u) }
  }, [wb, sheet.id])
  return (
    <GlassDialog open onOpenChange={(o) => { if (!o) close() }}>
      <GlassDialogContent className="sm:!max-w-[980px]">
        <GlassDialogTitle>Print preview</GlassDialogTitle>
        <GlassDialogDescription>{pg.paper} · {pg.orientation} · {pg.fit === 'width' ? 'fit columns to page' : pg.fit === 'page' ? 'fit sheet to one page' : `${pg.scale}%`} · margins {pg.margins.top}″/{pg.margins.bottom}″/{pg.margins.left}″/{pg.margins.right}″</GlassDialogDescription>
        <div className={cn('h-[68dvh] overflow-hidden rounded-xl border border-line bg-fg/5', !url && 'grid place-items-center')}>
          {err ? <p className="text-danger">Could not build the preview: {err}</p> : url ? <iframe title="PDF preview" src={url} className="size-full" data-testid="print-preview" /> : <div className="skeleton h-40 w-72" />}
        </div>
        <GlassDialogFooter>
          <GlassDialogClose onClick={onSetup}>Page setup</GlassDialogClose>
          <button type="button" className="btn-plain h-11 rounded-full border border-line px-4" disabled={!url} onClick={() => { const w = window.open(url!, '_blank'); w?.addEventListener('load', () => w.print()) }}>Print</button>
          <GlassDialogClose variant="solid" className={SOLID} disabled={!blob} onClick={() => blob && void deliver(blob, `${wb.name} - ${sheet.name}.pdf`)}>Download PDF</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}

/** Header/footer text with codes replaced, for the PDF. */
export function expandHF(text: string | undefined, page: number, pages: number | string, wb: Workbook, sheet: Sheet) {
  if (!text) return ''
  const now = new Date()
  return text
    .replace(/&\[Page\]/gi, String(page)).replace(/&\[Pages\]/gi, String(pages))
    .replace(/&\[Date\]/gi, now.toLocaleDateString('en-IN')).replace(/&\[Time\]/gi, now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))
    .replace(/&\[File\]/gi, wb.name).replace(/&\[Sheet\]/gi, sheet.name)
}

/** Header/footer text in Excel's codes (&P page, &N pages, &D date, &T time, &F file, &A sheet). */
export function excelHF(parts: PageSetup['header']) {
  if (!parts) return undefined
  const conv = (t?: string) => (t ?? '').replace(/&(?!\[)/g, '&&').replace(/&\[Page\]/gi, '&P').replace(/&\[Pages\]/gi, '&N').replace(/&\[Date\]/gi, '&D').replace(/&\[Time\]/gi, '&T').replace(/&\[File\]/gi, '&F').replace(/&\[Sheet\]/gi, '&A')
  const out = `${parts.left ? '&L' + conv(parts.left) : ''}${parts.center ? '&C' + conv(parts.center) : ''}${parts.right ? '&R' + conv(parts.right) : ''}`
  return out || undefined
}
