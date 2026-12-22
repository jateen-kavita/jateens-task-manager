import test from 'node:test'
import assert from 'node:assert/strict'
import { backupJson, tasksCsv } from '../src/domain/export.ts'
import { emptyPlan, type Task } from '../src/domain/planner.ts'

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const make = (title: string, extra: Partial<Task> = {}): Task => ({ id: title, title, area: 'Work', minutes: 60, priority: 1, workAt: null, dueAt: null,
  doneAt: null, focusedSeconds: 0, steps: [], ...extra })

test('the spreadsheet lists every task, dated ones first', () => {
  const csv = tasksCsv([make('Anytime'), make('Gym', { workAt: at(22, 18), repeat: { every: 'week', days: [1, 3] } }),
    make('CSAT', { workAt: at(21, 23, 30), doneAt: at(22, 0, 40), focusedSeconds: 1500 })])
  assert.ok(csv.startsWith('\uFEFFTask,Status,Date'))
  const lines = csv.trimEnd().split('\r\n').slice(1)
  assert.equal(lines[0], 'CSAT,Done,2026-12-21,23:30,00:30,60,2026-12-22 00:40,,,Work,25,,')
  assert.equal(lines[1], 'Gym,Open,2026-12-22,18:00,19:00,60,,,Mon Wed,Work,0,,')
  assert.equal(lines[2], 'Anytime,Open,,,,60,,,,Work,0,,')
})

test('commas, quotes, new lines and formulas stay plain text', () => {
  const csv = tasksCsv([make('Call "Sam", then mail', { description: 'one\ntwo' }), make('=1+1'), make('चहा')])
  assert.ok(csv.includes('"Call ""Sam"", then mail"'))
  assert.ok(csv.includes('"one\ntwo"'))
  assert.ok(csv.includes("\r\n'=1+1,"))
  assert.ok(csv.includes('चहा'))
})

test('the backup holds everything except a running timer', () => {
  const plan = { ...emptyPlan, name: 'Jateen', tasks: [make('Gym')], notes: [{ id: 'n', title: 'Idea', body: 'Text', updatedAt: 5 }],
    session: { taskId: 'Gym', plannedSeconds: 1, startedAt: 1, deadline: null, pausedSeconds: 1 } }
  const saved = JSON.parse(backupJson(plan, { photo: 'AAAA' }, at(22, 11)))
  assert.deepEqual(saved.tasks, plan.tasks)
  assert.deepEqual(saved.notes, plan.notes)
  assert.deepEqual([saved.app, saved.format, saved.name, saved.files], ['Daymark', 1, 'Jateen', { photo: 'AAAA' }])
  assert.equal('session' in saved, false)
})
