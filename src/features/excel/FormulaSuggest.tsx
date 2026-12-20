// Formula autocomplete: suggests functions (and column names) while typing after "=",
// and shows the arguments of the function the caret is in.
import { useEffect, useState, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { Sheet } from '@/types'
import { FUNCTION_INFO, suggestFunctions, type FunctionInfo } from '@/engines/functionInfo'
import { cn } from '@/utils/id'

type Field = HTMLInputElement | HTMLSelectElement

/** The function call the caret is inside, e.g. "VLOOKUP" in =VLOOKUP(A2, |. */
export function currentCall(text: string): string | null {
  let depth = 0
  let inStr = false
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i]
    if (ch === '"') inStr = !inStr
    if (inStr) continue
    if (ch === ')') depth++
    else if (ch === '(') {
      if (depth === 0) { const m = /([A-Z][A-Z0-9.]*)\s*$/i.exec(text.slice(0, i)); return m ? m[1].toUpperCase() : null }
      depth--
    }
  }
  return null
}

export function useFormulaSuggest(value: string, ref: RefObject<Field | null>, onChange: (v: string) => void, sheet?: Sheet) {
  const [caret, setCaret] = useState(value.length)
  const [index, setIndex] = useState(0)
  const [closed, setClosed] = useState(false)
  useEffect(() => { setCaret((ref.current as HTMLInputElement | null)?.selectionStart ?? value.length); setClosed(false) }, [value, ref])
  const isFormula = value.startsWith('=')
  const before = value.slice(0, caret)
  const token = isFormula && !/"[^"]*$/.test(before.replace(/"[^"]*"/g, '')) ? /([A-Za-z][A-Za-z0-9.]*)$/.exec(before)?.[1] ?? '' : ''
  const colToken = isFormula ? /\[([^\]]*)$/.exec(before)?.[1] : undefined
  const fnItems = token && !/^[A-Z]{1,3}\d+$/i.test(token) ? suggestFunctions(token) : []
  const colItems = colToken !== undefined && sheet ? sheet.columns.filter((c) => c.name.toLowerCase().includes(colToken.toLowerCase())).slice(0, 8) : []
  const items: { label: string; detail: string; insert: string; from: number }[] = colItems.length
    ? colItems.map((c) => ({ label: `[${c.name}]`, detail: `${c.type} column`, insert: `[${c.name}]`, from: caret - colToken!.length - 1 }))
    : fnItems.map((f) => ({ label: f.name, detail: f.description, insert: `${f.name}(`, from: caret - token.length }))
  const open = isFormula && !closed && items.length > 0 && !(items.length === 1 && items[0].insert === `${token.toUpperCase()}(` && value[caret] === '(')
  const call = isFormula ? currentCall(before) : null
  const info: FunctionInfo | undefined = call ? FUNCTION_INFO[call] : undefined
  const accept = (i: number) => {
    const it = items[i]
    if (!it) return
    const next = value.slice(0, it.from) + it.insert + value.slice(caret)
    onChange(next)
    const pos = it.from + it.insert.length
    requestAnimationFrame(() => { const el = ref.current as HTMLInputElement | null; el?.setSelectionRange?.(pos, pos); setCaret(pos) })
    setIndex(0)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): boolean => {
    if (!open) return false
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => (i + 1) % items.length); return true }
    if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => (i - 1 + items.length) % items.length); return true }
    if (e.key === 'Tab' || (e.key === 'Enter' && token.length > 0)) { e.preventDefault(); accept(Math.min(index, items.length - 1)); return true }
    if (e.key === 'Escape') { e.preventDefault(); setClosed(true); return true }
    return false
  }
  const onCaret = () => setCaret((ref.current as HTMLInputElement | null)?.selectionStart ?? value.length)
  return { open, items, index: Math.min(index, Math.max(0, items.length - 1)), accept, onKeyDown, onCaret, info }
}

export function FormulaSuggest({ open, items, index, accept, info, anchor }: ReturnType<typeof useFormulaSuggest> & { anchor: RefObject<Field | null> }) {
  const el = anchor.current
  if (!el || (!open && !info)) return null
  const r = el.getBoundingClientRect()
  const below = r.bottom + 260 < window.innerHeight
  return createPortal(
    <div className="fixed z-[200] w-[340px] max-w-[92vw] overflow-hidden rounded-xl border border-line bg-surface/95 text-[12.5px] shadow-lift backdrop-blur-xl" style={{ left: Math.min(r.left, window.innerWidth - 350), ...(below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 }) }} role="listbox" aria-label="Formula suggestions">
      {info && (
        <div className="border-b border-line bg-primary/6 px-3 py-2">
          <p className="font-mono text-[12px] font-semibold text-primary">{info.syntax}</p>
          <p className="mt-0.5 text-muted">{info.description}</p>
        </div>
      )}
      {open && items.map((it, i) => (
        <button
          key={it.label}
          type="button"
          role="option"
          aria-selected={i === index}
          className={cn('flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-primary/8', i === index && 'bg-primary/10')}
          onMouseDown={(e) => { e.preventDefault(); accept(i) }}
        >
          <span className="font-mono font-semibold">{it.label}</span>
          <span className="line-clamp-1 text-[11.5px] text-muted">{it.detail}</span>
        </button>
      ))}
    </div>,
    document.body,
  )
}
