import { busyTimes, dayOf, dayStart, repeatsBetween, timeline, type Plan, type Task } from './planner.ts'
import { onBreak, roundEnds, sessionAt, sessionEnds } from './rounds.ts'

export type NextUp = { heading: string; title: string; detail: string; more: string; symbol: 'sun.max.fill' | 'timer' | 'play.circle.fill' | 'calendar' | 'clock.fill' }
const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const sameDay = (a: number, b: number) => dayStart(a) === dayStart(b)

/** What the widget should show at moment `at`, as far as is known at `now`. */
export function entryAt(whole: Plan, at: number, now: number): NextUp {
  // A session runs out by itself; the widget must not go on saying "focusing" until the app is opened.
  const session = whole.session && (whole.session.deadline === null || at < sessionEnds(whole.session, now)) ? sessionAt(whole.session, at) : null
  const plan = session === whole.session ? whole : { ...whole, session }
  const hide = plan.hideTitles !== false
  const name = (task: Task) => hide ? 'Task' : task.title
  const view = timeline(plan, at)
  const later = view.upcoming.filter((task) => sameDay(task.workAt!, at))
  const more = (n: number) => n > 0 ? '+' + n + ' more today' : ''
  if (view.current && view.focused && session) {
    const paused = session.deadline === null
    return { heading: paused ? 'PAUSED' : onBreak(session) ? 'ON A BREAK' : 'FOCUSING', title: name(view.current), symbol: 'timer',
      detail: paused ? 'Open Daymark to go on' : 'Until ' + clock(session.deadline!), more: more(later.length) }
  }
  if (view.current) {
    const end = view.current.workAt === null ? null : view.current.workAt + view.current.minutes * 60_000
    return { heading: 'NOW', title: name(view.current), symbol: 'play.circle.fill', detail: end ? 'Until ' + clock(end) : view.current.minutes + ' min', more: more(later.length) }
  }
  if (view.block) return { heading: 'BUSY', title: hide ? 'Busy' : view.block.title, symbol: 'calendar',
    detail: 'Free at ' + clock(view.block.end), more: more(later.length) }
  const next = view.upcoming[0]
  if (next) return { heading: 'UP NEXT', title: name(next), symbol: 'clock.fill',
    detail: (sameDay(next.workAt!, at) ? '' : new Date(next.workAt!).toLocaleDateString('en-US', { weekday: 'short' }) + ' ') + clock(next.workAt!),
    more: more(Math.max(0, later.length - 1)) }
  return { heading: 'ALL CLEAR', title: view.anytime.length ? view.anytime.length + ' anytime ' + (view.anytime.length === 1 ? 'task' : 'tasks') : 'Nothing planned',
    detail: 'Enjoy the free time', more: '', symbol: 'sun.max.fill' }
}

/** Every moment of the next day at which the widget's answer changes, with that answer. */
export function widgetEntries(plan: Plan, now: number): { at: number; props: NextUp }[] {
  const horizon = now + 24 * 60 * 60_000
  // Coming days of repeating tasks change the answer too.
  const tasks = plan.tasks.flatMap((task) => [task, ...repeatsBetween(task, now, horizon, plan.tasks).map((workAt) => dayOf(task, workAt))])
  const moments = new Set<number>([now, dayStart(horizon), ...(plan.session ? roundEnds(plan.session, now).map((end) => end.at) : [])])
  for (const task of tasks) if (task.workAt !== null && !task.doneAt) {
    moments.add(task.workAt); moments.add(task.workAt + task.minutes * 60_000)
  }
  for (const block of busyTimes({ ...plan, tasks })) { moments.add(block.start); moments.add(block.end) }
  return [...moments].filter((at) => at >= now && at <= horizon).sort((a, b) => a - b).slice(0, 40).map((at) => ({ at, props: entryAt(plan, at, now) }))
}
