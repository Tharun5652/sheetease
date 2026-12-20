import { HardDriveDownload, HardDriveUpload, Lock, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GlassActionButton, GlassButton } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { backupNow } from '@/services/workflows'
import { readBackup, restoreBackup } from '@/engines/backup'
import { pickFiles } from '@/services/files'
import { prompt } from '@/components/shared/Prompt'
import { confirm } from '@/components/shared/Confirm'
import { notify, errorMessage } from '@/components/shared/notify'
import { PageHeader } from '@/components/shared/ui'
import { resolvedTheme, useUI } from '@/store/ui'
import { storageEstimate } from '@/database/db'
import { formatBytes, timeAgo } from '@/utils/id'
import { useEditor } from '@/store/editor'
import { track } from '@/services/telemetry'

export default function Backups() {
  const [params] = useSearchParams()
  const theme = resolvedTheme(useUI((s) => s.theme))
  const last = useUI((s) => s.lastBackupAt)
  const [encrypt, setEncrypt] = useState(false)
  const [storage, setStorage] = useState({ usage: 0, quota: 0, persisted: false })
  useEffect(() => void storageEstimate().then(setStorage), [])
  const create = async () => {
    let pass: string | undefined
    if (encrypt) {
      const p = await prompt({ title: 'Choose a Passphrase', message: 'You’ll need it to restore. SheetEase can’t recover a forgotten passphrase.', label: 'Passphrase (8+ characters)', type: 'password', confirmLabel: 'Encrypt' })
      if (!p) throw new Error('Cancelled')
      if (p.length < 8) { notify.warning('Use at least 8 characters'); throw new Error('Passphrase too short') }
      const again = await prompt({ title: 'Repeat the Passphrase', label: 'Passphrase again', type: 'password', confirmLabel: 'Create Backup' })
      if (again !== p) { notify.warning('The passphrases don’t match'); throw new Error('Mismatch') }
      pass = p
    }
    await useEditor.getState().flush()
    const s = await backupNow(pass)
    notify.success('Backup saved', `${s.workbooks} workbooks · ${s.photos} photos${pass ? ' · encrypted' : ''}`)
  }
  useEffect(() => { if (params.get('now')) void create().catch(() => {}) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const restore = async () => {
    const [file] = await pickFiles('.sheetease,.zip,application/zip,application/octet-stream')
    if (!file) return
    let pass: string | undefined
    try {
      let manifest
      try { manifest = (await readBackup(file)).manifest } catch (e) {
        if (!(e as { needsPass?: boolean }).needsPass) throw e
        pass = (await prompt({ title: 'Encrypted Backup', label: 'Passphrase', type: 'password', confirmLabel: 'Unlock' })) ?? undefined
        if (!pass) return
        manifest = (await readBackup(file, pass)).manifest
      }
      const ok = await confirm({ title: `Restore ${manifest.workbooks} workbooks and ${manifest.photos} photos?`, message: `Backup from ${new Date(manifest.createdAt).toLocaleString()}. Workbooks with the same identity are replaced by the backup’s copy; everything else stays.`, confirmLabel: 'Restore' })
      if (!ok) return
      useEditor.setState({ wb: null })
      await restoreBackup(file, pass)
      track('restore')
      notify.success('Backup restored')
    } catch (e) {
      notify.error('Restore failed', errorMessage(e))
    }
  }
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Backups" title="Your data, in one portable file" subtitle="A backup holds every workbook, photo, version, recipe, export profile and setting. Keep it on a pen drive, in email or any cloud folder you already use, and restore on any device." />
      <div className="grid gap-4 md:grid-cols-2">
        <section className="panel p-5">
          <HardDriveDownload className="size-7 text-accent" />
          <h2 className="font-display mt-3 text-[18px] font-semibold">Create a backup</h2>
          <p className="mt-1 text-[14px] text-muted">{last ? `Last backup ${timeAgo(last)}.` : 'You haven’t made one yet.'}</p>
          <div className="my-4"><Switch theme={theme} size="sm" label="Encrypt with a passphrase" description="AES-256, on this device" checked={encrypt} onChange={setEncrypt} color="#790B13" /></div>
          <GlassActionButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC] data-[state=success]:bg-[#1f7a4d]" pendingLabel="Packing" successLabel="Saved" resetAfter={2000} icon={encrypt ? <Lock /> : <HardDriveDownload />} onAction={create}>Back up now</GlassActionButton>
        </section>
        <section className="panel p-5">
          <HardDriveUpload className="size-7 text-accent" />
          <h2 className="font-display mt-3 text-[18px] font-semibold">Restore</h2>
          <p className="mt-1 text-[14px] text-muted">Choose a .sheetease file. You’ll see what it contains before anything changes.</p>
          <div className="mt-4"><GlassButton size="lg" icon={<HardDriveUpload />} iconPosition="start" onClick={restore}>Choose backup file</GlassButton></div>
        </section>
      </div>
      <section className="panel mt-4 flex items-start gap-3 p-5 text-[14px]">
        <ShieldCheck className="size-5 shrink-0 text-success" />
        <div>
          <p className="font-medium">Storage on this device: {formatBytes(storage.usage)}{storage.quota ? ` of ${formatBytes(storage.quota)} available` : ''}</p>
          <p className="text-muted">{storage.persisted ? 'The browser has agreed not to clear SheetEase data when space runs low.' : 'The browser may clear site data when the device is very low on space. Install SheetEase and keep regular backups.'}</p>
        </div>
      </section>
    </div>
  )
}
