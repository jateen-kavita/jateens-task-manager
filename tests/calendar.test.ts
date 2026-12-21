import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeSlots, layoutTiles, shownEnd, taskTimes } from '../src/domain/calendar.ts'

const at = (hour: number, minute = 0) => new Date(2026, 11, 21, hour, minute).getTime()
const span = (key: string, from: number, to: number) => ({ key, from, to })

test('a half-hour task ends at the half hour', () => {
  assert.equal(shownEnd(span('a', at(9), at(9, 30))), at(9, 30))
  assert.equal(shownEnd(span('a', at(9), at(9, 5))), at(9, 17))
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
test('every tile is full width: a task inside a longer one sits at its own time', () => {
  const tiles = layoutTiles([span('office', at(9), at(13)), span('call', at(10), at(10, 30))])
  assert.deepEqual(tiles.map(({ keys, from, to, titled }) => [keys[0], from, to, titled]), [
    ['office', at(9), at(10), true], ['call', at(10), at(10, 30), true], ['office', at(10, 30), at(13), false]])
})
test('tasks at the same time share one tile, and none is lost', () => {
  assert.deepEqual(layoutTiles([span('a', at(9), at(9, 30)), span('b', at(9), at(9, 30))]).map((tile) => [tile.keys, tile.more]), [[['a', 'b'], 0]])
  const crowded = layoutTiles(['a', 'b', 'c', 'd'].map((key) => span(key, at(9), at(9, 30))))
  assert.deepEqual(crowded.map((tile) => tile.keys.length + tile.more), [4])
  const short = layoutTiles([span('a', at(9), at(9, 10)), span('b', at(9, 10), at(9, 40))])
  assert.deepEqual(short.flatMap((tile) => tile.keys).sort(), ['a', 'b'])
})
test('back-to-back tasks keep their exact times', () => {
  assert.deepEqual(layoutTiles([span('a', at(9), at(9, 30)), span('b', at(9, 30), at(10))]).map(({ from, to }) => [from, to]), [[at(9), at(9, 30)], [at(9, 30), at(10)]])
})
test('a hidden task shares the tile at its own time, not one elsewhere', () => {
  const tiles = layoutTiles([span('office', at(14), at(18)), span('a', at(16), at(17)), span('b', at(16), at(17))])
  const shared = tiles.find((tile) => tile.keys.includes('b'))!
  assert.deepEqual([shared.keys, shared.from, shared.to], [['a', 'b'], at(16), at(17)])
})

test('free time fills the gaps between tasks up to the rest window', async () => {
  const { freeGaps } = await import('../src/domain/calendar.ts')
  const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m).getTime()
  const gap = (from: number, to: number) => ({ from, to })
  const history = gap(at(10, 15), at(12))
  assert.deepEqual(freeGaps([history], at(23)), [gap(at(12), at(23))])
  assert.deepEqual(freeGaps([history], at(23), at(17, 7)), [gap(at(17, 7), at(23))])
  // Today, the time before the first task counts from now.
  assert.deepEqual(freeGaps([gap(at(18), at(19))], at(23), at(17, 7)), [gap(at(17, 7), at(18)), gap(at(19), at(23))])
  // Overlaps count once; a gap under 15 minutes is skipped.
  assert.deepEqual(freeGaps([gap(at(9), at(13)), history, gap(at(13, 10), at(14))], at(23)), [gap(at(14), at(23))])
  // A task that runs past 11 PM leaves nothing free after it.
  assert.deepEqual(freeGaps([gap(at(22, 15), at(24))], at(24)), [])
  assert.deepEqual(freeGaps([], at(23)), [])
})
