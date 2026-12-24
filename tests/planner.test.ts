import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyPlan, finishSession, parseCapture, readLocalDateTime, recommendations, remainingSeconds, type Task } from '../src/domain/planner.ts'

const now = new Date(2026,11,18,10,0).getTime()
const task: Task = { id:'task', title:'CSAT practice', area:'Study', minutes:25,
  priority:0, workAt:null, dueAt:null, doneAt:null, focusedSeconds:0, steps:[] }

test('recommends a fitting task and respects busy blocks', () => {
  const plan = { ...emptyPlan, tasks:[task] }
  assert.equal(recommendations(plan, now).ranked[0]?.id, task.id)
  assert.equal(recommendations({ ...plan, blocks:[{ id:'call', title:'Call', start:now+10*60_000, end:now+30*60_000 }] }, now).ranked.length, 0)
})

test('parses the CSAT example preview and rejects invalid dates', () => {
  const parsed = parseCapture('Complete 30-minute CSAT practice session tomorrow at 10:00 PM, with a 10-minute prior reminder', now)
  assert.deepEqual(parsed, { workAt:new Date(2026,11,19,22,0).getTime(), minutes:30, reminder:10 })
  assert.equal(readLocalDateTime('2026-02-30 22:00'), null)
})

test('focus expiry clamps to zero and completing twice does not double elapsed time', () => {
  const session = { taskId:task.id, plannedSeconds:60, startedAt:now, deadline:now+60_000, pausedSeconds:60 }
  assert.equal(remainingSeconds(session, now+75_000), 0)
  const finished = finishSession({ ...emptyPlan, tasks:[task], session }, now+75_000, true)
  assert.equal(finished.tasks[0].focusedSeconds, 60)
  assert.equal(finished.tasks[0].doneAt, now+75_000)
  assert.equal(finishSession(finished, now+85_000, true), finished)
})

test('repeating tasks roll to the next occurrence instead of closing', async () => {
  const { completeTask, nextOccurrence } = await import('../src/domain/planner.ts')
  const { readValue } = await import('../src/domain/sync.ts')
  const wed = new Date(2026, 11, 16, 22, 0).getTime() // Wednesday 10 PM
  assert.equal(nextOccurrence({ every:'day' }, wed, wed), new Date(2026, 11, 17, 22, 0).getTime())
  assert.equal(nextOccurrence({ every:'week', days:[1,5] }, wed, wed), new Date(2026, 11, 18, 22, 0).getTime())
  const id = '00000000-0000-4000-8000-000000000001'
  const task = { id, title:'Gym', area:'Personal' as const, minutes:45, priority:1, workAt:wed, dueAt:wed + 3_600_000,
    remindBefore:null, doneAt:null, focusedSeconds:600, repeat:{ every:'week' as const, days:[5,1] },
    steps:[{ id:'00000000-0000-4000-8000-000000000002', title:'Warm up', done:true }] }
  const next = completeTask(task, wed + 60_000)
  assert.equal(next.doneAt, null)
  assert.equal(next.workAt, new Date(2026, 11, 18, 22, 0).getTime())
  assert.equal(next.dueAt, next.workAt! + 3_600_000)
  assert.equal(next.focusedSeconds, 0)
  assert.equal(next.steps[0].done, false)
  assert.equal(completeTask({ ...task, repeat:undefined }, wed).doneAt, wed)
  // Sync keeps the new fields, normalises day order and drops empty descriptions.
  assert.deepEqual(readValue('task', id, { ...task, description:'  ' })?.hasOwnProperty('description'), false)
  assert.deepEqual((readValue('task', id, task) as typeof task).repeat, { every:'week', days:[1,5] })
  assert.equal(readValue('task', id, { ...task, workAt:null, dueAt:null }), undefined)
  assert.equal(readValue('task', id, { ...task, repeat:{ every:'week', days:[] } }), undefined)
})

