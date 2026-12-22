import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSmartCapture } from '../src/features/capture.ts'

const now = new Date(2026, 11, 16, 21, 0).getTime() // Wed, Dec 16 2026, 9:00 PM

test('parses the Stitch quick-add example', () => {
  const result = parseSmartCapture('Complete 30-minute CSAT practice session tomorrow at 10:00 PM, with a 10-minute prior reminder.', now)
  assert.equal(result.minutes, 30)
  assert.equal(result.reminder, 10)
  assert.equal(result.workAt, new Date(2026, 11, 17, 22, 0).getTime())
  assert.equal(result.title, 'Complete CSAT practice session')
})

test('rolls a past time today to tomorrow and reads hours and due days', () => {
  const result = parseSmartCapture('Call bank 1 hour at 9 am due friday', now)
  assert.equal(result.minutes, 60)
  assert.equal(result.workAt, new Date(2026, 11, 17, 9, 0).getTime())
  assert.equal(result.dueAt, new Date(2026, 11, 18, 18, 0).getTime())
  assert.equal(result.title, 'Call bank')
})

test('leaves plain titles alone', () => {
  const result = parseSmartCapture('water the plants', now)
  assert.deepEqual(result, { title: 'Water the plants', minutes: null, workAt: null, reminder: null, dueAt: null })
})

test('understands short everyday lines', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
  const read = (text: string, day: number | null = null) => parseSmartCapture(text, now, day)
  assert.deepEqual(read('gym tomorrow 7am 45 min'), { title: 'Gym', minutes: 45, workAt: at(17, 7), reminder: null, dueAt: null })
  assert.deepEqual([read('Class 7 to 8:30 pm kal').workAt, read('Class 7 to 8:30 pm kal').minutes], [at(17, 19), 90])
  assert.deepEqual([read('Lunch tomorrow 11-1pm').workAt, read('Lunch tomorrow 11-1pm').minutes], [at(17, 11), 120])
  assert.equal(read('Study 1h 30m tomorrow').minutes, 90)
  assert.equal(read('Study 1.5 hours').minutes, 90)
  assert.equal(read('Call Mihir tomorrow 18:30').workAt, at(17, 18, 30))
  assert.deepEqual([read('walk daily 6am').repeat, read('walk daily 6am').workAt, read('walk daily 6am').title], [{ every: 'day' }, at(17, 6), 'Walk'])
  assert.deepEqual([read('Class every mon, wed and fri 7pm').repeat, read('Class every mon, wed and fri 7pm').workAt], [{ every: 'week', days: [1, 3, 5] }, at(18, 19)])
  assert.deepEqual([read('MPSC exam 24 Jan 10am').title, read('MPSC exam 24 Jan 10am').workAt], ['MPSC exam', new Date(2027, 0, 24, 10).getTime()])
  assert.equal(read('Pay rent dec 31').workAt, at(31, 9))
  assert.equal(read('Dentist 4pm', at(20, 0)).workAt, at(20, 16))
  assert.equal(read('Read 31 feb notes').workAt, null)
  assert.equal(read('Chapter 5 to 7').title, 'Chapter 5 to 7')
})
