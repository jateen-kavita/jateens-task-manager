import type { Plan, Repeat, Task } from './planner'

const two = (value: number) => String(value).padStart(2, '0')
/** Local date and time in a form that sorts and that Excel understands. */
export const dayText = (at: number) => { const d = new Date(at); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) }
const timeText = (at: number) => { const d = new Date(at); return two(d.getHours()) + ':' + two(d.getMinutes()) }
const both = (at: number | null) => at === null ? '' : dayText(at) + ' ' + timeText(at)
const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const repeatText = (repeat?: Repeat) => !repeat ? '' : repeat.every === 'day' ? 'Every day' : repeat.days.map((day) => names[day]).join(' ')

/** One spreadsheet cell. Text that Excel would run as a formula gets a leading apostrophe, so it stays text. */
function cell(value: string | number) {
  const text = typeof value === 'string' && /^\s*[=+\-@\t]/.test(value) ? "'" + value : String(value)
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}
/** Every task as a spreadsheet: scheduled ones by date, then those without a time. */
export function tasksCsv(tasks: Task[]) {
  const rows: (string | number)[][] = [['Task', 'Status', 'Date', 'Start', 'End', 'Minutes', 'Finished', 'Due', 'Repeats', 'Area', 'Focused minutes', 'Checklist', 'Details']]
  for (const task of [...tasks].sort((a, b) => (a.workAt ?? Infinity) - (b.workAt ?? Infinity) || a.title.localeCompare(b.title))) {
    rows.push([task.title, task.doneAt !== null ? 'Done' : task.busy ? 'Busy' : 'Open',
      task.workAt === null ? '' : dayText(task.workAt), task.workAt === null ? '' : timeText(task.workAt),
      task.workAt === null ? '' : timeText(task.workAt + task.minutes * 60_000), task.minutes, both(task.doneAt), both(task.dueAt),
      repeatText(task.repeat), task.area, Math.round(task.focusedSeconds / 60),
      task.steps.map((step) => (step.done ? '[x] ' : '[ ] ') + step.title).join('\n'), task.description ?? ''])
  }
  // The mark at the start tells Excel the file is UTF-8, so Hindi, Marathi and emoji read correctly.
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
/** Everything in the plan, plus photos and recordings (`files`: attachment id to base64). */
export function backupJson(plan: Plan, files: Record<string, string>, now: number) {
  const { session: _, ...rest } = plan
  return JSON.stringify({ app: 'Daymark', format: 1, exportedAt: new Date(now).toISOString(), ...rest, files }, null, 1)
}