test('projects later occurrences of repeating tasks', async () => {
  const { repeatsBetween, addDays, dayStart } = await import('../src/domain/planner.ts')
  const monday = new Date(2026, 11, 14, 7, 0).getTime()
  const base = { id: 'r', title: 'Run', area: 'Personal', minutes: 30, priority: 1, workAt: monday, dueAt: null, doneAt: null,
    remindBefore: null, focusedSeconds: 0, steps: [] } as Task
  const week = repeatsBetween({ ...base, repeat: { every: 'week', days: [1, 3, 5] } }, dayStart(monday), addDays(dayStart(monday), 7))
  assert.deepEqual(week.map((at) => new Date(at).getDay()), [3, 5])
  assert.ok(week.every((at) => new Date(at).getHours() === 7))
  assert.equal(repeatsBetween({ ...base, repeat: { every: 'day' } }, addDays(dayStart(monday), 2), addDays(dayStart(monday), 3)).length, 1)
  assert.equal(repeatsBetween(base, 0, addDays(monday, 30)).length, 0)
})

test('splits the day into now, next, missed and anytime', async () => {
  const { timeline } = await import('../src/domain/planner.ts')
  const at = (h: number, m = 0) => new Date(2026, 11, 19, h, m).getTime()
  const task = (id: string, workAt: number | null, minutes = 30) => ({ id, title: id, area: 'Work', minutes, priority: 1, workAt,
    dueAt: null, doneAt: null, remindBefore: null, focusedSeconds: 0, steps: [] }) as Task
  const plan = { ...emptyPlan, tasks: [task('missed', at(9)), task('now', at(14), 60), task('next', at(16)), task('later', at(18)), task('any', null)] }
  const view = timeline(plan, at(14, 20))
  assert.equal(view.current?.id, 'now')
  assert.deepEqual(view.upcoming.map((t) => t.id), ['next', 'later'])
  assert.deepEqual(view.missed.map((t) => t.id), ['missed'])
  assert.deepEqual(view.anytime.map((t) => t.id), ['any'])
  const free = timeline(plan, at(15, 30))
  assert.equal(free.current, null)
  assert.equal(free.upcoming[0]?.id, 'next')
  // A running focus session is the current task even outside its slot.
  const focus = timeline({ ...plan, session: { taskId: 'later', plannedSeconds: 1800, startedAt: at(15, 30), deadline: at(16), pausedSeconds: 1800 } }, at(15, 30))
  assert.equal(focus.current?.id, 'later')
  assert.deepEqual(focus.upcoming.map((t) => t.id), ['next'])
})

test('busy tasks hold their time like blocks and are never suggested as work', async () => {
  const { blockToTask, busyTimes, timeline } = await import('../src/domain/planner.ts')
  const social: Task = { ...task, id:'social', title:'Socialize', minutes:180, workAt:now+10*60_000, busy:true }
  const plan = { ...emptyPlan, tasks:[task, social] }
  assert.equal(recommendations(plan, now).ranked.length, 0)
  assert.equal(recommendations(plan, now+30*60_000).activeBlock?.id, 'social')
  assert.equal(timeline(plan, now+30*60_000).block?.title, 'Socialize')
  assert.deepEqual(timeline(plan, now).upcoming, [])
  assert.deepEqual(busyTimes(plan).map((b) => [b.start, b.end]), [[now+10*60_000, now+190*60_000]])
  const converted = blockToTask({ id:'call', title:'Call', start:now, end:now+4*3_600_000 })
  assert.equal(converted.busy, true); assert.equal(converted.minutes, 240); assert.equal(converted.workAt, now)
})

test('the busy flag survives sync validation and must be a boolean', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const id = '49ca8975-d09c-43ed-bc4c-830c65eb37ba'
  const value = { ...task, id, workAt:now, busy:true }
  assert.deepEqual(readValue('task', id, value), value)
  const { busy: _busy, ...plain } = value
  assert.deepEqual(readValue('task', id, { ...value, busy:false }), plain)
  assert.equal(readValue('task', id, { ...value, busy:'yes' }), undefined)
})

