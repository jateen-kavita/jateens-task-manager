import { gunzipSync, gzipSync } from 'node:zlib'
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
  // One account that can't be saved must not cost the others their backup.
  for (const { id } of owners.rows as { id: string }[]) try {
    const items = await query(
      `SELECT DISTINCT ON(entity,record_id) entity,record_id,revision,sequence,value FROM sync_changes
       WHERE owner_id=$1 ORDER BY entity,record_id,sequence DESC`, [id])
    const live = items.rows.filter((row) => row.value !== null)
    // An empty account never replaces older backups with nothing worth keeping.
    if (!live.length) continue
    const bytes = gzipSync(JSON.stringify({ version: 1, ownerId: id, savedAt: now.toISOString(), items: live }))
    await blobs.set(id + '/' + date + '.json.gz', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      { metadata: { items: live.length } })
  } catch (error) { console.error('Backup of one account failed', id, error instanceof Error ? error.message : error) }
  const { blobs: saved } = await blobs.list()
  for (const { key } of saved) if (key.slice(-18, -8) < oldest) await blobs.delete(key)
  await forgetOld(query).catch((error) => console.error('Cleanup failed', error))
  // Used-up sign-in counters and long-ended sessions serve no purpose.
  await query('DELETE FROM auth_throttles WHERE expires_at < now()')
  await query("DELETE FROM auth_sessions WHERE refresh_expires_at < now() OR revoked_at < now() - interval '30 days'")
}

/**
 * Forgets what has been replaced or deleted for longer than a backup is kept. The newest version of every item stays, and so does
 * the mark that an item was deleted. A phone that was away for that long starts again from a fresh copy (see pullChanges).
 */
export async function forgetOld(query: Query) {
  const old = `now() - interval '${backupDays} days'`
  await query(`DELETE FROM sync_changes a WHERE a.changed_at < ${old} AND EXISTS (SELECT 1 FROM sync_changes b
    WHERE b.owner_id=a.owner_id AND b.entity=a.entity AND b.record_id=a.record_id AND b.sequence>a.sequence)`)
  await query(`DELETE FROM applied_mutations WHERE created_at < ${old}`)
  // Children first; a row that something still points at waits.
  await query(`DELETE FROM reminder_rules r WHERE r.deleted_at < ${old} AND NOT EXISTS (SELECT 1 FROM reminder_deliveries d WHERE d.owner_id=r.owner_id AND d.rule_id=r.id)`)
  await query(`DELETE FROM occurrence_checklist_items WHERE deleted_at < ${old}`)
  await query(`DELETE FROM task_occurrences o WHERE o.deleted_at < ${old}
    AND NOT EXISTS (SELECT 1 FROM reminder_rules r WHERE r.owner_id=o.owner_id AND r.occurrence_id=o.id)
    AND NOT EXISTS (SELECT 1 FROM occurrence_checklist_items c WHERE c.owner_id=o.owner_id AND c.occurrence_id=o.id)
    AND NOT EXISTS (SELECT 1 FROM focus_sessions f WHERE f.owner_id=o.owner_id AND f.occurrence_id=o.id)`)
  await query(`DELETE FROM tasks t WHERE t.deleted_at < ${old}
    AND NOT EXISTS (SELECT 1 FROM task_occurrences o WHERE o.owner_id=t.owner_id AND o.task_id=t.id)
    AND NOT EXISTS (SELECT 1 FROM checklist_templates c WHERE c.owner_id=t.owner_id AND c.task_id=t.id)`)
  await query(`DELETE FROM note_attachments WHERE deleted_at < ${old} AND uploaded_at IS NULL`)
  await query(`DELETE FROM notes n WHERE n.deleted_at < ${old} AND NOT EXISTS (SELECT 1 FROM note_attachments a WHERE a.owner_id=n.owner_id AND a.note_id=n.id)`)
  await query(`DELETE FROM time_blocks WHERE deleted_at < ${old}`)
}

/** One saved day of an account, or null when there is none. */
export async function readBackup(ownerId: string, day: string, blobs: Pick<ReturnType<typeof store>, 'get'> = store()) {
  const bytes = await blobs.get(ownerId + '/' + day + '.json.gz', { type: 'arrayBuffer' })
  if (!bytes) return null
  const saved = JSON.parse(gunzipSync(new Uint8Array(bytes)).toString()) as { ownerId: string; items: { entity: string; record_id: string; value: unknown }[] }
  return saved.ownerId === ownerId ? saved.items.map(({ entity, record_id, value }) => ({ entity, record_id, value })) : null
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
