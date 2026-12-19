import { createHash, randomBytes, scrypt as rawScrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { PoolClient } from '@neondatabase/serverless'
import { database, transaction } from './database'

const scrypt = promisify(rawScrypt)
const dummySalt = Buffer.alloc(16)
const dummyKey = Buffer.alloc(64)

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(32).toString('base64url')
export const normalizeUsername = (value: string) => value.trim().toLowerCase()
/** Usernames and passwords are exactly six characters. */
export const validUsername = (value: string) => /^[a-z0-9_.-]{6}$/.test(value)
export const validPassword = (value: unknown): value is string =>
  typeof value === 'string' && [...value].length === 6 && !/[\u0000-\u001f\u007f]/.test(value)

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await scrypt(password, salt, 64) as Buffer
  return [salt.toString('hex'), key.toString('hex')].join(':')
}

async function passwordMatches(password: string, encoded?: string) {
  const [salt, expected] = encoded?.split(':') ?? []
  const key = await scrypt(password, salt ? Buffer.from(salt, 'hex') : dummySalt, 64) as Buffer
  return timingSafeEqual(key, expected ? Buffer.from(expected, 'hex') : dummyKey) && Boolean(encoded)
}

async function issueSession(client: PoolClient, ownerId: string, sessionId?: string) {
  const accessToken = token()
  const refreshToken = token()
  const parameters = [hash(accessToken), hash(refreshToken)]
  if (sessionId) {
    await client.query(
      `UPDATE auth_sessions SET access_hash=$1, refresh_hash=$2,
        access_expires_at=now() + interval '15 minutes', refresh_expires_at=now() + interval '30 days'
        WHERE id=$3`, [...parameters, sessionId])
  } else {
    await client.query(
      `INSERT INTO auth_sessions (access_hash,refresh_hash,owner_id,access_expires_at,refresh_expires_at)
        VALUES ($1,$2,$3,now() + interval '15 minutes',now() + interval '30 days')`, [...parameters, ownerId])
  }
  return { accountId:ownerId, accessToken, refreshToken, expiresIn:900 }
}

export async function signIn(username: string, password: string, clientIp: string) {
  const key = hash(clientIp + '\n' + username)
  const ipKey = hash(clientIp)
  const attempts = await database().query(
    `INSERT INTO auth_throttles (login_key, attempts, expires_at)
      VALUES ($1, 1, now() + interval '15 minutes'), ($2, 1, now() + interval '15 minutes')
      ON CONFLICT (login_key) DO UPDATE SET
        attempts=CASE WHEN auth_throttles.expires_at<=now() THEN 1 ELSE auth_throttles.attempts+1 END,
        expires_at=CASE WHEN auth_throttles.expires_at<=now() THEN excluded.expires_at ELSE auth_throttles.expires_at END
      RETURNING login_key, attempts`, [key,ipKey])
  if (attempts.rows.some((row) => row.attempts > (row.login_key === key ? 8 : 40))) return { throttled: true } as const

  const result = await database().query('SELECT id,password_hash FROM users WHERE username=$1', [username])
  const user = result.rows[0]
  if (!await passwordMatches(password, user?.password_hash)) return null
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [user.id])
    const current = await client.query('SELECT password_hash FROM users WHERE id=$1', [user.id])
    if (current.rows[0]?.password_hash !== user.password_hash) return null
    return issueSession(client, user.id)
  })
}

/** Creates an account and signs it in. Returns 'taken' when the username exists. */
export async function signUp(username: string, password: string, clientIp: string) {
  const key = hash('sign-up\n' + clientIp)
  const attempts = await database().query(
    `INSERT INTO auth_throttles (login_key, attempts, expires_at) VALUES ($1, 1, now() + interval '1 hour')
      ON CONFLICT (login_key) DO UPDATE SET
        attempts=CASE WHEN auth_throttles.expires_at<=now() THEN 1 ELSE auth_throttles.attempts+1 END,
        expires_at=CASE WHEN auth_throttles.expires_at<=now() THEN excluded.expires_at ELSE auth_throttles.expires_at END
      RETURNING attempts`, [key])
  if (attempts.rows[0].attempts > 10) return { throttled: true } as const
  const passwordHash = await hashPassword(password)
  return transaction(async (client) => {
    const created = await client.query(
      'INSERT INTO users (username,password_hash) VALUES ($1,$2) ON CONFLICT (username) DO NOTHING RETURNING id',
      [username, passwordHash])
    const id = created.rows[0]?.id as string | undefined
    if (!id) return 'taken' as const
    await client.query('INSERT INTO profiles (owner_id) VALUES ($1) ON CONFLICT DO NOTHING', [id])
    return issueSession(client, id)
  })
}

/** Counts an attempt under `key`; true once there have been more than `limit` within the window. */
export async function throttled(key: string, limit: number) {
  const result = await database().query(
    `INSERT INTO auth_throttles (login_key, attempts, expires_at) VALUES ($1, 1, now() + interval '15 minutes')
      ON CONFLICT (login_key) DO UPDATE SET
        attempts=CASE WHEN auth_throttles.expires_at<=now() THEN 1 ELSE auth_throttles.attempts+1 END,
        expires_at=CASE WHEN auth_throttles.expires_at<=now() THEN excluded.expires_at ELSE auth_throttles.expires_at END
      RETURNING attempts`, [hash(key)])
  return result.rows[0].attempts > limit
}

async function ownerPassword(client: PoolClient, ownerId: string, password: string) {
  const result = await client.query('SELECT password_hash FROM users WHERE id=$1 FOR UPDATE', [ownerId])
  return passwordMatches(password, result.rows[0]?.password_hash)
}

/** Changes the password and signs out every other device. */
export function changePassword(ownerId: string, sessionId: string, current: string, next: string) {
  return transaction(async (client) => {
    if (!await ownerPassword(client, ownerId, current)) return false
    await client.query('UPDATE users SET password_hash=$2 WHERE id=$1', [ownerId, await hashPassword(next)])
    await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE owner_id=$1 AND id<>$2 AND revoked_at IS NULL', [ownerId, sessionId])
    return true
  })
}

// Tables whose rows point at other per-account rows without ON DELETE CASCADE, children first.
const accountTables = ['reminder_deliveries', 'reminder_rules', 'focus_sessions', 'occurrence_checklist_items',
  'task_occurrences', 'checklist_templates', 'note_attachments']

/** Deletes the account and everything in it. Returns false when the password is wrong. */
export function deleteAccount(ownerId: string, password: string) {
  return transaction(async (client) => {
    if (!await ownerPassword(client, ownerId, password)) return false
    for (const table of accountTables) await client.query(`DELETE FROM ${table} WHERE owner_id=$1`, [ownerId])
    await client.query('DELETE FROM users WHERE id=$1', [ownerId])
    return true
  })
}

export function refresh(refreshToken: string) {
  return transaction(async (client) => {
    const result = await client.query(
      `SELECT id,owner_id FROM auth_sessions WHERE refresh_hash=$1
        AND revoked_at IS NULL AND refresh_expires_at>now() FOR UPDATE`, [hash(refreshToken)])
    const session = result.rows[0]
    return session ? issueSession(client, session.owner_id, session.id) : null
  })
}

export async function authenticate(request: Request) {
  const match = request.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/)
  if (!match) return null
  const result = await database().query(
    `SELECT id,owner_id FROM auth_sessions WHERE access_hash=$1
      AND revoked_at IS NULL AND access_expires_at>now()`, [hash(match[1])])
  return (result.rows[0] as { id: string; owner_id: string } | undefined) ?? null
}
