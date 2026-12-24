import { randomUUID } from 'node:crypto'
import { isFinished, isSkippedOnce, occurrenceId, skipOnce, type Task } from '../src/domain/planner.ts'
import type { Mutation, MutationResult } from '../src/domain/sync.ts'
import type { applyMutation, bootstrap, currentTasks } from './sync.ts'

/**
 * Simple actions for assistants like Muse: list a day, tick a task, skip a day. They work on one day of a repeating task, the
 * way the app does, so nothing has to know how repeats are stored. Days are read in the owner's time zone, not the server's.
 */
const DAY = 86_400_000
export const defaultZone = 'Asia/Kolkata'

type Clock = { date: string; offset: number }
function clockAt(at: number, zone: string): Clock {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map((part) => [part.type, part.value]))
  const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second)
  return { date: parts.year + '-' + parts.month + '-' + parts.day, offset: local - Math.floor(at / 1000) * 1000 }
}
export const localDay = (at: number, zone: string) => clockAt(at, zone).date
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY
export const validDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().startsWith(value)
export function validZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 60) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true } catch { return false }
}
/** The same clock time on another day, also across a clock change. */
function onDay(at: number, date: string, zone: string) {
  const from = clockAt(at, zone)
  const moved = at + (dayNumber(date) - dayNumber(from.date)) * DAY
  return moved + from.offset - clockAt(moved, zone).offset
}
const repeatsOn = (task: Task, date: string) => task.repeat!.every === 'day' || task.repeat!.days.includes(new Date(date + 'T00:00:00Z').getUTCDay())
const skippedOn = (task: Task, date: string, zone: string) => !!task.skips?.some((at) => localDay(at, zone) === date)
/** When `task` happens on `date`, or null when it doesn't (or that day was already ticked or skipped). */
export function timeOn(task: Task, date: string, zone: string, ids: ReadonlySet<string>, today = date): number | null {
  if (task.workAt === null) return null
  const own = localDay(task.workAt, zone)
  if (own === date) return task.workAt
  // Before its open day nothing is coming, and a task that starts later has no earlier days at all.
  if (date < own && (date >= today || (own > today && !task.skips?.length && ![...ids].some((id) => id.startsWith(task.id + '@'))))) return null
  if (!task.repeat || task.doneAt !== null || !repeatsOn(task, date) || skippedOn(task, date, zone)) return null
  const at = onDay(task.workAt, date, zone)
  return ids.has(occurrenceId(task.id, at)) || ids.has(task.id + '@' + date) ? null : at
}
/** Every id, plus "id@date" for each ticked day of a repeating task: it still counts after the task's time changed. */
function takenIds(tasks: Task[], zone: string) {
  const ids = new Set(tasks.map((task) => task.id))
  const repeating = tasks.filter((task) => task.repeat)
  for (const task of tasks) if (!task.repeat && task.workAt !== null) {
    const series = repeating.find((item) => occurrenceId(item.id, task.workAt!) === task.id)
    if (series) ids.add(series.id + '@' + localDay(task.workAt, zone))
  }
  return ids
}

type Record = { task: Task | null; revision: number }
export type TaskDeps = { bootstrap: typeof bootstrap; applyMutation: typeof applyMutation
  /** Reads what a day needs in one go; without it every record is read, page by page. */
  currentTasks?: typeof currentTasks }
/** Ticked days this far back still say since when a task has been going on. */
const lookBack = 60 * DAY
async function load(ownerId: string, deps: TaskDeps, day: string, now: number) {
  const records = new Map<string, Record>()
  if (deps.currentTasks) {
    for (const change of await deps.currentTasks(ownerId, Math.min(now, dayNumber(day) * DAY) - lookBack)) records.set(change.id, { task: change.value as Task, revision: change.revision })
    return records
  }
  let snapshot: number | null = null, after: string | null = null
  for (let page = 0; page < 500; page++) {
    const result = await deps.bootstrap(ownerId, snapshot, after)
    if (!result) throw new Error('Snapshot unavailable')
    for (const change of result.changes) if (change.kind === 'task') records.set(change.id, { task: change.value as Task | null, revision: change.revision })
    snapshot = result.snapshot
    after = result.after
    if (after === null) return records
  }
  throw new Error('Too many records')
}

export type DayTask = { id: string; title: string; date: string; startsAt: string | null; minutes: number; done: boolean; repeats: boolean; busy: boolean; /** Closed without being done. */ skipped: boolean }
const describe = (task: Task, date: string, at: number | null): DayTask => ({ id: task.id, title: task.title, date,
  startsAt: at === null ? null : new Date(at).toISOString(), minutes: task.minutes, done: isFinished(task), skipped: isSkippedOnce(task), repeats: !!task.repeat, busy: !!task.busy })

