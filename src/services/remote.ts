// Phone as Excel Remote. The computer and phone exchange a WebRTC offer/answer through the
// SheetEase API (a 6-character code, valid 10 minutes), then talk directly over an encrypted
// data channel. Records and photos travel phone → computer peer to peer, never through the server.
import { api } from './api'

export type RemoteColumn = { id: string; name: string; type: string; options?: string[]; required?: boolean }
export type RemoteSheet = { id: string; name: string; columns: RemoteColumn[] }
export type Msg =
  | { t: 'hello'; workbook: string; sheets: RemoteSheet[]; sheetId: string }
  | { t: 'record'; id: string; sheetId: string; cells: Record<string, string | number | boolean | null>; photos?: Record<string, string> }
  | { t: 'ack'; id: string; ok: boolean; rows: number; error?: string }
  | { t: 'undo' }
  | { t: 'undone'; ok: boolean; rows: number }
  | { t: 'bye' }

const CHUNK = 14_000
const ICE_FALLBACK: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]

/** Frames messages larger than the safe SCTP size into chunks and reassembles them. */
export class Channel {
  private parts = new Map<string, string[]>()
  constructor(public dc: RTCDataChannel, private onMsg: (m: Msg) => void) {
    dc.onmessage = (e) => {
      const f = JSON.parse(String(e.data)) as { c?: string; i?: number; n?: number; d: string }
      if (!f.c) { this.onMsg(JSON.parse(f.d)); return }
      const arr = this.parts.get(f.c) ?? new Array(f.n).fill('')
      arr[f.i!] = f.d
      this.parts.set(f.c, arr)
      if (arr.every((x) => x !== '')) { this.parts.delete(f.c); this.onMsg(JSON.parse(arr.join(''))) }
    }
  }
  async send(m: Msg) {
    const s = JSON.stringify(m)
    if (s.length <= CHUNK) { this.dc.send(JSON.stringify({ d: s })); return }
    const c = Math.random().toString(36).slice(2)
    const n = Math.ceil(s.length / CHUNK)
    for (let i = 0; i < n; i++) {
      while (this.dc.bufferedAmount > 1_000_000) await new Promise((r) => setTimeout(r, 30))
      this.dc.send(JSON.stringify({ c, i, n, d: s.slice(i * CHUNK, (i + 1) * CHUNK) }))
    }
  }
}

/** Wait until all ICE candidates are inside the local description (at most `ms`). */
function gathered(pc: RTCPeerConnection, ms = 4000) {
  return new Promise<void>((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve()
    const t = setTimeout(resolve, ms)
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve() } })
  })
}

export interface HostSession { code: string; expiresAt: string; stop: () => void }

export async function hostRemote(handlers: { onOpen: (ch: Channel) => void; onMsg: (m: Msg, ch: Channel) => void; onClose: () => void; onError: (e: string) => void }): Promise<HostSession> {
  const room = await api<{ code: string; hostSecret: string; expiresAt: string; iceServers: RTCIceServer[] }>('/remote/rooms', { method: 'POST' })
  const headers = { 'x-room-secret': room.hostSecret }
  const pc = new RTCPeerConnection({ iceServers: room.iceServers?.length ? room.iceServers : ICE_FALLBACK })
  const dc = pc.createDataChannel('sheetease', { ordered: true })
  let ch: Channel | null = null
  let stopped = false
  let poll: ReturnType<typeof setTimeout> | null = null
  dc.onopen = () => {
    ch = new Channel(dc, (m) => handlers.onMsg(m, ch!))
    handlers.onOpen(ch)
    void api(`/remote/rooms/${room.code}`, { method: 'DELETE', headers }).catch(() => {})
  }
  dc.onclose = () => { if (!stopped) handlers.onClose() }
  await pc.setLocalDescription(await pc.createOffer())
  await gathered(pc)
  await api(`/remote/rooms/${room.code}/offer`, { method: 'PUT', json: { type: 'offer', sdp: pc.localDescription!.sdp }, headers })
  const deadline = new Date(room.expiresAt).getTime()
  const check = async () => {
    if (stopped) return
    if (Date.now() > deadline) { handlers.onError('The code expired. Make a new one.'); return }
    try {
      const r = await api<{ answer: { type: 'answer'; sdp: string } | null }>(`/remote/rooms/${room.code}`, { headers })
      if (r.answer) { await pc.setRemoteDescription({ type: 'answer', sdp: r.answer.sdp }); return }
    } catch (e) { handlers.onError((e as Error).message); return }
    poll = setTimeout(check, 1500)
  }
  void check()
  return {
    code: room.code,
    expiresAt: room.expiresAt,
    stop: () => {
      stopped = true
      if (poll) clearTimeout(poll)
      try { if (ch && dc.readyState === 'open') dc.send(JSON.stringify({ d: JSON.stringify({ t: 'bye' }) })) } catch { /* closing */ }
      dc.close(); pc.close()
      void api(`/remote/rooms/${room.code}`, { method: 'DELETE', headers }).catch(() => {})
    },
  }
}

export async function joinRemote(code: string, handlers: { onOpen: (ch: Channel) => void; onMsg: (m: Msg, ch: Channel) => void; onClose: () => void }): Promise<() => void> {
  const room = await api<{ offer: { type: 'offer'; sdp: string } | null; iceServers: RTCIceServer[] }>(`/remote/rooms/${code.trim().toUpperCase()}`)
  if (!room.offer) throw new Error('The computer is still preparing this code. Try again in a moment.')
  const pc = new RTCPeerConnection({ iceServers: room.iceServers?.length ? room.iceServers : ICE_FALLBACK })
  let closed = false
  pc.ondatachannel = (e) => {
    const dc = e.channel
    const ch = new Channel(dc, (m) => handlers.onMsg(m, ch))
    dc.onopen = () => handlers.onOpen(ch)
    dc.onclose = () => { if (!closed) handlers.onClose() }
  }
  await pc.setRemoteDescription(room.offer)
  await pc.setLocalDescription(await pc.createAnswer())
  await gathered(pc)
  await api(`/remote/rooms/${code.trim().toUpperCase()}/answer`, { method: 'POST', json: { type: 'answer', sdp: pc.localDescription!.sdp } })
  return () => { closed = true; pc.close() }
}