test('a ticked repeating task stays done on its day and the next one is still open', async () => {
  const { completeInList } = await import('../src/domain/planner.ts')
  const { readValue } = await import('../src/domain/sync.ts')
  const at = (day: number, h: number) => new Date(2026, 11, day, h, 0).getTime()
  const id = '00000000-0000-4000-8000-000000000001'
  const daily: Task = { ...task, id, workAt: at(21, 9), reminders: [10], repeat: { every: 'day' },
    steps: [{ id: '00000000-0000-4000-8000-000000000002', title: 'Mock', done: true }] }
  const [next, finished] = completeInList([daily], id, at(21, 17))
  assert.equal(next.id, id)
  assert.equal(next.workAt, at(22, 9))
  assert.equal(next.doneAt, null)
  assert.equal(finished.workAt, at(21, 9))
  assert.equal(finished.doneAt, at(21, 17))
  assert.equal(finished.repeat, undefined)
  assert.equal(finished.steps[0].done, true)
  assert.deepEqual(readValue('task', finished.id, finished), finished) // the server accepts it as it is
  // The same occurrence never leaves two copies.
  assert.equal(completeInList([daily, finished], id, at(21, 18)).length, 2)
  // Ticking yesterday's leaves today's in place.
  assert.equal(completeInList([{ ...daily, workAt: at(20, 9) }], id, at(21, 17))[0].workAt, at(21, 9))
  // A year of daily ticks gives a different id each day.
  let list = [daily]
  for (let i = 0; i < 365; i++) list = completeInList(list, id, list.find((item) => item.id === id)!.workAt!)
  assert.equal(new Set(list.map((item) => item.id)).size, 366)
})

test('missed days of a repeating task are found, and only those', async () => {
  const { completeInList, missedRepeats } = await import('../src/domain/planner.ts')
  const at = (day: number, h = 9) => new Date(2026, 11, day, h, 0).getTime()
  const daily: Task = { ...task, id: '00000000-0000-4000-8000-000000000001', workAt: at(17), repeat: { every: 'day' } }
  const days = (tasks: Task[], now: number) => missedRepeats(tasks, at(10, 0), at(28, 0), now).map((item) => new Date(item.at).getDate())
  // Nothing before it started, nothing today, and the open one itself is still open rather than missed.
  assert.deepEqual(days([daily], at(21, 17)), [18, 19, 20])
  // Ticking the old one late keeps the days in between as missed.
  const late = completeInList([daily], daily.id, at(21, 17))
  assert.deepEqual(days(late, at(21, 18)), [18, 19, 20])
  // Ticked every day: nothing missed.
  let list = [daily]
  for (let d = 17; d <= 21; d++) list = completeInList(list, daily.id, at(d, 10))
  assert.deepEqual(days(list, at(22, 1)), [])
  // Only its own weekdays count, and busy time is never missed.
  assert.deepEqual(days([{ ...daily, workAt: at(14), repeat: { every: 'week', days: [1, 3, 5] } }], at(21, 17)), [16, 18])
  assert.deepEqual(days([{ ...daily, busy: true }], at(21, 17)), [])
})

test('days of a repeating task can be ticked late and in any order', async () => {
  const { completeInList, missedRepeats, repeatsBetween } = await import('../src/domain/planner.ts')
  const at = (day: number, h = 9) => new Date(2026, 11, day, h, 0).getTime()
  const id = '00000000-0000-4000-8000-000000000001'
  const daily: Task = { ...task, id, workAt: at(18), repeat: { every: 'day' } }
  const open = (tasks: Task[]) => tasks.find((item) => item.id === id)!.workAt
  const done = (tasks: Task[]) => tasks.filter((item) => item.doneAt).map((item) => new Date(item.workAt!).getDate()).sort()
  // Today first, while the 18th is still open: the 18th stays, today is no longer offered.
  let list = completeInList([daily], id, at(21, 10), at(21))
  assert.equal(open(list), at(18))
  assert.deepEqual(repeatsBetween(list[0], at(21, 0), at(23, 0), list), [at(22)])
  // A second tap changes nothing.
  assert.equal(completeInList(list, id, at(21, 11), at(21)), list)
  // A missed day in between, then the open one: the next open day skips today, which is done.
  list = completeInList(list, id, at(21, 12), at(19))
  assert.deepEqual(missedRepeats(list, at(18, 0), at(23, 0), at(21, 12)).map((item) => item.at), [at(20)])
  list = completeInList(list, id, at(21, 13), at(18))
  assert.equal(open(list), at(22))
  assert.deepEqual(done(list), [18, 19, 21])
  // A repeated tap on the 18th must not finish the 22nd.
  assert.equal(completeInList(list, id, at(21, 13), at(18)), list)
})

