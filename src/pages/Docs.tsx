import { Link } from 'react-router-dom'
import { Wordmark } from '@/components/shared/Logo'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { FAQ, LIMITS, SHORTCUTS } from './helpContent'
import { SUPPORTED_FUNCTIONS } from '@/engines/formula'

const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  { id: 'start', title: 'Getting started', body: <><p>Open <Link to="/app">the app</Link>. No account is needed (a free account is optional). Choose a template (for example <b>Damaged stock report</b>), import an Excel/CSV file, or create a blank workbook. To install, use your browser’s “Install app” or “Add to Home Screen”.</p></> },
  { id: 'workbooks', title: 'Workbooks, sheets and columns', body: <p>A workbook has sheets; a sheet has typed columns: text, long text, number, money, date, choice list, yes/no, photo, barcode, phone, email and calculation. Click a column header to change its type, rules (required, no duplicates, min/max), default value, conditional visibility and whether it is confidential.</p> },
  { id: 'editing', title: 'Editing', body: <p>The grid supports keyboard navigation, inline editing, paste from Excel, sorting, filtering, search, bulk edits, undo/redo and a totals row. On phones, Cards view shows one card per record. Each sheet is also a form: Full form, Focus (one question at a time) and Rapid Entry (stay on the form after saving). Drafts are saved automatically.</p> },
  { id: 'formulas', title: 'Formulas', body: <><p>Calculation columns use <code>[Column name]</code> for the same record, e.g. <code>=[Quantity]*[Unit price]</code>. Any cell can also hold an Excel-style formula such as <code>=SUM(D2:D20)</code>. Arithmetic is exact to the paisa. Formulas are written into exported .xlsx files as real Excel formulas.</p><p className="mt-2 text-[14px]">Supported: {SUPPORTED_FUNCTIONS.join(', ')}.</p></> },
  { id: 'capture', title: 'Photos, barcodes and text reading', body: <p>Attach photos from the camera or gallery; they are compressed (Settings → Photo quality) and can be rotated or cropped. Scan barcodes and QR codes with the camera; a known code fills the product from your earlier records. Scan & Capture → Document reads printed text (English, Hindi, Kannada) or PDF text into rows for review.</p> },
  { id: 'assistant', title: 'AI Assistant (on-device)', body: <p>Zero Excel Mode reads sentences into records. “Ask” answers questions like “total Total loss by Damage reason”. “Create sheet” designs columns from a description. These are deterministic rules that run locally; every result is previewed before saving.</p> },
  { id: 'doctor', title: 'Excel Doctor', body: <p>Checks required values, duplicates, numbers stored as text, ranges, dates, emails, phones, choice values, formula errors and near-identical spellings (Smart Merge). Tick fixes to see a before/after repair preview; a version is saved before anything changes.</p> },
  { id: 'automation', title: 'Automations', body: <p>Recipes chain safe steps: save a version, apply Doctor’s safe fixes, sort, keep today’s records, export Excel/PDF/CSV and back up. Teach Once builds a recipe from what you just did. Export profiles hide columns per audience.</p> },
  { id: 'data', title: 'Your data, backups and history', body: <p>Data is stored in IndexedDB on the device. Backups (.sheetease) contain everything and may be encrypted with AES-256-GCM (PBKDF2, 310,000 rounds). Version History keeps up to 60 versions per workbook.</p> },
  { id: 'shortcuts', title: 'Keyboard shortcuts', body: <ul className="space-y-1">{SHORTCUTS.map(([k, v]) => <li key={k}><code>{k}</code> — {v}</li>)}</ul> },
  { id: 'faq', title: 'FAQ', body: <dl className="space-y-3">{FAQ.map((f) => <div key={f.q}><dt className="font-semibold">{f.q}</dt><dd className="text-muted">{f.a}</dd></div>)}</dl> },
  { id: 'limits', title: 'Known limitations', body: <ul className="list-disc space-y-1 pl-5">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul> },
  { id: 'licences', title: 'Licences', body: <p>SheetEase uses open-source software including Liquid Glass UI (MIT, © 2026 Bilal Abdullah Gürşen), UI SDK, React, ExcelJS (MIT), Dexie (Apache-2.0), jsPDF (MIT), PDF.js (Apache-2.0), Tesseract.js (Apache-2.0), ZXing (Apache-2.0), Recharts (MIT), Motion (MIT), Lucide (ISC), fflate (MIT), Papa Parse (MIT), decimal.js (MIT), Inter and Manrope (SIL OFL). The full list is in THIRD_PARTY_NOTICES.md in the source code.</p> },
]

export default function Docs() {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-bg/85 px-5 py-3 backdrop-blur-xl">
        <Link to="/"><Wordmark /></Link>
        <div className="flex items-center gap-2"><ThemeToggle /><Link to="/app" className="btn-plain bg-primary !text-primary-ink">Open app</Link></div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-10 md:grid-cols-[220px_1fr]">
        <nav className="hidden md:block"><ul className="sticky top-24 space-y-1 text-[14px]">{SECTIONS.map((s) => <li key={s.id}><a href={`#${s.id}`} className="block rounded-lg px-3 py-1.5 text-muted hover:bg-fg/5 hover:text-fg">{s.title}</a></li>)}</ul></nav>
        <main className="max-w-3xl">
          <p className="eyebrow">Documentation</p>
          <h1 className="font-display mt-2 text-[40px] font-extrabold tracking-tight">SheetEase guide</h1>
          {SECTIONS.map((s) => <section key={s.id} id={s.id} className="scroll-mt-24 border-b border-line py-8 text-[15.5px] leading-relaxed"><h2 className="font-display mb-3 text-[24px] font-bold">{s.title}</h2>{s.body}</section>)}
        </main>
      </div>
    </div>
  )
}
