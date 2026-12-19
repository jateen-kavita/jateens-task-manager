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
