import { create } from 'zustand'

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export const useInstall = create<{ event: BIPEvent | null; installed: boolean }>(() => ({ event: null, installed: matchMedia('(display-mode: standalone)').matches }))

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ event: e as BIPEvent }) })
window.addEventListener('appinstalled', () => useInstall.setState({ installed: true, event: null }))

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'manual'> {
  const ev = useInstall.getState().event
  if (!ev) return 'manual'
  await ev.prompt()
  const { outcome } = await ev.userChoice
  useInstall.setState({ event: null })
  return outcome
}

export const installHint = () => {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua)) return 'In Safari, tap Share, then “Add to Home Screen”.'
  if (/Android/.test(ua)) return 'In Chrome, open the ⋮ menu and tap “Install app” or “Add to Home screen”.'
  return 'In Chrome or Edge, click the install icon at the right of the address bar, or open the menu and choose “Install SheetEase”.'
}
