import { Platform } from 'react-native'
import { busyTimes, dayStart, repeatsBetween, timeline, type Plan, type Task } from '../../domain/planner'
import { expoGo } from '../appLock'
import type { NextUpProps } from './NextUpWidget'

type Widget = { updateTimeline: (entries: { date: Date; props: NextUpProps }[]) => void }
let widget: Widget | null | undefined
/** Widgets need the installed app (not Expo Go). */
function load(): Widget | null {
  if (widget !== undefined) return widget
  widget = null
  if (Platform.OS !== 'ios' || expoGo) return widget
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    widget = (require('./NextUpWidget') as { default: Widget }).default
  } catch { widget = null }
  return widget
}

const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const sameDay = (a: number, b: number) => dayStart(a) === dayStart(b)

/** What the widget should show at moment `at`. */
function entryAt(plan: Plan, at: number): NextUpProps {
  const hide = plan.hideTitles !== false
  const name = (task: Task) => hide ? 'Task' : task.title
  const view = timeline(plan, at)
  const later = view.upcoming.filter((task) => sameDay(task.workAt!, at))
  const more = (n: number) => n > 0 ? '+' + n + ' more today' : ''
  if (view.current) {
    const end = view.current.workAt === null ? null : view.current.workAt + view.current.minutes * 60_000
    return { heading: view.focused ? 'FOCUSING' : 'NOW', title: name(view.current), symbol: view.focused ? 'timer' : 'play.circle.fill',
      detail: end ? 'Until ' + clock(end) : view.current.minutes + ' min', more: more(later.length) }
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

let lastKey = ''
/**
 * Writes the widget's timeline for the next day: one entry now and one at every moment the
 * answer changes (each task's start and end, each busy block's edges, midnight), so the widget
 * stays right on its own while Daymark is closed.
 */
export function syncNextUpWidget(plan: Plan) {
  const target = load()
  if (!target) return
  const now = Date.now()
  const horizon = now + 24 * 60 * 60_000
  // Repeats are projected as extra tasks so tomorrow's occurrence shows up too.
  const tasks = plan.tasks.flatMap((task) => [task, ...repeatsBetween(task, now, horizon, plan.tasks).map((workAt) => ({ ...task, workAt }))])
  const projected = { ...plan, tasks }
  const moments = new Set<number>([now, dayStart(horizon)])
  for (const task of tasks) if (task.workAt !== null && !task.doneAt) {
    moments.add(task.workAt); moments.add(task.workAt + task.minutes * 60_000)
  }
  for (const block of busyTimes(projected)) { moments.add(block.start); moments.add(block.end) }
  const entries = [...moments].filter((at) => at >= now && at <= horizon).sort((a, b) => a - b).slice(0, 40)
    .map((at) => ({ date: new Date(at), props: entryAt(projected, at) }))
  const key = JSON.stringify(entries.map((entry) => [Math.round(entry.date.getTime() / 60_000), entry.props]))
  if (key === lastKey) return
  lastKey = key
  try { target.updateTimeline(entries) } catch { /* the widget is a bonus */ }
}
