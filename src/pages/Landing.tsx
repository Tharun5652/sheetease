import { ArrowRight, Barcode, Bot, Camera, Check, Download, FileSpreadsheet, GraduationCap, HardDriveDownload, Lock, Mic, ShieldCheck, Sparkles, Stethoscope, Store, Workflow, Wrench, X, Briefcase, School, History, WifiOff } from 'lucide-react'
import { AdaptiveTabs } from '@/components/shared/AdaptiveTabs'
import { motion, useScroll, useTransform } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GlassActionButton, GlassBadge, GlassButton, GlassCard, GlassSlideToConfirm } from '@/components/liquid-glass'
import { Wordmark, LogoMark } from '@/components/shared/Logo'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { notify } from '@/components/shared/notify'
import { useReveal } from '@/hooks/useReveal'
import { TEMPLATES } from '@/engines/templates'
import { parseEntry } from '@/engines/command'
import { computeSheet, formatValue } from '@/engines/formula'
import { workbookToXlsx } from '@/engines/excel'
import { deliver } from '@/services/files'
import { newRow } from '@/database/repo'
import { installHint, promptInstall, useInstall } from '@/services/install'
import { FaqAccordion } from './helpContent'
import type { Row } from '@/types'
import { useUI } from '@/store/ui'

const WAVE = ['#230407', '#790B13', '#A83B43', '#D4B58C']

function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-[calc(12px+var(--safe-top))] sm:px-4">
      <div className="mx-auto flex max-w-6xl items-center justify-between rounded-full border border-[#FFF0DC]/12 bg-[#230407]/55 py-2 pr-2 pl-4 text-[#FFF0DC] backdrop-blur-xl sm:pl-5">
        <Link to="/" aria-label="SheetEase" className="min-w-0 shrink"><Wordmark className="[&_span_span]:text-[#E08A8F]" /></Link>
        <nav className="hidden items-center gap-7 text-[14px] text-[#FFF0DC]/75 md:flex">
          <a href="#demo" className="hover:text-[#FFF0DC]">Demo</a>
          <a href="#features" className="hover:text-[#FFF0DC]">Features</a>
          <a href="#privacy" className="hover:text-[#FFF0DC]">Privacy</a>
          <a href="#faq" className="hover:text-[#FFF0DC]">FAQ</a>
          <Link to="/docs" className="hover:text-[#FFF0DC]">Docs</Link>
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          {/* On the narrowest phones the theme switch lives in the app; the header keeps "Open app" fully visible. */}
          <span className="max-[359px]:hidden"><ThemeToggle size="md" /></span>
          <GlassButton size="md" material="tinted" className="bg-[#FFF0DC] text-[#790B13]" asChild><Link to="/app">Open app</Link></GlassButton>
        </div>
      </div>
    </header>
  )
}

