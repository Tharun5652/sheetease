// Portable workspace backups: one .sheetease file (a ZIP) with every workbook, photo, recipe,
// export profile and setting. Optional AES-GCM encryption with a passphrase (PBKDF2, 310k rounds).
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { db } from '@/database/db'
import type { Attachment } from '@/types'

const MAGIC = strToU8('SHEETEASE-ENC1')
const FORMAT = 1

async function deriveKey(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', strToU8(pass) as BufferSource, 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function encrypt(data: Uint8Array, pass: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(pass, salt)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data as BufferSource))
  const out = new Uint8Array(MAGIC.length + 16 + 12 + ct.length)
  out.set(MAGIC, 0)
  out.set(salt, MAGIC.length)
  out.set(iv, MAGIC.length + 16)
  out.set(ct, MAGIC.length + 28)
  return out
}

export const isEncrypted = (data: Uint8Array) => MAGIC.every((b, i) => data[i] === b)

export async function decrypt(data: Uint8Array, pass: string): Promise<Uint8Array> {
  const salt = data.slice(MAGIC.length, MAGIC.length + 16)
  const iv = data.slice(MAGIC.length + 16, MAGIC.length + 28)
  const key = await deriveKey(pass, salt)
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data.slice(MAGIC.length + 28) as BufferSource))
  } catch {
    throw new Error('Wrong passphrase, or the backup file is damaged.')
  }
}

export interface BackupSummary {
  workbooks: number
  photos: number
  recipes: number
  createdAt: number
}

export async function createBackup(pass?: string): Promise<{ blob: Blob; summary: BackupSummary }> {
  const [workbooks, attachments, recipes, profiles, settings, versions, memory, inbox] = await Promise.all([
    db.workbooks.toArray(),
    db.attachments.toArray(),
    db.recipes.toArray(),
    db.profiles.toArray(),
    db.settings.toArray(),
    db.versions.toArray(),
    db.memory.toArray(),
    db.inbox.toArray(),
  ])
  const files: Record<string, Uint8Array> = {}
  const attMeta: Omit<Attachment, 'blob'>[] = []
  for (const a of attachments) {
    const { blob, ...meta } = a
    attMeta.push(meta)
    files[`attachments/${a.id}`] = new Uint8Array(await blob.arrayBuffer())
  }
  const inboxMeta = []
  for (const i of inbox) {
    const { blob, ...meta } = i
    inboxMeta.push({ ...meta, hasBlob: !!blob })
    if (blob) files[`inbox/${i.id}`] = new Uint8Array(await blob.arrayBuffer())
  }
  const summary: BackupSummary = { workbooks: workbooks.length, photos: attachments.length, recipes: recipes.length, createdAt: Date.now() }
  files['manifest.json'] = strToU8(JSON.stringify({ app: 'SheetEase', format: FORMAT, ...summary }))
  files['data.json'] = strToU8(JSON.stringify({ workbooks, attachments: attMeta, recipes, profiles, settings, versions, memory, inbox: inboxMeta }))
  let bytes: Uint8Array = zipSync(files, { level: 6 })
  if (pass) bytes = await encrypt(bytes, pass)
  return { blob: new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), summary }
}

export async function readBackup(file: Blob, pass?: string) {
  if (file.size > 1024 * 1024 * 1024) throw new Error('Backup is larger than 1 GB.')
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer())
  if (isEncrypted(bytes)) {
    if (!pass) throw Object.assign(new Error('This backup is encrypted. Enter its passphrase.'), { needsPass: true })
    bytes = await decrypt(bytes, pass)
  }
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new Error('This is not a SheetEase backup file.')
  }
  if (!files['manifest.json'] || !files['data.json']) throw new Error('This is not a SheetEase backup file.')
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  if (manifest.app !== 'SheetEase' || manifest.format > FORMAT) throw new Error('This backup was made by a newer version of SheetEase.')
  const data = JSON.parse(strFromU8(files['data.json']))
  return { manifest: manifest as BackupSummary, data, files }
}

/** Restore merges by id: items in the backup replace items with the same id; nothing else is deleted. */
export async function restoreBackup(file: Blob, pass?: string, mode: 'merge' | 'replace' = 'merge') {
  const { manifest, data, files } = await readBackup(file, pass)
  await db.transaction('rw', [db.workbooks, db.attachments, db.recipes, db.profiles, db.settings, db.versions, db.memory, db.inbox], async () => {
    if (mode === 'replace') await Promise.all([db.workbooks.clear(), db.attachments.clear(), db.recipes.clear(), db.profiles.clear(), db.versions.clear(), db.memory.clear(), db.inbox.clear()])
    await db.workbooks.bulkPut(data.workbooks ?? [])
    await db.attachments.bulkPut(
      (data.attachments ?? []).filter((a: Attachment) => files[`attachments/${a.id}`]).map((a: Omit<Attachment, 'blob'>) => ({ ...a, blob: new Blob([files[`attachments/${a.id}`] as BlobPart], { type: a.type }) })),
    )
    await db.recipes.bulkPut(data.recipes ?? [])
    await db.profiles.bulkPut(data.profiles ?? [])
    await db.versions.bulkPut(data.versions ?? [])
    await db.memory.bulkPut(data.memory ?? [])
    await db.settings.bulkPut((data.settings ?? []).filter((s: { key: string }) => !s.key.startsWith('device.')))
    await db.inbox.bulkPut((data.inbox ?? []).map((i: { id: string; hasBlob?: boolean; type?: string }) => ({ ...i, blob: i.hasBlob && files[`inbox/${i.id}`] ? new Blob([files[`inbox/${i.id}`] as BlobPart]) : undefined })))
  })
  return manifest
}
