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
}
/** `days` are weekdays (0 = Sunday … 6 = Saturday). */
export type Repeat = { every: 'day' } | { every: 'week'; days: number[] }
export type Block = { id: string; title: string; start: number; end: number }
export type Attachment = {
  id: string
  kind: 'image' | 'audio'
  mime: string
  size: number
  sha256: string
  createdAt: number
  seconds?: number
}
export type Note = {
  id: string; title: string; body: string; updatedAt: number; attachments?: Attachment[]
  /** The task this note belongs to. All days of a repeating task share its notes. Kept when the task is deleted, but then not shown. */
  taskId?: string
}
export const attachmentLimit = { count: 12, bytes: 4_000_000 }
export const attachmentTypes: Record<string, Attachment['kind']> = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/heic': 'image', 'audio/mp4': 'audio',
}
export type Session = {
  taskId: string
  plannedSeconds: number
  startedAt: number
  deadline: number | null
  pausedSeconds: number
  /** The day of a repeating task being worked on, when it isn't the task's open day. */
  at?: number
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
export const remainingMinutes = (task: Task) => Math.max(1, task.minutes - Math.floor(task.focusedSeconds / 60))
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
  const days = all.filter((task) => task.workAt !== null).flatMap((task) => [task, ...repeatsBetween(task, now - 86_400_000, now + 7 * 86_400_000, plan.tasks).map((workAt) => ({ ...task, workAt }))])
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
    return workAt === undefined ? [] : [{ ...task, workAt }]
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
  let at = task.workAt
  for (let i = 0; i < 400 && at < to; i++) {
    at = nextOccurrence(task.repeat, at, at)
    if (at >= from && at < to) dates.push(at)
  }
  if (!dates.length || (!tasks.length && !task.skips)) return dates
  const ids = new Set(tasks.map((item) => item.id))
  return dates.filter((date) => !ids.has(occurrenceId(task.id, date)) && !isSkipped(task, date))
}
export const isSkipped = (task: Task, at: number) => !!task.skips?.some((skip) => dayStart(skip) === dayStart(at))
/** The occurrence an alert at `time` is about: the last one that had started by then, or the open one. */
export function occurrenceAt(task: Task, time: number, tasks: Task[]): number | null {
  return repeatsBetween(task, 0, time + 1, tasks).at(-1) ?? task.workAt
}
/** Completes a task. A repeating task moves to its next occurrence, today's at the earliest, with a fresh checklist instead of closing. */
export function completeTask(task: Task, now: number): Task {
  if (!task.repeat || task.workAt === null) return { ...task, doneAt: task.doneAt ?? now }
  const workAt = nextOccurrence(task.repeat, task.workAt, Math.max(dayStart(now) - 1, task.workAt))
  return { ...task, doneAt: null, focusedSeconds: 0, workAt,
    dueAt: task.dueAt === null ? null : task.dueAt + (workAt - task.workAt),
    steps: task.steps.map((step) => ({ ...step, done: false })) }
}
/** The same occurrence gets the same id on every device, so ticking it twice never leaves two copies. */
export function occurrenceId(id: string, at: number) {
  let out = ''
  for (let part = 0; part < 4; part++) {
    let hash = 0x811c9dc5 ^ part
    for (const char of part + id + at) { hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193); hash ^= hash >>> 15 }
    out += (hash >>> 0).toString(16).padStart(8, '0')
  }
  return [out.slice(0, 8), out.slice(8, 12), '4' + out.slice(13, 16), '8' + out.slice(17, 20), out.slice(20)].join('-')
}
/** Which item is going on at `now`, and how far through it is (0 to 1). Of several at once, the one that started last. */
export function runningAt(items: { from: number; to: number }[], now: number): { index: number; share: number } | null {
  let index = -1
  items.forEach((item, i) => { if (item.from <= now && now < item.to && (index < 0 || item.from >= items[index].from)) index = i })
  return index < 0 ? null : { index, share: (now - items[index].from) / (items[index].to - items[index].from) }
}
/** Days on which a repeating task has a record: its open day, every ticked day and every skipped day. */
function recordedDays(tasks: Task[], task: Task) {
  const days = new Map<number, 'open' | 'done' | 'skipped'>([[dayStart(task.workAt!), 'open']])
  for (const at of task.skips ?? []) days.set(dayStart(at), 'skipped')
  // A one-off task with the same name counts for its day too, unless two repeating tasks share that name.
  const named = tasks.filter((item) => item.repeat && item.title === task.title).length < 2
  for (const item of tasks) if (!item.repeat && item.workAt !== null && ((named && item.title === task.title) || item.id === occurrenceId(task.id, item.workAt))) {
    const day = dayStart(item.workAt)
    if (item.doneAt !== null) days.set(day, 'done')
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
      if (recorded.get(day) === 'skipped') return { day, state: 'off' }
      if (day < first || !isDueOn(task.repeat!, day)) return { day, state: 'off' }
      return { day, state: day < today ? 'missed' : 'open' }
    })
    return { task, days, done: days.filter((item) => item.state === 'done').length, due: days.filter((item) => item.state !== 'off').length }
  }).filter((week) => week.due > 0)
}
/** The next free stretch today that fits `task`, from now until sleep (11 PM without one); null when there is none. */
export function freeToday(plan: Plan, task: Task, now: number): number | null {
  const midnight = addDays(dayStart(now), 1)
  const length = task.minutes * 60_000
  const taken = [...plan.blocks.map((block) => ({ from: block.start, to: block.end })),
    ...plan.tasks.filter((item) => item.id !== task.id && !item.doneAt && item.workAt !== null)
      .flatMap((item) => [item.workAt!, ...repeatsBetween(item, now, midnight, plan.tasks)].map((from) => ({ from, to: from + item.minutes * 60_000 })))]
    .filter((span) => span.to > now && span.from < midnight).sort((a, b) => a.from - b.from)
  const sleeps = plan.tasks.filter((item) => isSleep(item) && item.workAt !== null)
    .flatMap((item) => [item.workAt!, ...repeatsBetween(item, now, midnight, plan.tasks)]).filter((at) => at > now && at < midnight)
  const end = sleeps.length ? Math.min(...sleeps) : new Date(now).setHours(23, 0, 0, 0)
  const step = 5 * 60_000
  let at = Math.ceil(now / step) * step
  for (const span of taken) if (span.from < at + length && span.to > at) at = Math.ceil(span.to / step) * step
  return at + length <= end ? at : null
}
/**
 * Days in [from, to) when a repeating task was due but never ticked. Only days that are over count, starting from its first
 * known occurrence. Worked out from the schedule and the done copies, so nothing extra is stored.
 */
