import { addDays, dayStart, nextOccurrence, type Repeat } from '../domain/planner.ts'

export type Capture = { title: string; minutes: number | null; workAt: number | null; reminder: number | null; dueAt: number | null; repeat?: Repeat
  /** Something that was asked for but can't be done, to say before the task is added. */
  note?: string }

const dayWords = 'day\\s+after\\s+tomorrow|today|aaj|tonight|tomorrow|tmrw|kal|parso|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?'
const weekdayWords = 'mon(?:days?)?|tue(?:s(?:days?)?)?|wed(?:nesdays?)?|thu(?:rs(?:days?)?)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?'
const monthWords = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const words = (source: string) => new RegExp('\\b' + source + '\\b', 'i')
const longPattern = /\b(\d{1,2})\s*(?:hours?|hrs?|h)\s*(?:and\s+)?(\d{1,2})\s*(?:minutes?|mins?|m)\b(?![- ]?(?:prior|before))/i
const durationPattern = /\b(\d{1,4}(?:\.\d)?)[- ]?(minutes?|mins?|m|hours?|hrs?|h)\b(?![- ]?(?:prior|before))/i
const reminderPattern = /,?\s*(?:with\s+)?(?:a\s+)?(\d{1,4})[- ]?(?:minutes?|mins?|m)\s+(?:prior|before)(?:\s+reminder)?/i
const rangePattern = /\b(?:from\s+|at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)?\s*(?:-|–|to|till|until)\s*(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)\b/i
const timePattern = /\b(?:at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)\b/i
const clockPattern = /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b|\bat\s+([01]?\d|2[0-3])\.([0-5]\d)\b/i
const dayPattern = words('(?:(?:on|this|next|coming)\\s+)?(' + dayWords + ')')
const parts = 'subah|savere|morning|dopahar|afternoon|shaam|sham|evening|raat|night'
/** "tomorrow morning", "kal raat": the part of the day belongs to the day, with or without a time. */
const dayWithPart = words('(' + dayWords + ')\\s+(' + parts + ')')
/** "in 2 hours", "after 30 min", "2 ghante baad": a moment counted from now, not a length. */
const fromNowPattern = /\b(?:in|after)\s+(\d{1,3}(?:\.\d)?|an?|half\s+an)[\s-]*(minutes?|mins?|hours?|hrs?)\b(?!\s*(?:prior|before|of|every|daily))/i
const baadPattern = /\b(\d{1,3})\s*(minutes?|mins?|ghante|ghanta|hours?)\s+(?:baad|mein|me)\b/i
/** "7 baje se 8 baje tak". */
const bajeRangePattern = /\b(\d{1,2})(?:[:.]([0-5]\d))?\s*(?:baje\s+)?se\s+(\d{1,2})(?:[:.]([0-5]\d))?(?:\s*baje)?(?:\s*tak)?\b/i
/** Repeats that Daymark doesn't have. */
const otherRepeat = /\b(?:every|har)\s+(?:(?:\d+|alternate|other|second|third|2nd|3rd)\s+\w+|months?|years?|fortnight|mahin\w*|saal)\b|\balternate\s+days?\b/i
/** Things that happen in the morning, whatever the hour looks like. */
const morningWords = /\b(?:wake|alarm|uthna|uth)\b/i
/** When a day is named without a time. */
const partHour = (part: string) => /subah|savere|morning/i.test(part) ? 9 : /dopahar|afternoon/i.test(part) ? 14 : /shaam|sham|evening/i.test(part) ? 18 : 21
/** "sun cream", "Sun salutation" and "SAT practice" are not days: these short forms need "on", a time or the end of the line. */
const notADay = /\b(?<!\b(?:on|this|next|due|by)\s+)(?:sun|SAT|Sun)(?=\s+(?!(?:at|from|morning|afternoon|evening|night|\d)\b)[a-z])/g
/** "at 5", "at 5:30" and "6 baje", with the part of the day when it is named. */
const barePattern = /\b(?:at\s+(\d{1,2})(?=\s*$|\s*,|\s+(?:today|aaj|tonight|tomorrow|tmrw|kal|parso|mon|tue|wed|thu|fri|sat|sun|for|with|on|in|every|daily|roz|weekdays?|due|by|subah|shaam|sham|raat|dopahar|\d))|(?:at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*baje\b)/i
/** "from 10 to 12", or a plain "10 to 12" that isn't about chapters, pages and the like. */
const bareRangePattern = /\b(from\s+|at\s+)?(\d{1,2})(?:[:.]([0-5]\d))?\s*(?:-|–|to|till|until)\s*(\d{1,2})(?:[:.]([0-5]\d))?(?=\s*$|\s*,|\s+(?:today|aaj|tonight|tomorrow|tmrw|kal|parso|on|every|daily|roz|weekdays?|mon|tue|wed|thu|fri|sat|sun)\w*)/i
const countedWords = /\b(?:chapters?|ch|pages?|pg|units?|lessons?|questions?|ques|q|qs|nos?|sections?|topics?|parts?|levels?|sets?|exercises?|ex|episodes?|ep|verses?|steps?|days?|weeks?|years?|ages?|score|ratio|articles?|modules?|videos?|lectures?|rows?|seats?|rooms?|std|marks?)\.?\s*$/i
const dayPartPattern = /\b(?:in\s+the\s+)?(subah|savere|morning|dopahar|afternoon|shaam|sham|evening|raat|night)\b(?:\s+(?:ko|me|mein))?/i
/** "tomorrow 11-1 study": a range right after a day, whatever follows it. Not for amounts, as in "tomorrow 5-10 pages". */
const dayRangePattern = words('(?<=\\b(?:' + dayWords + ')\\s+)(at\\s+|from\\s+)?(\\d{1,2})(?:[:.]([0-5]\\d))?\\s*(?:-|–|to|till|until)\\s*(\\d{1,2})(?:[:.]([0-5]\\d))?')
const amounts = /^\s*(?:chapters?|ch|pages?|pg|units?|lessons?|questions?|ques|qs?|sections?|topics?|parts?|sets?|exercises?|episodes?|steps?|days?|weeks?|months?|years?|articles?|modules?|videos?|lectures?|marks?|sums?|papers?|tests?|kgs?|kilos?|grams?|gm|g|km|litres?|liters?|l|ml|rs|rupees|k|lakhs?|packets?|boxes|bottles?|pieces?|pcs|copies|people|persons?|friends|clients?|leads?|calls?|times?|rounds?|laps?|reps?|glass(?:es)?|cups?)\b/i
const buying = /^\s*(?:buy|get|bring|order|eat|drink|pay|send|print|take)\b/i
/** "24/01" or "24/1/2027": day first, as written in India. */
const slashPattern = /\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(20\d\d|\d\d))?\b(?!\s*(?:hours?|hrs?|cups?|marks?))/i
const duePattern = words('(?:due|by)\\s+(' + dayWords + ')')
const datePattern = words('(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + monthWords + ')(?:\\s+(20\\d\\d))?')
const monthFirstPattern = words('(?:on\\s+)?(' + monthWords + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?')
const dailyPattern = /\b(?:every\s?day|daily|roz)\b/i
const workdaysPattern = /\b(?:every\s+)?weekdays?\b/i
const weeklyPattern = words('every\\s+((?:' + weekdayWords + ')(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*|\\s+)(?:' + weekdayWords + '))*)')
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** "mon wed fri": two or more weekdays in a row repeat, also without "every". */
const weekdayListPattern = words('((?:' + weekdayWords + ')(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*|\\s+)(?:' + weekdayWords + '))+)')
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function dayOffset(word: string, now: number) {
  const lower = word.toLowerCase().replace(/\s+/g, ' ')
  if (lower === 'day after tomorrow') return 2
  if (['today', 'tonight', 'aaj'].includes(lower)) return 0
  if (['tomorrow', 'tmrw', 'kal'].includes(lower)) return 1
  if (lower === 'parso') return 2
  const target = weekdays.indexOf(lower.slice(0, 3))
  const diff = (target - new Date(now).getDay() + 7) % 7
  return diff === 0 ? 7 : diff
}
/** Whether a day was named by today's own weekday, without "next". */
const isToday = (match: RegExpMatchArray, now: number) => !/\bnext\b/i.test(match[0]) && weekdays.includes(match[1].toLowerCase().slice(0, 3))
  && weekdays[new Date(now).getDay()] === match[1].toLowerCase().slice(0, 3)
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
  const fromNow = take(fromNowPattern) ?? take(baadPattern)
  const other = otherRepeat.test(rest)
  // Read before the times, so that "tomorrow morning 9" and "kal raat 12 baje" know their half of the day.
  const withPart = rest.match(dayWithPart)
  if (withPart) rest = rest.replace(withPart[0], withPart[1])
  const hint = withPart?.[2] ?? (/\btonight\b/i.test(rest) ? 'night' : morningWords.test(rest) ? 'morning' : undefined)
  const due = take(duePattern)
  // "Gym mon wed" and "mon wed fri" repeat; two days in front of other words ("Mon Tue meeting notes") are part of the name.
  let dayName: string | null = null
  const listed = () => {
    const match = rest.match(weekdayListPattern)
    if (!match) return null
    const count = match[1].match(new RegExp('\\b(?:' + weekdayWords + ')\\b', 'gi'))!.length
    if (count > 2 || /^\s*(?:$|,|\d|at\b|from\b|for\s+\d|in\s+the\b|subah|morning|afternoon|dopahar|evening|shaam|sham|night|raat)/i.test(rest.slice(match.index! + match[0].length))) return take(weekdayListPattern)
    dayName = match[1]
    rest = rest.replace(match[1], '\u0002')
    return null
  }
  const daily = take(dailyPattern), workdays = daily ? null : take(workdaysPattern), weekly = daily || workdays ? null : take(weeklyPattern) ?? listed()
  const everyWeek = !daily && !workdays && !weekly && !!take(/\bevery\s+week\b/i)
  const long = take(longPattern)
  const duration = long ? null : take(durationPattern)
  const range = take(rangePattern)
  const time = range ? null : take(timePattern)
  // Times without AM or PM. The part of the day is only read (and taken out of the title) next to one of these.
  const baje = range || time ? null : rest.match(bajeRangePattern)
  // The same places as in bareRangePattern: start hour and minute, end hour and minute.
  const spoken = baje && /baje|tak/i.test(baje[0]) ? [baje[0], 'from', baje[1], baje[2], baje[3], baje[4]] : null
  let bareRange: (string | undefined)[] | null = range || time ? null : spoken ?? rest.match(bareRangePattern) ?? rest.match(dayRangePattern)
  const crossesNoon = !!bareRange && Number(bareRange[2]) >= 7 && Number(bareRange[2]) <= 12 && Number(bareRange[4]) <= 6
  if (bareRange && !spoken && !crossesNoon && !rest.match(bareRangePattern)
    && (buying.test(rest) || amounts.test(rest.slice(rest.indexOf(bareRange[0]!) + bareRange[0]!.length)))) bareRange = null
  if (bareRange && ((!bareRange[1] && !bareRange[3] && !bareRange[5] && countedWords.test(rest.slice(0, rest.indexOf(bareRange[0]!)))) || Number(bareRange[2]) > 23 || Number(bareRange[4]) > 23
    // "2-1" is a score and "12-1" a date: a plain dash only means a time when it goes forward.
    || (!bareRange[1] && /[-–]/.test(bareRange[0]!) && Number(bareRange[4]) <= Number(bareRange[2])
      // "tomorrow 11-1" crosses noon on a named day.
      && !(crossesNoon && (daily || workdays || weekly || dayPattern.test(rest)))))) bareRange = null
  if (bareRange) rest = rest.replace(bareRange[0]!, ' ')
  const clock = range || time || bareRange ? null : take(clockPattern)
  const bare = range || time || clock || bareRange ? null : take(barePattern) ?? (withPart ? take(/\b()(\d{1,2})(?:[:.]([0-5]\d))?(?=\s*$|\s*,)/) : null)
  // "Evening walk 6:30" keeps its name.
  const opening = clock ? rest.match(/^\s*(\w+)/)?.[1] : undefined
  const part = (opening && dayPartPattern.test(opening) ? opening : bare || bareRange || clock ? take(dayPartPattern)?.[1] : undefined) ?? hint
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
    const start = likely(bareRange[2]!, bareRange[3], part)
    let end = Number(bareRange[4]) * 60 + Number(bareRange[5] ?? 0)
    if (start !== null) {
      while (end <= start) end += 12 * 60
      if (end - start < 24 * 60) { at = start; minutes ??= end - start }
    }
  } else if (bare) at = likely(bare[1] || bare[2], bare[3], part)
  else if (time) at = minutesOf(time[1], time[2], time[3])
  else if (clock) {
    const [hour, minute] = [clock[1] ?? clock[3], clock[2] ?? clock[4]]
    // 18:30 and 05:30 say what they mean; 5:30 is the afternoon unless something says otherwise.
    at = !hour.startsWith('0') && Number(hour) >= 1 && Number(hour) <= 12 && (part || Number(hour) < 7) ? likely(hour, minute, part) : Number(hour) * 60 + Number(minute)
  }
  if (minutes !== null && (minutes < 1 || minutes > 1440)) minutes = null

  const repeat: Repeat | undefined = daily ? { every: 'day' } : workdays ? { every: 'week', days: [1, 2, 3, 4, 5] }
    : weekly ? { every: 'week', days: [...new Set((weekly[1].match(new RegExp(weekdayWords, 'gi')) ?? []).map((name) => weekdays.indexOf(name.toLowerCase().slice(0, 3))))].sort() }
    : everyWeek ? { every: 'week', days: [new Date(date ?? (word ? addDays(now, dayOffset(word[1], now)) : day ?? now)).getDay()] } : undefined
  let workAt: number | null = null
  let passed: number | null = null
  let given = date ?? (word ? dayStart(addDays(now, dayOffset(word[1], now))) : null)
  // "Gym Thursday 9pm" on a Thursday morning is today; only a time that is over, or "next", means the week after.
  const partOfDay = at ?? (withPart ? partHour(hint!) * 60 : null)
  if (word && !repeat && isToday(word, now) && partOfDay !== null && dayStart(now) + partOfDay * 60_000 > now) given = dayStart(now)
  if (at !== null || given !== null || repeat) {
    const base = given ?? (day !== null ? dayStart(day) : dayStart(now))
    // "Today at 8" in the evening is 8 PM: without AM or PM, the half of the day that is still to come.
    if (at !== null && at < 12 * 60 && !range && !time && !part && base === dayStart(now) && given !== null && !(clock?.[1] ?? '').startsWith('0')
      && base + at * 60_000 < now && base + (at + 12 * 60) * 60_000 >= now) at += 12 * 60
    const clockMinutes = at ?? (withPart || word?.[1].toLowerCase() === 'tonight' ? partHour(hint!) * 60 : 9 * 60)
    workAt = new Date(base).setHours(Math.floor(clockMinutes / 60), clockMinutes % 60, 0, 0)
    if (workAt < now && given === null) workAt = addDays(workAt, 1)
    // "Buy milk today" in the evening, or today at a time that is over: the next half hour, or no time when the day is nearly over.
    if (at !== null && given !== null && workAt + (minutes ?? 25) * 60_000 <= now && !repeat && base === dayStart(now)) passed = workAt
    if (workAt < now && (at === null || passed !== null) && !repeat && base === dayStart(now)) {
      const soon = Math.ceil((now + 15 * 60_000) / 1_800_000) * 1_800_000
      workAt = soon <= new Date(now).setHours(22, 30, 0, 0) ? soon : null
    }
    if (workAt !== null && repeat?.every === 'week' && !repeat.days.includes(new Date(workAt).getDay())) workAt = nextOccurrence(repeat, workAt, workAt)
  }
  if (fromNow && at === null && !repeat && (given === null || given === dayStart(now))) {
    const amount = /^half/i.test(fromNow[1]) ? 0.5 : /^a/i.test(fromNow[1]) ? 1 : Number(fromNow[1])
    workAt = Math.ceil((now + amount * (/^(?:h|g)/i.test(fromNow[2]) ? 60 : 1) * 60_000) / 300_000) * 300_000
  }
  const evening = new Date(now).setHours(18, 0, 0, 0)
  const dueAt = due ? new Date(addDays(now, isToday(due, now) && evening > now ? 0 : dayOffset(due[1], now))).setHours(due[1].toLowerCase() === 'tonight' ? 21 : 18, 0, 0, 0) : null
  const tidy = (value: string) => value.replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').replace(/^[\s,.-]+|[\s,.-]+$/g, '')
  if (dayName) rest = rest.replace('\u0002', dayName)
  const note = other && !repeat ? 'Daymark repeats daily or on weekdays. This one is added once.'
    : passed !== null ? new Date(passed).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + ' has already passed today, so '
      + (workAt === null ? 'it is added without a time.' : 'it moves to the next half hour.')
    : dayName ? 'Added once. To repeat it, write "every ' + dayName + '".' : undefined
  const title = tidy(tidy(rest).replace(/\s+(at|on|with|for|by|from)$/i, ''))
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', minutes, workAt, reminder: reminder ? Number(reminder[1]) : null, dueAt, ...(repeat ? { repeat } : {}),
    ...(note ? { note } : {}) }
}
