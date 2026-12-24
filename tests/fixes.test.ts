import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import * as P from '../src/domain/planner.ts'
import { acceptMutation, newWorkspace, nextMutation, queuePlan, type Workspace } from '../src/domain/workspace.ts'
import { mergeValues, readValue } from '../src/domain/sync.ts'
import { focusedIn } from '../src/domain/rounds.ts'
import { wantedAlerts } from '../src/domain/alerts.ts'
import { parseSmartCapture } from '../src/features/capture.ts'
import { runBackup } from '../server/backup.ts'
import { downloadAttachment, finishAccountCleanup, partsOf, removeAccountFiles, uploadAttachment } from '../server/attachments.ts'
import { actOnTask, type TaskDeps } from '../server/tasks.ts'

const now = new Date(2026, 11, 24, 10, 0).getTime()
const at = (days: number, hour: number) => new Date(P.addDays(now, days)).setHours(hour, 0, 0, 0)
const task = (title: string, workAt: number | null, more: Partial<P.Task> = {}): P.Task => ({ id: randomUUID(), title, area: 'Personal', minutes: 60, priority: 1, workAt,
  dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...more })
const steps = (...done: boolean[]) => done.map((on, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, title: 'Step ' + i, done: on }))
const daily = { repeat: { every: 'day' as const } }
/** Sends everything to an account that takes it as it is. */
function synced(workspace: Workspace) {
  for (let sequence = 1; ; sequence++) {
    const { workspace: next, mutation } = nextMutation(workspace, randomUUID)
    if (!mutation) return next
    workspace = acceptMutation(next, mutation, { kind: mutation.kind, id: mutation.id, value: mutation.value, revision: mutation.expectedRevision + 1, sequence }, false)
  }
}

test('undo removes planned revisions, also when they already reached the account', () => {
  const topic = task('Polity', at(0, 8), { area: 'Study', color: 'red', reminders: [10, 0] }), plan = { ...P.emptyPlan, tasks: [topic] }
  const after = [topic, ...P.revisionTasks(topic, [{ at: at(1, 8), minutes: 30 }, { at: at(9, 8), minutes: 30 }], randomUUID)]
  const saved = synced(queuePlan({ ...newWorkspace(), plan }, { ...plan, tasks: after }, true))
  assert.equal(saved.plan.tasks.length, 3)
  assert.deepEqual(P.revertTasks(saved.plan.tasks, plan.tasks, after), [topic])
  // What was changed since stays.
  assert.equal(P.revertTasks(saved.plan.tasks.map((item, i) => i === 1 ? { ...item, title: 'Mine' } : item), plan.tasks, after).length, 2)
})

test('work planned again takes only the time that is left, and keeps what was focused', () => {
  const half = task('Study', at(0, 9), { focusedSeconds: 40 * 60 }), rest = P.planRest(half, at(1, 9), 20)
  assert.deepEqual([rest.minutes, P.remainingMinutes(rest), rest.focusedSeconds], [20, 20, 40 * 60])
  assert.equal(P.remainingMinutes({ ...rest, focusedSeconds: 45 * 60 }), 15)
  assert.deepEqual(readValue('task', rest.id, rest), rest)
  assert.equal(readValue('task', rest.id, { ...rest, carried: -1 }), undefined)
  assert.equal('carried' in P.planRest(task('New', at(0, 9)), at(1, 9), 60), false)
  assert.equal('carried' in P.revisionTask(rest, randomUUID(), at(3, 9)), false)
})

