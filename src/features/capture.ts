import { addDays } from '../domain/planner.ts'

export type Capture = { title: string; minutes: number | null; workAt: number | null; reminder: number | null; dueAt: number | null }

const durationPattern = /\b(\d{1,4})[- ]?(minutes?|mins?|m|hours?|hrs?|h)\b(?![- ]?(?:prior|before))/i
const reminderPattern = /,?\s*(?:with\s+)?(?:a\s+)?(\d{1,4})[- ]?(?:minutes?|mins?|m)\s+(?:prior|before)(?:\s+reminder)?/i
const timePattern = /\b(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i
const dayPattern = /\b(today|tonight|tomorrow|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/i
const duePattern = /\b(?:due|by)\s+(today|tonight|tomorrow|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/i
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function dayOffset(word: string, now: number) {
  const lower = word.toLowerCase()
  if (lower === 'today' || lower === 'tonight') return 0
  if (lower === 'tomorrow') return 1
  const target = weekdays.indexOf(lower.slice(0, 3))
  const diff = (target - new Date(now).getDay() + 7) % 7
  return diff === 0 ? 7 : diff
}

/** Parses "30-minute CSAT practice tomorrow at 10 PM with a 10-minute prior reminder, due Friday". */
export function parseSmartCapture(input: string, now: number): Capture {
  let rest = input
  const take = (pattern: RegExp) => {
    const match = rest.match(pattern)
    if (match) rest = rest.replace(match[0], ' ')
    return match
  }
  const reminder = take(reminderPattern)
  const due = take(duePattern)
  const duration = take(durationPattern)
  const time = take(timePattern)
  const day = take(dayPattern)

  let minutes: number | null = null
  if (duration) {
    const value = Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1)
    if (value >= 1 && value <= 1440) minutes = value
  }
  let workAt: number | null = null
  if (time || day) {
    const offset = day ? dayOffset(day[1], now) : 0
    const date = new Date(addDays(now, offset))
    if (time) {
      const hour = Number(time[1])
      if (hour >= 1 && hour <= 12) date.setHours(hour % 12 + (time[3].toLowerCase() === 'pm' ? 12 : 0), Number(time[2] ?? 0), 0, 0)
    } else date.setHours(day![1].toLowerCase() === 'tonight' ? 21 : 9, 0, 0, 0)
    workAt = date.getTime()
    if (workAt < now && !day) workAt = addDays(workAt, 1)
  }
  const dueAt = due ? new Date(addDays(now, dayOffset(due[1], now))).setHours(due[1].toLowerCase() === 'tonight' ? 21 : 18, 0, 0, 0) : null
  const tidy = (value: string) => value.replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').replace(/^[\s,.-]+|[\s,.-]+$/g, '')
  const title = tidy(tidy(rest).replace(/\s+(at|on|with|for|by)$/i, ''))
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', minutes, workAt, reminder: reminder ? Number(reminder[1]) : null, dueAt }
}
