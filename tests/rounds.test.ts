import assert from 'node:assert/strict'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { addDays, completeInList, dayStart, emptyPlan, finishSession, focusFromNow, focusFromStart, missedRepeats, moveDay, notesOf, restoreMissing, skipDay, startTimer, stillRunning, undoTick,
  type Plan, type Session, type Task } from '../src/domain/planner.ts'
import { changeBreaks, focusedIn, focusLeft, longerBreak, onBreak, planRounds, roundEnds, sessionAt, sessionEnds, skipBreak } from '../src/domain/rounds.ts'
import { wantedAlerts } from '../src/domain/alerts.ts'
import { planHtml, tasksCsv } from '../src/domain/export.ts'
import { readValue } from '../src/domain/sync.ts'
import { newWorkspace, nextMutation, queuePlan } from '../src/domain/workspace.ts'
import { looksLikeStudy, parseSmartCapture } from '../src/features/capture.ts'
import { readBackup } from '../server/backup.ts'

const now = new Date(2026, 11, 23, 12).getTime(), MIN = 60_000
const at = (day: number, hour: number, minute = 0) => new Date(addDays(dayStart(now), day)).setHours(hour, minute, 0, 0)
let count = 0
const newId = () => '00000000-0000-4000-a000-' + String(++count).padStart(12, '0')
const task = (title: string, workAt: number | null, extra: Partial<Task> = {}): Task => ({ id: newId(), title, area: 'Personal',
  minutes: 60, priority: 1, workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], ...extra })
const daily = { repeat: { every: 'day' as const } }
const minutes = (total: number, focus: number, rest: number) => planRounds(total * 60, { focus, rest }).map((round) => round.seconds / 60)
const pomodoro = (focus: number, rest: number) => ({ on: true, focus, rest })

test('any focus and break length splits a task, and it never ends with a break', () => {
  assert.deepEqual(minutes(120, 50, 10), [50, 10, 50])
  assert.deepEqual(minutes(90, 25, 5), [25, 5, 25, 5, 25])
  assert.deepEqual(minutes(120, 37, 8), [37, 8, 37, 8, 30])
  assert.deepEqual(minutes(45, 50, 10), [45])
  assert.deepEqual(minutes(55, 50, 10), [55])
  assert.deepEqual(minutes(60, 0, 999), [60])
})

test('rounds follow the clock, also while the app is closed, and breaks are not focus time', () => {
  const work = task('Polity', at(0, 12), { minutes: 120 })
  const plan: Plan = { ...emptyPlan, tasks: [work], pomodoro: pomodoro(50, 10) }
  const session: Session = { taskId: work.id, ...startTimer(plan, focusFromNow(work, now), now) }
  assert.deepEqual([session.plannedSeconds, sessionEnds(session, now)], [3000, now + 110 * MIN])
  const resting = sessionAt(session, now + 55 * MIN)
  assert.deepEqual([onBreak(resting), resting.deadline, focusedIn(session, now + 55 * MIN), focusLeft(session, now + 55 * MIN)], [true, now + 60 * MIN, 3000, 3000])
  assert.equal(sessionAt(resting, now + 56 * MIN), resting)
  assert.equal(focusedIn(session, now + 70 * MIN), 3600)
  assert.equal(finishSession({ ...plan, session }, now + 300 * MIN, false).tasks[0].focusedSeconds, 6000)
  // Skipping a break brings the end forward; a longer one moves it back.
  assert.deepEqual([onBreak(skipBreak(session, now + 52 * MIN)), sessionEnds(skipBreak(session, now + 52 * MIN), now + 52 * MIN)], [false, now + 102 * MIN])
  assert.equal(sessionEnds(longerBreak(session, 5, now + 52 * MIN), now + 52 * MIN), now + 115 * MIN)
  assert.equal(longerBreak(session, 5, now + 10 * MIN), session)
})

