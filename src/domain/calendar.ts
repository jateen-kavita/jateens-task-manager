/** One item on a calendar day, cut at midnight. */
export type DaySpan = { key: string; from: number; to: number }
/** Very short items are drawn at least this long, so they can still be read and tapped. */
export const minShown = 17 * 60_000
export const shownEnd = (span: DaySpan) => Math.max(span.to, span.from + minShown)

/** A full-width tile: one item, or a few that need the same place, one row each. `more` counts those with no room. */
export type Tile = { from: number; to: number; keys: string[]; more: number; titled: boolean }
/** The least a tile can be and still hold a line of text. */
const minTile = 13 * 60_000

/**
 * Every tile takes the full width, at its real time. Where items overlap the shorter one is in front, and the longer
 * one shows above and below it. An item left with no room of its own shares a tile with the one covering it.
 */
export function layoutTiles(spans: DaySpan[]): Tile[] {
  const length = (span: DaySpan) => shownEnd(span) - span.from
  const back = [...spans].sort((a, b) => length(b) - length(a) || a.from - b.from)
  const pieces = back.map((span, i) => {
    let left = [{ from: span.from, to: shownEnd(span) }]
    for (const front of back.slice(i + 1)) {
      left = left.flatMap((piece) => [{ from: piece.from, to: Math.min(piece.to, front.from) }, { from: Math.max(piece.from, shownEnd(front)), to: piece.to }]
        .filter((part) => part.to > part.from))
    }
    return left
  })
  // The title goes on the first part with room for it.
  const roomy = (i: number) => pieces[i].filter((piece) => piece.to - piece.from >= minTile).sort((a, b) => a.from - b.from)[0]
  const hosts = new Map<number, { from: number; to: number; items: DaySpan[] }>()
  back.forEach((span, i) => { const main = roomy(i); if (main) hosts.set(i, { ...main, items: [span] }) })
  back.forEach((span, i) => {
    if (hosts.has(i)) return
    const shared = (j: number) => Math.min(shownEnd(span), hosts.get(j)!.to) - Math.max(span.from, hosts.get(j)!.from)
    const host = hosts.get([...hosts.keys()].sort((a, b) => shared(b) - shared(a))[0])!
    host.items.push(span)
    // Whatever is left of it right beside the shared tile joins that tile.
    for (const piece of pieces[i]) {
      if (piece.to === host.from) host.from = piece.from
      else if (piece.from === host.to) host.to = piece.to
    }
  })
  const tiles: Tile[] = []
  for (const [i, host] of hosts) {
    const items = host.items.sort((a, b) => a.from - b.from || spans.indexOf(a) - spans.indexOf(b))
    const room = Math.max(1, Math.floor((host.to - host.from) / minTile))
    const shown = items.length <= room ? items.length : room - 1
    tiles.push({ from: host.from, to: host.to, keys: items.slice(0, shown).map((item) => item.key), more: items.length - shown, titled: true })
    const main = roomy(i)
    for (const piece of pieces[i]) {
      if (piece.from !== main.from && piece.to - piece.from >= 3 * 60_000) tiles.push({ ...piece, keys: [back[i].key], more: 0, titled: false })
    }
  }
  return tiles.sort((a, b) => a.from - b.from)
}

/** The free part of an hour: all of it, or whichever halves have nothing in them. */
export function freeSlots(spans: DaySpan[], hourStart: number): { at: number; minutes: 60 | 30 }[] {
  const half = 30 * 60_000
  const free = (from: number, to: number) => !spans.some((span) => span.from < to && shownEnd(span) > from)
  if (free(hourStart, hourStart + 2 * half)) return [{ at: hourStart, minutes: 60 }]
  return [hourStart, hourStart + half].filter((at) => free(at, at + half)).map((at) => ({ at, minutes: 30 }))
}

/**
 * Times to label between the hour lines, in minutes after midnight: only when an item really starts or
 * ends then. A label that would touch another is left out, starts winning over ends.
 */
export function taskTimes(spans: DaySpan[], gap = 14): number[] {
  const minute = (at: number) => new Date(at).getHours() * 60 + new Date(at).getMinutes()
  const shown: number[] = []
  const starts = spans.map((span) => minute(span.from)).sort((a, b) => a - b)
  const ends = spans.map((span) => minute(span.to)).sort((a, b) => a - b)
  for (const at of [...starts, ...ends]) {
    const past = at % 60
    if (past >= gap && past <= 60 - gap && shown.every((other) => Math.abs(other - at) >= gap)) shown.push(at)
  }
  return shown.sort((a, b) => a - b)
}

/** Free stretches of 15 minutes or more from `start` (now, or the first item when omitted) up to `until`. */
export function freeGaps(spans: { from: number; to: number }[], until: number, start?: number) {
  const gaps: { from: number; to: number }[] = []
  const sorted = [...spans].sort((a, b) => a.from - b.from)
  let busyUntil = start ?? sorted[0]?.from ?? until
  for (const next of [...sorted, { from: until, to: until }]) {
    const from = busyUntil, to = Math.min(next.from, until)
    if (to - from >= 15 * 60_000) gaps.push({ from, to })
    busyUntil = Math.max(busyUntil, next.to)
  }
  return gaps
}
