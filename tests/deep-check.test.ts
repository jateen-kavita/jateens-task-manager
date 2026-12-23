import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseSmartCapture } from '../src/features/capture.ts'
import { wantedAlerts as alerts } from '../src/domain/alerts.ts'
import { alignRepeat, dayStart, deleteInList, moveDay, occurrenceId, rebase, remainingMinutes, focusFromNow, restoreDeleted, withTrash, addDays, type Plan, type Task } from '../src/domain/planner.ts'
import { widgetEntries } from '../src/domain/widget.ts'
import { withRounds } from '../src/domain/rounds.ts'
import { timeOn } from '../server/tasks.ts'

// Wednesday 23 December 2026, 19:10.
const now = new Date(2026, 11, 23, 19, 10).getTime()
const on = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const task = (id: string, change: Partial<Task> = {}): Task => ({ id, title: id, minutes: 30, focusedSeconds: 0, dueAt: null, workAt: null, doneAt: null, steps: [], ...change } as Task)
const plan = (change: Partial<Plan> = {}): Plan => ({ tasks: [], notes: [], blocks: [], session: null, hideTitles: false, ...change } as Plan)
const read = (text: string) => { const { title, workAt, minutes, repeat } = parseSmartCapture(text, now); return { title, workAt, minutes, ...(repeat ? { repeat } : {}) } }

