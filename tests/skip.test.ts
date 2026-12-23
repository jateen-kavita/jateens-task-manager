import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wantedAlerts } from '../src/domain/alerts.ts'
import { tasksCsv } from '../src/domain/export.ts'
import { isFinished, isSkippedOnce, missedWork, reopen, skipOnce, skippedDays, timeline, undoTick, weekProgress, occurrenceId, type Plan, type Task } from '../src/domain/planner.ts'
import { readValue } from '../src/domain/sync.ts'
import { actOnTask, listDay, type TaskDeps } from '../server/tasks.ts'

// Wednesday 23 December 2026, 19:10:07.002: a moment that could be taken for another mark in `skips`.
const now = new Date(2026, 11, 23, 19, 10).getTime() + 2
const on = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
const task = (id: string, change: Partial<Task> = {}): Task => ({ id, title: id, area: 'Personal', priority: 1, minutes: 30, focusedSeconds: 0, dueAt: null, workAt: null, doneAt: null, steps: [], ...change } as Task)
const plan = (tasks: Task[]): Plan => ({ tasks, notes: [], blocks: [], session: null } as unknown as Plan)

test('a task that happens once is skipped, stays on its day and can be brought back', () => {
  for (const workAt of [on(23, 21), on(22, 9)]) {
    const before = task('a', { workAt, reminders: [0], dueAt: on(24, 9) })
    const list = skipOnce([before], 'a', now), skipped = list[0]
    assert.equal(isSkippedOnce(skipped), true)
    assert.equal(isFinished(skipped), false)
    assert.deepEqual(skippedDays(list, on(20, 0), on(30, 0)).map(({ at }) => at), [workAt])
    assert.equal(wantedAlerts(plan(list), now).length, 0)
    assert.equal(missedWork(plan(list), now).length, 0)
    assert.equal(timeline(plan(list), now).upcoming.length + timeline(plan(list), now).missed.length, 0)
    assert.deepEqual(reopen(skipped), before)
    assert.deepEqual(undoTick(list, skipped, workAt), [before])
    assert.equal(tasksCsv(list, now).match(/Skipped/g)?.length, 1)
    assert.equal(tasksCsv(list, now).includes('Done'), false)
  }
})
test('a task without a time is skipped too, and is not put on a day', () => {
  const before = task('a'), list = skipOnce([before], 'a', now)
  assert.equal(isSkippedOnce(list[0]), true)
  assert.deepEqual(skippedDays(list, 0, Infinity), [])
  assert.deepEqual(reopen(list[0]), before)
  assert.match(tasksCsv(list, now), /Skipped/)
})
test('done stays done, also for a task that used to repeat', () => {
  const done = task('a', { workAt: on(23, 9), doneAt: on(23, 10), skips: [on(21, 9)] })
  assert.equal(isFinished(done), true)
  assert.deepEqual(skipOnce([done], 'a', now), [done])
  assert.deepEqual(reopen(done).skips, [on(21, 9)])
})
test('skipping a day that was opened on its own is not counted as done', () => {
  const series = task('a', { repeat: { every: 'day' }, workAt: on(24, 9) })
  const copy = task(occurrenceId('a', on(22, 9)), { title: 'a', workAt: on(22, 9) })
  const week = weekProgress(skipOnce([series, copy], copy.id, now), now, now)[0]
  assert.equal(week.done, 0)
  assert.equal(week.days[1].state, 'off')
})
test('a skipped task survives sync, and Muse can skip any task', async () => {
  const id = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222'
  const store = new Map<string, Task>([[id, task(id, { title: 'Bank', workAt: Date.parse('2026-12-23T15:00:00Z') })], [other, task(other, { title: 'Call mom' })]])
  const deps = { bootstrap: async () => ({ snapshot: 1, after: null, changes: [...store].map(([id, value]) => ({ kind: 'task', id, value, revision: 1 })) }),
    applyMutation: async (_: string, change: { id: string; value: Task }) => { store.set(change.id, change.value); return { status: 'applied' } } } as unknown as TaskDeps
  const at = Date.parse('2026-12-23T13:40:00.002Z')
  for (const title of ['Bank', 'Call mom']) {
    const result = await actOnTask('o', 'skip', { title }, null, 'Asia/Kolkata', deps, at)
    assert.equal(result.status === 'done' && result.task.skipped && !result.task.done, true)
  }
  for (const value of store.values()) { assert.equal(isSkippedOnce(value), true); assert.deepEqual(readValue('task', value.id, value), value) }
  const day = await listDay('o', null, 'Asia/Kolkata', deps, at)
  assert.deepEqual(day.tasks.map((item) => [item.title, item.done, item.skipped]), [['Bank', false, true]])
  assert.equal(day.anytime.length, 0)
})
