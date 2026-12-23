import { addDays, dayStart, isFinished, isSleep, minutesUntilLabel, reminderOffsets, repeatsBetween, tasksOn, type Plan } from './planner.ts'
import { onBreak, roundEnds, sessionAt } from './rounds.ts'

/** One phone alert. `extra` marks an early warning ("Starts in 10 min") whose task also has a later alert. */
export type Alert = { key: string; title: string; body: string; at: number; taskId?: string; extra?: boolean; /** Opens the focus screen. */ focus?: boolean }

const DAY = 86_400_000
/** iOS keeps at most 64 waiting alerts per app. */
export const alertLimit = 60

/** Every alert the plan asks for, for the next two weeks (a month for one-off tasks), earliest first. */
export function wantedAlerts(plan: Plan, now: number): Alert[] {
  const alerts: Alert[] = []
  for (const task of plan.tasks) {
    if (task.doneAt) continue
    const add = (type: string, at: number, body = 'You have a task reminder.', extra = false) => {
      if (at <= now || at > now + 31 * DAY) return
      const title = plan.hideTitles === false ? task.title : 'Daymark reminder'
      alerts.push({ key: task.id + ':' + type + ':' + at + ':' + Number(plan.hideTitles !== false), title, body, at, taskId: task.id, extra })
    }
    // One alert per reminder: "Starts in 30 min", "Starts in 10 min", "Starting now". Repeating tasks get their coming days too.
    if (task.workAt !== null) {
      const offsets = reminderOffsets(task)
      // Someone already working on it doesn't need to hear that it starts.
      const focusing = plan.session?.taskId === task.id ? plan.session.at ?? task.workAt : null
      for (const start of [task.workAt, ...repeatsBetween(task, now, now + 14 * DAY, plan.tasks)]) {
        if (start !== focusing) offsets.forEach((offset, i) => add('work' + offset + '@' + start, start - offset * 60_000,
          offset ? 'Starts in ' + minutesUntilLabel(offset) + '.' : 'Starting now.', i < offsets.length - 1))
      }
    }
    if (plan.snoozes?.[task.id]) add('snooze', plan.snoozes[task.id])
  }
  return [...alerts, ...focusAlerts(plan, now), ...agenda(plan, now)].sort((a, b) => a.at - b.at)
}

/**
 * The alerts that fit on the phone. When there are too many, early warnings are kept only for the next day and a half, so every
 * task still alerts at its last reminder for as many days as possible, and a final alert says to open the app before they run out.
 */
export function fitAlerts(alerts: Alert[], now: number, limit = alertLimit): Alert[] {
  if (alerts.length <= limit) return alerts
  const lean = alerts.filter((alert) => !alert.extra || alert.at < now + 1.5 * DAY)
  if (lean.length <= limit) return lean
  const kept = lean.slice(0, limit - 1)
  const at = kept[kept.length - 1].at + 60_000
  return [...kept, { key: 'more:' + at, title: 'Open Daymark', body: 'Open the app once to keep your reminders coming.', at }]
}

/** The occurrence an alert is about, read back from its key; null for snoozes and the daily agenda. */
export function alertDay(key: string): number | null {
  const match = key.match(/:work\d+@(\d+):/)
  return match ? Number(match[1]) : null
}

/** The end of every focus and break round of the running session, so it is heard while the phone is locked too. */
function focusAlerts(plan: Plan, now: number): Alert[] {
  const session = plan.session && sessionAt(plan.session, now)
  if (!session) return []
  const task = plan.tasks.find((item) => item.id === session.taskId)
  const name = plan.hideTitles === false && task ? task.title : 'Your focus session'
  let resting = onBreak(session)
  return roundEnds(session, now).map(({ at, next }) => {
    const minutes = next ? Math.max(1, Math.round(next.seconds / 60)) + ' min' : ''
    const [title, body] = !next ? ['Focus time is over', name + ': mark it done or plan the rest.']
      : next.kind === 'break' ? ['Time for a break', minutes + '. Well done so far.'] : [resting ? 'Break is over' : 'Focus', 'Next: focus for ' + minutes + '.']
    resting = next?.kind === 'break'
    return { key: 'focus:' + (next?.kind ?? 'end') + ':' + at, title, body, at, focus: true }
  })
}

/** Morning agenda and evening review alerts for the next week (counts only, never task titles). */
function agenda(plan: Plan, now: number): Alert[] {
  const result: Alert[] = []
  const plural = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's')
  for (let offset = 0; offset < 7; offset++) {
    const day = dayStart(addDays(now, offset))
    const next = addDays(day, 1)
    const open = tasksOn(plan, day).filter(({ task }) => !task.doneAt)
    if (plan.morningAt != null) {
      const at = day + plan.morningAt * 60_000
      const body = open.length ? plural(open.length, 'task') + ' planned · first at '
        + new Date(open[0].at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Nothing planned yet. Pick what matters today.'
      if (at > now) result.push({ key: 'agenda:morning:' + at, title: 'Morning agenda', body, at })
    }
    if (plan.eveningAt != null) {
      const at = day + plan.eveningAt * 60_000
      const done = plan.tasks.filter((task) => isFinished(task) && task.doneAt! >= day && task.doneAt! < next && !task.busy && !isSleep(task)).length
      const body = offset === 0 ? plural(done, 'task') + ' done today' + (open.length ? ', ' + open.length + ' still open' : '') + '. Plan tomorrow?'
        : 'Review your day and plan tomorrow.'
      if (at > now) result.push({ key: 'agenda:evening:' + at, title: 'Evening review', body, at })
    }
  }
  return result
}
