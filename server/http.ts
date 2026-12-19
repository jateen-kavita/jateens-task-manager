import { authenticate, changePassword, deleteAccount, hash, normalizeUsername, refresh, signIn, signUp, throttled, validPassword, validUsername } from './auth'
import { database } from './database'
import { applyMutation, bootstrap, pullChanges } from './sync'
import { createHash } from 'node:crypto'
import { getStore } from '@netlify/blobs'
import { isId, readMutation, sequence } from '../src/domain/sync'
import { attachmentLimit } from '../src/domain/planner'

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

async function body(request: Request, limit = 16_384) {
  const length = request.headers.get('content-length')
  if (length && Number(length) > limit*4) throw new RangeError('Body too large')
  const raw = await request.text()
  if (raw.length > limit) throw new RangeError('Body too large')
  const parsed: unknown = JSON.parse(raw)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown> : {}
}

function queryNumber(value: string | null) {
  if (value === null) return null
  if (!/^(0|[1-9][0-9]{0,15})$/.test(value) || !sequence(Number(value))) throw new RangeError('Invalid cursor')
  return Number(value)
}

export async function handle(request: Request, clientIp = 'local') {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/$/, '')
  try {
    if (path === '/v1/health' && request.method === 'GET') {
      const result = await database().query('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1')
      return json({ ok: Boolean(result.rows[0]), environment: process.env.DAYMARK_ENVIRONMENT ?? 'local',
        migration: result.rows[0]?.version, region: process.env.AWS_REGION ?? null }, result.rows[0] ? 200 : 503)
    }
    if (path === '/v1/auth/sign-in' && request.method === 'POST') {
      const { username, password } = await body(request)
      if (typeof username !== 'string' || !validPassword(password)) return json({ error: 'Invalid credentials' }, 401)
      const normalized = normalizeUsername(username)
      if (!validUsername(normalized)) return json({ error: 'Invalid credentials' }, 401)
      const result = await signIn(normalized, password, clientIp)
      if (result && 'throttled' in result) return json({ error: 'Try again later' }, 429)
      return result ? json(result) : json({ error: 'Invalid credentials' }, 401)
    }
    if (path === '/v1/auth/sign-up' && request.method === 'POST') {
      const { username, password } = await body(request)
      const normalized = typeof username === 'string' ? normalizeUsername(username) : ''
      if (!validUsername(normalized) || !validPassword(password)) {
        return json({ error: 'Username and password must each be exactly 6 characters', code: 'invalid' }, 400)
      }
      const result = await signUp(normalized, password, clientIp)
      if (result === 'taken') return json({ error: 'That username is taken', code: 'taken' }, 409)
      if ('throttled' in result) return json({ error: 'Try again later' }, 429)
      return json(result, 201)
    }
    if ((path === '/v1/auth/password' || path === '/v1/account/delete') && request.method === 'POST') {
      const session = await authenticate(request)
      if (!session) return json({ error: 'Unauthorized' }, 401)
      if (await throttled('account\n' + session.owner_id, 10)) return json({ error: 'Try again later' }, 429)
      const input = await body(request)
      if (path === '/v1/auth/password') {
        const { currentPassword, newPassword } = input
        if (!validPassword(currentPassword) || !validPassword(newPassword)) {
          return json({ error: 'Passwords must be exactly 6 characters', code: 'invalid' }, 400)
        }
        return await changePassword(session.owner_id, session.id, currentPassword, newPassword)
          ? new Response(null, { status: 204 }) : json({ error: 'Current password is incorrect', code: 'password' }, 403)
      }
      if (!validPassword(input.password)) return json({ error: 'Password must be exactly 6 characters', code: 'invalid' }, 400)
      if (!await deleteAccount(session.owner_id, input.password)) return json({ error: 'Password is incorrect', code: 'password' }, 403)
      await purgeAttachments(session.owner_id, true)
      return new Response(null, { status: 204 })
    }
    if (path === '/v1/auth/refresh' && request.method === 'POST') {
      const { refreshToken } = await body(request)
      if (typeof refreshToken !== 'string' || !/^[\w-]{43}$/.test(refreshToken)) return json({ error: 'Unauthorized' }, 401)
      const result = await refresh(refreshToken)
      return result ? json(result) : json({ error: 'Unauthorized' }, 401)
    }
    if (path === '/v1/auth/sign-out' && request.method === 'POST') {
      const session = await authenticate(request)
      if (session) {
        await database().query('UPDATE auth_sessions SET revoked_at=now() WHERE id=$1', [session.id])
        return new Response(null,{status:204})
      }
      const { refreshToken }=await body(request)
      if (typeof refreshToken!=='string' || !/^[\w-]{43}$/.test(refreshToken)) return json({error:'Unauthorized'},401)
      await database().query('UPDATE auth_sessions SET revoked_at=now() WHERE refresh_hash=$1 AND revoked_at IS NULL',[hash(refreshToken)])
      return new Response(null,{status:204})
    }
    if (path === '/v1/profile' && (request.method === 'GET' || request.method === 'PATCH')) {
      const session = await authenticate(request)
      if (!session) return json({ error: 'Unauthorized' }, 401)
      if (request.method === 'GET') {
        const result = await database().query(
          'SELECT display_name,revision FROM profiles WHERE owner_id=$1', [session.owner_id])
        return result.rows[0] ? json(result.rows[0]) : json({ error: 'Profile unavailable' }, 404)
      }
      const { displayName, expectedRevision } = await body(request)
      if (typeof displayName !== 'string' || displayName.trim().length > 80
        || typeof expectedRevision !== 'string' || !/^[1-9][0-9]{0,17}$/.test(expectedRevision)) {
        return json({ error: 'Invalid display name or revision' }, 400)
      }
      const result = await database().query(
        `UPDATE profiles SET display_name=$2, revision=revision+1, updated_at=now()
          WHERE owner_id=$1 AND revision=$3 RETURNING display_name,revision`,
        [session.owner_id,displayName.trim(),expectedRevision])
      return result.rows[0] ? json(result.rows[0]) : json({ error: 'Profile revision conflict' }, 409)
    }
    const attachment = /^\/v1\/attachments\/([^/]+)$/.exec(path)
    if (attachment && (request.method === 'PUT' || request.method === 'GET')) {
      const session = await authenticate(request)
      if (!session) return json({ error:'Unauthorized' },401)
      const id = attachment[1]
      if (!isId(id)) return json({ error:'Not found' },404)
      return request.method === 'PUT' ? uploadAttachment(request,session.owner_id,id) : downloadAttachment(session.owner_id,id)
    }
    if (path.startsWith('/v1/sync/')) {
      const session = await authenticate(request)
      if (!session) return json({ error:'Unauthorized' },401)
      if (path==='/v1/sync/bootstrap' && request.method==='GET') {
        const page = await bootstrap(session.owner_id,queryNumber(url.searchParams.get('snapshot')),url.searchParams.get('after'))
        return page ? json(page) : json({error:'Invalid snapshot cursor'},400)
      }
      if (path==='/v1/sync/changes' && request.method==='GET') {
        const page = await pullChanges(session.owner_id,queryNumber(url.searchParams.get('cursor')) ?? 0)
        return page ? json(page) : json({error:'Sync cursor expired',code:'reset_cursor'},409)
      }
      if (path==='/v1/sync/mutations' && request.method==='POST') {
        const mutation = readMutation(await body(request,65_536))
        if (!mutation) return json({error:'Invalid sync mutation'},400)
        const result = await applyMutation(session.owner_id,mutation)
        if (result==='operation-reused') return json({error:'Mutation ID already used for a different request'},409)
        if (mutation.kind==='note' && result.status==='applied') await purgeAttachments(session.owner_id,false)
        return json(result,result.status==='conflict' ? 409 : 200)
      }
    }
    return json({ error: 'Not found' }, 404)
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return json({ error: 'Invalid request body' }, 400)
    return json({ error: 'Service unavailable' }, 503)
  }
}

