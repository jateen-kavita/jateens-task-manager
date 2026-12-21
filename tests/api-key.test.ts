import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { authenticateApiKey, createApiKey, extractApiKey, generateApiKey, hash, listApiKeys, revokeApiKey, validApiKeyName } from '../server/auth.ts'
import { handle } from '../server/http.ts'
import type { BootstrapPage, ChangePage, MutationResult } from '../src/domain/sync.ts'
import type { Task } from '../src/domain/planner.ts'

const ownerA = '11111111-1111-4111-8111-111111111111'
const ownerB = '22222222-2222-4222-8222-222222222222'
const taskId = '49ca8975-d09c-43ed-bc4c-830c65eb37ba'
const opId = '6c072c0a-85f5-4240-84ff-75fb19173443'
const task: Task = { id: taskId, title: 'Call the bank', area: 'Work', minutes: 30, priority: 1,
  workAt: null, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [] }

type KeyRow = { id: string; owner_id: string; name: string; key_hash: string;
  created_at: string; last_used_at: string | null; revoked_at: string | null }

// An in-memory stand-in for the api_keys table, answering only the SQL the
// auth functions send. It never sees a raw key, only its hash.
function fakeStore() {
  const rows: KeyRow[] = []
  let n = 0
  const query = async (text: string, params: unknown[] = []) => {
    if (text.includes('INSERT INTO api_keys')) {
      const row: KeyRow = { id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
        owner_id: params[0] as string, name: params[1] as string, key_hash: params[2] as string,
        created_at: '2026-12-21T00:00:00.000Z', last_used_at: null, revoked_at: null }
      rows.push(row)
      return { rows: [{ id: row.id, created_at: row.created_at }], rowCount: 1 }
    }
    if (text.includes('SET last_used_at=now()')) {
      const row = rows.find((item) => item.key_hash === params[0] && !item.revoked_at)
      if (row) row.last_used_at = '2026-12-21T00:00:00.000Z'
      return { rows: row ? [{ id: row.id, owner_id: row.owner_id }] : [], rowCount: row ? 1 : 0 }
    }
    if (text.includes('FROM api_keys')) {
      const listed = rows.filter((item) => item.owner_id === params[0])
        .map(({ key_hash: _hash, ...rest }) => rest)
      return { rows: listed, rowCount: listed.length }
    }
    if (text.includes('SET revoked_at=now()')) {
      const row = rows.find((item) => item.owner_id === params[0] && item.id === params[1] && !item.revoked_at)
      if (row) row.revoked_at = '2026-12-21T00:00:00.000Z'
      return { rows: [], rowCount: row ? 1 : 0 }
    }
    throw new Error('unexpected query: ' + text)
  }
  return { query, rows }
}

const keyRequest = (key: string | null, path = '/v1/sync/bootstrap') =>
  new Request('https://api.example' + path, key ? { headers: { authorization: 'Bearer ' + key } } : {})

test('an API key is shown once and only its hash is stored', async () => {
  const { query, rows } = fakeStore()
  const created = await createApiKey(ownerA, ' Muse ', query)
  assert.ok(created)
  assert.equal(created.key.slice(0, 4), 'dmk_')
  assert.equal(created.name, 'Muse')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].key_hash, hash(created.key))
  assert.notEqual(rows[0].key_hash, created.key)
  assert.equal(await createApiKey(ownerA, '', query), null)
  assert.equal(await createApiKey(ownerA, 'x'.repeat(81), query), null)
})

test('generated keys are unique, prefixed and 47 characters', () => {
  const keys = new Set(Array.from({ length: 100 }, () => generateApiKey().key))
  assert.equal(keys.size, 100)
  for (const key of keys) assert.match(key, /^dmk_[\w-]{43}$/)
  assert.equal(validApiKeyName('Muse'), true)
  assert.equal(validApiKeyName(''), false)
  assert.equal(validApiKeyName('a\u0000b'), false)
})