function Hero() {
  const nav = useNavigate()
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const lite = useUI((s) => s.lightweight || s.reduceMotion)
  const y = useTransform(scrollYProgress, [0, 1], [0, lite ? 0 : 120])
  const y2 = useTransform(scrollYProgress, [0, 1], [0, lite ? 0 : -60])
  const installEv = useInstall((s) => s.event)
  const installed = useInstall((s) => s.installed)
  const install = async () => {
    const r = await promptInstall()
    if (r === 'manual') notify.info('Install SheetEase', installHint())
  }
  const open = async (slider: HTMLElement | null) => {
    const go = () => nav('/app')
    try {
      const { sweepPage, sweepFrom } = await import('@/components/liquid-glass/glass-sweep')
      if (slider && !useUI.getState().reduceMotion && sweepPage({ ...sweepFrom(slider, 'center'), colors: WAVE, work: Promise.resolve(), change: go })) return
    } catch { /* plain navigation */ }
    go()
  }
  const sliderBox = useRef<HTMLDivElement>(null)
  return (
    <section ref={ref} className="relative isolate overflow-hidden bg-[#230407] px-5 pt-36 pb-24 text-[#FFF0DC] md:pt-44 md:pb-32">
      <motion.div style={{ y }} aria-hidden className="absolute inset-0 -z-10">
        <div className="drift absolute -top-40 left-1/2 size-[720px] -translate-x-1/2 rounded-full bg-[#790B13] opacity-80 blur-[120px]" />
        <div className="drift absolute top-40 -left-40 size-[420px] rounded-full bg-[#A83B43]/50 blur-[100px]" style={{ animationDelay: '-6s' }} />
        <div className="absolute -right-20 bottom-0 size-[380px] rounded-full bg-[#D4B58C]/20 blur-[110px]" />
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'linear-gradient(#FFF0DC 1px, transparent 1px), linear-gradient(90deg, #FFF0DC 1px, transparent 1px)', backgroundSize: '56px 56px', maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 75%)' }} />
      </motion.div>
      <div className="mx-auto max-w-6xl text-center">
        <div className="rise-in mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-[#FFF0DC]/15 bg-[#FFF0DC]/6 py-1.5 pr-4 pl-1.5 text-[13px]">
          <GlassBadge className="bg-[#FFF0DC] text-[#790B13]">Free</GlassBadge> No account needed · Works offline · Real .xlsx
        </div>
        <h1 className="font-display rise-in mx-auto max-w-4xl text-[44px] leading-[1.02] font-extrabold tracking-[-0.045em] md:text-[84px]" style={{ animationDelay: '60ms' }}>
          Excel work.<br /><span className="bg-gradient-to-r from-[#FFF0DC] via-[#E7D4BE] to-[#D4B58C] bg-clip-text text-transparent">Without the Excel work.</span>
        </h1>
        <p className="rise-in mx-auto mt-6 max-w-2xl text-[17px] text-[#FFF0DC]/75 md:text-[20px]" style={{ animationDelay: '120ms' }}>
          Create spreadsheets, capture photos, organise information and generate professional reports through one intelligent, free application.
        </p>
        <div className="rise-in mt-9 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: '180ms' }}>
          <GlassButton size="lg" material="tinted" className="bg-[#FFF0DC] text-[#790B13]" icon={<ArrowRight />} asChild><Link to="/app">Start for Free</Link></GlassButton>
          <GlassButton size="lg" asChild><a href="#demo">Explore Interactive Demo</a></GlassButton>
          {!installed && <GlassButton size="lg" icon={<Download />} iconPosition="start" onClick={install}>{installEv ? 'Install SheetEase' : 'Install SheetEase'}</GlassButton>}
        </div>
        <div ref={sliderBox} data-sweep-keep className="rise-in mx-auto mt-8 max-w-sm" style={{ animationDelay: '240ms' }}>
          <GlassSlideToConfirm size="md" fillClassName="bg-[#A83B43]" pendingLabel="Opening" successLabel="Welcome" onConfirm={async () => { await open(sliderBox.current) }}>Slide to open SheetEase</GlassSlideToConfirm>
        </div>
      </div>
      <motion.div style={{ y: y2 }} className="relative mx-auto mt-16 max-w-5xl md:mt-20">
        <ProductMock />
      </motion.div>
    </section>
  )
}

