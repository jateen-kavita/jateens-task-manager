import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, bringBackDay, completeInList, dayStart, deleteInList, emptyPlan, healRepeats, missedRepeats, occurrenceAt, repeatsBetween, restoreDeleted,
  skipDay, skippedDays, undoSkip, undoTick, weekProgress, withTrash, type Task } from '../src/domain/planner.ts'
import { alertDay, alertLimit, fitAlerts, wantedAlerts } from '../src/domain/alerts.ts'

const now = new Date(2026, 11, 22, 12).getTime() // Tuesday noon
const at = (day: number, hour: number, minute = 0) => new Date(addDays(dayStart(now), day)).setHours(hour, minute, 0, 0)
let count = 0
const task = (title: string, workAt: number | null, extra: Partial<Task> = {}): Task => ({ id: '00000000-0000-4000-8000-' + String(++count).padStart(12, '0'), title, area: 'Personal',
  minutes: 30, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })
const daily = { repeat: { every: 'day' as const } }

test('an alert is about its own day, even when an earlier day is still open', () => {
  const gym = task('Gym', at(-1, 7), { ...daily, reminders: [10, 0] })
  const alert = wantedAlerts({ ...emptyPlan, tasks: [gym] }, now)[0]
  assert.equal(alertDay('daymark:x:' + alert.key), at(1, 7))
  assert.equal(occurrenceAt(gym, now, [gym]), at(0, 7))
  const ticked = completeInList([gym], gym.id, now, occurrenceAt(gym, now, [gym])!)
  assert.equal(ticked.find((item) => item.doneAt)?.workAt, at(0, 7))
  assert.equal(alertDay('daymark:x:id:snooze:123:0'), null)
})

test('too many reminders still reach several days ahead and say when to open the app', () => {
  const tasks = Array.from({ length: 10 }, (_, i) => task('Daily ' + i, at(0, 20, i * 5), { ...daily, reminders: [10, 0] }))
  const all = wantedAlerts({ ...emptyPlan, tasks, morningAt: 420, eveningAt: 1260 }, now)
  const fitted = fitAlerts(all, now)
  assert.ok(all.length > alertLimit)
  assert.equal(fitted.length, alertLimit)
  assert.ok(fitted.at(-1)!.at > now + 3.2 * 86_400_000)
  assert.equal(fitted.at(-1)!.title, 'Open Daymark')
  // Early warnings stay for the next day and a half.
  assert.equal(fitted.filter((alert) => alert.extra && alert.at < now + 86_400_000).length, 10)
  const few = wantedAlerts({ ...emptyPlan, tasks: tasks.slice(0, 1) }, now)
  assert.deepEqual(fitAlerts(few, now), few)
})

test('the morning agenda counts repeating tasks, not busy time or sleep', () => {
  const tasks = [task('Gym', at(0, 7), daily), task('Study', at(0, 9), daily), task('Sleep', at(0, 23), daily), task('Office', at(0, 10), { ...daily, busy: true })]
  const morning = wantedAlerts({ ...emptyPlan, tasks, morningAt: 420 }, now).filter((alert) => alert.title === 'Morning agenda')
  assert.match(morning[0].body, /^2 tasks planned · first at 7:00/)
  assert.match(morning[3].body, /^2 tasks/)
})

test('two repeating tasks with one name keep their own ticks', () => {
  const morning = task('Study', at(-3, 7), daily), evening = task('Study', at(-3, 19), daily)
  let tasks = [morning, evening]
  for (const day of [-3, -2, -1]) tasks = completeInList(tasks, morning.id, at(day, 8), at(day, 7))
  assert.deepEqual(missedRepeats(tasks, at(-3, 0), at(0, 0), now).map((item) => [item.task.id, item.at]), [[evening.id, at(-2, 19)], [evening.id, at(-1, 19)]])
  assert.equal(weekProgress(tasks, now, now).find((week) => week.task.id === evening.id)?.done, 0)
})

test('a deleted ticked day stays gone and can be brought back', () => {
  const walk = task('Walk', at(-3, 7), daily)
  let tasks = [walk]
  for (const day of [-3, -2, -1]) tasks = completeInList(tasks, walk.id, at(day, 8), at(day, 7))
  const copy = tasks.find((item) => item.workAt === at(-2, 7))!
  const before = { ...emptyPlan, tasks }
  const after = withTrash(before, { ...before, tasks: deleteInList(tasks, copy.id, now) }, now)
  assert.equal(missedRepeats(after.tasks, at(-3, 0), at(0, 0), now).length, 0)
  assert.equal(after.trash?.length, 1)
  const back = restoreDeleted(after, copy.id)
  assert.deepEqual(back.tasks.find((item) => item.id === copy.id), copy)
  assert.equal(back.tasks.find((item) => item.id === walk.id)?.skips, undefined)
  assert.equal(back.trash?.length, 0)
})

