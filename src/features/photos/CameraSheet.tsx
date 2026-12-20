// Full-screen camera: photo capture, and live barcode / QR scanning with ZXing.
import { Camera, FlipHorizontal, ScanLine, X, Zap, ZapOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { GlassButton } from '@/components/liquid-glass'
import { notify } from '@/components/shared/notify'

export type CameraMode = 'photo' | 'barcode'

export function CameraSheet({ open, onClose, onCapture, onCode, mode = 'photo', keepOpen = false }: { open: boolean; onClose: () => void; onCapture?: (blob: Blob) => void; onCode?: (text: string, format: string) => void; mode?: CameraMode; keepOpen?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [error, setError] = useState<string | null>(null)
  const [torch, setTorch] = useState(false)
  const [flash, setFlash] = useState(false)
  const [count, setCount] = useState(0)
  const stopScan = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError(null)
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setError('This browser can’t open the camera. Use “Gallery” to choose a photo instead.')
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
        if (cancelled) return s.getTracks().forEach((t) => t.stop())
        stream.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => {})
        }
        if (mode === 'barcode' && video.current) {
          const { BrowserMultiFormatReader } = await import('@zxing/browser')
          const reader = new BrowserMultiFormatReader()
          let last = ''
          const controls = await reader.decodeFromVideoElement(video.current, (res) => {
            if (!res) return
            const text = res.getText()
            if (text === last) return
            last = text
            navigator.vibrate?.(40)
            onCode?.(text, String(res.getBarcodeFormat()))
            if (!keepOpen) close()
            setTimeout(() => (last = ''), 2500)
          })
          stopScan.current = () => controls.stop()
        }
      } catch (e) {
        const name = (e as Error).name
        setError(name === 'NotAllowedError' ? 'Camera permission was declined. Allow camera access in your browser settings, or choose a photo from your gallery.' : name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera could not be started.')
      }
    })()
    return () => {
      cancelled = true
      stopScan.current?.()
      stopScan.current = null
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
    }
  }, [open, facing, mode]) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    setCount(0)
    onClose()
  }
  const shoot = async () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    setFlash(true)
    setTimeout(() => setFlash(false), 180)
    navigator.vibrate?.(20)
    c.toBlob((b) => {
      if (!b) return notify.error('Could not take the photo')
      onCapture?.(b)
      setCount((n) => n + 1)
      if (!keepOpen) close()
    }, 'image/jpeg', 0.92)
  }
  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0]
    try {
      await track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch {
      notify.info('Torch isn’t available on this camera')
    }
  }
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={mode === 'barcode' ? 'Barcode scanner' : 'Camera'}>
      <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" />
      {flash && <div className="absolute inset-0 bg-white/80" />}
      {mode === 'barcode' && !error && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative h-44 w-72 rounded-3xl border-2 border-[#FFF0DC]/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
            <ScanLine className="absolute top-1/2 left-1/2 size-10 -translate-1/2 animate-pulse text-[#D4B58C]" />
          </div>
        </div>
      )}
      <div className="relative flex items-center justify-between p-4 pt-[calc(16px+var(--safe-top))]">
        <GlassButton size="lg" aria-label="Close camera" className="w-12 !px-0" icon={<X />} onClick={close} />
        <span className="rounded-full bg-black/40 px-3 py-1.5 text-[13px] font-medium backdrop-blur">{mode === 'barcode' ? 'Point at a barcode or QR code' : keepOpen ? `${count} captured` : 'Photo'}</span>
        <GlassButton size="lg" aria-label={torch ? 'Torch off' : 'Torch on'} className="w-12 !px-0" icon={torch ? <ZapOff /> : <Zap />} onClick={toggleTorch} />
      </div>
      {error && <div className="relative mx-6 mt-10 rounded-2xl bg-black/60 p-5 text-center text-[15px] backdrop-blur">{error}</div>}
      <div className="relative mt-auto flex items-center justify-center gap-10 p-6 pb-[calc(28px+var(--safe-bottom))]">
        <GlassButton size="lg" aria-label="Switch camera" className="w-12 !px-0" icon={<FlipHorizontal />} onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')} />
        {mode === 'photo' ? (
          <button aria-label="Take photo" onClick={shoot} disabled={!!error} className="press grid size-20 place-items-center rounded-full border-4 border-white/90 disabled:opacity-40">
            <span className="size-[62px] rounded-full bg-white" />
          </button>
        ) : (
          <span className="grid size-20 place-items-center"><Camera className="size-7 opacity-60" /></span>
        )}
        {keepOpen ? <GlassButton size="lg" material="tinted" className="bg-[#790B13] text-[#FFF0DC]" onClick={close}>Done</GlassButton> : <span className="w-12" />}
      </div>
    </div>,
    document.body,
  )
}
