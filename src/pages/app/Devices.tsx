import { ArrowRightLeft, QrCode, Smartphone } from 'lucide-react'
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
      <PageHeader eyebrow="Connected Devices" title="Phone and computer, working together" subtitle="SheetEase has no server, so devices exchange data through files you control." />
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
      <section className="panel mt-4 flex gap-3 p-5 text-[14px]">
        <Smartphone className="size-5 shrink-0 text-gold" />
        <div><p className="font-medium">Live pairing (Phone as Excel Remote) is not available yet.</p><p className="text-muted">Direct phone-to-computer pairing over WebRTC is planned. It needs a way to exchange connection codes without a paid server, which is still being designed. Until then, the file transfer above always works.</p></div>
      </section>
    </div>
  )
}