test('break lengths can be changed in the middle of a session, and turned off', () => {
  const work = task('Polity', at(0, 12), { minutes: 120 })
  const plain: Session = { taskId: work.id, ...focusFromNow(work, now) }
  const later = now + 30 * MIN
  const split = changeBreaks(plain, { focus: 25, rest: 5 }, later)
  assert.deepEqual(split.rounds!.map((round) => round.seconds / 60), [25, 5, 25, 5, 25])
  assert.equal(focusedIn(split, later), 1800)
  const off = changeBreaks(split, null, now + 60 * MIN)
  assert.deepEqual([off.rounds!.length, off.plannedSeconds / 60, focusedIn(off, now + 60 * MIN) / 60], [1, 60, 55])
  // Changing back and forth never eats into the task's time.
  assert.equal(sessionEnds(changeBreaks(changeBreaks(off, { focus: 50, rest: 10 }, now + 60 * MIN), null, now + 60 * MIN), now + 60 * MIN), now + 120 * MIN)
  const paused = { ...plain, deadline: null, pausedSeconds: 5400 }
  assert.equal(changeBreaks(paused, { focus: 25, rest: 5 }, later).deadline, null)
})

test('starting late from the beginning lands in the right round', () => {
  const work = task('Polity', at(0, 11), { minutes: 120 })
  const session: Session = { taskId: work.id, ...startTimer({ ...emptyPlan, pomodoro: pomodoro(50, 10) }, focusFromStart(work, now)!, now) }
  assert.deepEqual([session.round, session.plannedSeconds, sessionEnds(session, now)], [2, 3000, at(0, 12, 50)])
})

test('every round rings, and so does the end of a plain session', () => {
  const work = task('Polity', at(0, 12), { minutes: 120, workAt: null })
  const plan: Plan = { ...emptyPlan, tasks: [work], hideTitles: false }
  const session: Session = { taskId: work.id, ...startTimer({ ...plan, pomodoro: pomodoro(50, 10) }, focusFromNow(work, now), now) }
  assert.deepEqual(wantedAlerts({ ...plan, session }, now).map((alert) => [alert.title, (alert.at - now) / MIN]), [['Time for a break', 50], ['Break is over', 60], ['Focus time is over', 110]])
  assert.equal(wantedAlerts({ ...plan, session }, now + 51 * MIN)[0].title, 'Break is over')
  assert.deepEqual(wantedAlerts({ ...plan, session: { taskId: work.id, ...focusFromNow(work, now) } }, now).map((alert) => (alert.at - now) / MIN), [120])
  assert.equal(roundEnds({ ...session, deadline: null }, now).length, 0)
})

test('a day ticked on another device during focus never ticks the next day', () => {
  const gym = task('Gym', at(0, 11), daily)
  const session: Session = { taskId: gym.id, ...focusFromNow(gym, now), at: at(0, 11) }
  const remote = completeInList([gym], gym.id, now)
  const after = finishSession({ ...emptyPlan, tasks: remote, session }, now + 20 * MIN, true)
  assert.deepEqual(after.tasks.map((item) => [item.workAt, item.doneAt !== null, item.focusedSeconds]), [[at(1, 11), false, 0], [at(0, 11), true, 1200]])
  // Stopping without a tick: the time stays with the day it was spent on.
  const old = task('Read', at(-1, 11), daily)
  const stopped = finishSession({ ...emptyPlan, tasks: [old], session: { ...session, taskId: old.id } }, now + 20 * MIN, false)
  assert.deepEqual(stopped.tasks.map((item) => [item.workAt, item.doneAt, item.focusedSeconds]), [[at(-1, 11), null, 0], [at(0, 11), null, 1200]])
})

test('undoing a tick keeps an edit made after it', () => {
  const gym = task('Gym', at(0, 9), { ...daily, steps: [{ id: newId(), title: 'Warm up', done: true }] })
  const edited = completeInList([gym], gym.id, now).map((item) => item.repeat ? { ...item, title: 'Gym and run', workAt: at(1, 18) } : item)
  const [back, ...others] = undoTick(edited, gym, gym.workAt)
  assert.equal(others.length, 0)
  assert.deepEqual([back.title, back.workAt, back.steps[0].done], ['Gym and run', at(0, 18), true])
})

test('a moved day keeps its notes and never hides a missed one', () => {
  const gym = task('Gym', at(-3, 9), daily)
  let tasks = moveDay([gym], gym.id, at(-3, 9), { ...gym, id: newId(), workAt: at(-2, 18) }, at(-3, 12))
  const moved = tasks[1]
  assert.equal(moved.id, moveDay([gym], gym.id, at(-3, 9), { ...gym, id: newId() }, now)[1].id)
  assert.equal(notesOf({ ...emptyPlan, tasks, notes: [{ id: newId(), title: 'Leg day', body: '', updatedAt: 1, taskId: gym.id }] }, moved).length, 1)
  tasks = completeInList(completeInList(tasks, moved.id, now), gym.id, now, at(-1, 9)).map((item) => item.repeat ? { ...item, workAt: at(0, 9) } : item)
  assert.deepEqual(missedRepeats(tasks, at(-3, 0), at(0, 0), now).map((item) => item.at), [at(-2, 9)])
})

