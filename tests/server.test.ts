import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { occurrenceId, type Task } from '../src/domain/planner.ts'
import type { Change, Mutation } from '../src/domain/sync.ts'
import { refresh, validNewPassword, validPassword } from '../server/auth.ts'
import { runBackup } from '../server/backup.ts'
import { actOnTask, listDay, timeOn, validDay, validZone, type TaskDeps } from '../server/tasks.ts'

const zone = 'Asia/Kolkata'
const now = Date.parse('2026-12-22T01:00:00+05:30') // still 21 December in UTC
const ist = (day: number, time: string) => Date.parse('2026-12-' + day + 'T' + time + ':00+05:30')
const task = (n: number, title: string, workAt: number | null, extra: Partial<Task> = {}): Task => ({ id: '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), title,
  area: 'Personal', minutes: 30, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })

function account(tasks: Task[]) {
  const records = new Map<string, Change>(tasks.map((value, i) => [value.id, { kind: 'task', id: value.id, revision: 1, sequence: i + 1, value }]))
  const deps: TaskDeps = {
    bootstrap: async () => ({ changes: [...records.values()], snapshot: 100, after: null }),
    applyMutation: async (_owner: string, mutation: Mutation) => {
      const revision = records.get(mutation.id)?.revision ?? 0
      if (revision !== mutation.expectedRevision) return { status: 'conflict', change: records.get(mutation.id)! }
      const change: Change = { kind: 'task', id: mutation.id, revision: revision + 1, sequence: 101, value: mutation.value }
      records.set(mutation.id, change)
      return { status: 'applied', change }
    },
  }
  return { deps, get: (id: string) => records.get(id)?.value as Task | undefined }
}

test('Muse ticks today of a repeating task in the owner\'s time zone and leaves the rest', async () => {
  const gym = task(1, 'Gym', ist(21, '07:00'), { repeat: { every: 'day' }, skips: [ist(23, '07:00')] })
  const { deps, get } = account([gym, task(2, 'Buy milk', null)])
  assert.deepEqual((await listDay('o', null, zone, deps, now)).tasks.map((item) => [item.date, item.title, item.done]), [['2026-12-22', 'Gym', false]])
  assert.equal((await actOnTask('o', 'tick', { title: 'gym' }, null, zone, deps, now)).status, 'done')
  assert.equal(get(occurrenceId(gym.id, ist(22, '07:00')))?.doneAt, now)
  assert.deepEqual(get(gym.id), gym)
  assert.equal((await actOnTask('o', 'tick', { title: 'gym' }, null, zone, deps, now)).status, 'none')
  // Ticking the open day moves the series past the day already ticked and the one skipped.
  await actOnTask('o', 'tick', { title: 'gym' }, '2026-12-21', zone, deps, now)
  assert.equal(get(gym.id)?.workAt, ist(24, '07:00'))
  assert.equal(get(gym.id)?.doneAt, null)
  await actOnTask('o', 'tick', { title: 'milk' }, null, zone, deps, now)
  assert.equal(get(task(2, '', null).id)?.doneAt, now)
})

test('Muse skips a day, and is asked to choose when names are close', async () => {
  const study = task(1, 'Study', ist(22, '09:00'), { repeat: { every: 'week', days: [2, 4] } }), maths = task(2, 'Maths revision', ist(22, '18:00')), polity = task(3, 'Polity revision', ist(22, '19:00'))
  const { deps, get } = account([study, maths, polity])
  assert.equal((await actOnTask('o', 'skip', { title: 'Study' }, null, zone, deps, now)).status, 'done')
  assert.equal(get(study.id)?.workAt, ist(24, '09:00'))
  assert.deepEqual(get(study.id)?.skips, [ist(22, '09:00')])
  const result = await actOnTask('o', 'tick', { title: 'revision' }, null, zone, deps, now)
  assert.equal(result.status === 'choose' && result.tasks.length, 2)
  assert.equal(get(maths.id)?.doneAt, null)
  assert.equal(timeOn(study, '2026-12-23', zone, new Set()), null)
  assert.deepEqual([validDay('2026-02-30'), validDay('2026-02-28'), validZone('Nowhere/City'), validZone(zone)], [false, true, false, true])
})

test('renewing a login keeps the same refresh token, so a lost answer cannot sign the phone out', async () => {
  const calls: unknown[][] = []
  const query = async (_text: string, params: unknown[] = []) => { calls.push(params); return { rows: [{ owner_id: 'owner' }], rowCount: 1 } }
  const token = 'r'.repeat(43)
  const first = await refresh(token, query), second = await refresh(token, query)
  assert.equal(first?.refreshToken, token)
  assert.notEqual(first?.accessToken, second?.accessToken)
  assert.equal(calls[0][0], calls[1][0])
  assert.equal(await refresh(token, async () => ({ rows: [], rowCount: 0 })), null)
})

test('old six-character passwords still sign in; new ones need eight', () => {
  assert.deepEqual([validPassword('abc123'), validNewPassword('abc123'), validNewPassword('abcd1234'), validPassword('x'.repeat(73)), validPassword('abc12')], [true, false, true, false, false])
})

test('the nightly backup saves live items and drops files older than 30 days', async () => {
  const files = new Map<string, ArrayBuffer>([['o1/2026-11-01.json.gz', new ArrayBuffer(1)], ['o1/2026-12-01.json.gz', new ArrayBuffer(1)]])
  const blobs = {
    set: async (key: string, value: ArrayBuffer) => { files.set(key, value) },
    delete: async (key: string) => { files.delete(key) },
    list: async () => ({ blobs: [...files.keys()].map((key) => ({ key })) }),
  }
  const query = async (text: string, params: unknown[] = []) => ({ rows: text.includes('FROM users') ? [{ id: 'o1' }, { id: 'empty' }]
    : text.startsWith('SELECT') && params[0] === 'o1' ? [{ entity: 'task', value: { title: 'Gym' } }, { entity: 'task', value: null }] : [] })
  await runBackup(new Date('2026-12-22T20:30:00Z'), blobs as never, query)
  assert.deepEqual([...files.keys()], ['o1/2026-12-01.json.gz', 'o1/2026-12-22.json.gz'])
  assert.equal(JSON.parse(gunzipSync(new Uint8Array(files.get('o1/2026-12-22.json.gz')!)).toString()).items.length, 1)
})