test('sleep ticks itself when it ends, every night', async () => {
  const { isSleep, tickSleep } = await import('../src/domain/planner.ts')
  const at = (day: number, h: number) => new Date(2026, 11, day, h, 0).getTime()
  const id = '00000000-0000-4000-8000-000000000001'
  const sleep: Task = { ...task, id, title: 'Sleep', workAt: at(18, 23), minutes: 420 }
  const plan = { ...emptyPlan, tasks: [sleep, { ...task, workAt: at(18, 9) }] }
  assert.equal(tickSleep(plan, at(19, 5)), plan) // still asleep
  const woke = tickSleep(plan, at(19, 9))
  assert.equal(woke.tasks[0].doneAt, at(19, 6))
  assert.equal(woke.tasks[1].doneAt, null) // other tasks are never ticked for you
  assert.equal(tickSleep(woke, at(19, 10)), woke)
  // Daily: three nights done, tonight's still open.
  const nights = tickSleep({ ...emptyPlan, tasks: [{ ...sleep, repeat: { every: 'day' } }] }, at(21, 17)).tasks
  assert.equal(nights.find((item) => item.id === id)!.workAt, at(21, 23))
  assert.deepEqual(nights.filter((item) => item.doneAt).map((item) => item.doneAt), [at(19, 6), at(20, 6), at(21, 6)])
  assert.deepEqual(['Sleep', 'sleep early', 'Sleep 😴', 'Sleep study notes', 'Buy sleeping bag'].map((title) => isSleep({ title })), [true, true, true, false, false])
})

test('undo takes back a tick, including on a repeating task', async () => {
  const { completeInList, undoTick } = await import('../src/domain/planner.ts')
  const at = (day: number) => new Date(2026, 11, day, 9, 0).getTime()
  const id = '00000000-0000-4000-8000-000000000001'
  const once: Task = { ...task, id, workAt: at(21) }
  assert.deepEqual(undoTick(completeInList([once], id, at(21)), once, at(21)), [once])
  const daily: Task = { ...once, repeat: { every: 'day' }, focusedSeconds: 60, steps: [{ id: 's', title: 'Mock', done: true }] }
  assert.deepEqual(undoTick(completeInList([daily], id, at(21)), daily, at(21)), [daily])
  // A missed day ticked late: only that day opens again.
  assert.deepEqual(undoTick(completeInList([daily], id, at(21), at(20)), daily, at(20)), [daily])
})

test('do today finds the next free time before sleep', async () => {
  const { freeToday } = await import('../src/domain/planner.ts')
  const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m).getTime()
  const make = (id: string, workAt: number, minutes: number, extra = {}): Task => ({ ...task, id, title: id, workAt, minutes, ...extra })
  const old = make('old', at(-6), 45)
  const free = (tasks: Task[], now: number) => freeToday({ ...emptyPlan, tasks: [old, ...tasks] }, old, now)
  assert.equal(free([], at(17, 7)), at(17, 10))
  // Too short a gap before the gym, so it goes after it; done tasks don't take up time.
  assert.equal(free([make('gym', at(17, 30), 60), make('done', at(18, 30), 60, { doneAt: 1 })], at(17, 7)), at(18, 30))
  // A daily task started on an earlier day still holds its slot today.
  assert.equal(free([make('csat', at(-7), 120, { repeat: { every: 'day' } })], at(16, 50)), at(19))
  assert.equal(free([make('Sleep', at(18), 420)], at(17, 30)), null)
  assert.equal(free([], at(22, 30)), null)
})