test('quick add reads days, parts of the day and moments from now', () => {
  assert.deepEqual(read('Submit form day after tomorrow'), { title: 'Submit form', workAt: on(25, 9), minutes: null })
  assert.deepEqual(read('Tonight 10:30 study'), { title: 'Study', workAt: on(23, 22, 30), minutes: null })
  assert.deepEqual(read('Buy milk today'), { title: 'Buy milk', workAt: on(23, 19, 30), minutes: null })
  assert.equal(parseSmartCapture('Buy milk today', on(23, 23)).workAt, null)
  assert.equal(parseSmartCapture('Buy milk today', on(23, 7)).workAt, on(23, 9))
  assert.deepEqual(read('Walk tomorrow morning 9'), { title: 'Walk', workAt: on(24, 9), minutes: null })
  assert.deepEqual(read('Meet next monday'), { title: 'Meet', workAt: on(28, 9), minutes: null })
  assert.deepEqual(read('Call in 2 hours'), { title: 'Call', workAt: on(23, 21, 10), minutes: null })
  assert.deepEqual(read('Study in 2 hours today'), { title: 'Study', workAt: on(23, 21, 10), minutes: null })
  assert.deepEqual(read('Study 2 hours'), { title: 'Study', workAt: null, minutes: 120 })
  assert.deepEqual(read('Meeting at 5.30'), { title: 'Meeting', workAt: on(24, 17, 30), minutes: null })
  assert.deepEqual(read('Wake up 5:30'), { title: 'Wake up', workAt: on(24, 5, 30), minutes: null })
  assert.deepEqual(read('Evening walk 6:30'), { title: 'Evening walk', workAt: on(24, 18, 30), minutes: null })
})
test('quick add reads ranges across noon and in Hinglish, and leaves scores alone', () => {
  assert.deepEqual(read('Meeting tomorrow 11-1'), { title: 'Meeting', workAt: on(24, 11), minutes: 120 })
  assert.deepEqual(read('tomorrow 11-1 study'), { title: 'Study', workAt: on(24, 11), minutes: 120 })
  assert.deepEqual(read('Study 7 baje se 8 baje tak'), { title: 'Study', workAt: on(24, 7), minutes: 60 })
  for (const title of ['Match review 2-1', 'MPSC form 12-1', 'Study chapter 7 se 8']) assert.deepEqual(read(title), { title, workAt: null, minutes: null })
  assert.equal(read('Read tomorrow 5-10 pages').minutes, null)
})
test('quick add repeats on every named weekday and says what it cannot repeat', () => {
  assert.deepEqual(read('Gym mon wed fri'), { title: 'Gym', workAt: on(25, 9), minutes: null, repeat: { every: 'week', days: [1, 3, 5] } })
  assert.deepEqual(read('Review every week').repeat, { every: 'week', days: [3] })
  for (const text of ['Rent every month', 'Water plants every alternate day']) assert.match(parseSmartCapture(text, now).note ?? '', /added once/)
  assert.equal(parseSmartCapture('Gym every day', now).note, undefined)
})
test('a repeating task does not exist before its first day, for assistants too', () => {
  const later = task('a', { repeat: { every: 'day' }, workAt: Date.parse('2026-12-28T04:00:00Z') })
  const at = (date: string) => timeOn(later, date, 'Asia/Kolkata', new Set(), '2026-12-23')
  assert.equal(at('2026-12-23'), null)
  assert.equal(at('2026-12-25'), null)
  assert.equal(at('2026-12-20'), null)
  assert.notEqual(at('2026-12-28'), null)
  assert.notEqual(at('2026-12-29'), null)
})
test('the widget stops saying "focusing" when the session runs out', () => {
  const work = task('Polity', { minutes: 60 })
  const session = { taskId: work.id, ...withRounds(focusFromNow(work, now), { focus: 25, rest: 5 }, now) }
  const heading = (minutes: number) => widgetEntries(plan({ tasks: [work], session }), now).filter((entry) => entry.at <= now + minutes * 60_000).at(-1)!.props.heading
  assert.equal(heading(1), 'FOCUSING')
  assert.equal(heading(26), 'ON A BREAK')
  assert.equal(heading(31), 'FOCUSING')
  assert.notEqual(heading(61), 'FOCUSING')
  assert.equal(widgetEntries(plan({ tasks: [work], session: { ...session, deadline: null } }), now).at(-1)!.props.heading, 'PAUSED')
})
test('deleting every day takes moved days along, and undo brings them back', () => {
  const series = task('a', { repeat: { every: 'day' }, workAt: on(23, 20) })
  const moved = moveDay([series], 'a', on(24, 20), { ...series, id: 'b', workAt: on(26, 9) }, now)
  assert.equal(moved.length, 2)
  const done = task(occurrenceId('a', on(22, 20)), { workAt: on(22, 20), doneAt: on(22, 21) })
  const before = plan({ tasks: [...moved, done] })
  const after = withTrash(before, { ...before, tasks: deleteInList(before.tasks, 'a', now) }, now)
  assert.deepEqual(after.tasks, [done])
  const back = restoreDeleted(after, 'a')
  assert.deepEqual(back.tasks.map((item) => item.id).sort(), before.tasks.map((item) => item.id).sort())
  assert.equal(back.trash!.length, 0)
})
test('edits here and elsewhere are joined field by field', () => {
  const base = task('a', { workAt: on(24, 9) })
  assert.deepEqual(rebase(base, { ...base, title: 'Mine' }, { ...base, title: 'Theirs', minutes: 45 }), { ...base, title: 'Mine', minutes: 45 })
  const noted = { ...base, description: 'x' }
  assert.equal('description' in rebase(noted, base, { ...noted, minutes: 5 }), false)
})
test('a fully focused task that is still open starts over', () => {
  assert.equal(remainingMinutes(task('a', { minutes: 50, focusedSeconds: 3000 })), 50)
  assert.equal(remainingMinutes(task('a', { minutes: 50, focusedSeconds: 1200 })), 30)
})
test('no "starting now" for the task being focused on, and focus alerts open the focus screen', () => {
  const work = task('a', { workAt: on(23, 19, 30), minutes: 60, reminders: [0] })
  const other = task('b', { workAt: on(23, 19, 40), reminders: [0] })
  const session = { taskId: 'a', ...withRounds(focusFromNow(work, now), null, now) }
  const list = alerts(plan({ tasks: [work, other], session }), now)
  assert.equal(list.some((item) => item.taskId === 'a'), false)
  assert.equal(list.some((item) => item.taskId === 'b'), true)
  assert.equal(list.some((item) => item.focus && !item.taskId), true)
  assert.equal(alerts(plan({ tasks: [work, other] }), now).some((item) => item.taskId === 'a'), true)
})
test('a weekly task starts on one of its own weekdays', () => {
  const weekly = task('a', { repeat: { every: 'week', days: [1] }, workAt: on(24, 9), dueAt: on(24, 18) })
  assert.deepEqual([alignRepeat(weekly).workAt, alignRepeat(weekly).dueAt], [on(28, 9), on(28, 18)])
  const right = { ...weekly, workAt: on(28, 9) }
  assert.equal(alignRepeat(right), right)
  assert.equal(dayStart(addDays(now, 5)), on(28, 0))
})
test('quick add: a range in the middle, a time that has passed and weekdays in a name', () => {
  assert.deepEqual(read('Revise friday 2 to 4 polity'), { title: 'Revise polity', workAt: on(25, 14), minutes: 120 })
  for (const text of ['Read tomorrow 5 to 10 pages', 'Buy tomorrow 2-3 apples']) assert.equal(read(text).minutes, null)
  const late = parseSmartCapture('Buy milk today 5pm', now)
  assert.equal(late.workAt, on(23, 19, 30))
  assert.match(late.note!, /already passed/)
  assert.equal(parseSmartCapture('Buy milk today 5pm', on(23, 23)).workAt, null)
  // Still going on, or still to come.
  assert.equal(read('Class today 7 to 9pm').workAt, on(23, 19))
  assert.equal(read('Call today at 8').workAt, on(23, 20))
  const notes = parseSmartCapture('Mon Tue meeting notes', now)
  assert.deepEqual([notes.title, notes.workAt, notes.repeat], ['Mon Tue meeting notes', null, undefined])
  assert.match(notes.note!, /every Mon Tue/)
  assert.deepEqual(read('Gym mon wed').repeat, { every: 'week', days: [1, 3] })
})
