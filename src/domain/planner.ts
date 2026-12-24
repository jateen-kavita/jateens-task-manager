import { focusedIn, sessionAt, withRounds, type Breaks, type Round } from './rounds.ts'

export type Area = 'Work' | 'Study' | 'Personal'
export const taskColors = ['violet', 'blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'brown', 'slate'] as const
export type TaskColor = typeof taskColors[number]
export type Task = {
  id: string
  title: string
  area: Area
  minutes: number
  priority: number
  workAt: number | null
  dueAt: number | null
  /** Legacy single reminder; read through reminderOffsets(). New saves use `reminders`. */
  remindBefore?: number | null
  /** Minutes before workAt to alert (0 = at start), largest first; omitted when there are none. */
  reminders?: number[]
  doneAt: number | null
  focusedSeconds: number
  steps: { id: string; title: string; done: boolean }[]
  /** Optional details; omitted when empty so older clients round-trip the same value. */
  description?: string
  /** Repeating schedule anchored on workAt; omitted for one-off tasks. */
  repeat?: Repeat
  /** Busy time (a meeting, commute, socialising): holds its slot instead of being work to do. Omitted when false. */
  busy?: true
  /** Chosen colour; omitted when automatic (see taskColor). */
  color?: TaskColor
  /** Days of a repeating task that were left out on purpose (any time on that day): never shown, never missed. */
  skips?: number[]
  /** Of `focusedSeconds`, what was worked before the rest was planned again: `minutes` is then only that rest. Omitted when there is none. */
  carried?: number
}
/** `days` are weekdays (0 = Sunday … 6 = Saturday). */
export type Repeat = { every: 'day' } | { every: 'week'; days: number[] }
export type Block = { id: string; title: string; start: number; end: number }
export type Attachment = {
  id: string
  kind: 'image' | 'audio' | 'pdf'
  mime: string
  size: number
  sha256: string
  createdAt: number
  seconds?: number
  /** What a document was called when it was added. */
  name?: string
}
export type Note = {
  id: string; title: string; body: string; updatedAt: number; attachments?: Attachment[]
  /** The task this note belongs to. All days of a repeating task share its notes. Kept when the task is deleted, but then not shown. */
  taskId?: string
  /** Further tasks the note is linked to (see noteTasks). Apart from `taskId`, so older versions still understand the first link. */
  alsoTasks?: string[]
  /** Kept at the top of the notes. */
  starred?: true
}
/** Starred notes first; otherwise in the order they came in. */
export const starredFirst = <N extends Pick<Note, 'starred'>>(notes: N[]) => [...notes.filter((note) => note.starred), ...notes.filter((note) => !note.starred)]
export function starNote(note: Note, on: boolean): Note {
  const { starred: _, ...rest } = note
  return on ? { ...rest, starred: true } : rest
}
/** Tasks one note can be linked to. */
export const noteLinkLimit = 50
/** `part` is the most that is sent at once: a larger document travels in parts. */
export const attachmentLimit = { count: 12, bytes: 4_000_000, pdf: 25_000_000, part: 4_000_000 }
export const attachmentBytes = (kind: Attachment['kind']) => kind === 'pdf' ? attachmentLimit.pdf : attachmentLimit.bytes
export const attachmentTypes: Record<string, Attachment['kind']> = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/heic': 'image', 'audio/mp4': 'audio', 'application/pdf': 'pdf',
}
/**
 * Whether ticking step `id` finishes an open task: it was the last one left. Not while a focus session runs on the task; there
 * only the swipe marks it done, so the timer never stops by itself.
 */
export const lastStep = (task: Pick<Task, 'id' | 'steps' | 'doneAt'>, id: string, session: Session | null) => task.doneAt === null && session?.taskId !== task.id
  && task.steps.some((step) => step.id === id && !step.done) && task.steps.every((step) => step.done || step.id === id)
export type Session = {
  taskId: string
  plannedSeconds: number
  startedAt: number
  deadline: number | null
  pausedSeconds: number
  /** The day of a repeating task being worked on. */
  at?: number
  /**
   * Focus and break rounds (see rounds.ts). The countdown above is then the current round's. `spent` is the focus time and `used`
   * all the time of the rounds before it, and `total` the whole session, in seconds.
   */
  rounds?: Round[]
  round?: number
  spent?: number
  used?: number
  total?: number
}
export type ThemeMode = 'system' | 'light' | 'dark'
/** A deleted task or note that can still be brought back on this phone. */
export type Trashed = { kind: 'task'; value: Task; at: number } | { kind: 'note'; value: Note; at: number }
export type Plan = {
  tasks: Task[]
  notes: Note[]
  blocks: Block[]
  session: Session | null
  window: number
  theme: ThemeMode
  welcomed: boolean
  hideTitles?: boolean
  snoozes?: Record<string,number>
  /** Device-only preferences; they are not part of task and note sync. */
  name?: string
  haptics?: boolean
  /** Break lengths for focus sessions; `on` says whether new sessions use them. */
  pomodoro?: Breaks & { on: boolean }
  /** The days after studying a topic on which this person revises it, as chosen last time. */
  revisionDays?: number[]
  sounds?: boolean
  /** Minutes after midnight for the daily agenda alerts; null or missing turns them off. */
  morningAt?: number | null
  eveningAt?: number | null
  /** Deleted items of the last 30 days, newest first (see withTrash). */
  trash?: Trashed[]
}
export const skipLimit = 366
export const reminderLimit = 6
/** Every reminder offset of a task, largest first, including a legacy single reminder. */
export function reminderOffsets(task: Task): number[] {
  const list = task.reminders ?? (task.remindBefore != null ? [task.remindBefore] : [])
  return [...new Set(list)].sort((a, b) => b - a)
}
/** Sets a task's reminders, dropping the legacy field. */
export function withReminders(task: Task, offsets: number[]): Task {
  const { remindBefore: _, reminders: __, ...rest } = task
  const list = [...new Set(offsets)].sort((a, b) => b - a).slice(0, reminderLimit)
  return list.length ? { ...rest, reminders: list } : rest
}
/** "30 min", "1 hour", "1 day" for reminder offsets. */
export const minutesUntilLabel = (minutes: number) => minutes % 1440 === 0 ? (minutes / 1440) + (minutes === 1440 ? ' day' : ' days')
  : minutes % 60 === 0 ? (minutes / 60) + (minutes === 60 ? ' hour' : ' hours') : minutes + ' min'