test('weekly progress counts done, missed and coming days', async () => {
  const { completeInList, weekProgress } = await import('../src/domain/planner.ts')
  const at = (day: number, h = 9) => new Date(2026, 11, day, h, 0).getTime()
  const id = '00000000-0000-4000-8000-000000000001'
  let list: Task[] = [{ ...task, id, workAt: at(15), repeat: { every: 'day' } }, { ...task, id: 'z', title: 'Sleep', workAt: at(15), repeat: { every: 'day' } }]
  for (const day of [15, 16, 18]) list = completeInList(list, id, at(day, 10), at(day))
  const [week, ...rest] = weekProgress(list, at(18), at(18, 12))
  assert.equal(rest.length, 0) // sleep is not something to track
  assert.deepEqual(week.days.map((day) => day.state), ['off', 'done', 'done', 'missed', 'done', 'open', 'open'])
  assert.deepEqual([week.done, week.due], [3, 6])
  assert.equal(weekProgress(list, at(8), at(18, 12)).length, 0) // before it started
  const gym = weekProgress([{ ...list[0], workAt: at(14), repeat: { every: 'week', days: [1, 3, 5] } }], at(14), at(14))[0]
  assert.deepEqual([gym.done, gym.due], [0, 3])
})

test('the now line belongs to the task going on', async () => {
  const { runningAt } = await import('../src/domain/planner.ts')
  const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m).getTime()
  const day = [{ from: at(18, 15), to: at(18, 30) }, { from: at(18, 30), to: at(18, 45) }, { from: at(19, 5), to: at(20, 35) }, { from: at(20, 30), to: at(21, 15) }]
  assert.deepEqual(runningAt(day, at(18, 39)), { index: 1, share: 0.6 })
  assert.deepEqual(runningAt(day, at(18, 30)), { index: 1, share: 0 }) // back to back: the new one
  assert.equal(runningAt(day, at(18, 50)), null) // between tasks
  assert.equal(runningAt(day, at(20, 32))!.index, 3) // overlapping: the later one
})

test('up next follows the schedule: soonest start first, repeating days included, the current task left out', async () => {
  const { comingUp, emptyPlan } = await import('../src/domain/planner.ts')
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
  const make = (id: string, workAt: number | null, extra = {}) => ({ id, title: id, area: 'Personal' as const, minutes: 30, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })
  const plan = { ...emptyPlan, tasks: [make('urgent anytime', null, { priority: 3, dueAt: at(22, 13) }), make('tomorrow', at(23, 9)), make('focus', at(22, 12)), make('class', at(22, 19), { busy: true }),
    make('gym', at(21, 18), { repeat: { every: 'day' } }), make('done', at(22, 14), { doneAt: at(22, 11) }), make('earlier', at(22, 8))] }
  assert.deepEqual(comingUp(plan, at(22, 12), 2, 'focus').map((task) => [task.id, task.workAt]), [['gym', at(22, 18)], ['class', at(22, 19)]])
  assert.deepEqual(comingUp(plan, at(22, 12), 9, 'focus').map((task) => task.id), ['gym', 'class', 'tomorrow'])
})