test('every day of a repeating task has ticks of its own', () => {
  const open = task('CSAT', at(-1, 20), { ...daily, steps: steps(true, false) })
  assert.deepEqual(P.dayOf(open, at(0, 20)).steps.map((step) => step.done), [false, false])
  assert.deepEqual(P.dayOf(open, open.workAt!).steps.map((step) => step.done), [true, false])
  const { tasks, day } = P.openDay([open], open.id, at(0, 20))
  assert.equal(tasks.length, 2)
  assert.ok(P.isCopyOf(day!, open.id) && day!.doneAt === null && !day!.repeat)
  // It stands in for that day, once, and yesterday keeps its tick.
  assert.deepEqual(P.repeatsBetween(open, P.dayStart(now), P.addDays(P.dayStart(now), 1), tasks), [])
  assert.equal(tasks[0], open)
  assert.equal(P.openDay(tasks, open.id, at(0, 20)).day, day)
  const done = P.completeInList(tasks, day!.id, now)
  assert.equal(P.openDay(done, open.id, at(0, 20)).day, null, 'already ticked')
  assert.equal(P.openDay([open], open.id, open.workAt!).day, open)
  assert.equal(P.missedWork({ ...P.emptyPlan, tasks: done }, now).length, 1, 'yesterday is still missed')
})

test('a repeating task that is never ticked is still there years later', () => {
  for (const repeat of [{ every: 'day' }, { every: 'week', days: [1, 2, 3, 4, 5] }] as const) {
    const office = task('Office', at(0, 10), { repeat: repeat as P.Repeat, busy: true })
    for (const days of [1, 399, 401, 2000]) {
      let day = P.addDays(P.dayStart(now), days)
      while ([0, 6].includes(new Date(day).getDay())) day = P.addDays(day, 1)
      assert.deepEqual(P.repeatsBetween(office, day, P.addDays(day, 1), [office]), [new Date(day).setHours(10, 0, 0, 0)])
    }
    assert.equal(P.occurrenceAt(office, new Date(2031, 0, 6, 10, 30).getTime(), [office]), new Date(2031, 0, 6, 10).getTime())
  }
})

test('a backup does not bring back a tick that was taken back, but does bring back a deleted day', () => {
  const gym = task('Gym', at(0, 7), daily), saved = P.completeInList([gym], gym.id, now), copy = saved.find((item) => item.doneAt)!
  assert.equal(P.missingFrom({ ...P.emptyPlan, tasks: P.undoTick(saved, gym, gym.workAt) }, { tasks: saved, notes: [] }).tasks.length, 0)
  assert.deepEqual(P.missingFrom({ ...P.emptyPlan, tasks: P.deleteInList(saved, copy.id, now) }, { tasks: saved, notes: [] }).tasks, [copy])
})

test('today\'s own weekday means today while the time is still to come', () => {
  const when = (text: string) => { const { workAt, dueAt } = parseSmartCapture(text, now); return workAt ?? dueAt }
  assert.equal(when('gym thursday 9pm'), at(0, 21))
  assert.equal(when('gym on thu 8am'), at(7, 8))
  assert.equal(when('gym next thursday 9pm'), at(7, 21))
  assert.equal(when('walk thursday evening'), at(0, 18))
  assert.equal(when('gym friday 9pm'), at(1, 21))
  assert.equal(when('report due thursday'), at(0, 18))
  assert.equal(parseSmartCapture('report due thursday', at(0, 19)).dueAt, at(7, 18))
  assert.ok(P.dueTooEarly({ workAt: at(2, 9), dueAt: at(1, 9) }) && !P.dueTooEarly({ workAt: at(2, 9), dueAt: at(2, 9) }))
})

test('steps ticked on two devices are both kept', () => {
  const base = task('Trip', null, { id: '00000000-0000-4000-8000-0000000000aa', steps: steps(false, false, false) })
  const edit = (change: (list: P.Task['steps']) => P.Task['steps']) => ({ ...base, steps: change(base.steps) })
  const tick = (index: number) => edit((list) => list.map((step, i) => i === index ? { ...step, done: true } : step))
  const joined = mergeValues('task', base.id, base, tick(0), tick(1)) as P.Task
  assert.deepEqual(joined.steps.map((step) => step.done), [true, true, false])
  const extra = { id: '00000000-0000-4000-8000-0000000000bb', title: 'New', done: false }
  assert.deepEqual((mergeValues('task', base.id, base, edit((list) => [...list.slice(1), extra]), tick(1)) as P.Task).steps.map((step) => step.title), ['Step 1', 'Step 2', 'New'])
  const named = (title: string) => edit((list) => list.map((step, i) => i ? step : { ...step, title }))
  assert.equal(mergeValues('task', base.id, base, named('A'), named('B')), undefined)
  assert.equal(mergeValues('task', base.id, base, edit((list) => list.slice(1)), tick(0)), undefined, 'deleted here, ticked there')
})