function dayList(records: Map<string, Record>, date: string, zone: string, now: number) {
  const tasks = [...records.values()].flatMap(({ task }) => task ? [task] : [])
  const ids = takenIds(tasks, zone)
  return tasks.flatMap((task) => {
    const at = timeOn(task, date, zone, ids, localDay(now, zone))
    return at === null ? [] : [{ task, at }]
  }).sort((a, b) => a.at - b.at)
}

export async function listDay(ownerId: string, date: string | null, zone: string, deps: TaskDeps, now = Date.now()) {
  const day = date ?? localDay(now, zone)
  const records = await load(ownerId, deps, day, now)
  const anytime = [...records.values()].flatMap(({ task }) => task && task.workAt === null && task.doneAt === null ? [describe(task, day, null)] : [])
  return { date: day, timezone: zone, tasks: dayList(records, day, zone, now).map(({ task, at }) => describe(task, day, at)), anytime }
}

export type ActionResult = { status: 'done'; task: DayTask } | { status: 'none' } | { status: 'choose'; tasks: DayTask[] } | { status: 'busy' }
/** Ticks or skips one day of a task found by id or name. Several matches are returned to choose from; nothing is changed then. */
export async function actOnTask(ownerId: string, action: 'tick' | 'skip', find: { id?: string; title?: string }, date: string | null, zone: string,
  deps: TaskDeps, now = Date.now()): Promise<ActionResult> {
  const day = date ?? localDay(now, zone)
  const records = await load(ownerId, deps, day, now)
  const open = dayList(records, day, zone, now).filter(({ task }) => task.doneAt === null)
  for (const { task } of records.values()) if (task && task.workAt === null && task.doneAt === null) open.push({ task, at: NaN })
  const wanted = find.title?.trim().toLowerCase()
  const exact = open.filter(({ task }) => find.id ? task.id === find.id : task.title.toLowerCase() === wanted)
  const matches = (exact.length || find.id ? exact : open.filter(({ task }) => task.title.toLowerCase().includes(wanted!)))
  if (!matches.length) return { status: 'none' }
  if (matches.length > 1) return { status: 'choose', tasks: matches.map(({ task, at }) => describe(task, day, Number.isNaN(at) ? null : at)) }
  const { task, at } = matches[0]
  const write = async (id: string, value: Task) => {
    const send = (expectedRevision: number): Promise<MutationResult | 'operation-reused'> =>
      deps.applyMutation(ownerId, { kind: 'task', id, value, operationId: randomUUID(), expectedRevision } satisfies Mutation)
    const known = records.get(id)?.revision
    let result = await send(known ?? 0)
    // A day that was ticked and unticked before left a mark of its deletion; ticking it again goes on from there.
    if (known === undefined && result !== 'operation-reused' && result.status === 'conflict' && result.change.value === null) result = await send(result.change.revision)
    return result !== 'operation-reused' && result.status === 'applied'
  }
  if (!task.repeat || task.workAt === null) {
    const closed = action === 'skip' ? skipOnce([task], task.id, now)[0] : { ...task, doneAt: now }
    return await write(task.id, closed) ? { status: 'done', task: describe(closed, day, task.workAt) } : { status: 'busy' }
  }
  const current = localDay(task.workAt, zone) === day
  const fresh = task.steps.map((step) => ({ ...step, done: false }))
  const ids = takenIds([...records.values()].flatMap(({ task }) => task ? [task] : []), zone)
  let series = action === 'skip' ? { ...task, skips: [...(task.skips ?? []), at].sort((a, b) => a - b).slice(-366) } : task
  let done: Task | null = null
  if (action === 'tick') {
    const { repeat: _, reminders: __, remindBefore: ___, skips: ____, ...rest } = task
    done = { ...rest, id: occurrenceId(task.id, at), workAt: at, doneAt: now, dueAt: task.dueAt === null ? null : task.dueAt + at - task.workAt,
      ...(current ? {} : { focusedSeconds: 0, steps: fresh }) }
    // The ticked day is written first: if the second write is refused, the app moves the task on by itself.
    if (!await write(done.id, done)) return { status: 'busy' }
    ids.add(done.id)
  }
  if (current) {
    // The open day is over: move to the next one that is due, today at the earliest.
    const today = dayNumber(localDay(now, zone))
    for (let number = Math.max(today, dayNumber(day) + 1), i = 0; i < 400; number++, i++) {
      const next = timeOn({ ...series, workAt: task.workAt }, new Date(number * DAY).toISOString().slice(0, 10), zone, ids)
      if (next === null || next === task.workAt) continue
      series = { ...series, workAt: next, focusedSeconds: 0, steps: fresh, dueAt: task.dueAt === null ? null : task.dueAt + next - task.workAt }
      break
    }
  }
  if (series !== task && !await write(task.id, series) && action === 'skip') return { status: 'busy' }
  return { status: 'done', task: describe(done ?? task, day, at) }
}
