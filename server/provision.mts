import { createHash } from 'node:crypto'
import { URL } from 'node:url'
import { readdir, readFile } from 'node:fs/promises'
import { Pool } from '@neondatabase/serverless'
import { hashPassword, normalizeUsername, validNewPassword, validUsername, createApiKey, listApiKeys, revokeApiKey, validApiKeyName } from './auth.ts'

const environment = process.env.DAYMARK_ENVIRONMENT
const url = process.env.DATABASE_URL_UNPOOLED
const migrateOnly = process.argv.includes('--migrate-only')
const resetPassword = process.argv.includes('--reset-password')
const createApiKeyMode = process.argv.includes('--api-key')
const listApiKeysMode = process.argv.includes('--list-api-keys')
const revokeApiKeyArg = process.argv.find((arg) => arg.startsWith('--revoke-api-key='))

if (!environment || !['local','staging','production'].includes(environment) || !url) {
  throw new Error('Set DAYMARK_ENVIRONMENT and DATABASE_URL_UNPOOLED')
}
if (new URL(url).hostname.includes('-pooler')) throw new Error('An unpooled URL is required')
if (environment === 'production' && process.env.DAYMARK_APPROVE_PRODUCTION !== 'yes') {
  throw new Error('Production provisioning requires DAYMARK_APPROVE_PRODUCTION=yes')
}
console.log('Daymark provisioning target', environment)
const pool = new Pool({ connectionString: url })
const migrations = new URL('./migrations/', import.meta.url)
const client = await pool.connect()

try {
  await client.query('BEGIN')
  await client.query('SELECT pg_advisory_xact_lock(692782150)')
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`)
  for (const name of (await readdir(migrations)).filter((file) => /^\d{3}_[\w]+\.sql$/.test(file)).sort()) {
    const bytes = await readFile(new URL(name, migrations))
    const checksum = createHash('sha256').update(bytes).digest('hex')
    const version = name.slice(0, -4)
    const result = await client.query('SELECT checksum FROM schema_migrations WHERE version=$1', [version])
    if (result.rows.length) {
      if (result.rows[0].checksum !== checksum) throw new Error('Migration checksum mismatch for ' + version)
      continue
    }
    // The ledger is initialized above so each schema migration can run under the same lock.
    const sql = bytes.toString().replace(/^CREATE TABLE schema_migrations \([\s\S]+?\);\s*/, '')
    await client.query(sql)
    await client.query('INSERT INTO schema_migrations(version,checksum) VALUES ($1,$2)', [version, checksum])
    console.log('Applied migration', version)
  }
  if (createApiKeyMode || listApiKeysMode || revokeApiKeyArg) {
    // API-key management for an existing account. The raw key is printed once
    // on creation and never stored; list and revoke never show it or its hash.
    const username = normalizeUsername(process.env.DAYMARK_USERNAME ?? '')
    if (!validUsername(username)) throw new Error('Supply a valid DAYMARK_USERNAME for the API key owner')
    const found = await client.query('SELECT id FROM users WHERE username=$1', [username])
    const owner = found.rows[0]?.id as string | undefined
    if (!owner) throw new Error('The account does not exist')
    const query = (text: string, params: unknown[] = []) => client.query(text, params)
    if (createApiKeyMode) {
      const name = (process.env.DAYMARK_API_KEY_NAME ?? 'Muse').trim()
      if (!validApiKeyName(name)) throw new Error('Supply a valid DAYMARK_API_KEY_NAME (1–80 characters)')
      const created = await createApiKey(owner, name, query)
      if (!created) throw new Error('Could not create the API key')
      console.log('API key created for', username, 'as', JSON.stringify(created.name), 'id', created.id)
      console.log('Store this key now — it is shown only once:')
      console.log(created.key)
    } else if (listApiKeysMode) {
      for (const key of await listApiKeys(owner, query)) {
        console.log(key.id, JSON.stringify(key.name), 'created', key.created_at,
          'last used', key.last_used_at ?? 'never', key.revoked_at ? 'revoked ' + key.revoked_at : 'active')
      }
    } else {
      const keyId = revokeApiKeyArg!.slice('--revoke-api-key='.length)
      if (!await revokeApiKey(owner, keyId, query)) throw new Error('No active API key with that id for this account')
      console.log('API key revoked:', keyId)
    }
  } else if (!migrateOnly) {
    const username = normalizeUsername(process.env.DAYMARK_USERNAME ?? '')
    const password = process.env.DAYMARK_PASSWORD ?? ''
    if (!validUsername(username) || password.length < 12 || !validNewPassword(password)) {
      throw new Error('Supply a valid username and a password of 12–72 characters in the provisioning environment')
    }
    const passwordHash = await hashPassword(password)
    if (resetPassword) {
      const found = await client.query('SELECT id FROM users WHERE username=$1', [username])
      const owner = found.rows[0]?.id
      if (!owner) throw new Error('The account does not exist')
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))', [owner])
      await client.query('UPDATE users SET password_hash=$2 WHERE id=$1', [owner,passwordHash])
      await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE owner_id=$1 AND revoked_at IS NULL', [owner])
    } else {
      const existing = await client.query('SELECT 1 FROM users LIMIT 1')
      if (existing.rows.length) throw new Error('The owner account already exists')
      const created = await client.query('INSERT INTO users(username,password_hash) VALUES ($1,$2) RETURNING id', [username,passwordHash])
      const owner = created.rows[0].id
      await client.query('INSERT INTO profiles(owner_id) VALUES ($1)', [owner])
      await client.query('INSERT INTO preferences(owner_id) VALUES ($1)', [owner])
    }
  }
  await client.query('COMMIT')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}