test('only an Authorization Bearer key is read; other headers and session tokens are not', () => {
  const { key } = generateApiKey()
  assert.equal(extractApiKey(new Request('https://api.example/', { headers: { authorization: 'Bearer ' + key } })), key)
  assert.equal(extractApiKey(new Request('https://api.example/', { headers: { 'x-api-key': key } })), null)
  assert.equal(extractApiKey(new Request('https://api.example/', { headers: { authorization: 'Bearer ' + key.slice(4) } })), null)
  assert.equal(extractApiKey(new Request('https://api.example/')), null)
})

test('a valid key authenticates its owner and records the use; revoked and unknown keys do not', async () => {
  const { query, rows } = fakeStore()
  const createdA = await createApiKey(ownerA, 'Muse', query)
  const createdB = await createApiKey(ownerB, 'Muse', query)
  assert.ok(createdA && createdB)
  const authed = await authenticateApiKey(keyRequest(createdA.key), query)
  assert.deepEqual(authed, { id: rows[0].id, owner_id: ownerA })
  assert.equal(rows[0].last_used_at, '2026-12-21T00:00:00.000Z')
  assert.equal((await authenticateApiKey(keyRequest(createdB.key), query))?.owner_id, ownerB)
  assert.equal(await authenticateApiKey(keyRequest(generateApiKey().key), query), null)
  assert.equal(await revokeApiKey(ownerA, rows[0].id, query), true)
  assert.equal(await authenticateApiKey(keyRequest(createdA.key), query), null)
})

test('listing shows only the owner’s keys without hashes, and revoking another owner’s key fails', async () => {
  const { query, rows } = fakeStore()
  await createApiKey(ownerA, 'Muse', query)
  await createApiKey(ownerB, 'Other', query)
  const listed = await listApiKeys(ownerA, query)
  assert.equal(listed.length, 1)
  assert.equal(listed[0].name, 'Muse')
  assert.equal('key_hash' in listed[0], false)
  assert.equal(await revokeApiKey(ownerA, rows[1].id, query), false)
  assert.equal(await revokeApiKey(ownerA, 'not-a-uuid', query), false)
})

test('migration 006 creates the api_keys table with a unique hash and runtime grants', async () => {
  const sql = await readFile(new URL('../server/migrations/006_api_keys.sql', import.meta.url), 'utf8')
  assert.match(sql, /CREATE TABLE api_keys \(/)
  assert.match(sql, /key_hash text NOT NULL UNIQUE/)
  assert.match(sql, /revoked_at timestamptz/)
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON api_keys TO daymark_runtime/)
})

// HTTP handler tests. The deps below stand in for the database and the sync
// layer; they assert the owner the handler passes in, so a key for one owner
// can never reach another owner's data through them.
function httpDeps(store: ReturnType<typeof fakeStore>, throttled = false) {
  const bootstrap = async (ownerId: string): Promise<BootstrapPage> => {
    assert.equal(ownerId, ownerA)
    return { changes: [{ kind: 'task', id: taskId, revision: 1, sequence: 1, value: task }], snapshot: 1, after: null }
  }
  const pullChanges = async (ownerId: string, cursor: number): Promise<ChangePage> => {
    assert.equal(ownerId, ownerA)
    return { changes: [], cursor, more: false }
  }
  const applyMutation = async (ownerId: string, mutation: { kind: string; id: string; expectedRevision: number }): Promise<MutationResult> => {
    assert.equal(ownerId, ownerA)
    return { status: 'applied', change: { kind: mutation.kind as 'task', id: mutation.id, value: task, revision: mutation.expectedRevision + 1, sequence: 2 } }
  }
  return {
    authenticate: async () => null,
    authenticateApiKey: (request: Request) => authenticateApiKey(request, store.query),
    throttled: async () => throttled,
    bootstrap,
    pullChanges,
    applyMutation,
    profileQuery: async (_text: string, params: unknown[]) => {
      assert.equal(params[0], ownerA)
      return { rows: [{ display_name: 'Jateen', revision: 1 }], rowCount: 1 }
    },
  }
}