/** When each reminder fires, earliest first. */
export const reminderTimes = (task: Task) => task.workAt === null ? [] : reminderOffsets(task).map((offset) => task.workAt! - offset * 60_000)
/** A task's colour: the chosen one, or one picked from its title, so the same task always looks the same. Grey is never automatic. */
export function taskColor(task: Pick<Task, 'title' | 'color'>): TaskColor {
  if (task.color) return task.color
  let hash = 0
  for (const char of task.title.trim().toLowerCase()) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0
  return taskColors[hash % (taskColors.length - 1)]
}
export const emptyPlan: Plan = {
  tasks: [], notes: [], blocks: [], session: null, window: 30, theme: 'system', welcomed: false,
}
export const dayStart = (value: number) => new Date(value).setHours(0,0,0,0)
export function addDays(value: number, count: number) {
  const day = new Date(value)
  return day.setDate(day.getDate() + count)
}
export const localDate = (value: number) => {
  const date = new Date(value)
  return [date.getFullYear(), date.getMonth()+1, date.getDate()].map((n) => String(n).padStart(2,'0')).join('-')
}
export const localTime = (value: number) => {
  const date = new Date(value)
  return [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2,'0')).join(':')
}
export function readLocalDateTime(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})\s([01]\d|2[0-3]):([0-5]\d)$/)
  if (!match) return null
  const [, year, month, day, hour, minute] = match.map(Number)
  const date = new Date(year, month - 1, day, hour, minute)
  return localDate(date.getTime()) + ' ' + localTime(date.getTime()) === value ? date.getTime() : null
}
/** Every stretch of busy time: busy tasks, plus any legacy blocks not converted yet. */
export function busyTimes(plan: Plan): Block[] {
  return [
    ...plan.tasks.filter((task) => task.busy && task.workAt !== null && !task.doneAt)
      .map((task) => ({ id: task.id, title: task.title, start: task.workAt!, end: task.workAt! + task.minutes * 60_000 })),
    ...plan.blocks,
  ]
}
/** A legacy busy block as a busy task (same id, so every device converts it to the same task). */
export function blockToTask(block: Block): Task {
  return { id: block.id, title: block.title, area: 'Personal', priority: 1, workAt: block.start, dueAt: null, doneAt: null,
    minutes: Math.min(1440, Math.max(1, Math.round((block.end - block.start) / 60_000))), focusedSeconds: 0, steps: [], busy: true }
}
/** Work left in a task. One that was focused for its whole length and is still open starts over. */
export const remainingMinutes = (task: Task) => {
  const left = task.minutes - Math.floor(Math.max(0, task.focusedSeconds - (task.carried ?? 0)) / 60)
  return left > 0 ? left : task.minutes
}
/** The rest of a task that was worked on, planned for `workAt`: its slot is as long as what is left, and the time already worked stays on record. */
export function planRest(task: Task, workAt: number, minutes: number): Task {
  const { carried: _, ...rest } = task
  return { ...rest, workAt, minutes, ...(task.focusedSeconds ? { carried: task.focusedSeconds } : {}) }
}
/** A deadline that is over before the work even starts. */
export const dueTooEarly = (task: Pick<Task, 'workAt' | 'dueAt'>) => task.dueAt !== null && task.workAt !== null && task.dueAt < task.workAt
/** A focus timer that starts now with the whole (remaining) length. */
export function focusFromNow(task: Task, now: number) {
  const plannedSeconds = remainingMinutes(task) * 60
  return { plannedSeconds, startedAt: now, deadline: now + plannedSeconds * 1000, pausedSeconds: plannedSeconds }
}
/**
 * The same timer as if it had been started at the task's planned time, so it ends when the task does. Only while the task is
 * under way and at least a minute late; null otherwise, when there is nothing to choose.
 */
export function focusFromStart(task: Task, now: number) {
  if (task.workAt === null || now - task.workAt < 60_000) return null
  const end = task.workAt + task.minutes * 60_000
  if (end - now < 1000) return null
  // Time already focused on the task is not counted again.
  const full = focusFromNow(task, now)
  return { ...full, startedAt: task.workAt, deadline: Math.min(end, full.deadline) }
}
export function recommendations(plan: Plan, now: number) {
  const busy = busyTimes(plan)
  const activeBlock = busy.filter((block) => block.start <= now && block.end > now).sort((a,b) => b.end-a.end)[0]
  const nextBlock = busy.filter((block) => block.start > now).sort((a,b) => a.start-b.start)[0]
  const minutes = activeBlock ? 0 : Math.min(plan.window, nextBlock ? Math.floor((nextBlock.start-now)/60_000) : plan.window)
  const ranked = plan.tasks.filter((task) => !task.busy && task.doneAt === null && remainingMinutes(task) <= minutes)
    .sort((a,b) => {
      const due = (a.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.dueAt ?? Number.MAX_SAFE_INTEGER)
      return due || b.priority-a.priority || Number(b.focusedSeconds>0)-Number(a.focusedSeconds>0)
        || remainingMinutes(b)-remainingMinutes(a) || (a.id < b.id ? -1 : 1)
    })
  return { minutes, ranked, activeBlock, nextBlock }
}
export function parseCapture(input: string, now: number) {
  const duration = input.match(/\b(\d{1,4})[- ](?:minutes?|mins?)\b/i)
  const tomorrow = /\btomorrow\b/i.test(input)
  const time = input.match(/\bat\s+(\d{1,2})(?::([0-5]\d))?\s*(AM|PM)\b/i)
  let workAt: number | null = null
  if (time) {
    const hour = Number(time[1])
    if (hour >= 1 && hour <= 12) workAt = new Date(addDays(now, Number(tomorrow)))
      .setHours(hour % 12 + (time[3].toUpperCase() === 'PM' ? 12 : 0), Number(time[2] ?? 0), 0, 0)
  }
  const minutes = duration ? Number(duration[1]) : null
  const reminder = input.match(/\b(\d{1,4})[- ](?:minutes?|mins?)\s+(?:prior|before)\s+reminder\b/i)
  return { workAt, minutes: minutes && minutes <= 1440 ? minutes : null, reminder: reminder ? Number(reminder[1]) : null }
}
export function remainingSeconds(session: Session, now: number) {
  return session.deadline === null ? session.pausedSeconds : Math.min(session.plannedSeconds, Math.max(0, Math.ceil((session.deadline - now) / 1000)))
}
/** The first occurrence of a repeating schedule strictly after `after`, keeping the time of day of `anchor`. */
export function nextOccurrence(repeat: Repeat, anchor: number, after: number) {
  let candidate = anchor
  while (candidate <= after) candidate = addDays(candidate, 1)
  if (repeat.every === 'day') return candidate
  for (let i = 0; i < 7; i++) {
    if (repeat.days.includes(new Date(candidate).getDay())) return candidate
    candidate = addDays(candidate, 1)
  }
  return candidate
}
/**
 * What the Now screen shows: the task happening now, what's next, what was missed and unscheduled tasks. A repeating task shows
 * today's turn even while a missed earlier day is still open; its `workAt` is then the day it is shown for.
 */
export function timeline(plan: Plan, now: number) {
  const ends = (task: Task) => task.workAt! + task.minutes * 60_000
  const all = plan.tasks.filter((task) => !task.doneAt)
  const open = all.filter((task) => !task.busy)
  // The open day of each task, then the coming days of repeating ones (from yesterday, for a turn that runs past midnight).
  const days = all.filter((task) => task.workAt !== null).flatMap((task) => [task, ...repeatsBetween(task, now - 86_400_000, now + 7 * 86_400_000, plan.tasks).map((workAt) => dayOf(task, workAt))])
    .sort((a, b) => a.workAt! - b.workAt!)
  const scheduled = days.filter((task) => !task.busy)
  const session = plan.session
  const worked = session ? open.find((task) => task.id === session.taskId) : undefined
  const focused = worked ? session!.at === undefined ? worked : { ...worked, workAt: session!.at } : null
  const current = focused ?? scheduled.find((task) => task.workAt! <= now && now < ends(task)) ?? null
  const busy = days.find((task) => task.busy && task.workAt! <= now && now < ends(task))
  const seen = new Set(current ? [current.id] : [])
  return {
    current,
    focused: !!focused,
    block: busy ? { id: busy.id, title: busy.title, start: busy.workAt!, end: ends(busy) } : plan.blocks.find((block) => block.start <= now && now < block.end) ?? null,
    upcoming: scheduled.filter((task) => task.workAt! > now && !seen.has(task.id) && !!seen.add(task.id)),
    missed: open.filter((task) => task.workAt !== null && ends(task) <= now && !(task.id === current?.id && task.workAt === current.workAt)).sort((a, b) => a.workAt! - b.workAt!),
    anytime: open.filter((task) => task.workAt === null && task.id !== current?.id),
    hasTasks: open.length > 0,
  }
}

/**
 * What starts next in the schedule after `now`, soonest first: tasks, busy time and coming days of repeating tasks, a week ahead.
 * Each task appears once; `except` leaves out the one being worked on.
 */
