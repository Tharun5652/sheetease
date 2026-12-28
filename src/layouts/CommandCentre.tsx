import { Bot, Camera, FilePlus2, FileSpreadsheet, HardDriveDownload, Moon, Rows3, Search, Stethoscope, Upload, Zap } from 'lucide-react'
import Fuse from 'fuse.js'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { GlassSearch, SEARCH, type GlassSearchItem, type GlassSearchLayer } from '@/components/liquid-glass/glass-search'
import { db } from '@/database/db'
import { computeSheet, formatValue } from '@/engines/formula'
import { ALL_NAV } from './nav'
import { useUI } from '@/store/ui'
import { quickCreate } from './quickCreate'

// The kit can bud its layers off the field's end as bare icon droplets. Here they read as three
// unexplained buttons, so none ever fit; Actions, Files and Records show as labelled chips above
// the results instead. (A setting of the kit; its files stay as they came.)
SEARCH.bodyMin = Number.MAX_SAFE_INTEGER

/** Smart Command Centre: one field that finds actions, files and individual records. */
export function CommandCentre({ className = 'w-full', arrive = false, onDone }: { className?: string; arrive?: boolean; onDone?: () => void }) {
  const nav = useNavigate()
  const { t } = useTranslation()
  const layers = useMemo<GlassSearchLayer[]>(
    () => [
      {
        value: 'actions',
        label: 'Actions',
        icon: <Zap />,
        items: [
          { value: 'new', label: 'New blank workbook', keywords: ['create', 'excel', 'sheet', 'report'] , icon: <FilePlus2 /> },
          { value: 'import', label: 'Import Excel or CSV', keywords: ['open', 'upload', 'xlsx'], icon: <Upload /> },
          { value: 'capture', label: 'Scan & capture', keywords: ['camera', 'photo', 'barcode', 'qr', 'ocr'], icon: <Camera /> },
          { value: 'assistant', label: 'Type a record in plain words', keywords: ['ai', 'zero excel', 'voice', 'sentence'], icon: <Bot /> },
          { value: 'doctor', label: 'Check a workbook for problems', keywords: ['excel doctor', 'errors', 'duplicates', 'clean'], icon: <Stethoscope /> },
          { value: 'backup', label: 'Back up everything now', keywords: ['backup', 'export', 'save'], icon: <HardDriveDownload /> },
          { value: 'theme', label: 'Switch light / dark theme', keywords: ['dark', 'night', 'appearance'], icon: <Moon /> },
          { value: 'shield', label: 'Toggle Privacy Shield', keywords: ['hide', 'confidential', 'screen share'], icon: <Search /> },
          ...ALL_NAV.map((n) => ({ value: 'nav:' + n.to, label: `Go to ${t('nav.' + n.key)}`, keywords: [n.key] })),
        ],
      },
      {
        value: 'files',
        label: 'Files',
        icon: <FileSpreadsheet />,
        search: async (q) => {
          const all = await db.workbooks.filter((w) => !w.deletedAt).toArray()
          const fuse = new Fuse(all, { keys: ['name', 'sheets.name', 'description'], threshold: 0.4 })
          return (q ? fuse.search(q).map((r) => r.item) : all.sort((a, b) => b.updatedAt - a.updatedAt)).slice(0, 8).map((w) => ({ value: 'wb:' + w.id, label: `${w.emoji ?? '📄'} ${w.name}`, description: `${w.sheets.reduce((n, s) => n + s.rows.length, 0)} records` }))
        },
      },
      {
        value: 'records',
        label: 'Records',
        icon: <Rows3 />,
        search: async (q, signal) => {
          if (q.trim().length < 2) return []
          const all = await db.workbooks.filter((w) => !w.deletedAt).toArray()
          const out: GlassSearchItem[] = []
          const needle = q.toLowerCase()
          for (const w of all) for (const s of w.sheets) {
            if (signal.aborted || out.length >= 12) break
            const { values } = computeSheet(s, w)
            values.forEach((row, ri) => {
              if (out.length >= 12) return
              const text = row.map((v, ci) => formatValue(v, s.columns[ci])).join(' · ')
              if (text.toLowerCase().includes(needle)) out.push({ value: `rec:${w.id}:${s.id}:${s.rows[ri].id}`, label: text.slice(0, 80), description: `${w.name} › ${s.name} › row ${ri + 1}` })
            })
          }
          return out
        },
      },
    ],
    [t],
  )
  const onAction = async (item: GlassSearchItem) => {
    const v = item.value
    onDone?.()
    if (v.startsWith('nav:')) return nav(v.slice(4))
    if (v.startsWith('wb:')) return nav(`/app/w/${v.slice(3)}`)
    if (v.startsWith('rec:')) {
      const [, w, s, r] = v.split(':')
      return nav(`/app/w/${w}?sheet=${s}&row=${r}`)
    }
    const ui = useUI.getState()
    switch (v) {
      case 'new': return quickCreate(nav, 'blank')
      case 'import': return quickCreate(nav, 'import')
      case 'capture': return nav('/app/capture')
      case 'assistant': return nav('/app/assistant')
      case 'doctor': return nav('/app/doctor')
      case 'backup': return nav('/app/backups?now=1')
      case 'theme': return ui.set({ theme: document.documentElement.classList.contains('dark') ? 'light' : 'dark' })
      case 'shield': return ui.set({ privacyShield: !ui.privacyShield })
    }
  }
  return <GlassSearch className={className} label="Search SheetEase" placeholder="Search files, records or actions  ⌘K" layers={layers} onAction={onAction} arrive={arrive} empty="Nothing matches. Try a file name, a product or an action." />
}
