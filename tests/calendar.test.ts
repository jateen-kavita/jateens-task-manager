import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeSlots, layoutLanes, shownEnd, taskTimes } from '../src/domain/calendar.ts'

const at = (hour: number, minute = 0) => new Date(2026, 11, 21, hour, minute).getTime()
const span = (key: string, from: number, to: number) => ({ key, from, to })

test('a half-hour task ends at the half hour', () => {
  assert.equal(shownEnd(span('a', at(9), at(9, 30))), at(9, 30))
  assert.equal(shownEnd(span('a', at(9), at(9, 5))), at(9, 17))
})
test('back-to-back tasks keep the full width; overlapping ones share it', () => {
  const lanes = layoutLanes([span('a', at(9), at(9, 30)), span('b', at(9, 30), at(10)), span('c', at(11), at(12)), span('d', at(11, 30), at(12))])
  assert.deepEqual(lanes.get('a'), { lane: 0, of: 1 })
  assert.deepEqual(lanes.get('b'), { lane: 0, of: 1 })
  assert.deepEqual(lanes.get('c'), { lane: 0, of: 2 })
  assert.deepEqual(lanes.get('d'), { lane: 1, of: 2 })
})
test('the other half of a partly used hour stays free', () => {
  const spans = [span('a', at(9), at(9, 30)), span('b', at(11, 15), at(11, 45))]
  assert.deepEqual(freeSlots(spans, at(9)), [{ at: at(9, 30), minutes: 30 }])
  assert.deepEqual(freeSlots(spans, at(10)), [{ at: at(10), minutes: 60 }])
  assert.deepEqual(freeSlots(spans, at(11)), [])
})
test('only times a task starts or ends at are labelled between the hours', () => {
  assert.deepEqual(taskTimes([]), [])
  assert.deepEqual(taskTimes([span('a', at(9), at(9, 30)), span('b', at(11, 15), at(12))]), [9 * 60 + 30, 11 * 60 + 15])
  assert.deepEqual(taskTimes([span('a', at(9, 30), at(10)), span('b', at(8), at(9, 25)), span('c', at(13, 5), at(14))]), [9 * 60 + 30])
})