export function comingUp(plan: Plan, now: number, limit: number, except?: string): Task[] {
  return plan.tasks.filter((task) => task.id !== except && !task.doneAt && task.workAt !== null).flatMap((task) => {
    const workAt = task.workAt! > now ? task.workAt! : repeatsBetween(task, now + 1, now + 7 * 86_400_000, plan.tasks)[0]
    return workAt === undefined ? [] : [{ ...dayOf(task, workAt), workAt }]
  }).sort((a, b) => a.workAt - b.workAt).slice(0, limit)
}
/** The task to go on with after finishing one: the one due now, else the next one today, else one without a time. Not busy time or sleep. */
export function nextTask(plan: Plan, now: number): Task | null {
  const view = timeline(plan, now)
  const tonight = addDays(dayStart(now), 1)
  return [...(view.current ? [view.current] : []), ...view.upcoming.filter((task) => task.workAt! < tonight), ...view.anytime].find((task) => !isSleep(task)) ?? null
}
/** Later dates of a repeating task that fall in [from, to), after its current occurrence, without the days already ticked in `tasks`. */
export function repeatsBetween(task: Task, from: number, to: number, tasks: Task[] = []): number[] {
  if (!task.repeat || task.workAt === null || task.doneAt) return []
  const dates: number[] = []
  // Straight to the day before `from`: a task that is never ticked stays open on its first day, however long ago that was.
  const ahead = Math.round((dayStart(from) - dayStart(task.workAt)) / 86_400_000) - 1
  let at = ahead > 0 ? addDays(task.workAt, ahead) : task.workAt
  for (let i = 0; i < 400 && at < to; i++) {
    at = nextOccurrence(task.repeat, at, at)
    if (at >= from && at < to) dates.push(at)
  }
  if (!dates.length || (!tasks.length && !task.skips)) return dates
  const ticked = tickedDays(tasks, task.id)
  return dates.filter((date) => !ticked.has(dayStart(date)) && !isSkipped(task, date))
}
export const isSkipped = (task: Task, at: number) => !!task.skips?.some((skip) => dayStart(skip) === dayStart(at))
/** The occurrence an alert at `time` is about: the last one that had started by then, or the open one. */
export function occurrenceAt(task: Task, time: number, tasks: Task[]): number | null {
  return repeatsBetween(task, addDays(time, -60), time + 1, tasks).at(-1) ?? task.workAt
}
/** Completes a task. A repeating task moves to its next occurrence, today's at the earliest, with a fresh checklist instead of closing. */
export function completeTask(task: Task, now: number): Task {
  if (!task.repeat || task.workAt === null) return { ...task, doneAt: task.doneAt ?? now }
  const workAt = nextOccurrence(task.repeat, task.workAt, Math.max(dayStart(now) - 1, task.workAt))
  const { carried: _, ...rest } = task
  return { ...rest, doneAt: null, focusedSeconds: 0, workAt,
    dueAt: task.dueAt === null ? null : task.dueAt + (workAt - task.workAt),
    steps: task.steps.map((step) => ({ ...step, done: false })) }
}
function hashPart(id: string, at: number, part: number) {
  let hash = 0x811c9dc5 ^ part
  const text = part + id + at
  for (let i = 0; i < text.length; i++) { hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193); hash ^= hash >>> 15 }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
/** The same occurrence gets the same id on every device, so ticking it twice never leaves two copies. */
export function occurrenceId(id: string, at: number) {
  const out = [0, 1, 2, 3].map((part) => hashPart(id, at, part)).join('')
  return [out.slice(0, 8), out.slice(8, 12), '4' + out.slice(13, 16), '8' + out.slice(17, 20), out.slice(20)].join('-')
}
/** Remembered per item: working out an id is slow, and items are never changed in place. */
const copyChecks = new WeakMap<Task, Map<string, boolean>>()
/** Whether `item` is the ticked (or reopened) day of the repeating task `id`. */
export function isCopyOf(item: Task, id: string) {
  if (item.repeat || item.workAt === null) return false
  let checks = copyChecks.get(item)
  if (!checks) copyChecks.set(item, checks = new Map())
  let result = checks.get(id)
  if (result === undefined) checks.set(id, result = item.id.startsWith(hashPart(id, item.workAt, 0)) && item.id === occurrenceId(id, item.workAt))
  return result
}
/** The days of a repeating task that have a copy of their own. Matched by day, so a ticked day still counts after the task's time changed. */
const tickedDays = (tasks: Task[], id: string) => new Set(tasks.filter((item) => isCopyOf(item, id)).map((item) => dayStart(item.workAt!)))
/** Which item is going on at `now`, and how far through it is (0 to 1). Of several at once, the one that started last. */
export function runningAt(items: { from: number; to: number }[], now: number): { index: number; share: number } | null {
  let index = -1
  items.forEach((item, i) => { if (item.from <= now && now < item.to && (index < 0 || item.from >= items[index].from)) index = i })
  return index < 0 ? null : { index, share: (now - items[index].from) / (items[index].to - items[index].from) }
}
/**
 * `skips` holds three kinds of days, told apart by a millisecond that no planned time has: a skipped day at its planned time; a day
 * that was deleted or moved, one past its midnight, which is not shown; and a day that was missed before the schedule changed, two
 * past its planned minute, which stays on the plan as missed.
 */
const deletedDay = (at: number) => dayStart(at) + 1
const missedMark = (at: number) => Math.floor(at / 60_000) * 60_000 + 2
const isDeletedMark = (at: number) => at === deletedDay(at)
const isMissedMark = (at: number) => at % 60_000 === 2
/** The id of a day that was changed on its own: the same on every device, and traceable to its repeating task. */
const movedId = (id: string, mark: number) => occurrenceId('moved:' + id, mark)
const movedCache = new WeakMap<Task, Set<string>>()
/** Ids of the days of a task that were moved or changed on their own. */
function movedIds(task: Task) {
  let ids = movedCache.get(task)
  if (!ids) movedCache.set(task, ids = new Set((task.skips ?? []).filter(isDeletedMark).map((mark) => movedId(task.id, mark))))
  return ids
}
/** Days on which a repeating task has a record: its open day, every ticked day and every skipped day. */
function recordedDays(tasks: Task[], task: Task) {
  const days = new Map<number, 'open' | 'done' | 'skipped' | 'missed'>([[dayStart(task.workAt!), 'open']])
  for (const at of task.skips ?? []) days.set(dayStart(at), isMissedMark(at) ? 'missed' : 'skipped')
  // A one-off task with the same name counts for its day too, unless two repeating tasks share that name.
  const named = tasks.filter((item) => item.repeat && item.title === task.title).length < 2
  for (const item of tasks) if (!item.repeat && item.workAt !== null && ((named && item.title === task.title) || isCopyOf(item, task.id))) {
    const day = dayStart(item.workAt)
    // A day that was moved here doesn't stand in for this day's own turn, only for a turn that was itself moved away.
    if (movedIds(task).has(item.id) && days.get(day) !== 'skipped') continue
    if (isSkippedOnce(item)) { if (isCopyOf(item, task.id) || movedIds(task).has(item.id)) days.set(day, 'skipped') }
    else if (item.doneAt !== null) days.set(day, 'done')
    else if (!days.has(day)) days.set(day, 'open')
  }
  return days
}
const isDueOn = (repeat: Repeat, day: number) => repeat.every === 'day' || repeat.days.includes(new Date(day).getDay())
export type WeekDay = { day: number; state: 'done' | 'missed' | 'open' | 'off' }
/** How each repeating task went in the week (Monday to Sunday) containing `date`. Busy time and sleep are left out. */
export function weekProgress(tasks: Task[], date: number, now: number): { task: Task; days: WeekDay[]; done: number; due: number }[] {
  const monday = addDays(dayStart(date), -((new Date(date).getDay() + 6) % 7))
  const today = dayStart(now)
  return tasks.filter((task) => task.repeat && task.workAt !== null && !task.busy && !isSleep(task)).map((task) => {
    const recorded = recordedDays(tasks, task)
    const first = Math.min(...recorded.keys())
    const days = Array.from({ length: 7 }, (_, i): WeekDay => {
      const day = addDays(monday, i)
      if (recorded.get(day) === 'done') return { day, state: 'done' }
      if (recorded.get(day) === 'missed') return { day, state: 'missed' }
      if (recorded.get(day) === 'skipped') return { day, state: 'off' }
      if (day < first || !isDueOn(task.repeat!, day)) return { day, state: 'off' }
      return { day, state: day < today ? 'missed' : 'open' }
    })
    return { task, days, done: days.filter((item) => item.state === 'done').length, due: days.filter((item) => item.state !== 'off').length }
  }).filter((week) => week.due > 0)
}
/** The next free stretch between `from` and that day's sleep (11 PM without one) that fits `task`; null when there is none. */
function freeOn(plan: Plan, task: Task, from: number): number | null {
  const midnight = addDays(dayStart(from), 1)
  const length = task.minutes * 60_000
  // From the day before, for something that runs past midnight.
  const early = addDays(dayStart(from), -1)
  const taken = [...plan.blocks.map((block) => ({ from: block.start, to: block.end })),
    ...plan.tasks.filter((item) => item.id !== task.id && !item.doneAt && item.workAt !== null)
      .flatMap((item) => [item.workAt!, ...repeatsBetween(item, early, midnight, plan.tasks)].map((at) => ({ from: at, to: at + item.minutes * 60_000 })))]
    .filter((span) => span.to > from && span.from < midnight).sort((a, b) => a.from - b.from)
  const sleeps = plan.tasks.filter((item) => isSleep(item) && item.workAt !== null)
    .flatMap((item) => [item.workAt!, ...repeatsBetween(item, early, midnight, plan.tasks)]).filter((at) => at > from && at < midnight)
  const end = sleeps.length ? Math.min(...sleeps) : new Date(from).setHours(23, 0, 0, 0)
  const step = 5 * 60_000
  let at = Math.ceil(from / step) * step
  for (const span of taken) if (span.from < at + length && span.to > at) at = Math.ceil(span.to / step) * step
  return at + length <= end ? at : null
}
/** The next free stretch today that fits `task`, from now until sleep; null when there is none. */
export const freeToday = (plan: Plan, task: Task, now: number) => freeOn(plan, task, now)
/** Later days are filled from this hour. */
const morningHour = 8

