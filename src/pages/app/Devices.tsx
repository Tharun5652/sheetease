import { ArrowRightLeft, QrCode } from 'lucide-react'
import { RemoteHost } from '@/features/remote/RemoteHost'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { PageHeader } from '@/components/shared/ui'

/** Moving work between devices without a server: open the app by QR, then carry a backup file across. */
export default function Devices() {
  const [qr, setQr] = useState('')
  const url = location.origin + import.meta.env.BASE_URL + 'app'
  useEffect(() => void QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: '#450609', light: '#FFFAF3' } }).then(setQr), [url])
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Connected Devices" title="Phone and computer, working together" subtitle="Pair your phone as a live remote, or move work between devices with files you control." />
      <div className="grid gap-4 md:grid-cols-2">
        <section className="panel p-5 text-center">
          <QrCode className="mx-auto size-6 text-accent" />
          <h2 className="font-display mt-2 font-semibold">1. Open SheetEase on your phone</h2>
          {qr && <img src={qr} alt={`QR code for ${url}`} className="mx-auto mt-4 rounded-2xl" width={200} height={200} />}
          <p className="mt-3 text-[13px] break-all text-muted">{url}</p>
        </section>
        <section className="panel p-5">
          <ArrowRightLeft className="size-6 text-accent" />
          <h2 className="font-display mt-2 font-semibold">2. Move your work</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] text-muted">
            <li>On the device that has the data, open <Link className="text-accent" to="/app/backups">Backups</Link> and create a backup (encrypt it if it travels by email or chat).</li>
            <li>Send the .sheetease file by cable, pen drive, Bluetooth, Nearby Share, AirDrop or your own email.</li>
            <li>On the other device, Backups → Restore. Matching workbooks are updated; nothing else is removed.</li>
          </ol>
          <p className="mt-3 text-[13px] text-muted">Single sheets also travel as .xlsx or .csv and can be imported anywhere.</p>
        </section>
      </div>
      <RemoteHost />
    </div>
  )
}