test('a daily task missed yesterday still shows today on Now, and finishing it counts for today', async () => {
  const { completeInList, finishSession, occurrenceId, timeline } = await import('../src/domain/planner.ts')
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
  const make = (id: string, workAt: number, extra = {}): Task => ({ id, title: id, area: 'Personal', minutes: 45, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })
  const steps = [{ id: 's', title: 'Warm up', done: true }]
  const gym = make('gym', at(21, 18), { repeat: { every: 'day' }, steps })
  const plan = { ...emptyPlan, tasks: [gym, make('class', at(22, 19)), make('office', at(20, 10), { repeat: { every: 'day' }, busy: true })] }
  const noon = timeline(plan, at(22, 12))
  assert.deepEqual(noon.upcoming.map((task) => [task.id, task.workAt]), [['gym', at(22, 18)], ['class', at(22, 19)]])
  assert.deepEqual(noon.missed.map((task) => [task.id, task.workAt]), [['gym', at(21, 18)]])
  assert.equal(timeline(plan, at(22, 10, 5)).block?.start, at(22, 10))
  const during = timeline(plan, at(22, 18, 10))
  assert.equal(during.current?.workAt, at(22, 18))
  assert.equal(during.missed.length, 1)
  // Already ticked today: nothing more until tomorrow.
  assert.deepEqual(timeline({ ...plan, tasks: completeInList(plan.tasks, 'gym', at(22, 13), at(22, 18)) }, at(22, 14)).upcoming.map((task) => [task.id, task.workAt]), [['class', at(22, 19)], ['gym', at(23, 18)]])
  // A focus session on today's turn.
  const session = { taskId: 'gym', plannedSeconds: 2700, startedAt: at(22, 18), deadline: at(22, 18, 45), pausedSeconds: 2700, at: at(22, 18) }
  assert.equal(timeline({ ...plan, session }, at(22, 18, 30)).current?.workAt, at(22, 18))
  const done = finishSession({ ...plan, session }, at(22, 18, 30), true).tasks
  const copy = done.find((task) => task.id === occurrenceId('gym', at(22, 18)))!
  assert.deepEqual([copy.workAt, copy.focusedSeconds, copy.steps], [at(22, 18), 1800, steps])
  const series = done.find((task) => task.id === 'gym')!
  assert.deepEqual([series.workAt, series.focusedSeconds, series.steps[0].done], [at(21, 18), 0, false])
})

test('the next task after finishing one follows the schedule, not the priority', async () => {
  const { nextTask } = await import('../src/domain/planner.ts')
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
  const make = (id: string, workAt: number | null, extra = {}): Task => ({ id, title: id, area: 'Personal', minutes: 45, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })
  const cv = make('cv', null, { priority: 3, dueAt: at(22, 23) }), gym = make('gym', at(21, 18), { repeat: { every: 'day' } })
  const tasks = [cv, make('tomorrow', at(23, 9)), make('Sleep', at(22, 23)), make('office', at(22, 14), { busy: true }), make('class', at(22, 19)), gym]
  const plan = { ...emptyPlan, tasks }
  assert.deepEqual([nextTask(plan, at(22, 13))?.id, nextTask(plan, at(22, 13))?.workAt], ['gym', at(22, 18)])
  assert.equal(nextTask(plan, at(22, 20))?.id, 'cv')
  assert.equal(nextTask({ ...plan, tasks: tasks.filter((task) => task !== cv) }, at(22, 20)), null)
})

test('notes stay with their task: shared by every day of a repeating one, kept when the task is deleted', async () => {
  const { completeInList, deleteInList, notesOf, restoreDeleted, withTrash } = await import('../src/domain/planner.ts')
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime()
  const lecture: Task = { id: 'class', title: 'Polity', area: 'Personal', minutes: 90, priority: 1, workAt: at(21, 19), dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], repeat: { every: 'day' } }
  const notes = [{ id: 'a', title: 'Preamble', body: '', updatedAt: 1, taskId: 'class' }, { id: 'b', title: 'Rights', body: '', updatedAt: 2, taskId: 'class' }, { id: 'c', title: 'Books', body: '', updatedAt: 3 }]
  const plan = { ...emptyPlan, notes, tasks: completeInList([lecture], 'class', at(21, 21)) }
  assert.deepEqual(notesOf(plan, plan.tasks.find((task) => task.repeat)!).map((note) => note.id), ['b', 'a'])
  assert.deepEqual(notesOf(plan, plan.tasks.find((task) => task.doneAt)!).map((note) => note.id), ['b', 'a'])
  const deleted = withTrash(plan, { ...plan, tasks: deleteInList(plan.tasks, 'class', at(22, 9)) }, at(22, 9))
  assert.equal(deleted.notes.length, 3)
  const back = restoreDeleted(deleted, 'class')
  assert.equal(notesOf(back, back.tasks.find((task) => task.id === 'class')!).length, 2)
})

