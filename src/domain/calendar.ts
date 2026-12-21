/** One item on a calendar day, cut at midnight. */
export type DaySpan = { key: string; from: number; to: number }
/** Very short items are drawn at least this long, so they can still be read and tapped. */
export const minShown = 17 * 60_000
export const shownEnd = (span: DaySpan) => Math.max(span.to, span.from + minShown)

/** Overlapping items sit side by side: each takes a lane within its group. Back-to-back items don't overlap. */
export function layoutLanes(spans: DaySpan[]) {
  const lanes = new Map<string, { lane: number; of: number }>()
  let group: { key: string; lane: number }[] = [], ends: number[] = [], groupEnd = 0
  const close = () => {
    for (const { key, lane } of group) lanes.set(key, { lane, of: ends.length })
    group = []; ends = []
  }
  for (const span of [...spans].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (span.from >= groupEnd) close()
    let lane = ends.findIndex((end) => end <= span.from)
    if (lane < 0) lane = ends.length
    ends[lane] = shownEnd(span)
    group.push({ key: span.key, lane })
    groupEnd = Math.max(groupEnd, ends[lane])
  }
  close()
  return lanes
}

/** The free part of an hour: all of it, or whichever halves have nothing in them. */
export function freeSlots(spans: DaySpan[], hourStart: number): { at: number; minutes: 60 | 30 }[] {
  const half = 30 * 60_000
  const free = (from: number, to: number) => !spans.some((span) => span.from < to && shownEnd(span) > from)
  if (free(hourStart, hourStart + 2 * half)) return [{ at: hourStart, minutes: 60 }]
  return [hourStart, hourStart + half].filter((at) => free(at, at + half)).map((at) => ({ at, minutes: 30 }))
}
