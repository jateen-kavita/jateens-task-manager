import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, asksRevision, bringBackDay, completeInList, dayOf, dayStart, dropSnoozes, emptyPlan, fitMissed, missedRepeats, missedWork, moveDay, nextGap,
  pastBusy, placeMissed, repeatsBetween, revertTasks, revisionTask, saveSeries, settle, skipDay, skippedDays, wholeSeries, type Plan, type Task } from '../src/domain/planner.ts'
import { parseSmartCapture } from '../src/features/capture.ts'

const now = new Date(2026, 11, 23, 12).getTime() // Wednesday noon
const at = (day: number, hour: number, minute = 0) => new Date(addDays(dayStart(now), day)).setHours(hour, minute, 0, 0)
let count = 0
const newId = () => '00000000-0000-4000-9000-' + String(++count).padStart(12, '0')
const task = (title: string, workAt: number | null, extra: Partial<Task> = {}): Task => ({ id: newId(), title, area: 'Personal',
  minutes: 60, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })
const daily = { repeat: { every: 'day' as const } }
const once = (value: Task): Task => { const { repeat: _, ...rest } = value; return rest }
/** What Plan shows on each day from `from` to `to`. */
const shown = (tasks: Task[], from: number, to: number, stamp = now) => Array.from({ length: to - from + 1 }, (_, i) => {
  const day = at(from + i, 0), end = addDays(day, 1), today = dayStart(stamp)
  return [...tasks.filter((item) => item.workAt !== null && item.workAt >= day && item.workAt < end).map((item) => item.doneAt ? 'done' : 'open'),
    ...tasks.flatMap((item) => repeatsBetween(item, item.busy ? day : Math.max(day, today), end, tasks).map(() => 'next')),
    ...missedRepeats(tasks, day, end, today).map(() => 'missed'), ...pastBusy(tasks, day, end, today).map(() => 'busy'), ...skippedDays(tasks, day, end).map(() => 'skipped')].join('+')
})

test('changing one day leaves the other days alone', () => {
  const gym = task('Gym', at(0, 9), daily)
  const friday = dayOf(gym, at(2, 9))
  const moved = moveDay([gym], gym.id, at(2, 9), { ...friday, id: newId(), workAt: at(3, 18) }, now)
  assert.deepEqual(shown(moved, 0, 4), ['open', 'next', '', 'open+next', 'next'])
  assert.equal(moved[1].repeat, undefined)
  // The open day itself: the series goes on tomorrow at its own time.
  const today = moveDay([gym], gym.id, at(0, 9), { ...gym, id: newId(), workAt: at(1, 18) }, now)
  assert.equal(today[0].workAt, at(1, 9))
  assert.deepEqual(shown(today, 0, 2), ['', 'open+open', 'next'])
})

test('changing every day keeps the dates, and a later start leaves skipped days', () => {
  const gym = task('Gym', at(0, 9), { ...daily, dueAt: at(0, 20) })
  const friday = dayOf(gym, at(2, 9))
  const later = wholeSeries(gym, at(2, 9), { ...friday, workAt: at(2, 18) })
  assert.deepEqual([later.workAt, later.dueAt], [at(0, 18), at(0, 20)])
  const start = saveSeries([gym], gym, wholeSeries(gym, at(2, 9), { ...friday, workAt: at(3, 9) }), now)
  assert.deepEqual(shown([start], 0, 4), ['skipped', 'skipped', 'skipped', 'open', 'next'])
  const old = task('Walk', at(-3, 9), daily)
  assert.deepEqual(shown([saveSeries([old], old, { ...old, workAt: at(1, 9) }, now)], -3, 2), ['missed', 'missed', 'missed', 'skipped', 'open', 'next'])
})

