import { addDays, dayStart, remainingMinutes, reminderOffsets, type Task } from '../domain/planner'

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', options)
const timeFmt = fmt({ hour: 'numeric', minute: '2-digit' })
const shortDay = fmt({ weekday: 'short', month: 'short', day: 'numeric' })
const weekday = fmt({ weekday: 'long' })
const weekdayShort = fmt({ weekday: 'short' })
const monthYear = fmt({ month: 'long', year: 'numeric' })

/** 10:00 PM */
export const clock = (value: number) => timeFmt.format(value)
/** Wed, Dec 16 */
export const shortDate = (value: number) => shortDay.format(value)
/** DECEMBER 2026 */
export const monthLabel = (value: number) => monthYear.format(value).toUpperCase()
/** Thu */
export const dayName = (value: number) => weekdayShort.format(value)

/** Today / Tomorrow / Friday / Wed, Dec 23 */
/** relativeDay for the middle of a sentence: "today", but still "Friday". */
export const dayInText = (value: number, now = Date.now()) => relativeDay(value, now).replace(/^(Today|Tomorrow|Yesterday)$/, (day) => day.toLowerCase())
export function relativeDay(value: number, now = Date.now()) {
  const diff = Math.round((dayStart(value) - dayStart(now)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff > 1 && diff < 7) return weekday.format(value)
  return shortDay.format(value)
}

/** Tonight, 10:00 PM / Tomorrow, 9:00 AM / Fri, Dec 18 · 7:00 PM */
export function relativeDateTime(value: number, now = Date.now()) {
  const day = relativeDay(value, now)
  if (day === 'Today') return (new Date(value).getHours() >= 18 ? 'Tonight' : 'Today') + ', ' + clock(value)
  return day + ', ' + clock(value)
}

/** When something that starts at `start` ends: only the time on the same day, the day too otherwise. */
export const endLabel = (start: number, end: number, now = Date.now()) => dayStart(start) === dayStart(end) ? clock(end) : relativeDateTime(end, now)

const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** "Daily" or "Mon, Wed, Fri". */
export const repeatLabel = (repeat: NonNullable<Task['repeat']>) => repeat.every === 'day' ? 'Daily' : repeat.days.map((day) => dayNames[day]).join(', ')

export const minutesLabel = (minutes: number) => minutes >= 60
  ? Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '') : minutes + ' min'

export const mmss = (seconds: number) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')

export function progress(task: Task) {
  const done = task.steps.filter((step) => step.done).length
  const total = task.steps.length
  const percent = total ? Math.round((done / total) * 100) : 0
  const status = !total ? null : done === 0 ? 'Not started yet' : percent + '% completed'
  return { done, total, percent, fraction: done + '/' + total, status,
    summary: total ? done + '/' + total + ' · ' + status : null }
}

export function dueLabel(task: Task, now = Date.now()) {
  if (task.dueAt === null) return null
  if (task.doneAt === null && task.dueAt < now) return 'Overdue'
  const day = relativeDay(task.dueAt, now)
  return 'Due ' + (day === 'Today' ? clock(task.dueAt) : day)
}

export const remindersCount = (task: Task) => reminderOffsets(task).length

export function taskMeta(task: Task, now = Date.now()) {
  const parts: string[] = [minutesLabel(remainingMinutes(task))]
  const { summary } = progress(task)
  if (summary) parts.push(summary)
  const due = dueLabel(task, now)
  if (due && !summary) parts.push(due)
  return parts.join(' · ')
}

export const greeting = (now: number) => {
  const hour = new Date(now).getHours()
  return hour < 5 || hour >= 21 ? 'Good Night' : hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening'
}
/** "Good Evening, Jateen :)" for the top of the main screens. */
export const salutation = (now: number, name: string) => greeting(now) + (name ? ', ' + name : '') + ' :)'

/** The days to choose from: around today, or around the chosen day when that is further away. */
export const stripDays = (today: number, selected: number) => {
  const near = weekStrip(today, 3, 20)
  return near.includes(selected) ? near : weekStrip(selected, 3, 20)
}
export const weekStrip = (center: number, before = 0, after = 13) =>
  Array.from({ length: before + after + 1 }, (_, i) => addDays(dayStart(center), i - before))
