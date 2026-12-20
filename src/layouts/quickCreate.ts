import type { NavigateFunction } from 'react-router-dom'
import { createWorkbook } from '@/database/repo'
import { importSpreadsheet } from '@/services/workflows'
import { pickFiles } from '@/services/files'
import { notify } from '@/components/shared/notify'
import { prompt } from '@/components/shared/Prompt'

/** Universal Quick Create: start new work from anywhere. */
export async function quickCreate(nav: NavigateFunction, kind: 'blank' | 'import' | 'template' | 'capture' | 'sentence') {
  if (kind === 'template') return nav('/app/templates')
  if (kind === 'capture') return nav('/app/capture')
  if (kind === 'sentence') return nav('/app/assistant')
  if (kind === 'blank') {
    const name = await prompt({ title: 'New Workbook', label: 'Workbook name', value: 'Untitled workbook', confirmLabel: 'Create' })
    if (!name) return
    const wb = await createWorkbook(name)
    return nav(`/app/w/${wb.id}`)
  }
  const [file] = await pickFiles('.xlsx,.xlsm,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  if (!file) return
  try {
    const p = importSpreadsheet(file)
    notify.promise(p, { loading: `Importing ${file.name}…`, success: (r) => `Imported ${r.wb.sheets.length} sheet${r.wb.sheets.length > 1 ? 's' : ''}` })
    const { wb } = await p
    nav(`/app/w/${wb.id}`)
  } catch {
    // The toast above already explains what went wrong.
  }
}
