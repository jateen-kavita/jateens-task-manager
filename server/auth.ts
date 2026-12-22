import { createHash, randomBytes, scrypt as rawScrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { PoolClient } from '@neondatabase/serverless'
import { database, transaction } from './database.ts'

const scrypt = promisify(rawScrypt)
const dummySalt = Buffer.alloc(16)
const dummyKey = Buffer.alloc(64)

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(32).toString('base64url')
type Query = (text: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>
const defaultQuery: Query = (text, params) => database().query(text, params)
export const normalizeUsername = (value: string) => value.trim().toLowerCase()
/** Usernames are exactly six characters. */
export const validUsername = (value: string) => /^[a-z0-9_.-]{6}$/.test(value)
/** Older accounts have six-character passwords, which keep working; a newly chosen one needs at least eight. */
export const validPassword = (value: unknown): value is string =>
  typeof value === 'string' && [...value].length >= 6 && [...value].length <= 72 && !/[\u0000-\u001f\u007f]/.test(value)
export const validNewPassword = (value: unknown): value is string => validPassword(value) && [...value].length >= 8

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

async function issueSession(client: PoolClient, ownerId: string) {
  const accessToken = token()
  const refreshToken = token()
  await client.query(
    `INSERT INTO auth_sessions (access_hash,refresh_hash,owner_id,access_expires_at,refresh_expires_at)
      VALUES ($1,$2,$3,now() + interval '15 minutes',now() + interval '30 days')`, [hash(accessToken), hash(refreshToken), ownerId])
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

/**
 * A new access token for a session. The refresh token stays the same: when a new one was handed out each time, a phone that lost
 * the answer on a bad connection was left with a dead one and had to sign in again.
 */
export async function refresh(refreshToken: string, query: Query = defaultQuery) {
  const accessToken = token()
  const result = await query(
    `UPDATE auth_sessions SET access_hash=$2, access_expires_at=now() + interval '15 minutes', refresh_expires_at=now() + interval '30 days'
      WHERE refresh_hash=$1 AND revoked_at IS NULL AND refresh_expires_at>now() RETURNING owner_id`, [hash(refreshToken), hash(accessToken)])
  const session = result.rows[0]
  return session ? { accountId:session.owner_id as string, accessToken, refreshToken, expiresIn:900 } : null
}

export async function authenticate(request: Request, query: Query = defaultQuery) {
  const match = request.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/)
  if (!match) return null
  const result = await query(
    `SELECT id,owner_id FROM auth_sessions WHERE access_hash=$1
      AND revoked_at IS NULL AND access_expires_at>now()`, [hash(match[1])])
  return (result.rows[0] as { id: string; owner_id: string } | undefined) ?? null
}

// --- API keys ---------------------------------------------------------------
// An API key is a long-lived credential for one owner, for clients that cannot
// do the app's username/password sign-in — Muse is the first. A key is shown
// once at creation; only its SHA-256 hash is stored, like a session token.
// Keys authenticate the sync and profile-read endpoints only. They cannot
// change a password, delete an account, sign up, or provision accounts.

export const apiKeyPrefix = 'dmk_'

/** Generates a key and its hash. The raw key is returned only here, at creation. */
export function generateApiKey() {
  const key = apiKeyPrefix + token()
  return { key, keyHash: hash(key) }
}

export const validApiKeyName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 80 && !value.includes('\u0000')

/** Reads an API key from the Authorization Bearer header. No other header carries one. */
export function extractApiKey(request: Request) {
  const match = request.headers.get('authorization')?.match(/^Bearer (dmk_[\w-]{43})$/)
  return match?.[1] ?? null
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Creates a key for an owner. Returns the raw key once; it is never stored. */
export async function createApiKey(ownerId: string, name: string, query: Query = defaultQuery) {
  if (!validApiKeyName(name)) return null
  const { key, keyHash } = generateApiKey()
  const result = await query(
    `INSERT INTO api_keys (owner_id,name,key_hash) VALUES ($1,$2,$3) RETURNING id,created_at`,
    [ownerId, name.trim(), keyHash])
  const row = result.rows[0]
  if (!row) return null
  return { id: row.id as string, name: name.trim(), key, createdAt: row.created_at as string }
}

/**
 * Authenticates an API-key request and records the use. Returns the key id and
 * its owner, or null for a missing, unknown or revoked key.
 */
export async function authenticateApiKey(request: Request, query: Query = defaultQuery) {
  const key = extractApiKey(request)
  if (!key) return null
  const result = await query(
    `UPDATE api_keys SET last_used_at=now() WHERE key_hash=$1 AND revoked_at IS NULL
      RETURNING id,owner_id`, [hash(key)])
  const row = result.rows[0]
  return row ? { id: row.id as string, owner_id: row.owner_id as string } : null
}

/** Lists an owner's keys, newest first. Never returns a raw key or a hash. */
export async function listApiKeys(ownerId: string, query: Query = defaultQuery) {
  const result = await query(
    `SELECT id,name,created_at,last_used_at,revoked_at FROM api_keys
      WHERE owner_id=$1 ORDER BY created_at DESC`, [ownerId])
  return result.rows as { id: string; name: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]
}

/** Revokes one of the owner's keys. Returns false when the key is not theirs. */
export async function revokeApiKey(ownerId: string, keyId: string, query: Query = defaultQuery) {
  if (!uuid.test(keyId)) return false
  const result = await query(
    `UPDATE api_keys SET revoked_at=now() WHERE owner_id=$1 AND id=$2 AND revoked_at IS NULL`,
    [ownerId, keyId])
  return (result.rowCount ?? 0) > 0
}