export function missedRepeats(tasks: Task[], from: number, to: number, now: number): { task: Task; at: number }[] {
  const missed: { task: Task; at: number }[] = []
  const end = Math.min(to, dayStart(now))
  if (from >= end) return missed
  for (const task of tasks) {
    const { repeat, workAt } = task
    if (!repeat || workAt === null || task.busy) continue
    const days = recordedDays(tasks, task)
    const time = new Date(workAt)
    for (let day = Math.max(dayStart(from), Math.min(...days.keys())); day < end; day = addDays(day, 1)) {
      if (days.has(day) || !isDueOn(repeat, day)) continue
      missed.push({ task, at: new Date(day).setHours(time.getHours(), time.getMinutes(), 0, 0) })
    }
  }
  return missed
}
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
  if (day !== task.workAt && tasks.some((item) => item.id === finishedId && item.doneAt !== null)) return tasks
  const { repeat: _repeat, reminders: _, remindBefore: __, skips: ___, ...rest } = task
  // Work recorded so far belongs to the open day; another day starts clean.
  const finished: Task = { ...rest, id: finishedId, workAt: day, doneAt: now, dueAt: task.dueAt === null ? null : task.dueAt + (day - task.workAt),
    ...(day === task.workAt ? {} : { focusedSeconds: 0, steps: task.steps.map((step) => ({ ...step, done: false })) }) }
  const others = tasks.filter((item) => item.id !== finishedId)
  if (day !== task.workAt) return [...others, finished]
  return [...others.map((item) => item.id === id ? advance(others, task, now) : item), finished]
}
/** A repeating task moved on from its open day, past any day that was already ticked or skipped. */
function advance(tasks: Task[], task: Task, now: number): Task {
  let next = completeTask(task, now)
  const ids = new Set(tasks.map((item) => item.id))
  for (let i = 0; i < 400 && (ids.has(occurrenceId(task.id, next.workAt!)) || isSkipped(task, next.workAt!)); i++) {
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
export const unskip = (task: Task, at: number): Task => {
  const { skips, ...rest } = task
  const left = (skips ?? []).filter((skip) => dayStart(skip) !== dayStart(at))
  return left.length ? { ...rest, skips: left } : rest
}
/**
 * A day that was deleted, not skipped, is kept one millisecond past its midnight. It counts as skipped everywhere (so it doesn't
 * come back as missed) but is not shown, because deleting is the one thing that takes a task off the plan.
 */
const deletedDay = (at: number) => dayStart(at) + 1
/** Skipped days of repeating tasks in [from, to), at the time they were planned for. */
export function skippedDays(tasks: Task[], from: number, to: number): { task: Task; at: number }[] {
  const ids = new Set(tasks.map((task) => task.id))
  return tasks.flatMap((task) => task.repeat ? (task.skips ?? []).filter((at) => at >= from && at < to && at !== deletedDay(at) && !ids.has(occurrenceId(task.id, at))).map((at) => ({ task, at })) : [])
}
/** Brings a skipped day back as an open one. A day before the task's open day becomes the open day again. */
export function bringBackDay(tasks: Task[], id: string, at: number): Task[] {
  return tasks.map((task) => {
    if (task.id !== id || !task.repeat || task.workAt === null || !isSkipped(task, at)) return task
    const back = unskip(task, at)
    return at < task.workAt ? { ...back, workAt: at, dueAt: task.dueAt === null ? null : task.dueAt - (task.workAt - at) } : back
  })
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
  : tasks.find((item) => item.repeat && occurrenceId(item.id, copy.workAt!) === copy.id)
/** The id that notes of `task` are linked to: the repeating task itself for one of its ticked days. */
export const noteTaskId = (tasks: Task[], task: Task) => seriesOf(tasks, task)?.id ?? task.id
/** Notes linked to a task, newest first. */
export const notesOf = (plan: Plan, task: Task) => {
  const id = noteTaskId(plan.tasks, task)
  return plan.notes.filter((note) => note.taskId === id).sort((a, b) => b.updatedAt - a.updatedAt)
}
/** Deletes a task. A deleted ticked day stays left out, instead of coming back as missed. */
export function deleteInList(tasks: Task[], id: string, now: number): Task[] {
  const task = tasks.find((item) => item.id === id)
  if (!task) return tasks
  const series = seriesOf(tasks, task)
  const left = tasks.filter((item) => item.id !== id)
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
    } else if (isSkipped(task, task.workAt) || healed.some((item) => item.id === occurrenceId(task.id, task.workAt!) && item.doneAt !== null)) {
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
    if (task(value.id)) continue
    const series = seriesOf(after.tasks, value)
    if (!series || isSkipped(series, value.workAt!)) gone.push({ kind: 'task', value, at: now })
  }
  if (after.notes !== before.notes) for (const value of before.notes) if (!note(value.id)) gone.push({ kind: 'note', value, at: now })
  const kept = old.filter((item) => item.at > now - trashDays * 86_400_000 && !(item.kind === 'task' ? task : note)(item.value.id)
    && !gone.some((other) => other.value.id === item.value.id))
  if (!gone.length && kept.length === old.length) return after
  return { ...after, trash: [...gone, ...kept].slice(0, trashSize) }
}
/** Brings a deleted task or note back as it was. */
export function restoreDeleted(plan: Plan, id: string): Plan {
  const item = plan.trash?.find((entry) => entry.value.id === id)
  if (!item) return plan
  const trash = plan.trash!.filter((entry) => entry !== item)
  if (item.kind === 'note') return { ...plan, trash, notes: [item.value, ...plan.notes.filter((note) => note.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt) }
  const others = plan.tasks.filter((task) => task.id !== id)
  const series = seriesOf(others, item.value)
  return { ...plan, trash, tasks: [...others.map((task) => task === series ? unskip(task, item.value.workAt!) : task), item.value] }
}
/** Takes back a tick made a moment ago. `before` is the task as it was; the ticked day of a repeating task opens again. */
export function undoTick(tasks: Task[], before: Task, at: number | null): Task[] {
  if (!before.repeat || before.workAt === null || at === null) return tasks.map((item) => item.id === before.id ? { ...item, doneAt: null } : item)
  const finishedId = occurrenceId(before.id, at)
  const finished = tasks.find((item) => item.id === finishedId)
  if (!finished) return tasks
  return tasks.filter((item) => item.id !== finishedId)
    .map((item) => item.id !== before.id || at !== before.workAt ? item : { ...before, focusedSeconds: finished.focusedSeconds })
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
export function finishSession(plan: Plan, now: number, complete: boolean): Plan {
  const session = plan.session
  if (!session) return plan
  const elapsed = session.plannedSeconds - remainingSeconds(session, now)
  const tasks = plan.tasks.map((task) => task.id === session.taskId ? { ...task, focusedSeconds: task.focusedSeconds + elapsed } : task)
  const worked = plan.tasks.find((task) => task.id === session.taskId)
  if (complete && worked?.repeat && session.at !== undefined && session.at !== worked.workAt) {
    // Another day than the open one: the time and the ticked steps belong to that day, and the open day starts clean.
    const id = occurrenceId(worked.id, session.at)
    return { ...plan, session: null, tasks: completeInList(plan.tasks, worked.id, now, session.at).map((task) => task.id === id && task.doneAt === now ? { ...task, focusedSeconds: elapsed, steps: worked.steps }
      : task.id === worked.id ? { ...task, steps: task.steps.map((step) => ({ ...step, done: false })) } : task) }
  }
  return { ...plan, session: null, tasks: complete ? completeInList(tasks, session.taskId, now) : tasks }
}
/** Everything to do on a day: planned tasks and the repeating tasks due then. Busy time and sleep are not work. */
export function tasksOn(plan: Plan, day: number): { task: Task; at: number }[] {
  const from = dayStart(day), to = addDays(from, 1)
  return plan.tasks.filter((task) => !task.busy && !isSleep(task) && task.workAt !== null)
    .flatMap((task) => [...(task.workAt! >= from && task.workAt! < to ? [task.workAt!] : []), ...repeatsBetween(task, from, to, plan.tasks)].map((at) => ({ task, at })))
    .sort((a, b) => a.at - b.at)
}
