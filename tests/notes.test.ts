import assert from 'node:assert/strict'
import { test } from 'node:test'
import { completeInList, emptyPlan, linkableTasks, linkNotes, notesOf, noteTasks, revisionTasks, withTasks, type Note, type Task } from '../src/domain/planner.ts'
import { mergeValues, readValue } from '../src/domain/sync.ts'

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const at = (day: number, hour = 9) => new Date(2026, 11, day, hour).getTime()
const task = (n: number, title: string, change: Partial<Task> = {}): Task => ({ id: id(n), title, area: 'Personal', priority: 1, minutes: 30, focusedSeconds: 0, dueAt: null, workAt: null, doneAt: null, steps: [], ...change } as Task)
const note = (n: number, title: string): Note => ({ id: id(n), title, body: '', updatedAt: n })

test('one note is linked to several tasks and unlinked from one of them', () => {
  const daily = task(1, 'CSAT practice', { workAt: at(23), repeat: { every: 'day' } }), once = task(2, 'Revise squares', { workAt: at(26) })
  const tables = note(50, 'Tables, squares, cubes'), other = note(51, 'Other')
  let notes = linkNotes([tables, other], daily.id, new Set([tables.id]), new Set())
  notes = linkNotes(notes, once.id, new Set([tables.id]), new Set())
  assert.deepEqual(notes[0], { ...tables, taskId: daily.id, alsoTasks: [once.id] })
  assert.equal(notes[1], other)
  const tasks = completeInList([daily, once], daily.id, at(23, 10)), plan = { ...emptyPlan, tasks, notes }
  // Every day of the daily task has it, the finished one too.
  for (const item of tasks) assert.deepEqual(notesOf(plan, item).map((found) => found.title), ['Tables, squares, cubes'])
  notes = linkNotes(notes, daily.id, new Set(), new Set([tables.id]))
  assert.deepEqual(notes[0], { ...tables, taskId: once.id })
  assert.deepEqual(linkNotes(notes, once.id, new Set(), new Set([tables.id]))[0], tables)
})
test('links survive sync; bad ones are refused', () => {
  const linked = withTasks(note(50, 'Tables'), [id(1), id(2), id(1)])
  assert.deepEqual(noteTasks(linked), [id(1), id(2)])
  assert.deepEqual(readValue('note', id(50), linked), linked)
  assert.deepEqual(readValue('note', id(50), { ...note(50, 'Tables'), alsoTasks: [id(2)] }), { ...note(50, 'Tables'), taskId: id(2) })
  for (const alsoTasks of [['x'], 'x', Array.from({ length: 60 }, (_, n) => id(n))]) assert.equal(readValue('note', id(50), { ...linked, alsoTasks }), undefined)
  const base = withTasks(note(50, 'Tables'), [id(1)])
  assert.deepEqual(mergeValues('note', id(50), base, { ...base, body: 'New' }, withTasks(base, [id(1), id(2)])), { ...linked, body: 'New' })
})
test('revisions have the notes of their topic', () => {
  const topic = task(1, 'Polity', { area: 'Study', doneAt: at(23) }); let n = 10
  const made = revisionTasks(topic, [{ at: at(24), minutes: 30 }, { at: at(30), minutes: 30 }], () => id(++n))
  const notes = [withTasks(note(50, 'Preamble'), [topic.id]), withTasks(note(51, 'Mistakes'), [made[0].id]), note(52, 'Loose')]
  const plan = { ...emptyPlan, tasks: [topic, ...made, task(3, 'History')], notes }
  assert.deepEqual(notesOf(plan, made[1]).map((item) => item.title), ['Mistakes', 'Preamble'])
  assert.deepEqual(notesOf(plan, topic).map((item) => item.title), ['Preamble'])
  assert.equal(notesOf(plan, plan.tasks.at(-1)!).length, 0)
})
test('a repeating task is offered once, finished tasks only in a search', () => {
  const daily = task(1, 'Gym', { workAt: at(23), repeat: { every: 'day' } }), done = task(2, 'Done one', { doneAt: at(22) }), later = task(3, 'Later', { workAt: at(26) }), any = task(4, 'Any')
  const tasks = completeInList([any, later, daily, done, task(5, 'Sleep', { workAt: at(23, 22) })], daily.id, at(23, 10))
  assert.deepEqual(linkableTasks(tasks, false).map((item) => item.title), ['Gym', 'Later', 'Any'])
  assert.deepEqual(linkableTasks(tasks, true).map((item) => item.title), ['Gym', 'Later', 'Any', 'Done one'])
})
