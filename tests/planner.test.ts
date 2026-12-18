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