/** Something missed that can be planned again: a one-off task, or the last missed day (`at`) of a repeating one. */
export type Missed = { task: Task; at: number; /** Today has a turn of its own, so making this one up is optional. */ optional: boolean }
/** Open work whose time is over, most urgent first. A repeating task is listed for its last turn only. */
export function missedWork(plan: Plan, now: number): Missed[] {
  const today = dayStart(now), tonight = addDays(today, 1)
  const over = (task: Task, at: number) => at + task.minutes * 60_000 <= now
  return plan.tasks.flatMap((task): Missed[] => {
    if (task.busy || isSleep(task) || task.workAt === null || task.doneAt !== null || plan.session?.taskId === task.id) return []
    if (!task.repeat) return over(task, task.workAt) ? [{ task, at: task.workAt, optional: false }] : []
    // Only its last turn: older missed days of a daily task are not worth piling up.
    const week = addDays(today, -7)
    const turns = [task.workAt, ...repeatsBetween(task, today, tonight, plan.tasks), ...unrecorded(plan.tasks, task, week, today).map((item) => item.at)]
    for (let day = today; day >= week; day = addDays(day, -1)) {
      const at = turns.find((turn) => dayStart(turn) === day) ?? onDay(task.workAt, day)
      if (!isDueOn(task.repeat, day) || !over(task, at)) continue
      return turns.includes(at) ? [{ task, at, optional: day < today && isDueOn(task.repeat, today) }] : []
    }
    return []
  }).sort((a, b) => (a.task.dueAt ?? Infinity) - (b.task.dueAt ?? Infinity) || Number(a.optional) - Number(b.optional) || a.at - b.at)
}
/**
 * A free time for each item, one after another, today first and then the coming week; null when nothing fits. Times in `picked`
 * were chosen by the person: they stay, and the others go around them.
 */
export function fitMissed(plan: Plan, items: Missed[], now: number, picked: (number | undefined)[] = []): (number | null)[] {
  // Their old times are over, so only the new places count as taken.
  let filled: Plan = { ...plan, tasks: [...plan.tasks, ...items.flatMap(({ task }, i) => picked[i] === undefined ? []
    : [{ ...task, id: 'picked' + i, workAt: picked[i]!, repeat: undefined, doneAt: null }])] }
  return items.map(({ task }, i) => {
    if (picked[i] !== undefined) return picked[i]!
    for (let day = 0; day < 7; day++) {
      const from = day ? new Date(addDays(now, day)).setHours(morningHour, 0, 0, 0) : now
      const place: Task = { ...task, id: 'place', workAt: from, repeat: undefined, doneAt: null }
      const at = freeOn(filled, place, from)
      if (at === null) continue
      filled = { ...filled, tasks: [...filled.tasks, { ...place, id: 'taken', workAt: at }] }
      return at
    }
    return null
  })
}
/** What is already planned at some point of [at, at + minutes), or null when that time is free. */
export function plannedAt(plan: Plan, at: number, minutes: number): string | null {
  const end = at + minutes * 60_000
  const clash = plan.tasks.find((task) => !task.doneAt && task.workAt !== null
    && [task.workAt, ...repeatsBetween(task, addDays(dayStart(at), -1), end, plan.tasks)].some((start) => start < end && start + task.minutes * 60_000 > at))
  return clash?.title ?? plan.blocks.find((block) => block.start < end && block.end > at)?.title ?? null
}
/** Moves missed work to its new times. A repeating task only has that one day moved. */
export function placeMissed(tasks: Task[], moves: { task: Task; at: number; to: number }[], newId: () => string, now: number): Task[] {
  return moves.reduce((list, { task, at, to }) => {
    const saved = list.find((item) => item.id === task.id)
    if (!saved || saved.doneAt !== null) return list
    if (!saved.repeat) return list.map((item) => item === saved ? { ...item, workAt: to } : item)
    return moveDay(list, saved.id, at, { ...dayOf(saved, at), id: newId(), workAt: to }, now)
  }, tasks)
}
/** Items taken away by an undo; they were never really there, so they don't belong in Recently deleted. */
const unmade = new WeakSet<object>()
/** A task as text, whatever order its fields are in: syncing puts them in an order of its own. */
const plain = (task: Task) => JSON.stringify(Object.entries(task).filter(([, value]) => value !== undefined).sort(([a], [b]) => a < b ? -1 : 1))
/** Takes back a change to several tasks: whatever is still as the change left it goes back to how it was before. */
export function revertTasks(latest: Task[], before: Task[], after: Task[]): Task[] {
  const old = new Map(before.map((task) => [task.id, task])), made = new Map(after.map((task) => [task.id, task]))
  return latest.flatMap((task) => {
    const change = made.get(task.id), was = old.get(task.id)
    if (!change || change === was || plain(change) !== plain(task)) return [task]
    if (!was) unmade.add(task)
    return was ? [was] : []
  })
}

/**
 * Days in [from, to) when a repeating task was due but never ticked. Only days that are over count, starting from its first
 * known occurrence. Worked out from the schedule and the done copies, so nothing extra is stored.
 */
export function missedRepeats(tasks: Task[], from: number, to: number, now: number): { task: Task; at: number }[] {
  const end = Math.min(to, dayStart(now))
  return from >= end ? [] : tasks.filter((task) => !task.busy).flatMap((task) => unrecorded(tasks, task, from, end))
}
/** Past days of repeating busy time before its open day. They were held whether or not anything was ticked, so they stay on the plan. */
export function pastBusy(tasks: Task[], from: number, to: number, now: number): { task: Task; at: number }[] {
  return tasks.filter((task) => task.busy).flatMap((task) =>
    unrecorded(tasks, task, from, Math.min(to, dayStart(now), task.repeat ? dayStart(task.workAt!) : Infinity)))
}
/** Days in [from, end) that were due without any record, and the days kept as missed when the schedule changed. */
function unrecorded(tasks: Task[], task: Task, from: number, end: number) {
  const { repeat, workAt, skips } = task
  if (from >= end || !(repeat || skips?.some(isMissedMark))) return []
  const found: { task: Task; at: number }[] = []
  const days = recordedDays(tasks, task)
  const ticked = tickedDays(tasks, task.id)
  for (const mark of skips ?? []) if (isMissedMark(mark) && mark >= from && mark < end && days.get(dayStart(mark)) === 'missed' && !ticked.has(dayStart(mark))) found.push({ task, at: mark - 2 })
  if (repeat) for (let day = Math.max(dayStart(from), Math.min(...days.keys())); day < end; day = addDays(day, 1)) {
    if (!days.has(day) && isDueOn(repeat, day)) found.push({ task, at: onDay(workAt!, day) })
  }
  return found
}
/** The clock time of `at` on another day. */
const onDay = (at: number, day: number) => { const time = new Date(at); return new Date(day).setHours(time.getHours(), time.getMinutes(), 0, 0) }
/** A task that is simply sleep ("Sleep", "Sleep early"), not one that mentions it ("Sleep study notes"). It shows the cat and ticks itself. */
export const isSleep = (task: Pick<Task, 'title'>) => /^\W*(go to )?sleep(ing)?( (time|early|well))?\W*$/i.test(task.title)
/**
 * Completes a task in the list. A finished day of a repeating task stays behind as a done task of its own. `at` picks which
 * day was ticked (the open one when omitted): days can be ticked late and in any order, and a second tap changes nothing.
 */