test('stopping the repeat keeps skipped, missed and done days', () => {
  const walk = task('Walk', at(-4, 9), daily)
  let tasks = completeInList(skipDay([walk], walk.id, at(-2, 9), now), walk.id, now, at(-3, 9))
  const saved = tasks.find((item) => item.repeat)!
  assert.deepEqual(shown(tasks, -4, 1), ['open', 'done', 'skipped', 'missed', 'next', 'next'])
  tasks = tasks.map((item) => item === saved ? saveSeries(tasks, saved, once({ ...saved, workAt: at(0, 9) }), now) : item)
  assert.deepEqual(shown(tasks, -4, 1), ['missed', 'done', 'skipped', 'missed', 'open', ''])
})

test('changing the weekdays does not rewrite the past', () => {
  const read = task('Read', at(-9, 9), { repeat: { every: 'week', days: [1, 3] } }) // Mondays and Wednesdays
  const next = saveSeries([read], read, { ...read, repeat: { every: 'week', days: [2, 4] } }, now)
  assert.equal(next.workAt, at(1, 9))
  assert.deepEqual(shown([next], -9, 1), ['missed', '', '', '', '', '', '', 'missed', '', '', 'open'].map((_, i) => [1, 3].includes(new Date(at(i - 9, 9)).getDay()) && i < 9 ? 'missed' : i === 10 ? 'open' : ''))
})

test('ticking or skipping an old day of busy time keeps the days in between', () => {
  const office = task('Office', at(-4, 9), { ...daily, busy: true })
  assert.deepEqual(shown(completeInList([office], office.id, now), -4, 1), ['done', 'busy', 'busy', 'busy', 'open', 'next'])
  assert.deepEqual(shown(skipDay([office], office.id, at(-4, 9), now), -4, 1), ['skipped', 'busy', 'busy', 'busy', 'open', 'next'])
})

test('bringing a day back keeps the new time, and a ticked day is not planned twice', () => {
  const gym = task('Gym', at(-1, 9), daily)
  const skipped = skipDay([gym], gym.id, at(-1, 9), now).map((item) => ({ ...item, workAt: at(0, 18) }))
  assert.equal(bringBackDay(skipped, gym.id, at(-1, 9))[0].workAt, at(-1, 18))
  const ticked = completeInList([gym], gym.id, now, at(0, 9)).map((item) => item.repeat ? { ...item, workAt: at(-1, 18) } : item)
  assert.deepEqual(shown(ticked, -1, 1), ['open', 'done', 'next'])
  assert.equal(completeInList(ticked, gym.id, now, at(0, 18)), ticked)
})

test('a snoozed alert ends when its task is ticked, skipped or moved', () => {
  const gym = task('Gym', at(0, 9), daily), call = task('Call', at(0, 10))
  const before: Plan = { ...emptyPlan, tasks: [gym, call], snoozes: { [gym.id]: at(0, 13), [call.id]: at(0, 13) } }
  const after = (tasks: Task[]) => Object.keys(settle(before, { ...before, tasks }, now).snoozes!)
  assert.deepEqual(after(skipDay(before.tasks, gym.id, at(0, 9), now)), [call.id])
  assert.deepEqual(after(completeInList(before.tasks, call.id, now)), [gym.id])
  assert.deepEqual(after(before.tasks.map((item) => item === call ? { ...call, workAt: at(1, 9) } : item)), [gym.id])
  // Another day, or another change, is no reason to stop it.
  assert.deepEqual(after(skipDay(before.tasks, gym.id, at(3, 9), now)), [gym.id, call.id])
  assert.equal(dropSnoozes(before, { ...before, window: 45 }, now).snoozes, before.snoozes)
})