test('a valid API key bootstraps, pulls changes and posts a mutation for its owner', async () => {
  const store = fakeStore()
  const created = await createApiKey(ownerA, 'Muse', store.query)
  assert.ok(created)
  const deps = httpDeps(store)
  const bootstrapped = await handle(keyRequest(created.key), '127.0.0.1', deps)
  assert.equal(bootstrapped.status, 200)
  const page = await bootstrapped.json() as BootstrapPage
  assert.equal(page.changes[0]?.value && 'title' in page.changes[0].value ? page.changes[0].value.title : null, 'Call the bank')
  const pulled = await handle(keyRequest(created.key, '/v1/sync/changes?cursor=0'), '127.0.0.1', deps)
  assert.equal(pulled.status, 200)
  const mutated = await handle(new Request('https://api.example/v1/sync/mutations', {
    method: 'POST', headers: { authorization: 'Bearer ' + created.key, 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'task', id: taskId, value: task, expectedRevision: 1, operationId: opId }),
  }), '127.0.0.1', deps)
  assert.equal(mutated.status, 200)
  assert.equal((await mutated.json() as MutationResult).status, 'applied')
  const profile = await handle(keyRequest(created.key, '/v1/profile'), '127.0.0.1', deps)
  assert.equal(profile.status, 200)
  assert.equal((await profile.json() as { display_name: string }).display_name, 'Jateen')
})

test('invalid, revoked and cross-owner keys are rejected, and a throttled key gets 429', async () => {
  const store = fakeStore()
  const created = await createApiKey(ownerA, 'Muse', store.query)
  assert.ok(created)
  const deps = httpDeps(store)
  assert.equal((await handle(keyRequest(generateApiKey().key), '127.0.0.1', deps)).status, 401)
  assert.equal((await handle(keyRequest(null), '127.0.0.1', deps)).status, 401)
  assert.equal((await handle(keyRequest(created.key), '127.0.0.1', httpDeps(store, true))).status, 200)
  assert.equal((await handle(keyRequest(generateApiKey().key), '127.0.0.1', httpDeps(store, true))).status, 429)
  assert.equal(await revokeApiKey(ownerA, store.rows[0].id, store.query), true)
  assert.equal((await handle(keyRequest(created.key), '127.0.0.1', deps)).status, 401)
})

test('an API key cannot change a password, delete the account or edit the profile', async () => {
  const store = fakeStore()
  const created = await createApiKey(ownerA, 'Muse', store.query)
  assert.ok(created)
  const deps = httpDeps(store)
  const headers = { authorization: 'Bearer ' + created.key, 'content-type': 'application/json' }
  const password = await handle(new Request('https://api.example/v1/auth/password', {
    method: 'POST', headers, body: JSON.stringify({ currentPassword: 'aaaaaa', newPassword: 'bbbbbb' }),
  }), '127.0.0.1', deps)
  assert.equal(password.status, 401)
  const deleted = await handle(new Request('https://api.example/v1/account/delete', {
    method: 'POST', headers, body: JSON.stringify({ password: 'aaaaaa' }),
  }), '127.0.0.1', deps)
  assert.equal(deleted.status, 401)
  const patched = await handle(new Request('https://api.example/v1/profile', {
    method: 'PATCH', headers, body: JSON.stringify({ displayName: 'Other', expectedRevision: '1' }),
  }), '127.0.0.1', deps)
  assert.equal(patched.status, 401)
})

test('a session still authenticates the sync endpoints without an API key', async () => {
  const store = fakeStore()
  const deps = {
    ...httpDeps(store),
    authenticate: async () => ({ id: 'session-1', owner_id: ownerA }),
    authenticateApiKey: async () => null,
  }
  const response = await handle(keyRequest(null), '127.0.0.1', deps)
  assert.equal(response.status, 200)
})