/** A faithful miniature of the real editor, built from the same markup and tokens. */
function ProductMock() {
  const rows = [['Teddy bear', 5, 499, 'Packaging damaged'], ['Water bottle', 2, 249, 'Broken'], ['Story book', 3, 180, 'Water damage'], ['Toy car', 1, 650, 'Customer return']] as const
  return (
    <div className="float-y relative">
      <div className="overflow-hidden rounded-[26px] border border-[#FFF0DC]/15 bg-[#FFFAF3] text-[#28090C] shadow-[0_40px_120px_-30px_rgba(0,0,0,.8)]">
        <div className="flex items-center gap-2 border-b border-[#790B13]/10 px-4 py-3">
          <span className="size-3 rounded-full bg-[#A83B43]" /><span className="size-3 rounded-full bg-[#D4B58C]" /><span className="size-3 rounded-full bg-[#E7D4BE]" />
          <span className="ml-3 flex items-center gap-2 text-[13px] font-semibold"><LogoMark size={18} /> Damaged stock — December</span>
          <span className="ml-auto rounded-full bg-[#790B13] px-3 py-1 text-[12px] font-medium text-[#FFF0DC]">Export</span>
        </div>
        <div className="grid md:grid-cols-[180px_1fr]">
          <aside className="hidden space-y-1 border-r border-[#790B13]/10 p-3 text-[12.5px] md:block">
            {['Home', 'Excel Files', 'Forms', 'Scan & Capture', 'AI Assistant', 'Excel Doctor'].map((x, i) => <div key={x} className={`rounded-lg px-3 py-2 ${i === 1 ? 'bg-[#790B13]/10 font-semibold text-[#790B13]' : 'opacity-60'}`}>{x}</div>)}
          </aside>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead className="bg-[#F6E2C8] text-[12px]"><tr>{['Product', 'Qty', 'Unit price', 'Total loss', 'Reason'].map((h) => <th key={h} className="border-r border-[#790B13]/10 px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r[0]} className="border-t border-[#790B13]/8">
                    <td className="px-3 py-2.5">{r[0]}</td><td className="px-3 text-right tabular-nums">{r[1]}</td><td className="px-3 text-right tabular-nums">₹{r[2]}.00</td>
                    <td className="bg-[#D4B58C]/10 px-3 text-right font-medium tabular-nums">₹{(r[1] * r[2]).toLocaleString('en-IN')}.00</td>
                    <td className="px-3"><span className="rounded-md bg-[#790B13]/8 px-1.5 py-0.5 text-[12px] text-[#790B13]">{r[3]}</span></td>
                  </tr>
                ))}
                <tr className="border-t-2 border-[#790B13]/40 bg-[#F6E2C8] font-semibold"><td className="px-3 py-2.5">Total</td><td className="px-3 text-right">11</td><td /><td className="px-3 text-right tabular-nums">₹4,683.00</td><td /></tr>
              </tbody>
            </table>
            <div className="flex items-center gap-2 border-t border-[#790B13]/10 px-4 py-3 text-[13px] text-[#28090C]/55"><Sparkles className="size-4 text-[#A83B43]" /> “2 puzzles at 320, box crushed”</div>
          </div>
        </div>
      </div>
      <div className="absolute -right-3 -bottom-10 hidden w-56 overflow-hidden rounded-[34px] border-[6px] border-[#28090C] bg-[#FFF0DC] text-[#28090C] shadow-2xl sm:block md:-right-10">
        <div className="bg-[#790B13] px-4 pt-5 pb-4 text-[#FFF0DC]"><p className="text-[10px] tracking-widest text-[#D4B58C] uppercase">New record</p><p className="font-display text-[15px] font-bold">Damaged stock</p></div>
        <div className="space-y-2.5 p-4 text-[12px]">
          {[['Product', 'Teddy bear'], ['Quantity', '5'], ['Unit price', '₹499']].map(([k, v]) => <div key={k}><p className="opacity-60">{k}</p><p className="rounded-lg border border-[#790B13]/15 bg-white px-2.5 py-1.5 font-medium">{v}</p></div>)}
          <div className="grid h-16 place-items-center rounded-lg border-2 border-dashed border-[#790B13]/25 text-[#A83B43]"><Camera className="size-5" /></div>
          <div className="rounded-full bg-[#790B13] py-2 text-center font-semibold text-[#FFF0DC]">Total loss ₹2,495</div>
        </div>
      </div>
    </div>
  )
}

