import { createHash } from 'node:crypto'
import { getStore } from '@netlify/blobs'
import { attachmentLimit } from '../src/domain/planner.ts'
import { deleteBackups } from './backup.ts'
import { database } from './database.ts'

type Query = (text: string, params?: unknown[]) => Promise<{ rows: any[] }>
type Blobs = Pick<ReturnType<typeof getStore>, 'get' | 'set' | 'list' | 'delete'>
const files = () => getStore({ name: 'note-attachments', consistency: 'strong' })
/** Deleted accounts whose files could not be removed yet; the nightly job tries again. */
const unfinished = () => getStore({ name: 'account-cleanup', consistency: 'strong' })
const defaultQuery: Query = (text, params) => database().query(text, params)

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

type AttachmentRow = { object_key: string; mime_type: string; size_bytes: string; sha256: string; uploaded_at: Date | null }
async function attachmentRow(ownerId: string, id: string, query: Query) {
  const result = await query(
    `SELECT object_key,mime_type,size_bytes,sha256,uploaded_at FROM note_attachments
      WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL`, [ownerId, id])
  return (result.rows[0] as AttachmentRow | undefined) ?? null
}

/** Number of requests a file takes: one can't carry more than `attachmentLimit.part`. */
export const partsOf = (size: number) => Math.ceil(size / attachmentLimit.part)
/** The part asked for: null for a file sent whole, undefined when it doesn't fit the file. */
function partOf(request: Request, size: number) {
  const value = new URL(request.url).searchParams.get('part')
  if (value === null) return partsOf(size) === 1 ? null : undefined
  return /^\d{1,2}$/.test(value) && partsOf(size) > 1 && Number(value) < partsOf(size) ? Number(value) : undefined
}

// The note that lists the attachment must sync first; the upload has to match its size and hash.
export async function uploadAttachment(request: Request, ownerId: string, id: string, blobs: Blobs = files(), query: Query = defaultQuery) {
  const row = await attachmentRow(ownerId, id, query)
  if (!row) return json({ error: 'Attachment is not on a synced note yet' }, 409)
  if (row.uploaded_at) return new Response(null, { status: 204 })
  const size = Number(row.size_bytes), part = partOf(request, size)
  const wrong = () => json({ error: 'Attachment does not match its note' }, 400)
  if (part === undefined) return wrong()
  const expected = part === null ? size : Math.min(attachmentLimit.part, size - part * attachmentLimit.part)
  const declared = Number(request.headers.get('content-length') ?? expected)
  if (request.headers.get('content-type')?.split(';')[0] !== row.mime_type || declared !== expected) return wrong()
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.byteLength !== expected) return wrong()
  if (part === null) {
    if (createHash('sha256').update(bytes).digest('hex') !== row.sha256) return wrong()
    await blobs.set(row.object_key, bytes.buffer as ArrayBuffer, { metadata: { mime: row.mime_type } })
  } else {
    await blobs.set(row.object_key + '/' + part, bytes.buffer as ArrayBuffer, { metadata: { mime: row.mime_type } })
    // The last part completes the file: it only counts when all of it is there and right.
    if (part < partsOf(size) - 1) return new Response(null, { status: 204 })
    const digest = createHash('sha256')
    for (let i = 0; i < part; i++) {
      const piece = await blobs.get(row.object_key + '/' + i, { type: 'arrayBuffer' })
      if (!piece) return wrong()
      digest.update(new Uint8Array(piece))
    }
    if (digest.update(bytes).digest('hex') !== row.sha256) return wrong()
  }
  await query('UPDATE note_attachments SET uploaded_at=now() WHERE owner_id=$1 AND id=$2 AND sha256=$3', [ownerId, id, row.sha256])
  return new Response(null, { status: 204 })
}

export async function downloadAttachment(request: Request, ownerId: string, id: string, blobs: Blobs = files(), query: Query = defaultQuery) {
  const row = await attachmentRow(ownerId, id, query)
  if (!row?.uploaded_at) return json({ error: 'Not found' }, 404)
  const part = partOf(request, Number(row.size_bytes))
  if (part === undefined) return json({ error: 'Ask for one part of this file' }, 400)
  const bytes = await blobs.get(row.object_key + (part === null ? '' : '/' + part), { type: 'arrayBuffer' })
  if (!bytes) return json({ error: 'Not found' }, 404)
  return new Response(bytes, { headers: { 'content-type': row.mime_type, 'cache-control': 'private, max-age=31536000, immutable' } })
}

async function removeAll(prefix: string, blobs: Blobs) {
  const { blobs: found } = await blobs.list({ prefix })
  await Promise.all(found.map(({ key }) => blobs.delete(key)))
}

/**
 * Deletes stored files that no note has used for 30 days. Until then a note that is brought back, from the trash or from a backup,
 * finds its photos, recordings and documents again. A failure here never fails the request; the next note change retries.
 */
export async function purgeAttachments(ownerId: string, blobs: () => Blobs = files, query: Query = defaultQuery) {
  try {
    const removed = await query(
      `SELECT id,object_key FROM note_attachments WHERE owner_id=$1 AND deleted_at < now() - interval '30 days' AND uploaded_at IS NOT NULL`, [ownerId])
    for (const row of removed.rows as { id: string; object_key: string }[]) {
      await blobs().delete(row.object_key)
      await removeAll(row.object_key + '/', blobs())
      await query('UPDATE note_attachments SET uploaded_at=NULL WHERE owner_id=$1 AND id=$2 AND deleted_at IS NOT NULL', [ownerId, row.id])
    }
  } catch (error) { console.error('Old files were not removed', error instanceof Error ? error.message : error) }
}

/** Everything a deleted account stored outside the database. What fails is noted, and tried again every night. */
export async function removeAccountFiles(ownerId: string, blobs: () => Blobs = files, notes: () => Blobs = unfinished, backups = deleteBackups) {
  try {
    await removeAll(ownerId + '/', blobs())
    await backups(ownerId)
  } catch (error) {
    console.error('Files of a deleted account were not removed', error instanceof Error ? error.message : error)
    await notes().set(ownerId, 'pending').catch(() => console.error('and could not be noted for tonight'))
  }
}
export async function finishAccountCleanup(blobs: () => Blobs = files, notes: () => Blobs = unfinished, backups = deleteBackups, query: Query = defaultQuery) {
  for (const { key } of (await notes().list()).blobs) {
    // Never touch the files of an account that exists.
    if ((await query('SELECT 1 FROM users WHERE id=$1', [key])).rows.length) continue
    await removeAll(key + '/', blobs())
    await backups(key)
    await notes().delete(key)
  }
}