export function completeInList(tasks: Task[], id: string, now: number, at?: number): Task[] {
  const task = tasks.find((item) => item.id === id)
  if (!task || task.doneAt !== null) return tasks
  if (!task.repeat || task.workAt === null) return tasks.map((item) => item.id === id ? completeTask(task, now) : item)
  const day = at ?? task.workAt
  const finishedId = occurrenceId(id, day)
  if (day !== task.workAt && tasks.some((item) => item.doneAt !== null && isCopyOf(item, id) && dayStart(item.workAt!) === dayStart(day))) return tasks
  const { repeat: _repeat, reminders: _, remindBefore: __, skips: ___, ...rest } = task
  // Work recorded so far belongs to the open day; another day starts clean.
  const finished: Task = { ...rest, id: finishedId, workAt: day, doneAt: now, dueAt: task.dueAt === null ? null : task.dueAt + (day - task.workAt),
    ...(day === task.workAt ? {} : { focusedSeconds: 0, steps: task.steps.map((step) => ({ ...step, done: false })) }) }
  const others = tasks.filter((item) => item.id !== finishedId)
  if (day !== task.workAt) return [...others, finished]
  return [...others.map((item) => item.id === id ? advance(others, task, now) : item), finished]
}
/**
 * Another day than the open one, opened on its own so that ticked steps and focus time belong to that day alone. It is the copy
 * that ticking the day would make, only still open. Returns the list as it was, and no day, when that day is already closed.
 */
export function openDay(tasks: Task[], id: string, at: number): { tasks: Task[]; day: Task | null } {
  const task = tasks.find((item) => item.id === id)
  if (!task) return { tasks, day: null }
  if (!task.repeat || task.workAt === null || dayStart(at) === dayStart(task.workAt)) return { tasks, day: task }
  const made = tasks.find((item) => isCopyOf(item, id) && dayStart(item.workAt!) === dayStart(at))
  if (made) return { tasks, day: made.doneAt === null ? made : null }
  const { repeat: _, skips: __, ...rest } = dayOf(task, at)
  const day: Task = { ...rest, id: occurrenceId(id, at) }
  return { tasks: [...tasks, day], day }
}
/** A repeating task moved on from its open day, past any day that was already ticked or skipped. */
function advance(tasks: Task[], task: Task, now: number): Task {
  let next = completeTask(task, now)
  const ticked = tickedDays(tasks, task.id)
  for (let i = 0; i < 400 && (ticked.has(dayStart(next.workAt!)) || isSkipped(task, next.workAt!)); i++) {
    const workAt = nextOccurrence(task.repeat!, next.workAt!, next.workAt!)
    next = { ...next, workAt, dueAt: next.dueAt === null ? null : next.dueAt + (workAt - next.workAt!) }
  }
  return next
}
/** Leaves out one day of a repeating task: it stays in Plan and Calendar marked as skipped, without reminders and never as missed. */
export function skipDay(tasks: Task[], id: string, at: number, now: number): Task[] {
  const task = tasks.find((item) => item.id === id)
  if (!task?.repeat || task.workAt === null || isSkipped(task, at)) return tasks
  const skipped = { ...task, skips: [...(task.skips ?? []), at].sort((a, b) => a - b).slice(-skipLimit) }
  const others = tasks.filter((item) => item.id !== id)
  return tasks.map((item) => item.id !== id ? item : dayStart(at) === dayStart(task.workAt!) ? advance(others, skipped, now) : skipped)
}
/**
 * A task that happens once and was skipped: closed like a finished one, so nothing reminds of it or calls it missed, with its own
 * time (or, without one, the moment it was closed) among its `skips`.
 */
export const isSkippedOnce = (task: Task) => !task.repeat && task.doneAt !== null && !!task.skips?.includes(task.workAt ?? task.doneAt)
/** Really finished, not skipped. */
export const isFinished = (task: Task) => task.doneAt !== null && !isSkippedOnce(task)
/** Skips a task that happens once: it stays where it is, marked as skipped. */
export function skipOnce(tasks: Task[], id: string, now: number): Task[] {
  // Whole seconds, so the moment is never taken for one of the other marks in `skips`.
  const doneAt = now - now % 1000
  return tasks.map((task) => task.id !== id || task.repeat || task.doneAt !== null ? task
    : { ...task, doneAt, skips: [...(task.skips ?? []).filter((at) => at !== (task.workAt ?? doneAt)), task.workAt ?? doneAt].sort((a, b) => a - b).slice(-skipLimit) })
}
/** A finished or skipped task as an open one again. */
export function reopen(task: Task): Task {
  if (!isSkippedOnce(task)) return { ...task, doneAt: null }
  const { skips, ...rest } = task
  const left = skips!.filter((at) => at !== (task.workAt ?? task.doneAt))
  return { ...rest, doneAt: null, ...(left.length ? { skips: left } : {}) }
}
export const unskip = (task: Task, at: number): Task => {
  const { skips, ...rest } = task
  const left = (skips ?? []).filter((skip) => dayStart(skip) !== dayStart(at))
  return left.length ? { ...rest, skips: left } : rest
}
/** Skipped days in [from, to), at the time they were planned for. A task that no longer repeats keeps the ones it had. */
export function skippedDays(tasks: Task[], from: number, to: number): { task: Task; at: number }[] {
  return tasks.flatMap((task) => {
    // The moment a task without a time was skipped is not a day it was planned for.
    const moment = task.workAt === null && isSkippedOnce(task) ? task.doneAt : null
    const shown = (task.skips ?? []).filter((at) => at >= from && at < to && at !== moment && !isDeletedMark(at) && !isMissedMark(at))
    if (!shown.length) return []
    const ticked = tickedDays(tasks, task.id)
    return shown.filter((at) => !ticked.has(dayStart(at))).map((at) => ({ task, at }))
  })
}
/** Brings a skipped day back as an open one, at the task's current time. A day before the task's open day becomes the open day again. */
export function bringBackDay(tasks: Task[], id: string, at: number): Task[] {
  return tasks.map((task) => {
    if (task.id !== id || !task.repeat || task.workAt === null || !isSkipped(task, at)) return task
    const back = unskip(task, at), workAt = onDay(task.workAt, at)
    return workAt < task.workAt ? { ...back, workAt, dueAt: task.dueAt === null ? null : task.dueAt - (task.workAt - workAt) } : back
  })
}
/** A repeating task as it is on one of its days: that day's time and deadline. Other days than the open one have no focus time and no ticked steps yet. */
export const dayOf = (task: Task, at: number): Task => !task.repeat || task.workAt === null || at === task.workAt ? task
  : { ...task, workAt: at, dueAt: task.dueAt === null ? null : task.dueAt + (at - task.workAt), focusedSeconds: 0,
    steps: task.steps.some((step) => step.done) ? task.steps.map((step) => ({ ...step, done: false })) : task.steps }
/** Changes one day of a repeating task: `value` (with an id of its own) takes that day's place, and the other days stay as they are. */
export function moveDay(tasks: Task[], id: string, at: number, value: Task, now: number): Task[] {
  const { repeat: _, skips: __, ...rest } = value
  const known = movedId(id, deletedDay(at))
  const once: Task = { ...rest, id: tasks.some((item) => item.id === known) ? value.id : known }
  const open = tasks.map((item) => item.id === id && isSkipped(item, at) ? unskip(item, at) : item)
  return [...skipDay(open, id, deletedDay(at), now), once]
}
/** `next` for every day of the repeating task `saved`, seen from its day `day`: only a new time moves with it, a new date starts it from there. */
export function wholeSeries(saved: Task, day: number, next: Task): Task {
  if (!saved.repeat || saved.workAt === null || next.workAt === null || !next.repeat || dayStart(next.workAt) !== dayStart(day) || day === saved.workAt) return next
  const workAt = onDay(next.workAt, saved.workAt)
  return { ...next, workAt, dueAt: next.dueAt === null ? null : next.dueAt + (workAt - next.workAt) }
}
/**
 * Saves a changed repeating task without losing days: past days keep what they were (missed under the old schedule stays missed),
 * and days left out by a later start stay on the plan as skipped.
 */