/** The interactive demo uses the real Zero Excel parser, formula engine and Excel generator. */
function Demo() {
  const [sheet] = useState(() => TEMPLATES[0].build()[0])
  const [rows, setRows] = useState<Row[]>(() => {
    const c = (n: string) => sheet.columns.find((x) => x.name === n)!.id
    return [newRow({ [c('Product')]: 'Teddy bear', [c('Quantity')]: 5, [c('Unit price')]: 499, [c('Damage reason')]: 'Packaging damaged' })]
  })
  const [text, setText] = useState('2 water bottles at 249, broken')
  const s = useMemo(() => ({ ...sheet, rows }), [sheet, rows])
  const { values, totals } = useMemo(() => computeSheet(s), [s])
  const shown = sheet.columns.filter((c) => ['Product', 'Quantity', 'Unit price', 'Total loss', 'Damage reason'].includes(c.name))
  const add = () => {
    const p = parseEntry(text, sheet.columns)
    if (!Object.keys(p.cells).length) return notify.warning('Try “3 story books at 180, water damage”')
    setRows((r) => [...r, newRow(p.cells, 'command')])
    setText('')
  }
  const generate = async () => {
    const blob = await workbookToXlsx({ id: 'demo', name: 'SheetEase demo', sheets: [s], createdAt: Date.now(), updatedAt: Date.now() }, { loadPhoto: async () => undefined })
    await deliver(blob, 'SheetEase demo - damaged stock.xlsx')
  }
  return (
    <section id="demo" className="px-5 py-24 md:py-32">
      <div className="mx-auto max-w-6xl">
        <SectionHead eyebrow="Interactive demo" title="Type a sentence. Get a spreadsheet." text="This runs the real SheetEase engine in your browser. Add a few records in plain words, then download a genuine Excel file with formulas and totals." />
        <div data-reveal className="relative overflow-hidden rounded-[32px] bg-[#790B13] p-4 md:p-8">
          <div aria-hidden className="drift absolute -top-24 -left-20 size-96 rounded-full bg-[#A83B43] blur-3xl" />
          <div aria-hidden className="absolute right-0 -bottom-24 size-80 rounded-full bg-[#450609] blur-3xl" />
          <div className="relative grid gap-5 lg:grid-cols-[360px_1fr]">
            <GlassCard className="text-[#28090C] dark:text-[#FFF0DC]">
              <form className="space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); add() }}>
                <p className="font-display text-[18px] font-bold">Damaged stock report</p>
                <label className="block text-[13px] opacity-75" htmlFor="demo-input">Say what happened</label>
                <input id="demo-input" className="field !h-12 text-[15px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="3 story books at 180, water damage" />
                <div className="flex flex-wrap gap-1.5 text-[12px]">
                  {['3 story books at 180, water damage', '1 toy car for 650 customer return', '4 puzzles at 320 broken'].map((x) => <button type="button" key={x} onClick={() => setText(x)} className="rounded-full bg-[#790B13]/10 px-2.5 py-1 dark:bg-[#FFF0DC]/10">{x}</button>)}
                </div>
                <div className="flex gap-2 pt-1">
                  <GlassButton size="md" type="submit" icon={<Sparkles />} iconPosition="start">Add record</GlassButton>
                </div>
              </form>
            </GlassCard>
            <div className="overflow-hidden rounded-[22px] bg-[#FFFAF3] text-[#28090C]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-[13.5px]">
                  <thead className="bg-[#F6E2C8] text-left text-[12px]"><tr>{shown.map((c) => <th key={c.id} className="px-3 py-2.5 font-semibold">{c.name}</th>)}</tr></thead>
                  <tbody>
                    {rows.map((r, ri) => (
                      <motion.tr key={r.id} initial={{ opacity: 0, backgroundColor: 'rgba(212,181,140,.45)' }} animate={{ opacity: 1, backgroundColor: 'rgba(212,181,140,0)' }} transition={{ duration: 1.2 }} className="border-t border-[#790B13]/8">
                        {shown.map((c) => <td key={c.id} className={`px-3 py-2.5 ${['Quantity', 'Unit price', 'Total loss'].includes(c.name) ? 'text-right tabular-nums' : ''}`}>{formatValue(values[ri][sheet.columns.indexOf(c)], c)}</td>)}
                      </motion.tr>
                    ))}
                    <tr className="border-t-2 border-[#790B13]/40 bg-[#F6E2C8] font-semibold">
                      {shown.map((c, i) => <td key={c.id} className="px-3 py-2.5 text-right tabular-nums">{i === 0 ? <span className="float-left">Total</span> : c.name === 'Total loss' || c.name === 'Quantity' ? formatValue(totals[sheet.columns.indexOf(c)] ?? 0, c) : ''}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#790B13]/10 p-4">
                <p className="text-[13px] opacity-60">{rows.length} records · Total loss is a live Excel formula</p>
                <GlassActionButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC] data-[state=success]:bg-[#1f7a4d]" pendingLabel="Generating" successLabel="Downloaded" resetAfter={2200} icon={<FileSpreadsheet />} onAction={generate}>Generate Excel</GlassActionButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function SectionHead({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div data-reveal className="mx-auto mb-12 max-w-3xl text-center">
      <p className="eyebrow mb-3">{eyebrow}</p>
      <h2 className="font-display text-[34px] leading-[1.08] font-extrabold tracking-[-0.035em] md:text-[52px]">{title}</h2>
      {text && <p className="mt-4 text-[17px] text-muted">{text}</p>}
    </div>
  )
}

const FEATURES = [
  { icon: <FileSpreadsheet />, title: 'Real Excel, both ways', text: 'Create, edit and import .xlsx and .csv. Exports keep formulas, totals, formatting, drop-downs and photos in their rows.' },
  { icon: <Camera />, title: 'Camera & barcode', text: 'Photograph evidence, scan barcodes and QR codes, count stock by scanning, and queue photos to sort later.' },
  { icon: <Bot />, title: 'Zero Excel Mode', text: '“5 teddy bears at 499, packaging damaged” becomes a complete record. Preview first, always.' },
  { icon: <Stethoscope />, title: 'Excel Doctor', text: 'Finds blanks, duplicates, text-numbers, typos of the same name and formula errors, with a side-by-side repair preview.' },
  { icon: <Workflow />, title: 'Teach Once', text: 'Turn the exports and backups you repeat into a one-tap recipe like Daily Closing.' },
  { icon: <History />, title: 'Excel Time Machine', text: 'Up to 60 versions per workbook, Recently Deleted and undo everywhere.' },
  { icon: <Mic />, title: 'Voice & text reading', text: 'Speak a field, or read a printed list or PDF into rows, with low-confidence lines flagged.' },
  { icon: <WifiOff />, title: 'Offline & installable', text: 'Install it on phone or computer. Your work keeps going without a connection.' },
]

function Features() {
  return (
    <section id="features" className="bg-surface-2/50 px-5 py-24 md:py-32">
      <div className="mx-auto max-w-6xl">
        <SectionHead eyebrow="Core functionality" title="Everything begins with a reliable free core." text="Built for the way work really happens: on a shop floor, in a classroom, at a site visit or at the end of a long day." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <div key={f.title} data-reveal className="panel p-6" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
              <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-ink [&_svg]:size-6">{f.icon}</span>
              <h3 className="font-display mt-5 text-[18px] font-bold tracking-tight">{f.title}</h3>
              <p className="mt-2 text-[14.5px] text-muted">{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Flow() {
  const [step, setStep] = useState<'capture' | 'check' | 'generate'>('capture')
  const content = {
    capture: { icon: <Barcode />, title: 'Capture once', text: 'Scan the barcode, take the photo, say the quantity. Known products fill themselves in from your earlier records.' },
    check: { icon: <ShieldCheck />, title: 'Check once', text: 'Required fields, duplicates and totals are checked before anything is saved. Values read by the camera or voice stay marked until you confirm them.' },
    generate: { icon: <Wrench />, title: 'Generate everything', text: 'The same records become an Excel workbook, a PDF report, a CSV for your accountant and a backup: Enter Once, Generate Everything.' },
  }[step]
  return (
    <section className="px-5 py-24 md:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
        <div data-reveal>
          <p className="eyebrow mb-3">From four apps to one flow</p>
          <h2 className="font-display text-[34px] leading-[1.08] font-extrabold tracking-[-0.035em] md:text-[48px]">Scan → Capture → Confirm → Export.</h2>
          <p className="mt-4 text-[17px] text-muted">A damaged-stock report used to mean opening a workbook, typing details, moving and resizing photos, calculating losses and formatting. Now it’s four simple actions.</p>
          <div className="mt-8"><AdaptiveTabs<typeof step> aria-label="Steps" size="lg" value={step} onValueChange={setStep} options={[{ value: 'capture', label: 'Capture' }, { value: 'check', label: 'Check' }, { value: 'generate', label: 'Generate' }]} /></div>
        </div>
        <div data-reveal className="relative overflow-hidden rounded-[32px] bg-[#450609] p-8 text-[#FFF0DC] md:p-10">
          <div aria-hidden className="drift absolute -right-16 -bottom-16 size-72 rounded-full bg-[#A83B43] blur-3xl" />
          <motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }} className="relative">
            <span className="grid size-14 place-items-center rounded-2xl bg-[#FFF0DC] text-[#790B13] [&_svg]:size-7">{content.icon}</span>
            <h3 className="font-display mt-6 text-[28px] font-bold">{content.title}</h3>
            <p className="mt-3 text-[16px] text-[#FFF0DC]/75">{content.text}</p>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

function UseCases() {
  const cases = [
    { icon: <Store />, title: 'Retail', text: 'Damaged stock, inventory counts with a barcode scanner, daily sales with GST.' },
    { icon: <School />, title: 'Education', text: 'Attendance, marks with automatic percentages and results, fee records.' },
    { icon: <Briefcase />, title: 'Small business', text: 'Orders and balances due, expenses with receipt photos, field visit reports.' },
    { icon: <GraduationCap />, title: 'Personal', text: 'Household budgets, collections, anything you’d otherwise keep in a notebook.' },
  ]
  return (
    <section className="px-5 py-24 md:py-32">
      <div className="mx-auto max-w-6xl">
        <SectionHead eyebrow="Real-world use cases" title="Made for everyday spreadsheet work." />
        <div className="grid gap-4 md:grid-cols-4">{cases.map((c) => <div key={c.title} data-reveal className="panel p-6"><span className="text-accent [&_svg]:size-7">{c.icon}</span><h3 className="font-display mt-4 text-[18px] font-bold">{c.title}</h3><p className="mt-2 text-[14.5px] text-muted">{c.text}</p></div>)}</div>
        <div data-reveal className="mt-10 flex flex-wrap justify-center gap-2">{TEMPLATES.map((t) => <Link key={t.id} to={`/app/templates?use=${t.id}`} className="press panel !rounded-full px-4 py-2 text-[14px] font-medium">{t.emoji} {t.name}</Link>)}</div>
      </div>
    </section>
  )
}

function Compare() {
  const rows = [
    ['Enter data', 'Small cells, easy to mistype', 'Large forms, choices, voice and barcode'],
    ['Photos', 'Insert, resize and align by hand', 'Taken in the app, placed in the right row'],
    ['Totals & tax', 'Write and copy formulas', 'Calculated for you, exported as real formulas'],
    ['Mistakes', 'Found later, by someone else', 'Excel Doctor flags them before export'],
    ['Repeating reports', 'Rebuild every day', 'One-tap recipes'],
    ['Cost', 'Licence or subscription', 'Free, account optional'],
  ]
  return (
    <section className="bg-surface-2/50 px-5 py-24 md:py-32">
      <div className="mx-auto max-w-5xl">
        <SectionHead eyebrow="Traditional Excel vs SheetEase" title="Excel is the output. Simplicity is the product." />
        <div data-reveal className="panel overflow-hidden">
          <table className="w-full text-[14.5px]">
            <thead><tr className="text-left"><th className="p-4" /><th className="p-4 text-muted">Traditional spreadsheet work</th><th className="bg-primary/6 p-4 text-primary">With SheetEase</th></tr></thead>
            <tbody className="divide-y divide-line">{rows.map(([a, b, c]) => <tr key={a}><td className="p-4 font-semibold">{a}</td><td className="p-4 text-muted"><X className="mr-2 inline size-4 text-danger" />{b}</td><td className="bg-primary/6 p-4"><Check className="mr-2 inline size-4 text-success" />{c}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

function Privacy() {
  const items = [
    { icon: <Lock />, title: 'Stored on your device', text: 'Records and photos live in your browser’s private storage. There is no SheetEase server holding your data.' },
    { icon: <HardDriveDownload />, title: 'Encrypted backups', text: 'One portable file, optionally protected with AES-256 and your own passphrase.' },
    { icon: <ShieldCheck />, title: 'Nothing silent', text: 'The assistant, OCR and repairs always show a preview. Downloads of the text reader and voice services ask first.' },
    { icon: <Sparkles />, title: 'Safe files', text: 'Imports are checked, CSV exports are protected against formula injection and your original Excel file is never changed.' },
  ]
  return (
    <section id="privacy" className="bg-[#230407] px-5 py-24 text-[#FFF0DC] md:py-32">
      <div className="mx-auto max-w-6xl">
        <div data-reveal className="mx-auto mb-12 max-w-3xl text-center">
          <p className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-[#D4B58C] uppercase">Privacy & security</p>
          <h2 className="font-display text-[34px] leading-[1.08] font-extrabold tracking-[-0.035em] md:text-[52px]">Your data stays yours.</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-4">{items.map((x) => <div key={x.title} data-reveal className="rounded-3xl border border-[#FFF0DC]/10 bg-[#FFF0DC]/4 p-6"><span className="text-[#D4B58C] [&_svg]:size-7">{x.icon}</span><h3 className="font-display mt-4 text-[18px] font-bold">{x.title}</h3><p className="mt-2 text-[14.5px] text-[#FFF0DC]/70">{x.text}</p></div>)}</div>
        <div data-reveal className="mx-auto mt-16 max-w-3xl rounded-[28px] border border-[#D4B58C]/30 p-8 text-center">
          <p className="font-display text-[24px] font-bold md:text-[30px]">Our free-usage commitment</p>
          <p className="mt-3 text-[16px] text-[#FFF0DC]/75">Every core feature stays free: no subscriptions, no export watermarks, no paid AI keys and no account required (a free account is optional). SheetEase is built on open-source software and runs on the devices you already own.</p>
        </div>
      </div>
    </section>
  )
}

function Faq() {
  return (
    <section id="faq" className="px-5 py-24 md:py-32">
      <div className="mx-auto max-w-3xl">
        <SectionHead eyebrow="FAQ" title="Questions, answered." />
        <div data-reveal className="relative overflow-hidden rounded-[32px] bg-[#790B13] p-5 md:p-8">
          <div aria-hidden className="absolute -top-16 -right-16 size-72 rounded-full bg-[#A83B43] blur-3xl" />
          <div className="relative"><FaqAccordion /></div>
        </div>
        <div data-reveal className="mt-10 grid gap-3 sm:grid-cols-2">
          <Link to="/docs" className="panel press p-5"><p className="font-semibold">Documentation</p><p className="text-[14px] text-muted">Getting started, every feature, limits and licences.</p></Link>
          <Link to="/app/help" className="panel press p-5"><p className="font-semibold">Help centre</p><p className="text-[14px] text-muted">Shortcuts, FAQ and known limitations inside the app.</p></Link>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-line px-5 pt-14 pb-[calc(32px+var(--safe-bottom))]">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div><Wordmark /><p className="mt-3 max-w-xs text-[14px] text-muted">You do the work. We handle the Excel.</p><p className="mt-6 text-[12px] text-faint">SheetEase — One App. Every Spreadsheet. Everyone.</p></div>
        <div><p className="mb-3 text-[13px] font-semibold">Product</p><ul className="space-y-2 text-[14px] text-muted"><li><Link to="/app">Open the app</Link></li><li><a href="#demo">Interactive demo</a></li><li><Link to="/app/templates">Templates</Link></li></ul></div>
        <div><p className="mb-3 text-[13px] font-semibold">Resources</p><ul className="space-y-2 text-[14px] text-muted"><li><Link to="/docs">Documentation</Link></li><li><Link to="/app/help">Help centre</Link></li><li><Link to="/docs#licences">Licences</Link></li></ul></div>
        <div><p className="mb-3 text-[13px] font-semibold">Trust</p><ul className="space-y-2 text-[14px] text-muted"><li><a href="#privacy">Privacy</a></li><li><Link to="/docs#limits">Known limitations</Link></li></ul></div>
      </div>
      <p className="mx-auto mt-12 max-w-6xl text-[12px] text-faint">Interface components from Liquid Glass UI (MIT) by Bilal Abdullah Gürşen. Microsoft Excel is a trademark of Microsoft Corporation; SheetEase is not affiliated with Microsoft.</p>
    </footer>
  )
}

export default function Landing() {
  useReveal()
  return (
    <div className="min-h-dvh">
      <Nav />
      <Hero />
      <Demo />
      <Flow />
      <Features />
      <UseCases />
      <Compare />
      <Privacy />
      <Faq />
      <Footer />
    </div>
  )
}
