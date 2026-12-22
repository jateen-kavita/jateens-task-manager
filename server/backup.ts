import { gzipSync } from 'node:zlib'
import { getStore } from '@netlify/blobs'
import { database } from './database.ts'

const store = () => getStore({ name: 'daily-backups', consistency: 'strong' })
export const backupDays = 30
type Blobs = Pick<ReturnType<typeof store>, 'set' | 'list' | 'delete'>
type Query = (text: string, params?: unknown[]) => Promise<{ rows: any[] }>

/**
 * Saves every account's current tasks, notes and busy blocks as one compressed file a day, outside the database, and keeps the
 * last 30. Photos and recordings are already stored outside the database. Passwords and keys are never included.
 */
export async function runBackup(now = new Date(), blobs: Blobs = store(), query: Query = (text, params) => database().query(text, params)) {
  const date = now.toISOString().slice(0, 10)
  const oldest = new Date(now.getTime() - backupDays * 86_400_000).toISOString().slice(0, 10)
  const owners = await query('SELECT id FROM users')
  for (const { id } of owners.rows as { id: string }[]) {
    const items = await query(
      `SELECT DISTINCT ON(entity,record_id) entity,record_id,revision,sequence,value FROM sync_changes
       WHERE owner_id=$1 ORDER BY entity,record_id,sequence DESC`, [id])
    const live = items.rows.filter((row) => row.value !== null)
    // An empty account never replaces older backups with nothing worth keeping.
    if (!live.length) continue
    const bytes = gzipSync(JSON.stringify({ version: 1, ownerId: id, savedAt: now.toISOString(), items: live }))
    await blobs.set(id + '/' + date + '.json.gz', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      { metadata: { items: live.length } })
  }
  const { blobs: saved } = await blobs.list()
  for (const { key } of saved) if (key.slice(-18, -8) < oldest) await blobs.delete(key)
  // Used-up sign-in counters and long-ended sessions serve no purpose.
  await query('DELETE FROM auth_throttles WHERE expires_at < now()')
  await query("DELETE FROM auth_sessions WHERE refresh_expires_at < now() OR revoked_at < now() - interval '30 days'")
}

/** The days an account has a backup for, newest first. */
export async function listBackups(ownerId: string, blobs: Pick<Blobs, 'list'> = store()) {
  const { blobs: saved } = await blobs.list({ prefix: ownerId + '/' })
  return saved.map(({ key }) => key.slice(ownerId.length + 1, ownerId.length + 11)).sort().reverse()
}
export async function deleteBackups(ownerId: string, blobs: Pick<Blobs, 'list' | 'delete'> = store()) {
  const { blobs: saved } = await blobs.list({ prefix: ownerId + '/' })
  await Promise.all(saved.map(({ key }) => blobs.delete(key)))
}