const attachments = () => getStore({ name:'note-attachments', consistency:'strong' })

type AttachmentRow = { object_key: string; mime_type: string; size_bytes: string; sha256: string; uploaded_at: Date | null }
async function attachmentRow(ownerId: string, id: string) {
  const result = await database().query<AttachmentRow>(
    `SELECT object_key,mime_type,size_bytes,sha256,uploaded_at FROM note_attachments
      WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL`,[ownerId,id])
  return result.rows[0] ?? null
}

// The note that lists the attachment must sync first; the upload has to match its size and hash.
async function uploadAttachment(request: Request, ownerId: string, id: string) {
  const row = await attachmentRow(ownerId,id)
  if (!row) return json({ error:'Attachment is not on a synced note yet' },409)
  if (row.uploaded_at) return new Response(null,{status:204})
  const size = Number(row.size_bytes)
  const declared = Number(request.headers.get('content-length') ?? size)
  if (request.headers.get('content-type')?.split(';')[0] !== row.mime_type || declared !== size || size > attachmentLimit.bytes) {
    return json({ error:'Attachment does not match its note' },400)
  }
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.byteLength !== size || createHash('sha256').update(bytes).digest('hex') !== row.sha256) {
    return json({ error:'Attachment does not match its note' },400)
  }
  await attachments().set(row.object_key,bytes.buffer as ArrayBuffer,{ metadata:{ mime:row.mime_type } })
  await database().query('UPDATE note_attachments SET uploaded_at=now() WHERE owner_id=$1 AND id=$2 AND sha256=$3',[ownerId,id,row.sha256])
  return new Response(null,{status:204})
}

async function downloadAttachment(ownerId: string, id: string) {
  const row = await attachmentRow(ownerId,id)
  if (!row?.uploaded_at) return json({ error:'Not found' },404)
  const bytes = await attachments().get(row.object_key,{ type:'arrayBuffer' })
  if (!bytes) return json({ error:'Not found' },404)
  return new Response(bytes,{ headers:{ 'content-type':row.mime_type, 'cache-control':'private, max-age=31536000, immutable' } })
}

/**
 * Deletes stored files that no note uses anymore (or, for a deleted account, all of them).
 * Best effort: a failure here never fails the request; the next note change retries.
 */
async function purgeAttachments(ownerId: string, everything: boolean) {
  try {
    const store = attachments()
    if (everything) {
      const { blobs } = await store.list({ prefix: ownerId + '/' })
      await Promise.all(blobs.map((blob) => store.delete(blob.key)))
      return
    }
    const removed = await database().query<{ id: string; object_key: string }>(
      `SELECT id,object_key FROM note_attachments WHERE owner_id=$1 AND deleted_at IS NOT NULL AND uploaded_at IS NOT NULL`, [ownerId])
    for (const row of removed.rows) {
      await store.delete(row.object_key)
      await database().query('UPDATE note_attachments SET uploaded_at=NULL WHERE owner_id=$1 AND id=$2 AND deleted_at IS NOT NULL', [ownerId, row.id])
    }
  } catch { /* retried on the next note change */ }
}
