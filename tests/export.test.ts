import test from 'node:test'
import assert from 'node:assert/strict'
import { planHtml, tasksCsv } from '../src/domain/export.ts'
import type { Task } from '../src/domain/planner.ts'

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const make = (title: string, extra: Partial<Task> = {}): Task => ({ id: title, title, area: 'Work', minutes: 60, priority: 1, workAt: null, dueAt: null,
  doneAt: null, focusedSeconds: 0, steps: [], ...extra })

test('the spreadsheet lists every task, dated ones first', () => {
  const csv = tasksCsv([make('Anytime'), make('Gym', { workAt: at(22, 18), repeat: { every: 'week', days: [1, 3] } }),
    make('CSAT', { workAt: at(21, 23, 30), doneAt: at(22, 0, 40), focusedSeconds: 1500 })], at(22, 12))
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

test('the PDF page has every task and note, with text kept as text', () => {
  const html = planHtml({ tasks: [make('Later', { workAt: at(22, 18) }), make('Early <b>', { workAt: at(21, 0, 5), doneAt: 1, steps: [{ id: 's', title: 'A & B', done: true }] }), make('Anytime')],
    notes: [{ id: 'n', title: '', body: 'line 1\nline 2 <script>', updatedAt: at(21, 9), attachments: [
      { id: 'p', kind: 'image', mime: 'image/jpeg', size: 1, sha256: '', createdAt: 1 }, { id: 'r', kind: 'audio', mime: 'audio/mp4', size: 1, sha256: '', createdAt: 1 }] }] },
  { p: 'data:image/jpeg;base64,AAAA' }, at(22, 11, 30))
  assert.ok(html.includes('3 tasks, 1 done · 1 note'))
  assert.ok(html.indexOf('Mon, 21 December 2026</h3>') < html.indexOf('Tue, 22 December 2026</h3>'))
  assert.ok(html.includes('12:05 AM – 1:05 AM') && html.includes('Early &lt;b&gt;') && html.includes('☑ A &amp; B'))
  assert.ok(html.includes('line 1<br>line 2 &lt;script&gt;') && !html.includes('<script>'))
  assert.ok(html.includes('<img src="data:image/jpeg;base64,AAAA">') && html.includes('1 recording in the app'))
  assert.ok(html.includes('No time set') && html.includes('Untitled'))
})