test('a late focus timer can count from the planned start or from now', async () => {
  const { finishSession, focusFromNow, focusFromStart, remainingSeconds } = await import('../src/domain/planner.ts')
  const at = (hour: number, minute: number) => new Date(2026, 11, 22, hour, minute).getTime()
  const task: Task = { id: 'a', title: 'CSAT', area: 'Personal', minutes: 30, priority: 1, workAt: at(19, 0), dueAt: null, doneAt: null, focusedSeconds: 0, steps: [] }
  const begin = { taskId: 'a', ...focusFromStart(task, at(19, 15))! }, fresh = { taskId: 'a', ...focusFromNow(task, at(19, 15)) }
  assert.deepEqual([begin.deadline, remainingSeconds(begin, at(19, 15))], [at(19, 30), 15 * 60])
  assert.deepEqual([fresh.deadline, remainingSeconds(fresh, at(19, 15))], [at(19, 45), 30 * 60])
  const done = (session: typeof begin, now: number) => finishSession({ ...emptyPlan, tasks: [task], session }, now, true).tasks[0].focusedSeconds
  assert.deepEqual([done(begin, at(19, 30)), done(fresh, at(19, 45))], [1800, 1800])
  // Nothing to choose on time, before the task, after it, or without a time.
  for (const now of [at(18, 50), at(19, 0), at(19, 30), at(20, 0)]) assert.equal(focusFromStart(task, now), null)
  assert.equal(focusFromStart({ ...task, workAt: null }, at(19, 15)), null)
  // Focused 7:00 to 7:05, stopped, started again at 7:15: those five minutes are not counted twice.
  const again = { taskId: 'a', ...focusFromStart({ ...task, focusedSeconds: 300 }, at(19, 15))! }
  assert.equal(300 + again.plannedSeconds - remainingSeconds(again, at(19, 15)), 900)
  // More was focused than the slot has run: the timer still counts down right away.
  const ahead = { taskId: 'a', ...focusFromStart({ ...task, focusedSeconds: 1500 }, at(19, 15))! }
  assert.equal(ahead.deadline, at(19, 20))
})

test('the last checklist step finishes a task, but never during its focus session', async () => {
  const { lastStep, completeInList, undoTick, addDays } = await import('../src/domain/planner.ts')
  const steps = (...done: boolean[]) => done.map((on, i) => ({ id: 's' + i, title: 'Step ' + i, done: on }))
  const open = { ...task, steps: steps(true, false) }
  const session = { taskId: task.id, plannedSeconds: 60, startedAt: now, deadline: now + 60_000, pausedSeconds: 60 }
  assert.equal(lastStep(open, 's1', null), true)
  assert.equal(lastStep(open, 's1', session), false)
  assert.equal(lastStep(open, 's1', { ...session, taskId: 'other' }), true)
  assert.equal(lastStep(open, 's0', null), false, 'unticking')
  assert.equal(lastStep({ ...open, steps: steps(false, false) }, 's1', null), false, 'one is left')
  assert.equal(lastStep({ ...open, doneAt: now }, 's1', null), false, 'already done')
  // Today ticked to the end while yesterday is still open: the ticks go with today, and come back with an undo.
  const today = addDays(now, 1), daily: Task = { ...task, workAt: now, repeat: { every: 'day' }, steps: steps(true, true) }
  const done = completeInList([daily], task.id, today, today)
  assert.deepEqual(done.find((item) => item.doneAt)!.steps.map((step) => step.done), [true, true])
  assert.deepEqual(done.find((item) => item.repeat)!.steps.map((step) => step.done), [false, false])
  assert.equal(done.find((item) => item.repeat)!.workAt, now)
  assert.deepEqual(undoTick(done, daily, today), [daily])
})
