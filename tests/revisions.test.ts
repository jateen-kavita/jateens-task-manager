import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyPlan, fitMissed, minutesBetween, missedWork, plannedAt, revisionAhead, revisionTasks, type Plan, type Task } from '../src/domain/planner.ts'

const on = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
let n = 0
const newId = () => 'id' + ++n
const task = (title: string, workAt: number | null, change: Partial<Task> = {}): Task => ({ id: newId(), title, area: 'Personal', priority: 1, minutes: 60, focusedSeconds: 0, dueAt: null, workAt, doneAt: null, steps: [], ...change } as Task)

test('several revisions are planned at once, numbered by date', () => {
  const topic = task('Polity', on(23, 19), { area: 'Study', doneAt: on(23, 20) })
  const made = revisionTasks(topic, [{ at: on(33, 19), minutes: 20 }, { at: on(24, 19, 7), minutes: 80 }, { at: on(48, 19), minutes: 60 }], newId)
  assert.deepEqual(made.map((item) => [item.title, new Date(item.workAt!).toDateString()]), [['Revision 1 · Polity', 'Thu Dec 24 2026'], ['Revision 2 · Polity', 'Sat Jan 02 2027'], ['Revision 3 · Polity', 'Sun Jan 17 2027']])
  assert.deepEqual(made.map((item) => [new Date(item.workAt!).getMinutes(), item.minutes]), [[7, 80], [0, 20], [0, 60]])
  assert.equal(new Set(made.map((item) => item.id)).size, 3)
  // Only the last one asks again; studying the topic anew always does.
  const all = [topic, ...made]
  assert.deepEqual(made.map((item) => revisionAhead(all, item)), [true, true, false])
  assert.equal(revisionAhead(all, topic), false)
  assert.equal(revisionAhead(all.map((item) => item === made[0] ? item : { ...item, doneAt: 1 }), made[0]), false)
  assert.equal(revisionAhead([...made.slice(1), task('Revision 1 · History', null)], made[0]), true)
  assert.equal(revisionTasks(made[2], [{ at: on(50, 9), minutes: 15 }], newId)[0].title, 'Revision 4 · Polity')
})
test('missed work keeps a chosen time and the rest goes around it', () => {
  const now = on(23, 12), a = task('A', on(22, 9)), b = task('B', on(22, 10)), meeting = task('Meeting', on(23, 15), { busy: true })
  const plan: Plan = { ...emptyPlan, tasks: [a, b, meeting] }
  const missed = missedWork(plan, now)
  assert.deepEqual(fitMissed(plan, missed, now), [on(23, 12), on(23, 13)])
  assert.deepEqual(fitMissed(plan, missed, now, [undefined, on(23, 12, 30)]), [on(23, 13, 30), on(23, 12, 30)])
  assert.equal(plannedAt(plan, on(23, 14, 30), 60), 'Meeting')
  assert.equal(plannedAt(plan, on(23, 14), 60), null)
  assert.equal(plannedAt({ ...plan, tasks: [task('Gym', on(20, 18), { repeat: { every: 'day' } })] }, on(30, 18, 30), 30), 'Gym')
})
test('the duration follows from the start and the end', () => {
  assert.equal(minutesBetween(on(23, 18), on(23, 19, 17)), 77)
  assert.equal(minutesBetween(on(23, 23), on(24, 1)), 120)
  assert.deepEqual([minutesBetween(on(23, 18), on(23, 17)), minutesBetween(on(23, 18), on(26, 18))], [1, 1440])
})