test('missed work is found, fitted into free time and can be taken back', () => {
  const report = task('Report', at(-1, 9)), form = task('Form', at(-2, 9), { dueAt: at(0, 23) })
  const read = task('Read', at(-3, 7), daily), gym = task('Gym', at(-1, 18), daily)
  const plan: Plan = { ...emptyPlan, tasks: [report, form, read, gym, task('Meeting', at(0, 13), { busy: true }), task('Sleep', at(-1, 22), daily)] }
  const missed = missedWork(plan, now)
  assert.deepEqual(missed.map((item) => [item.task.title, item.at, item.optional]), [['Form', at(-2, 9), false], ['Report', at(-1, 9), false],
    ['Read', at(0, 7), false], ['Gym', at(-1, 18), true]])
  const times = fitMissed(plan, missed, now)
  assert.deepEqual(times, [at(0, 12), at(0, 14), at(0, 15), at(0, 16)])
  const after = placeMissed(plan.tasks, missed.map((item, i) => ({ ...item, to: times[i]! })), newId, now)
  assert.equal(after.find((item) => item.id === read.id)!.workAt, at(-3, 7))
  assert.equal(after.length, plan.tasks.length + 2)
  assert.equal(missedWork({ ...plan, tasks: after }, now).length, 0)
  const back = revertTasks(after, plan.tasks, after)
  assert.deepEqual(back, plan.tasks)
  assert.equal(settle({ ...plan, tasks: after }, { ...plan, tasks: back }, now).trash, undefined)
  // Nothing left today: tomorrow morning.
  assert.deepEqual(fitMissed({ ...emptyPlan, tasks: [report] }, [missed[1]], at(0, 22, 30)), [at(1, 8)])
})

test('revisions count up, keep the look of the topic and ask again', () => {
  const topic = task('Polity: Fundamental Rights', at(0, 19), { area: 'Study', steps: [{ id: newId(), title: 'Articles', done: true }], doneAt: now })
  assert.deepEqual([asksRevision(topic), asksRevision(task('Gym', null)), nextGap(topic)], [true, false, 1])
  const first = revisionTask(topic, newId(), at(1, 19)), second = revisionTask(first, newId(), at(8, 19))
  assert.deepEqual([first.title, first.doneAt, first.steps[0].done, nextGap(first), first.reminders], ['Revision 1 · Polity: Fundamental Rights', null, false, 7, [10, 0]])
  assert.deepEqual([second.title, nextGap(second), asksRevision(second), second.color], ['Revision 2 · Polity: Fundamental Rights', 21, true, first.color])
})

test('quick add reads times without AM or PM, Hinglish times and dates, and leaves other words alone', () => {
  const read = (text: string) => { const { title, workAt, minutes } = parseSmartCapture(text, now); return [title, workAt, minutes] }
  assert.deepEqual(read('Call at 5 tomorrow'), ['Call', at(1, 17), null])
  assert.deepEqual(read('Meeting at 9 tomorrow'), ['Meeting', at(1, 9), null])
  assert.deepEqual(read('Study from 10 to 12 tomorrow'), ['Study', at(1, 10), 120])
  assert.deepEqual(read('Study 10 to 12 tomorrow'), ['Study', at(1, 10), 120])
  assert.deepEqual(read('Class 6 to 7:30 kal'), ['Class', at(1, 18), 90])
  assert.deepEqual(read('Gym kal subah 6 baje'), ['Gym', at(1, 6), null])
  assert.deepEqual(read('Padhai aaj raat 9 baje'), ['Padhai', at(0, 21), null])
  assert.deepEqual(read('Buy sun cream'), ['Buy sun cream', null, null])
  assert.deepEqual(read('Sun salutation 7am tomorrow'), ['Sun salutation', at(1, 7), null])
  assert.deepEqual(read('Lunch sun 1pm'), ['Lunch', at(4, 13), null])
  assert.deepEqual(read('Test 24/01 10am'), ['Test', new Date(2027, 0, 24, 10).getTime(), null])
  assert.deepEqual(read('Support 24/7 plan'), ['Support 24/7 plan', null, null])
  assert.deepEqual(read('Chapter 5 to 7'), ['Chapter 5 to 7', null, null])
  assert.deepEqual(read('Read pages 10 to 12 tomorrow'), ['Read pages 10 to 12', at(1, 9), null])
  assert.deepEqual(read('Look at 5 houses'), ['Look at 5 houses', null, null])
  assert.deepEqual(read('Do 5-10 pushups'), ['Do 5-10 pushups', null, null])
})
