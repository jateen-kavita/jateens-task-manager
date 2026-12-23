import { addDays, dayStart, nextOccurrence, type Repeat } from '../domain/planner.ts'

export type Capture = { title: string; minutes: number | null; workAt: number | null; reminder: number | null; dueAt: number | null; repeat?: Repeat }

const dayWords = 'today|aaj|tonight|tomorrow|tmrw|kal|parso|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?'
const weekdayWords = 'mon(?:days?)?|tue(?:s(?:days?)?)?|wed(?:nesdays?)?|thu(?:rs(?:days?)?)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?'
const monthWords = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const words = (source: string) => new RegExp('\\b' + source + '\\b', 'i')
const longPattern = /\b(\d{1,2})\s*(?:hours?|hrs?|h)\s*(?:and\s+)?(\d{1,2})\s*(?:minutes?|mins?|m)\b(?![- ]?(?:prior|before))/i
const durationPattern = /\b(\d{1,4}(?:\.\d)?)[- ]?(minutes?|mins?|m|hours?|hrs?|h)\b(?![- ]?(?:prior|before))/i
const reminderPattern = /,?\s*(?:with\s+)?(?:a\s+)?(\d{1,4})[- ]?(?:minutes?|mins?|m)\s+(?:prior|before)(?:\s+reminder)?/i
const rangePattern = /\b(?:from\s+|at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)?\s*(?:-|–|to|till|until)\s*(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)\b/i
const timePattern = /\b(?:at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)\b/i
const clockPattern = /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/
const dayPattern = words('(?:on\\s+)?(' + dayWords + ')')
/** "sun cream", "Sun salutation" and "SAT practice" are not days: these short forms need "on", a time or the end of the line. */
const notADay = /\b(?<!\b(?:on|this|next|due|by)\s+)(?:sun|SAT|Sun)(?=\s+(?!(?:at|from|morning|afternoon|evening|night|\d)\b)[a-z])/g
/** "at 5", "at 5:30" and "6 baje", with the part of the day when it is named. */
const barePattern = /\b(?:at\s+(\d{1,2})(?=\s*$|\s*,|\s+(?:today|aaj|tonight|tomorrow|tmrw|kal|parso|mon|tue|wed|thu|fri|sat|sun|for|with|on|in|every|daily|roz|weekdays?|due|by|subah|shaam|sham|raat|dopahar|\d))|(?:at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*baje\b)/i
/** "from 10 to 12", or a plain "10 to 12" that isn't about chapters, pages and the like. */
const bareRangePattern = /\b(from\s+|at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(?:-|–|to|till|until)\s*(\d{1,2})(?:[:.]([0-5]\d))?(?=\s*$|\s*,|\s+(?:today|aaj|tonight|tomorrow|tmrw|kal|parso|on|every|daily|roz|weekdays?|mon|tue|wed|thu|fri|sat|sun)\w*)/i
const countedWords = /(?:chapters?|ch|pages?|pg|units?|lessons?|questions?|ques|q|qs|nos?|sections?|topics?|parts?|levels?|sets?|exercises?|ex|episodes?|ep|verses?|steps?|days?|weeks?|years?|ages?|score|ratio|articles?|modules?|videos?|lectures?|rows?|seats?|rooms?|std|marks?)\.?\s*$/i
const dayPartPattern = /\b(?:in\s+the\s+)?(subah|savere|morning|dopahar|afternoon|shaam|sham|evening|raat|night)\b(?:\s+(?:ko|me|mein))?/i
/** "24/01" or "24/1/2027": day first, as written in India. */
const slashPattern = /\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(20\d\d|\d\d))?\b(?!\s*(?:hours?|hrs?|cups?|marks?))/i
const duePattern = words('(?:due|by)\\s+(' + dayWords + ')')
const datePattern = words('(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + monthWords + ')(?:\\s+(20\\d\\d))?')
const monthFirstPattern = words('(?:on\\s+)?(' + monthWords + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?')
const dailyPattern = /\b(?:every\s?day|daily|roz)\b/i
const workdaysPattern = /\b(?:every\s+)?weekdays?\b/i
const weeklyPattern = words('every\\s+((?:' + weekdayWords + ')(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*|\\s+)(?:' + weekdayWords + '))*)')
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function dayOffset(word: string, now: number) {
  const lower = word.toLowerCase()
  if (['today', 'tonight', 'aaj'].includes(lower)) return 0
  if (['tomorrow', 'tmrw', 'kal'].includes(lower)) return 1
  if (lower === 'parso') return 2
  const target = weekdays.indexOf(lower.slice(0, 3))
  const diff = (target - new Date(now).getDay() + 7) % 7
  return diff === 0 ? 7 : diff
}
/** Words that make a new one-off task a study task, which asks about revision when it's finished. */
export const looksLikeStudy = (title: string) => !/\b(?:buy|sell|pay|fees?|order|return|call|meet(?:ing)?|submit|forms?|atlas|books?|tuitions?|teacher|khareed\w*)\b/i.test(title)
  && /\b(?:stud(?:y|ying)|revis(?:e|ion)|chapters?|lectures?|syllabus|padhai|padhna|csat|quant|reasoning|polity|history|geography|economy|maths?|grammar)\b/i.test(title)
/** Midnight of "24 Dec", this year or the next one still to come; null when there is no such date. */
function dateOf(day: number, month: string, year: string | undefined, now: number) {
  const index = months.indexOf(month.toLowerCase().slice(0, 3))
  let date = new Date(year ? Number(year) : new Date(now).getFullYear(), index, day)
  if (!year && date.getTime() < dayStart(now)) date = new Date(date.getFullYear() + 1, index, day)
  return date.getMonth() === index && date.getDate() === day ? date.getTime() : null
}
/** The likely half of the day for an hour without AM or PM: 7 to 11 is the morning, everything else after noon. A named part of the day decides. */
function likely(hour: string, minute: string | undefined, part: string | undefined) {
  const value = Number(hour)
  if (value > 23) return null
  // "kal raat 12 baje" is the midnight that ends that day, and 1 to 4 at night comes after it.
  if (/raat|night/i.test(part ?? '') && (value === 12 || (value >= 1 && value < 5))) return (value % 12 + 24) * 60 + Number(minute ?? 0)
  if (value === 0 || value > 12) return value * 60 + Number(minute ?? 0)
  const lower = part?.toLowerCase() ?? ''
  const morning = /subah|savere|morning/.test(lower) || (!lower && value >= 7 && value < 12) || (/dopahar|afternoon/.test(lower) && value === 11)
  return (value % 12 + (morning ? 0 : 12)) * 60 + Number(minute ?? 0)
}
const minutesOf = (hour: string, minute: string | undefined, half: string) => Number(hour) >= 1 && Number(hour) <= 12
  ? (Number(hour) % 12 + (half.toLowerCase() === 'pm' ? 12 : 0)) * 60 + Number(minute ?? 0) : null

/**
 * Parses "30-minute CSAT practice tomorrow at 10 PM with a 10-minute prior reminder, due Friday", "Class 7 to 8:30 pm every mon wed",
 * "Walk daily 6am" or "MPSC exam 24 Jan 10am". `day` is the day to use for a time without one (the day being looked at).
 */
export function parseSmartCapture(input: string, now: number, day: number | null = null): Capture {
  let rest = input
  const take = (pattern: RegExp) => {
    const match = rest.match(pattern)
    if (match) rest = rest.replace(match[0], ' ')
    return match
  }
  const reminder = take(reminderPattern)
  const due = take(duePattern)
  const daily = take(dailyPattern), workdays = daily ? null : take(workdaysPattern), weekly = daily || workdays ? null : take(weeklyPattern)
  const long = take(longPattern)
  const duration = long ? null : take(durationPattern)
  const range = take(rangePattern)
  const time = range ? null : take(timePattern)
  // Times without AM or PM. The part of the day is only read (and taken out of the title) next to one of these.
  let bareRange = range || time ? null : rest.match(bareRangePattern)
  if (bareRange && ((!bareRange[1] && !bareRange[3] && !bareRange[5] && countedWords.test(rest.slice(0, bareRange.index))) || Number(bareRange[2]) > 23 || Number(bareRange[4]) > 23
    // "2-1" is a score and "12-1" a date: a plain dash only means a time when it goes forward.
    || (!bareRange[1] && /[-–]/.test(bareRange[0]) && Number(bareRange[4]) <= Number(bareRange[2])))) bareRange = null
  if (bareRange) rest = rest.replace(bareRange[0], ' ')
  const clock = range || time || bareRange ? null : take(clockPattern)
  const bare = range || time || clock || bareRange ? null : take(barePattern)
  const part = bare || bareRange ? take(dayPartPattern)?.[1] : undefined
  let date: number | null = null
  const named = rest.match(datePattern) ?? rest.match(monthFirstPattern)
  if (named) {
    const dayFirst = /^\d/.test(named[1])
    date = dateOf(Number(named[dayFirst ? 1 : 2]), named[dayFirst ? 2 : 1], named[3], now)
    if (date !== null) rest = rest.replace(named[0], ' ')
  }
  if (date === null) {
    const slash = rest.match(slashPattern)
    // "24/7" is a saying, not the 24th of July.
    if (slash && !(slash[1] === '24' && slash[2] === '7' && !slash[3]) && Number(slash[2]) >= 1 && Number(slash[2]) <= 12) {
      date = dateOf(Number(slash[1]), months[Number(slash[2]) - 1], slash[3] && (slash[3].length === 2 ? '20' + slash[3] : slash[3]), now)
      if (date !== null) rest = rest.replace(slash[0], ' ')
    }
  }
  const held: string[] = []
  rest = rest.replace(notADay, (text) => { held.push(text); return '\u0001' })
  const word = date === null ? take(dayPattern) : null
  rest = rest.replace(/\u0001/g, () => held.shift()!)

  let minutes: number | null = null
  if (long) minutes = Number(long[1]) * 60 + Number(long[2])
  else if (duration) minutes = Math.round(Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1))
  let at: number | null = null
  if (range) {
    const end = minutesOf(range[4], range[5], range[6])
    // "7 to 8:30 pm" starts in the same half of the day; "11 to 1 pm" starts before noon.
    let start = minutesOf(range[1], range[2], range[3] ?? range[6])
    if (start !== null && end !== null && !range[3] && start >= end) start = (start + 12 * 60) % (24 * 60)
    if (start !== null && end !== null && start !== end) {
      at = start
      minutes ??= (end - start + 24 * 60) % (24 * 60)
    }
  } else if (bareRange) {
    const start = likely(bareRange[2], bareRange[3], part)
    let end = Number(bareRange[4]) * 60 + Number(bareRange[5] ?? 0)
    if (start !== null) {
      while (end <= start) end += 12 * 60
      if (end - start < 24 * 60) { at = start; minutes ??= end - start }
    }
  } else if (bare) at = likely(bare[1] ?? bare[2], bare[3], part)
  else if (time) at = minutesOf(time[1], time[2], time[3])
  else if (clock) at = Number(clock[1]) * 60 + Number(clock[2])
  if (minutes !== null && (minutes < 1 || minutes > 1440)) minutes = null

  const repeat: Repeat | undefined = daily ? { every: 'day' } : workdays ? { every: 'week', days: [1, 2, 3, 4, 5] }
    : weekly ? { every: 'week', days: [...new Set((weekly[1].match(new RegExp(weekdayWords, 'gi')) ?? []).map((name) => weekdays.indexOf(name.toLowerCase().slice(0, 3))))].sort() } : undefined
  let workAt: number | null = null
  const given = date ?? (word ? dayStart(addDays(now, dayOffset(word[1], now))) : null)
  if (at !== null || given !== null || repeat) {
    const base = given ?? (day !== null ? dayStart(day) : dayStart(now))
    const clockMinutes = at ?? (word?.[1].toLowerCase() === 'tonight' ? 21 * 60 : 9 * 60)
    workAt = new Date(base).setHours(Math.floor(clockMinutes / 60), clockMinutes % 60, 0, 0)
    if (workAt < now && given === null) workAt = addDays(workAt, 1)
    if (repeat?.every === 'week' && !repeat.days.includes(new Date(workAt).getDay())) workAt = nextOccurrence(repeat, workAt, workAt)
  }
  const dueAt = due ? new Date(addDays(now, dayOffset(due[1], now))).setHours(due[1].toLowerCase() === 'tonight' ? 21 : 18, 0, 0, 0) : null
  const tidy = (value: string) => value.replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').replace(/^[\s,.-]+|[\s,.-]+$/g, '')
  const title = tidy(tidy(rest).replace(/\s+(at|on|with|for|by|from)$/i, ''))
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', minutes, workAt, reminder: reminder ? Number(reminder[1]) : null, dueAt, ...(repeat ? { repeat } : {}) }
}