test('the alert preview is the alert itself', () => {
  const plan = { ...P.emptyPlan, hideTitles: false, tasks: [task('Call', at(0, 12), { reminders: [10, 0] })] }
  assert.deepEqual(wantedAlerts(plan, now).slice(0, 2).map(({ title, body }) => [title, body]), [['Call', 'Starts in 10 min.'], ['Call', 'Starting now.']])
})

test('one account that fails does not stop the other backups', async () => {
  const saved: string[] = [], original = console.error
  console.error = () => undefined
  try {
    await runBackup(new Date(now), { set: async (key: string) => { saved.push(key) }, list: async () => ({ blobs: [] }), delete: async () => undefined } as never, async (text, params) => {
      if (text === 'SELECT id FROM users') return { rows: [{ id: 'one' }, { id: 'two' }] }
      if (params?.[0] === 'one') throw new Error('broken')
      return { rows: params?.[0] === 'two' ? [{ entity: 'task', record_id: 'x', revision: 1, sequence: 1, value: {} }] : [] }
    })
  } finally { console.error = original }
  assert.deepEqual(saved.map((key) => key.split('/')[0]), ['two'])
})

const bucket = () => {
  const data = new Map<string, ArrayBuffer | string>()
  const store = { get: async (key: string) => data.get(key) ?? null, set: async (key: string, value: ArrayBuffer | string) => { data.set(key, value) }, delete: async (key: string) => { data.delete(key) },
    list: async ({ prefix = '' } = {}) => ({ blobs: [...data.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }) }
  return { data, store: store as never }
}
test('a large PDF travels in parts and only counts when it is whole', async () => {
  const bytes = new Uint8Array(9_000_000).map((_, i) => i % 251), sha256 = createHash('sha256').update(bytes).digest('hex')
  const row = { object_key: 'me/file', mime_type: 'application/pdf', size_bytes: '9000000', sha256, uploaded_at: null as Date | null }
  const { data, store } = bucket()
  const query = async (text: string) => { if (text.startsWith('UPDATE')) row.uploaded_at = new Date(); return { rows: [row] } }
  const put = (part: number | null, body: Uint8Array) => uploadAttachment(new Request('https://x/v1/attachments/a' + (part === null ? '' : '?part=' + part), { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: body as never }), 'me', 'a', store, query)
  const get = (part: string) => downloadAttachment(new Request('https://x/v1/attachments/a' + part), 'me', 'a', store, query)
  const piece = (part: number) => bytes.slice(part * 4_000_000, (part + 1) * 4_000_000)
  assert.equal(partsOf(9_000_000), 3)
  assert.equal((await put(null, bytes)).status, 400, 'too large to send whole')
  assert.equal((await put(2, piece(2))).status, 400, 'the earlier parts are missing')
  assert.equal((await put(0, piece(1).fill(9))).status, 204)
  assert.equal((await put(1, piece(1))).status, 204)
  assert.equal((await put(2, piece(2))).status, 400, 'a damaged part')
  assert.equal(row.uploaded_at, null)
  assert.equal((await get('?part=0')).status, 404)
  assert.equal((await put(0, piece(0))).status, 204)
  assert.equal((await put(2, piece(2))).status, 204)
  assert.ok(row.uploaded_at)
  const back = Buffer.concat(await Promise.all([0, 1, 2].map(async (part) => Buffer.from(await (await get('?part=' + part)).arrayBuffer()))))
  assert.equal(createHash('sha256').update(back).digest('hex'), sha256)
  assert.equal((await get('')).status, 400)
  assert.equal((await get('?part=3')).status, 400)
  assert.equal(data.size, 3)
})

test('files of a deleted account that could not be removed are removed the next night, never those of a living one', async () => {
  const files = bucket(), notes = bucket(), original = console.error
  files.data.set('gone/a', 'x'); files.data.set('gone/a/0', 'x'); files.data.set('here/b', 'x')
  let down = true
  const broken = () => { if (down) throw new Error('down'); return files.store }
  console.error = () => undefined
  try { await removeAccountFiles('gone', broken as never, () => notes.store, async () => undefined) } finally { console.error = original }
  notes.data.set('here', 'pending')
  down = false
  await finishAccountCleanup(() => files.store, () => notes.store, async () => undefined, async (_text, params) => ({ rows: params?.[0] === 'here' ? [1] : [] }))
  assert.deepEqual([[...files.data.keys()], [...notes.data.keys()]], [['here/b'], ['here']])
})

test('PDFs sync with their name, up to 25 MB; photos stay at 4', () => {
  const id = '00000000-0000-4000-8000-0000000000cc', file = (more: object) => ({ id, kind: 'pdf', mime: 'application/pdf', size: 24_000_000, sha256: 'a'.repeat(64), createdAt: 1, name: 'Polity notes', ...more })
  const note = (more: object) => readValue('note', id, { id, title: '', body: '', updatedAt: 1, attachments: [file(more)] }) as P.Note | undefined
  assert.deepEqual(note({})?.attachments, [file({})])
  assert.equal(note({ size: 25_000_001 }), undefined)
  assert.equal(note({ kind: 'image', mime: 'image/jpeg' }), undefined)
  assert.equal(note({ name: 5 }), undefined)
  assert.equal('name' in note({ name: ' ' })!.attachments![0], false)
})

test('Muse reads only what a day needs, and can tick a day that was unticked before', async () => {
  const gym = task('Gym', at(0, 7), daily), store = new Map<string, { value: P.Task | null; revision: number }>([[gym.id, { value: gym, revision: 4 }], [P.occurrenceId(gym.id, gym.workAt!), { value: null, revision: 2 }]])
  const deps: TaskDeps = { bootstrap: async () => { throw new Error('reads everything') },
    currentTasks: async () => [{ kind: 'task', id: gym.id, value: gym, revision: 4, sequence: 9 }],
    applyMutation: async (_owner, { id, value, expectedRevision }) => {
      const current = store.get(id) ?? { value: null, revision: 0 }
      if (current.revision !== expectedRevision) return { status: 'conflict', change: { kind: 'task', id, value: current.value, revision: current.revision, sequence: 9 } }
      store.set(id, { value: value as P.Task, revision: expectedRevision + 1 })
      return { status: 'applied', change: { kind: 'task', id, value, revision: expectedRevision + 1, sequence: 10 } }
    } }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  assert.equal((await actOnTask('me', 'tick', { title: 'gym' }, null, zone, deps, now)).status, 'done')
  assert.equal(store.get(P.occurrenceId(gym.id, gym.workAt!))!.value!.doneAt, now)
  assert.ok(store.get(gym.id)!.value!.workAt! > gym.workAt!)
})

test('focus on a day opened on its own is recorded for that day only', () => {
  const open = task('CSAT', at(-1, 20), { ...daily, steps: steps(true, false) }), { tasks, day } = P.openDay([open], open.id, at(0, 9))
  const session = { taskId: day!.id, ...P.focusFromNow(day!, now) }
  const ended = P.finishSession({ ...P.emptyPlan, tasks, session }, now + 30 * 60_000, true)
  assert.equal(focusedIn(session, now + 30 * 60_000), 1800)
  assert.deepEqual(ended.tasks.map((item) => [item.focusedSeconds, item.doneAt !== null]), [[0, false], [1800, true]])
})
