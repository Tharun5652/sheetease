// Phone as Excel Remote: WebRTC signalling over short-lived D1 rows. Only the offer, answer and
// ICE candidates pass through here (no records or photos); the phone and computer then talk
// directly, peer to peer, over an encrypted data channel.
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../auth'
import * as s from '../schema'
import { flagsFor } from './public'
import { type AppEnv, requireUser } from '../util'

export const remoteRoutes = new Hono<AppEnv>()
const TTL = 10 * 60 * 1000
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length]).join('')
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
const Sdp = z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(20000) })
const Cands = z.array(z.unknown()).max(40)

/** The computer opens a room (registered users only). */
remoteRoutes.post('/rooms', requireUser, async (c) => {
  const flags = await flagsFor(c, c.get('user')!.role === 'admin' ? 'admin' : 'user')
  if (!flags.remote.allowed) return c.json({ error: flags.remote.message ?? 'Phone remote is switched off right now.' }, 403)
  const d = db(c.env)
  await c.env.DB.prepare('delete from remote_room where expires_at < ?').bind(Date.now()).run()
  const room = { code: code(), hostSecret: secret(), ownerId: c.get('user')!.id, expiresAt: new Date(Date.now() + TTL) }
  await d.insert(s.remoteRoom).values(room)
  return c.json({ code: room.code, hostSecret: room.hostSecret, expiresAt: room.expiresAt.toISOString(), iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
})

async function load(c: { env: AppEnv['Bindings'] }, roomCode: string) {
  const [room] = await db(c.env).select().from(s.remoteRoom).where(eq(s.remoteRoom.code, roomCode.toUpperCase()))
  if (!room || room.expiresAt.getTime() < Date.now()) return null
  return room
}

remoteRoutes.put('/rooms/:code/offer', async (c) => {
  const room = await load(c, c.req.param('code'))
  if (!room || c.req.header('x-room-secret') !== room.hostSecret) return c.json({ error: 'Room not found or expired' }, 404)
  const p = Sdp.safeParse(await c.req.json().catch(() => null))
  if (!p.success || p.data.type !== 'offer') return c.json({ error: 'Bad offer' }, 400)
  await db(c.env).update(s.remoteRoom).set({ offer: JSON.stringify(p.data) }).where(eq(s.remoteRoom.code, room.code))
  return c.json({ ok: true })
})

/** The phone reads the offer with the code; the host polls for the answer with its secret. */
remoteRoutes.get('/rooms/:code', async (c) => {
  const room = await load(c, c.req.param('code'))
  if (!room) return c.json({ error: 'This code has expired. Make a new one on the computer.' }, 404)
  const isHost = c.req.header('x-room-secret') === room.hostSecret
  const guestKey = c.req.header('x-guest-key')
  if (isHost) return c.json({ answer: room.answer ? JSON.parse(room.answer) : null, candidates: JSON.parse(room.guestCandidates) })
  if (room.answer && guestKey !== JSON.parse(room.answer).guestKey) return c.json({ error: 'Another phone already joined this code.' }, 409)
  return c.json({ offer: room.offer ? JSON.parse(room.offer) : null, candidates: JSON.parse(room.hostCandidates), iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
})

remoteRoutes.post('/rooms/:code/answer', async (c) => {
  const room = await load(c, c.req.param('code'))
  if (!room || !room.offer) return c.json({ error: 'Room not ready' }, 404)
  if (room.answer) return c.json({ error: 'Another phone already joined this code.' }, 409)
  const p = Sdp.safeParse(await c.req.json().catch(() => null))
  if (!p.success || p.data.type !== 'answer') return c.json({ error: 'Bad answer' }, 400)
  const guestKey = secret()
  await db(c.env).update(s.remoteRoom).set({ answer: JSON.stringify({ ...p.data, guestKey }) }).where(eq(s.remoteRoom.code, room.code))
  return c.json({ ok: true, guestKey })
})

remoteRoutes.post('/rooms/:code/candidates', async (c) => {
  const room = await load(c, c.req.param('code'))
  if (!room) return c.json({ error: 'Room not found' }, 404)
  const p = Cands.safeParse(await c.req.json().catch(() => null))
  if (!p.success) return c.json({ error: 'Bad candidates' }, 400)
  const isHost = c.req.header('x-room-secret') === room.hostSecret
  const isGuest = !!room.answer && c.req.header('x-guest-key') === JSON.parse(room.answer).guestKey
  if (!isHost && !isGuest) return c.json({ error: 'Not allowed' }, 403)
  const field = isHost ? 'hostCandidates' : 'guestCandidates'
  const merged = [...JSON.parse(room[field]), ...p.data].slice(0, 60)
  await db(c.env).update(s.remoteRoom).set({ [field]: JSON.stringify(merged) }).where(eq(s.remoteRoom.code, room.code))
  return c.json({ ok: true })
})

remoteRoutes.delete('/rooms/:code', async (c) => {
  const room = await load(c, c.req.param('code'))
  if (room && c.req.header('x-room-secret') === room.hostSecret) await db(c.env).delete(s.remoteRoom).where(eq(s.remoteRoom.code, room.code))
  return c.json({ ok: true })
})