test('skipping leaves out one day only, and undo brings it back', () => {
  const gym = task('Gym', at(0, 7), daily)
  const skipped = skipDay([gym], gym.id, at(0, 7), now)
  assert.equal(skipped[0].workAt, at(1, 7))
  assert.equal(missedRepeats(skipped, at(-1, 0), at(5, 0), at(3, 12)).filter((item) => item.at === at(0, 7)).length, 0)
  assert.equal(weekProgress(skipped, now, now)[0].days[1].state, 'off')
  assert.deepEqual(undoSkip(skipped, gym, at(0, 7)), [gym])
  const later = skipDay([gym], gym.id, at(2, 7), now)
  assert.equal(later[0].workAt, at(0, 7))
  assert.deepEqual(repeatsBetween(later[0], at(1, 0), at(4, 0), later), [at(1, 7), at(3, 7)])
  assert.deepEqual(undoSkip(later, gym, at(2, 7)), [gym])
  // Ticking walks past a skipped day, and the done copy carries no skips.
  const ahead = completeInList(skipDay([gym], gym.id, at(1, 7), now), gym.id, now)
  assert.equal(ahead.find((item) => item.repeat)?.workAt, at(2, 7))
  assert.equal(ahead.find((item) => item.doneAt)?.skips, undefined)
})

test('a repeating task closed by another app comes back the next day', () => {
  const read = task('Read', at(0, 6), { ...daily, doneAt: now })
  const healed = healRepeats([read], now)
  assert.equal(healed.find((item) => item.id === read.id)?.workAt, at(1, 6))
  assert.equal(healed.find((item) => item.id === read.id)?.doneAt, null)
  assert.equal(healed.find((item) => item.id !== read.id)?.doneAt, now)
  assert.equal(healRepeats(healed, now), healed)
  // Open on a day that already has a done copy.
  const copy = completeInList([task('Read', at(0, 6), daily)], '', now)
  assert.equal(healRepeats(copy, now), copy)
})

test('unticking is not a deletion, and the trash forgets after 30 days', () => {
  const gym = task('Gym', at(0, 7), daily)
  const ticked = { ...emptyPlan, tasks: completeInList([gym], gym.id, now) }
  assert.equal(withTrash(ticked, { ...ticked, tasks: undoTick(ticked.tasks, gym, at(0, 7)) }, now).trash, undefined)
  const gone = withTrash({ ...emptyPlan, tasks: [gym] }, emptyPlan, now)
  assert.equal(gone.trash?.length, 1)
  assert.equal(withTrash(gone, { ...gone, window: 45 }, now + 31 * 86_400_000).trash?.length, 0)
  const note = { id: gym.id, title: 'Shopping', body: '', updatedAt: 1 }
  const plan = withTrash({ ...emptyPlan, notes: [note] }, emptyPlan, now)
  assert.deepEqual(restoreDeleted(plan, note.id).notes, [note])
})

test('a skipped day stays on the plan as skipped and can come back; only a deleted day leaves', () => {
  const bath = task('Shower', at(0, 9), daily)
  const skipped = skipDay([bath], bath.id, at(0, 9), now)
  assert.deepEqual(skippedDays(skipped, at(0, 0), at(1, 0)).map((item) => [item.task.id, item.at]), [[bath.id, at(0, 9)]])
  assert.equal(skippedDays(skipped, at(1, 0), at(9, 0)).length, 0)
  assert.deepEqual(bringBackDay(skipped, bath.id, at(0, 9)), [bath])
  // Skipped yesterday, brought back later: open on that day, and today still has its own turn.
  const walk = task('Walk', at(-1, 7), daily)
  const late = bringBackDay(skipDay([walk], walk.id, at(-1, 7), now), walk.id, at(-1, 7))
  assert.equal(late[0].workAt, at(-1, 7))
  assert.deepEqual(repeatsBetween(late[0], at(0, 0), at(2, 0), late), [at(0, 7), at(1, 7)])
  const ahead = skipDay([bath], bath.id, at(2, 9), now)
  assert.deepEqual(bringBackDay(ahead, bath.id, at(2, 9)), [bath])
  // Ticked while skipped: shown once, as done.
  const ticked = completeInList(skipped, bath.id, now, at(0, 9))
  assert.equal(skippedDays(ticked, at(0, 0), at(1, 0)).length, 0)
  // Deleting a ticked day takes it off the plan for good.
  const done = completeInList([bath], bath.id, now, at(0, 9))
  const deleted = deleteInList(done, done.find((item) => item.doneAt)!.id, now)
  assert.equal(skippedDays(deleted, at(0, 0), at(1, 0)).length, 0)
  assert.equal(missedRepeats(deleted, at(0, 0), at(1, 0), at(3, 12)).filter((item) => item.at === at(0, 9)).length, 0)
})