export function saveSeries(tasks: Task[], saved: Task, next: Task, now: number): Task {
  if (!saved.repeat || saved.workAt === null || next.workAt === null) return next
  const today = dayStart(now), marks: number[] = []
  const changed = JSON.stringify(saved.repeat) !== JSON.stringify(next.repeat)
  const others = tasks.map((item) => item.id === saved.id ? saved : item)
  let { workAt, dueAt } = next
  // The open day's weekday was taken out: go to the first day that is still in.
  if (changed && next.repeat && dayStart(workAt) === dayStart(saved.workAt) && !isDueOn(next.repeat, workAt)) {
    workAt = nextOccurrence(next.repeat, workAt, Math.max(workAt, today - 1))
    if (dueAt !== null) dueAt += workAt - next.workAt
  }
  const oldDay = dayStart(saved.workAt), newDay = dayStart(workAt)
  const recorded = recordedDays(others, saved)
  if (changed) {
    const missed = unrecorded(others, saved, 0, today)
    marks.push(...missed.map(({ at }) => missedMark(at)))
    // Weekdays that are new now were not due back then.
    if (next.repeat) {
      const known = new Set([...recorded.keys(), ...missed.map(({ at }) => dayStart(at))])
      for (let day = Math.max(Math.min(...recorded.keys()), addDays(today, -skipLimit)); day < today; day = addDays(day, 1))
        if (!known.has(day) && isDueOn(next.repeat, day) && day !== newDay) marks.push(deletedDay(day))
    }
  }
  if (oldDay !== newDay && oldDay < today) marks.push(missedMark(saved.workAt))
  if (!changed) for (let day = Math.max(oldDay, today), i = 0; day < newDay && i < skipLimit; day = addDays(day, 1), i++)
    if (isDueOn(saved.repeat, day) && (day === oldDay || !recorded.has(day))) marks.push(onDay(saved.workAt, day))
  const kept = (next.skips ?? []).filter((at) => dayStart(at) !== newDay)
  const days = new Set(kept.map(dayStart))
  const skips = [...kept, ...marks.filter((at) => dayStart(at) !== newDay && !days.has(dayStart(at)))].sort((a, b) => a - b).slice(-skipLimit)
  const { skips: _, ...rest } = next
  return { ...rest, workAt, dueAt, ...(skips.length ? { skips } : {}) }
}
/** Takes back a skip made a moment ago; `before` is the task as it was. */
export function undoSkip(tasks: Task[], before: Task, at: number): Task[] {
  return tasks.map((item) => item.id !== before.id ? item
    : before.workAt !== null && dayStart(before.workAt) === dayStart(at)
      ? { ...unskip(item, at), workAt: before.workAt, dueAt: before.dueAt, steps: before.steps, focusedSeconds: before.focusedSeconds }
      : unskip(item, at))
}
/** The repeating task that `copy` is a ticked day of. */
const seriesOf = (tasks: Task[], copy: Task) => copy.repeat || copy.workAt === null ? undefined
  : tasks.find((item) => item.repeat && isCopyOf(copy, item.id))
/** The id that notes of `task` are linked to: the repeating task itself for one of its ticked or moved days. */
export const noteTaskId = (tasks: Task[], task: Task) => (task.repeat ? undefined : tasks.find((item) => item !== task && (isCopyOf(task, item.id) || movedIds(item).has(task.id))))?.id ?? task.id
/** Ids of every task a note is linked to. */
export const noteTasks = (note: Pick<Note, 'taskId' | 'alsoTasks'>): string[] => [...(note.taskId ? [note.taskId] : []), ...(note.alsoTasks ?? [])]
/** `note` linked to exactly these tasks. */
export function withTasks(note: Note, ids: string[]): Note {
  const { taskId: _, alsoTasks: __, ...rest } = note
  const [first, ...others] = [...new Set(ids)]
  return { ...rest, ...(first ? { taskId: first } : {}), ...(others.length ? { alsoTasks: others } : {}) }
}
/** Notes linked to a task, starred ones and then the newest first. A revision also has the notes of its topic and of the topic's other revisions. */
export const notesOf = (plan: Plan, task: Task) => {
  const ids = new Set([noteTaskId(plan.tasks, task)])
  const { count, topic } = revisionOf(task.title)
  if (count) for (const other of plan.tasks) if (revisionOf(other.title).topic === topic) ids.add(noteTaskId(plan.tasks, other))
  return starredFirst(plan.notes.filter((note) => noteTasks(note).some((id) => ids.has(id))).sort((a, b) => b.updatedAt - a.updatedAt))
}
/** Links and unlinks notes of one task; the notes themselves stay as they are. */
export const linkNotes = (notes: Note[], taskId: string, linked: Set<string>, unlinked: Set<string>) => notes.map((note) => {
  const ids = noteTasks(note)
  if (linked.has(note.id) && !ids.includes(taskId) && ids.length < noteLinkLimit) return withTasks(note, [...ids, taskId])
  return unlinked.has(note.id) && ids.includes(taskId) ? withTasks(note, ids.filter((id) => id !== taskId)) : note
})
/** Tasks a note can be linked to: open ones, each repeating task once, soonest first. With a search, finished ones too. */
export const linkableTasks = (tasks: Task[], finished: boolean) => tasks.filter((task) => !isSleep(task) && noteTaskId(tasks, task) === task.id && (finished || task.doneAt === null))
  .sort((a, b) => Number(a.doneAt !== null) - Number(b.doneAt !== null) || (a.workAt ?? Infinity) - (b.workAt ?? Infinity))
/** Deletes a task. A deleted ticked day stays left out, instead of coming back as missed. */
export function deleteInList(tasks: Task[], id: string, now: number): Task[] {
  const task = tasks.find((item) => item.id === id)
  if (!task) return tasks
  const series = seriesOf(tasks, task)
  // Deleting every day takes days that were moved or opened on their own along; days that were done stay.
  const own = (item: Task) => task.repeat && item.doneAt === null && (isCopyOf(item, id) || movedIds(task).has(item.id))
  const left = tasks.filter((item) => item.id !== id && !own(item))
  return series ? skipDay(left, series.id, deletedDay(task.workAt!), now) : left
}
/**
 * Puts right what another app can leave behind: a repeating task marked done as a whole (it would never come back) or still
 * open on a day that is already ticked or skipped. Returns the same list when there is nothing to fix.
 */
