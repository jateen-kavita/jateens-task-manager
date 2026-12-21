import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyPlan, type Task } from '../src/domain/planner.ts'
import { findOverlap, freeStarts, nextFree, roomAfter, takenTimes } from '../src/domain/slots.ts'

const at = (hour: number, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute).getTime()
const task = (id: string, workAt: number | null, minutes = 30, extra: Partial<Task> = {}): Task =>
  ({ id, title: id, minutes, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], area: 'Personal', priority: 1, ...extra })
const plan = (...tasks: Task[]) => ({ ...emptyPlan, tasks })
const now = at(6)

test('a taken half hour is not offered, and the times beside it are', () => {
  const starts = freeStarts(takenTimes(plan(task('one', at(7))), at(0), at(0, 0, 23)), at(0), 30, now)
  assert.equal(starts.includes(at(7)), false)
  assert.equal(starts.includes(at(7, 25)), false)
  assert.equal(starts.includes(at(6, 35)), false)
  assert.equal(starts.includes(at(6, 30)), true)
  assert.equal(starts.includes(at(7, 30)), true)
  assert.equal(starts.some((start) => start < now), false)
})
test('done tasks and the task itself free their time; busy time and repeats do not', () => {
  assert.equal(findOverlap(plan(task('one', at(7), 30, { doneAt: 1 })), task('new', at(7)), now), null)
  assert.equal(findOverlap(plan(task('one', at(7))), task('one', at(7, 10)), now), null)
  assert.equal(findOverlap(plan(task('class', at(7), 60, { busy: true })), task('new', at(7, 30)), now)?.title, 'class')
  assert.equal(findOverlap(plan(task('gym', at(7), 60, { repeat: { every: 'day' } })), task('new', at(7, 30, 25)), now)?.title, 'gym')
  assert.equal(findOverlap(plan(task('once', at(7, 0, 25))), task('new', at(7), 30, { repeat: { every: 'day' } }), now)?.title, 'once')
})
test('finds the next free time and the room before the next task', () => {
  const busy = plan(task('one', at(7)), task('two', at(7, 30)), task('three', at(9)))
  assert.equal(nextFree(busy, at(7), 30), at(8))
  assert.equal(nextFree(busy, at(8, 45), 30), at(9, 30))
  assert.equal(roomAfter(busy, at(8)), 60)
  assert.equal(roomAfter(plan(), at(8)), 1440)
})