test('work that runs past midnight is still found after it', () => {
  const night = task('Night shift', at(0, 23), { minutes: 180 }), sleep = task('Sleep', at(-2, 23), { ...daily, minutes: 420 })
  assert.deepEqual(stillRunning([night, sleep], at(1, 0, 30)).map((item) => [item.task.title, item.at]), [['Night shift', at(0, 23)], ['Sleep', at(0, 23)]])
  assert.equal(stillRunning([night], at(1, 3)).length, 0)
})

test('sleep is not counted as a finished task, and exports show skipped and missed days', () => {
  const plan: Plan = { ...emptyPlan, eveningAt: 21 * 60, tasks: [task('Sleep', at(0, 1), { doneAt: at(0, 7) }), task('Call', at(0, 9), { doneAt: at(0, 9) })] }
  assert.match(wantedAlerts(plan, now)[0].body, /^1 task done today/)
  const tasks = skipDay([task('Gym', at(-3, 9), daily)], '00000000-0000-4000-a000-' + String(count).padStart(12, '0'), at(-2, 9), now)
  const csv = tasksCsv(tasks, now), html = planHtml({ tasks, notes: [] }, {}, now)
  assert.deepEqual(['Skipped', 'Missed', 'Open'].map((word) => csv.split(',' + word + ',').length - 1), [1, 1, 1])
  assert.ok(html.includes('>Skipped<') && html.includes('>Missed<'))
})

test('half an emoji never reaches the server, and a refused change lets the others through', () => {
  const cut = task(('x'.repeat(159) + '😀').slice(0, 160), null)
  assert.equal((readValue('task', cut.id, cut) as Task).title, 'x'.repeat(159))
  assert.equal((readValue('task', cut.id, { ...cut, title: 'Party 🎉' }) as Task).title, 'Party 🎉')
  const other = task('Other', null), base = newWorkspace()
  const workspace = queuePlan(base, { ...emptyPlan, tasks: [cut, other] }, true)
  const first = nextMutation(workspace, newId)
  assert.equal(nextMutation(first.workspace, newId, new Set(['task:' + first.mutation!.id])).mutation?.id, other.id)
  assert.equal(nextMutation(workspace, newId, new Set(['task:' + cut.id, 'task:' + other.id])).mutation, null)
})

test('a backup brings back only what is missing', async () => {
  const kept = task('Kept', null), lost = task('Lost', at(0, 9)), note = { id: newId(), title: 'Note', body: '', updatedAt: 1 }
  const items = [kept, lost].map((value) => ({ entity: 'task', record_id: value.id, revision: 1, value }))
  const file = gzipSync(JSON.stringify({ ownerId: 'o1', items }))
  const blobs = { get: async (key: string) => key === 'o1/2026-12-22.json.gz' ? file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) : null }
  assert.equal((await readBackup('o1', '2026-12-22', blobs as never))?.length, 2)
  assert.equal(await readBackup('o1', '2026-12-21', blobs as never), null)
  const plan: Plan = { ...emptyPlan, tasks: [{ ...kept, title: 'Kept and renamed' }] }
  const back = restoreMissing(plan, { tasks: [kept, lost], notes: [note] })
  assert.deepEqual([back.tasks.map((item) => item.title), back.notes.length], [['Kept and renamed', 'Lost'], 1])
})

test('quick add knows scores, dates, midnight and shopping', () => {
  const read = (text: string) => { const { title, workAt, minutes } = parseSmartCapture(text, now); return [title, workAt, minutes] }
  assert.deepEqual(read('Match review 2-1'), ['Match review 2-1', null, null])
  assert.deepEqual(read('MPSC form 12-1'), ['MPSC form 12-1', null, null])
  assert.deepEqual(read('Study 10-12 tomorrow'), ['Study', at(1, 10), 120])
  assert.deepEqual(read('Pay fees kal raat 12 baje'), ['Pay fees', at(2, 0), null])
  assert.deepEqual(read('Padhai aaj raat 9 baje'), ['Padhai', at(0, 21), null])
  assert.deepEqual(['Buy geography atlas', 'Maths tuition fees', 'Polity chapter 4', 'CSAT practice'].map(looksLikeStudy), [false, false, true, true])
})