export function healRepeats(tasks: Task[], now: number): Task[] {
  let healed = tasks
  for (const task of tasks) {
    if (!task.repeat || task.workAt === null) continue
    if (task.doneAt !== null) {
      healed = completeInList(healed.map((item) => item.id === task.id ? { ...item, doneAt: null } : item), task.id, task.doneAt, task.workAt)
    } else if (isSkipped(task, task.workAt) || healed.some((item) => item.doneAt !== null && isCopyOf(item, task.id) && dayStart(item.workAt!) === dayStart(task.workAt!))) {
      const others = healed.filter((item) => item.id !== task.id)
      healed = healed.map((item) => item.id === task.id ? advance(others, item, now) : item)
    }
  }
  return healed
}
const trashDays = 30, trashSize = 100
/** `after` with whatever was deleted since `before` kept in its trash. Unticking removes a done copy too; that is not a deletion. */
export function withTrash(before: Plan, after: Plan, now: number): Plan {
  const has = (list: { id: string }[]) => { const ids = new Set(list.map((item) => item.id)); return (id: string) => ids.has(id) }
  const old = after.trash ?? before.trash ?? []
  const task = has(after.tasks), note = has(after.notes)
  const gone: Trashed[] = []
  if (after.tasks !== before.tasks) for (const value of before.tasks) {
    if (task(value.id) || unmade.has(value)) continue
    const series = seriesOf(after.tasks, value)
    if (!series || isSkipped(series, value.workAt!)) gone.push({ kind: 'task', value, at: now })
  }
  if (after.notes !== before.notes) for (const value of before.notes) if (!note(value.id)) gone.push({ kind: 'note', value, at: now })
  const kept = old.filter((item) => item.at > now - trashDays * 86_400_000 && !(item.kind === 'task' ? task : note)(item.value.id)
    && !gone.some((other) => other.value.id === item.value.id))
  if (!gone.length && kept.length === old.length) return after
  return { ...after, trash: [...gone, ...kept].slice(0, trashSize) }
}
/** `after` without snoozed alerts for work that was ticked, skipped, moved or deleted since `before`. */
export function dropSnoozes(before: Plan, after: Plan, now: number): Plan {
  if (!after.snoozes || after.tasks === before.tasks) return after
  const old = new Map(before.tasks.map((task) => [task.id, task])), latest = new Map(after.tasks.map((task) => [task.id, task]))
  const today = dayStart(now)
  const kept = Object.entries(after.snoozes).filter(([id]) => {
    const was = old.get(id), is = latest.get(id)
    if (!is || is.doneAt !== null) return false
    if (!was || was === is && !is.repeat) return true
    return was.workAt === is.workAt && isSkipped(was, now) === isSkipped(is, now) && tickedDays(before.tasks, id).has(today) === tickedDays(after.tasks, id).has(today)
  })
  return kept.length === Object.keys(after.snoozes).length ? after : { ...after, snoozes: Object.fromEntries(kept) }
}
/** What every change to the plan goes through: snoozes of finished work end, and deleted items go to the trash. */
export const settle = (before: Plan, after: Plan, now: number) => withTrash(before, dropSnoozes(before, after, now), now)
/** Brings a deleted task or note back as it was. */
export function restoreDeleted(plan: Plan, id: string): Plan {
  const item = plan.trash?.find((entry) => entry.value.id === id)
  if (!item) return plan
  const trash = plan.trash!.filter((entry) => entry !== item)
  if (item.kind === 'note') return { ...plan, trash, notes: [item.value, ...plan.notes.filter((note) => note.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt) }
  const others = plan.tasks.filter((task) => task.id !== id)
  const whole = item.value
  if (whole.repeat) {
    // The days that went with it come back with it.
    const along = trash.flatMap((entry) => entry.kind === 'task' && entry.at === item.at && (isCopyOf(entry.value, id) || movedIds(whole).has(entry.value.id)) ? [entry] : [])
    return { ...plan, trash: trash.filter((entry) => !along.some((other) => other === entry)), tasks: [...others, whole, ...along.map((entry) => entry.value)] }
  }
  const series = seriesOf(others, item.value)
  return { ...plan, trash, tasks: [...others.map((task) => task === series ? unskip(task, item.value.workAt!) : task), item.value] }
}
/** Takes back a tick made a moment ago. `before` is the task as it was; the ticked day of a repeating task opens again. */
export function undoTick(tasks: Task[], before: Task, at: number | null): Task[] {
  if (!before.repeat || before.workAt === null || at === null) return tasks.map((item) => item.id === before.id ? reopen(item) : item)
  const finishedId = occurrenceId(before.id, at)
  const finished = tasks.find((item) => item.id === finishedId)
  if (!finished) return tasks
  const series = tasks.find((item) => item.id === before.id)
  if (!series?.repeat || series.workAt === null) return tasks.map((item) => item === finished ? reopen(item) : item)
  // Only the tick is taken back: a new name, time or colour given since then stays.
  const workAt = onDay(series.workAt, before.workAt), ticked = new Map(before.steps.map((step) => [step.id, step.done]))
  return tasks.filter((item) => item.id !== finishedId).map((item) => item.id !== before.id || at !== before.workAt ? item : { ...item, workAt,
    dueAt: item.dueAt === null ? null : item.dueAt - (item.workAt! - workAt), focusedSeconds: finished.focusedSeconds,
    steps: item.steps.map((step) => ({ ...step, done: ticked.get(step.id) ?? step.done })) })
}
/** Ticks every sleep whose end has passed, at the time it ended. Returns the same plan when there is nothing to tick. */
export function tickSleep(plan: Plan, now: number): Plan {
  let tasks = plan.tasks
  for (const { id } of plan.tasks.filter(isSleep)) {
    if (plan.session?.taskId === id) continue
    // A daily sleep may have several nights to catch up on.
    for (let i = 0; i < 400; i++) {
      const task = tasks.find((item) => item.id === id)!
      if (task.doneAt !== null || task.workAt === null) break
      const end = task.workAt + task.minutes * 60_000
      if (end > now) break
      tasks = completeInList(tasks, id, end)
    }
  }
  return tasks === plan.tasks ? plan : { ...plan, tasks }
}
/** Ends the focus session and records its focus time (breaks don't count); `complete` ticks the task as well. */
export function finishSession(plan: Plan, now: number, complete: boolean): Plan {
  const session = plan.session
  if (!session) return plan
  const elapsed = focusedIn(session, now)
  const worked = plan.tasks.find((task) => task.id === session.taskId)
  const at = session.at
  if (worked?.repeat && worked.workAt !== null && at !== undefined && dayStart(at) !== dayStart(worked.workAt)) {
    // Another day than the open one: the time and the ticked steps belong to that day, and the open day starts clean.
    const fresh = (task: Task) => ({ ...task, steps: task.steps.map((step) => ({ ...step, done: false })) })
    const copy = plan.tasks.find((task) => isCopyOf(task, worked.id) && dayStart(task.workAt!) === dayStart(at))
    // Ticked meanwhile on another device: that day only gets its focus time, and no other day is ticked.
    if (copy) return { ...plan, session: null, tasks: plan.tasks.map((task) => task === copy
      ? { ...task, focusedSeconds: task.focusedSeconds + elapsed, doneAt: task.doneAt ?? (complete ? now : null) } : task) }
    if (!complete && elapsed < 60) return { ...plan, session: null }
    const ticked = completeInList(plan.tasks, worked.id, now, at), id = occurrenceId(worked.id, at)
    return { ...plan, session: null, tasks: ticked.map((task) => task.id === worked.id ? fresh(task) : task.id !== id ? task
      : { ...task, focusedSeconds: elapsed, steps: worked.steps, doneAt: complete ? now : null, ...(!complete && worked.reminders ? { reminders: worked.reminders } : {}) }) }
  }
  const tasks = plan.tasks.map((task) => task.id === session.taskId ? { ...task, focusedSeconds: task.focusedSeconds + elapsed } : task)
  return { ...plan, session: null, tasks: complete ? completeInList(tasks, session.taskId, now) : tasks }
}
/** Work that started before today and is still going on, like a late shift or sleep after midnight. */
export function stillRunning(tasks: Task[], now: number): { task: Task; at: number }[] {
  const today = dayStart(now), yesterday = addDays(today, -1)
  return tasks.filter((task) => task.workAt !== null && task.doneAt === null)
    .flatMap((task) => [task.workAt!, ...repeatsBetween(task, yesterday, today, tasks)].filter((at) => at < today && at + task.minutes * 60_000 > now).map((at) => ({ task, at })))
}
/** Tasks and notes of a backup that are no longer in the plan. */
export function missingFrom(plan: Plan, saved: { tasks: Task[]; notes: Note[] }) {
  const ids = new Set([...plan.tasks, ...plan.notes].map((item) => item.id))
  // A day that was unticked since is not missing: its repeating task still has it. Only a deleted day is.
  const unticked = (task: Task) => { const series = seriesOf(plan.tasks, task); return !!series && !isSkipped(series, task.workAt!) }
  return { tasks: saved.tasks.filter((task) => !ids.has(task.id) && !unticked(task)), notes: saved.notes.filter((note) => !ids.has(note.id)) }
}
/** Adds back what a backup has and the plan doesn't. Nothing that is there now is changed. */
export function restoreMissing(plan: Plan, saved: { tasks: Task[]; notes: Note[] }): Plan {
  const { tasks, notes } = missingFrom(plan, saved)
  let list = [...plan.tasks, ...tasks]
  // A ticked day that was deleted is shown again.
  for (const task of tasks) {
    const series = seriesOf(list, task)
    if (series) list = list.map((item) => item === series ? unskip(item, task.workAt!) : item)
  }
  return { ...plan, tasks: list, notes: [...plan.notes, ...notes].sort((a, b) => b.updatedAt - a.updatedAt) }
}
/** The timer for a new session, with this person's breaks when they are on. */
export const startTimer = (plan: Plan, timer: ReturnType<typeof focusFromNow>, now: number) => withRounds(timer, plan.pomodoro?.on ? plan.pomodoro : null, now)
/** Moves a session on to the round it should be in by now. */
export const advanceSession = (plan: Plan, now: number): Plan => {
  const session = plan.session && sessionAt(plan.session, now)
  return session === plan.session ? plan : { ...plan, session }
}
/** A weekly task whose date is not one of its weekdays starts on the first one that is. */
export function alignRepeat(task: Task): Task {
  if (task.repeat?.every !== 'week' || task.workAt === null || isDueOn(task.repeat, task.workAt)) return task
  const workAt = nextOccurrence(task.repeat, task.workAt, task.workAt)
  return { ...task, workAt, dueAt: task.dueAt === null ? null : task.dueAt + (workAt - task.workAt) }
}
/** Two edits of one checklist put together step by step; undefined when both changed the same step in different ways. */
export function joinSteps(base: Task['steps'], mine: Task['steps'], theirs: Task['steps']): Task['steps'] | undefined {
  const byId = (steps: Task['steps']) => new Map(steps.map((step) => [step.id, step]))
  const old = byId(base), here = byId(mine), there = byId(theirs)
  const same = (a: Task['steps'][number], b: Task['steps'][number]) => a.title === b.title && a.done === b.done
  const joined: Task['steps'] = []
  for (const step of theirs) {
    const was = old.get(step.id), my = here.get(step.id)
    if (!was) { joined.push(step); continue }
    if (!my) { if (same(was, step)) continue; return }
    if (my.title !== was.title && step.title !== was.title && my.title !== step.title) return
    joined.push({ id: step.id, title: my.title !== was.title ? my.title : step.title, done: my.done !== was.done ? my.done : step.done })
  }
  for (const step of mine) if (!there.has(step.id)) {
    const was = old.get(step.id)
    if (!was) joined.push(step)
    else if (!same(was, step)) return
  }
  return joined
}
/** What was changed here (`mine`, starting from `base`) put on top of a version that changed elsewhere meanwhile (`theirs`). */
export function rebase<T extends object>(base: T, mine: T, theirs: T): T {
  const b = base as Record<string, unknown>, m = mine as Record<string, unknown>, t = theirs as Record<string, unknown>
  const result: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(t), ...Object.keys(m)])) {
    const value = JSON.stringify(m[key]) === JSON.stringify(b[key]) ? t[key]
      : key === 'steps' && b.steps && t.steps ? joinSteps(b.steps as Task['steps'], m.steps as Task['steps'], t.steps as Task['steps']) ?? m.steps : m[key]
    if (value !== undefined) result[key] = value
  }
  return result as T
}
/** Everything to do on a day: planned tasks and the repeating tasks due then. Busy time and sleep are not work. */
export function tasksOn(plan: Plan, day: number): { task: Task; at: number }[] {
  const from = dayStart(day), to = addDays(from, 1)
  return plan.tasks.filter((task) => !task.busy && !isSleep(task) && task.workAt !== null)
    .flatMap((task) => [...(task.workAt! >= from && task.workAt! < to ? [task.workAt!] : []), ...repeatsBetween(task, from, to, plan.tasks)].map((at) => ({ task, at })))
    .sort((a, b) => a.at - b.at)
}

