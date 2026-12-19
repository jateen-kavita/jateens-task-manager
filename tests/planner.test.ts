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
