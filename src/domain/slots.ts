import { addDays, dayStart, repeatsBetween, type Plan, type Task } from './planner.ts'

export type Taken = { title: string; start: number; end: number }
const MINUTE = 60_000
/** How far ahead a repeating task is checked against the others. */
const DAYS_AHEAD = 14

/** Every stretch of [from, to) that already belongs to an open task or busy time, repeats included. */
export function takenTimes(plan: Plan, from: number, to: number, exceptId?: string): Taken[] {
  const taken: Taken[] = plan.blocks.map(({ title, start, end }) => ({ title, start, end }))
  for (const task of plan.tasks) {
    if (task.id === exceptId || task.doneAt || task.workAt === null) continue
    // A repeat that began the day before can still reach into this stretch.
    for (const start of [task.workAt, ...repeatsBetween(task, addDays(from, -1), to)]) {
      taken.push({ title: task.title, start, end: start + task.minutes * MINUTE })
    }
  }
  return taken.filter((item) => item.start < to && item.end > from).sort((a, b) => a.start - b.start)
}

/** The first thing this task would overlap, or null. */
export function findOverlap(plan: Plan, task: Task, now: number): Taken | null {
  if (task.workAt === null) return null
  const length = task.minutes * MINUTE
  const until = addDays(Math.max(now, task.workAt), DAYS_AHEAD)
  for (const start of [task.workAt, ...repeatsBetween(task, task.workAt, until)]) {
    const hit = takenTimes(plan, start, start + length, task.id)[0]
    if (hit) return hit
  }
  return null
}

/** Start times on a day, five minutes apart, where the whole length fits without touching anything and hasn't passed. */
export function freeStarts(taken: Taken[], day: number, minutes: number, now: number): number[] {
  const result: number[] = []
  for (let minute = 0; minute < 1440; minute += 5) {
    const at = new Date(dayStart(day)).setHours(0, minute, 0, 0)
    if (at >= now && !taken.some((item) => item.start < at + minutes * MINUTE && item.end > at)) result.push(at)
  }
  return result
}

/** The first moment from `from` on where the length fits. */
export function nextFree(plan: Plan, from: number, minutes: number, exceptId?: string): number {
  const step = 5 * MINUTE
  let at = Math.ceil(from / step) * step
  for (const item of takenTimes(plan, at, addDays(at, 7), exceptId)) {
    if (item.start < at + minutes * MINUTE && item.end > at) at = Math.ceil(item.end / step) * step
  }
  return at
}

/** The longest a task starting at `at` can be before it meets the next thing. */
export function roomAfter(plan: Plan, at: number, exceptId?: string): number {
  const next = takenTimes(plan, at, addDays(at, 1), exceptId)[0]
  return next ? Math.max(0, Math.floor((next.start - at) / MINUTE)) : 1440
}
