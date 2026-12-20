import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, FileSpreadsheet, ShieldCheck, Sparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { GlassButton } from '@/components/liquid-glass'
import { useUI } from '@/store/ui'

const STEPS = [
  { icon: <FileSpreadsheet />, title: 'Excel is the output. Simplicity is the product.', text: 'Fill simple forms instead of tiny cells. SheetEase builds a real .xlsx file with totals, formatting and photos.' },
  { icon: <Camera />, title: 'Capture, don’t type.', text: 'Take photos, scan barcodes or read a printed list. Every value read automatically is marked until you confirm it.' },
  { icon: <Sparkles />, title: 'Say it the way you’d say it.', text: '“5 teddy bears at 499, packaging damaged” becomes a complete record. It runs on this device, with no paid AI service.' },
  { icon: <ShieldCheck />, title: 'Your data stays with you.', text: 'No account needed. Records and photos are stored on this device and work offline. Make a backup any time.' },
]

/** Guided Beginner Mode: a short first-run introduction. */
export function Onboarding() {
  const [i, setI] = useState(0)
  const set = useUI((s) => s.set)
  const nav = useNavigate()
  const done = (go?: string) => {
    set({ onboarded: true })
    if (go) nav(go)
  }
  const step = STEPS[i]
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#230407]/70 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Welcome to SheetEase">
      <div className="pop-in w-full max-w-md overflow-hidden rounded-[32px] bg-[#FFF0DC] text-[#28090C] shadow-lift dark:bg-[#2f070b] dark:text-[#FFF0DC]">
        <div className="relative h-40 overflow-hidden bg-[#790B13]">
          <div aria-hidden className="drift absolute -top-10 -left-10 size-56 rounded-full bg-[#A83B43] blur-2xl" />
          <AnimatePresence mode="wait">
            <motion.div key={i} initial={{ opacity: 0, scale: 0.8, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} className="absolute inset-0 grid place-items-center">
              <span className="grid size-20 place-items-center rounded-[26px] bg-[#FFF0DC] text-[#790B13] shadow-lift [&_svg]:size-9">{step.icon}</span>
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="p-7">
          <AnimatePresence mode="wait">
            <motion.div key={i} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }}>
              <h2 className="font-display text-[22px] leading-tight font-bold tracking-tight">{step.title}</h2>
              <p className="mt-2 text-[15px] opacity-75">{step.text}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-6 flex items-center gap-1.5" aria-hidden>
            {STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all duration-300 ${k === i ? 'w-6 bg-[#790B13] dark:bg-[#E08A8F]' : 'w-1.5 bg-current/20'}`} />)}
          </div>
          <div className="mt-6 flex items-center justify-between gap-2">
            <button className="btn-plain text-[14px] opacity-70" onClick={() => done()}>Skip</button>
            {i < STEPS.length - 1 ? (
              <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" onClick={() => setI(i + 1)}>Next</GlassButton>
            ) : (
              <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" onClick={() => done('/app/templates?use=damaged-stock')}>Make my first report</GlassButton>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