/** A month as rows of seven days starting on Monday; null for the places outside the month. */
export function monthDays(month: number): (number | null)[] {
  const date = new Date(month), year = date.getFullYear(), index = date.getMonth()
  const before = (new Date(year, index, 1).getDay() + 6) % 7, length = new Date(year, index + 1, 0).getDate()
  return Array.from({ length: Math.ceil((before + length) / 7) * 7 }, (_, i) => i < before || i >= before + length ? null : new Date(year, index, i - before + 1).getTime())
}
/** Colours of the one-off tasks and deadlines on each day of a month. The ticked days of repeating tasks are left out, like the tasks themselves. */
export function monthMarks(tasks: Task[], month: number): Map<number, TaskColor[]> {
  const date = new Date(month), from = new Date(date.getFullYear(), date.getMonth(), 1).getTime(), to = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime()
  const repeating = tasks.filter((task) => task.repeat)
  const marks = new Map<number, TaskColor[]>()
  for (const task of tasks) {
    if (task.repeat) continue
    const days = new Set([task.workAt, task.dueAt].filter((at) => at !== null && at >= from && at < to).map((at) => dayStart(at!)))
    if (!days.size || repeating.some((item) => isCopyOf(task, item.id))) continue
    for (const day of days) marks.set(day, [...(marks.get(day) ?? []), taskColor(task)])
  }
  return marks
}
/** Saves a changed one-off task. A ticked day of a repeating task that moves away leaves its own day empty instead of coming back as missed. */
export function releaseCopy(tasks: Task[], saved: Task, next: Task): Task[] {
  const series = saved.workAt === next.workAt ? undefined : seriesOf(tasks, saved)
  return !series || isSkipped(series, saved.workAt!) ? tasks : tasks.map((item) => item !== series ? item
    : { ...item, skips: [...(item.skips ?? []), deletedDay(saved.workAt!)].sort((a, b) => a - b).slice(-skipLimit) })
}

/** Days until each revision of a topic: the first after 1, the second after 7, later ones after 21. */
export const revisionGaps = [1, 7, 21]
const revisionName = /^Revision (\d+) · (.+)$/
/** Which revision a task is (0 = the topic itself) and the topic's name. */
export function revisionOf(title: string) {
  const match = title.match(revisionName)
  return match ? { count: Number(match[1]), topic: match[2] } : { count: 0, topic: title }
}
/** Days after studying on which a topic is revised, until someone chooses their own. */
export const defaultRevisionDays = [1, 10, 25]
export const revisionLimit = { count: 12, days: 365 }
/** Whether a later revision of the same topic is already planned, so finishing this one needs no question. */
export function revisionAhead(tasks: Task[], task: Task) {
  const { count, topic } = revisionOf(task.title)
  // The topic itself always asks: studying "Polity" again is new work, whatever is left from last time.
  return count > 0 && tasks.some((item) => { const other = revisionOf(item.title); return item.id !== task.id && item.doneAt === null && other.count > count && other.topic === topic })
}
/** Finishing a study task asks when to revise it. The old `area` field carries this, so it already syncs everywhere. */
export const asksRevision = (task: Task) => task.area === 'Study' && !task.busy && !isSleep(task)
/** The suggested number of days until the next revision of `task`. */
export const nextGap = (task: Task) => revisionGaps[Math.min(revisionOf(task.title).count, revisionGaps.length - 1)]
/** The next revision of a finished task, at `workAt`. It is a study task too, so finishing it asks again. */
export function revisionTask(task: Task, id: string, workAt: number, minutes = task.minutes): Task {
  const { count, topic } = revisionOf(task.title)
  const { repeat: _, skips: __, carried: ___, ...rest } = task
  const next: Task = { ...rest, id, minutes, title: ('Revision ' + (count + 1) + ' · ' + topic).slice(0, 160).replace(/[\ud800-\udbff]$/, ''), area: 'Study', workAt, dueAt: null, doneAt: null, focusedSeconds: 0,
    color: taskColor(task), steps: task.steps.map((step) => ({ ...step, done: false })) }
  return withReminders(next, reminderOffsets(task).length ? reminderOffsets(task) : [10, 0])
}
/** Minutes from a start to an end, within what a task can last: a minute to a day. */
export const minutesBetween = (start: number, end: number) => Math.min(1440, Math.max(1, Math.round((end - start) / 60_000)))
/** One planned revision: when, and for how long. */
export type Revision = { at: number; minutes: number }
/** Several revisions of a finished task, numbered in the order of their dates. */
export function revisionTasks(task: Task, planned: Revision[], newId: () => string): Task[] {
  const made: Task[] = []
  for (const { at, minutes } of [...planned].sort((a, b) => a.at - b.at)) made.push(revisionTask(made.at(-1) ?? task, newId(), at, minutes))
  return made
}
