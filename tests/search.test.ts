import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matches, searchNotes, searchTasks } from '../src/domain/search.ts'
import { emptyPlan, type Plan, type Task } from '../src/domain/planner.ts'

const task = (id: string, title: string, extra: Partial<Task> = {}): Task =>
  ({ id, title, minutes: 30, workAt: null, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [], area: 'Personal', priority: 1, ...extra } as Task)

test('matches every word in any order, ignoring case and accents', () => {
  assert.equal(matches('call mom', 'Mom – call about trip'), true)
  assert.equal(matches('CAFE', 'Meet at the café'), true)
  assert.equal(matches('call dad', 'Mom – call about trip'), false)
  assert.equal(matches('   ', 'anything'), false)
})

test('task search looks at titles, descriptions and checklist steps, open tasks first', () => {
  const plan: Plan = { ...emptyPlan, tasks: [
    task('a', 'Groceries', { doneAt: 5 }),
    task('b', 'Weekend', { steps: [{ id: 's', title: 'Buy groceries', done: false }], workAt: 200 }),
    task('c', 'Errands', { description: 'groceries and pharmacy', workAt: 100 }),
    task('d', 'Gym'),
  ] }
  assert.deepEqual(searchTasks(plan, 'groceries').map((t) => t.id), ['c', 'b', 'a'])
})

test('note search covers title and body, newest first', () => {
  const plan: Plan = { ...emptyPlan, notes: [
    { id: '1', title: 'Ideas', body: 'trip to Goa', updatedAt: 1 },
    { id: '2', title: 'Goa packing', body: '', updatedAt: 3 },
    { id: '3', title: 'Work', body: 'standup', updatedAt: 2 },
  ] }
  assert.deepEqual(searchNotes(plan, 'goa').map((n) => n.id), ['2', '1'])
})
