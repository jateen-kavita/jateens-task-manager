import { dayStart, isFinished, isSkippedOnce, missedRepeats, starredFirst, skippedDays, type Plan, type Repeat, type Task } from './planner.ts'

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
type Shown = Task & { state?: 'Skipped' | 'Missed' }
/** Every task, plus the skipped and missed days of repeating ones, so the file says what the plan says. */
const withDays = (tasks: Task[], now: number): Shown[] => [
  // One with a time comes from skippedDays below.
  ...tasks.filter((task) => !isSkippedOnce(task) || task.workAt === null).map((task) => isSkippedOnce(task) ? { ...task, state: 'Skipped' as const } : task),
  ...skippedDays(tasks, 0, Infinity).map(({ task, at }) => ({ ...task, workAt: at, state: 'Skipped' as const })),
  ...missedRepeats(tasks, 0, dayStart(now), now).map(({ task, at }) => ({ ...task, workAt: at, state: 'Missed' as const }))]
  .map((task: Shown) => task.state ? { ...task, doneAt: null, dueAt: null, focusedSeconds: 0, steps: [] } : task)
const stateOf = (task: Shown) => task.state ?? (task.doneAt !== null ? 'Done' : task.busy ? 'Busy' : 'Open')
/** Every task as a spreadsheet: scheduled ones by date, then those without a time. */
export function tasksCsv(tasks: Task[], now = Date.now()) {
  const rows: (string | number)[][] = [['Task', 'Status', 'Date', 'Start', 'End', 'Minutes', 'Finished', 'Due', 'Repeats', 'Area', 'Focused minutes', 'Checklist', 'Details']]
  for (const task of withDays(tasks, now).sort((a, b) => (a.workAt ?? Infinity) - (b.workAt ?? Infinity) || a.title.localeCompare(b.title))) {
    rows.push([task.title, stateOf(task),
      task.workAt === null ? '' : dayText(task.workAt), task.workAt === null ? '' : timeText(task.workAt),
      task.workAt === null ? '' : timeText(task.workAt + task.minutes * 60_000), task.minutes, both(task.doneAt), both(task.dueAt),
      repeatText(task.repeat), task.area, Math.round(task.focusedSeconds / 60),
      task.steps.map((step) => (step.done ? '[x] ' : '[ ] ') + step.title).join('\n'), task.description ?? ''])
  }
  // The mark at the start tells Excel the file is UTF-8, so Hindi, Marathi and emoji read correctly.
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const safe = (text: string) => text.replace(/[&<>"]/g, (char) => escapes[char]).replace(/\r?\n/g, '<br>')
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const longDay = (at: number) => { const d = new Date(at); return names[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear() }
const shortTime = (at: number) => { const d = new Date(at), h = d.getHours(); return (h % 12 || 12) + ':' + two(d.getMinutes()) + (h < 12 ? ' AM' : ' PM') }
const length = (minutes: number) => minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '')

const style = `*{box-sizing:border-box}body{margin:0;font:12px/1.45 -apple-system,"Inter",sans-serif;color:#17181C}
h1{font-size:26px;margin:0}h2{font-size:17px;margin:26px 0 6px;color:#5B53C7}h3{font-size:13px;margin:16px 0 4px;break-after:avoid;page-break-after:avoid}
.sub{color:#6B6A66;margin:2px 0 0}.task,.note{break-inside:avoid;page-break-inside:avoid;border-top:1px solid #E1DED6;padding:7px 0}
table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:0}.time{width:138px;color:#6B6A66}.state{width:60px;text-align:right;color:#6B6A66}
.name{font-weight:600}.done .name{color:#8A8984;text-decoration:line-through}.done .state{color:#2F7D57;font-weight:600}
.more{color:#6B6A66}.note{break-inside:auto;page-break-inside:auto}img{max-width:48%;max-height:260px;margin:6px 6px 0 0;border-radius:6px;break-inside:avoid;page-break-inside:avoid}`

function taskHtml(task: Shown) {
  const facts = [length(task.minutes), repeatText(task.repeat), task.dueAt === null ? '' : 'Due ' + longDay(task.dueAt) + ', ' + shortTime(task.dueAt),
    task.focusedSeconds >= 60 ? 'Focused ' + length(Math.round(task.focusedSeconds / 60)) : ''].filter(Boolean).join(' · ')
  return '<div class="task' + (task.doneAt === null ? '' : ' done') + '"><table><tr><td class="time">'
    + (task.workAt === null ? 'Any time' : shortTime(task.workAt) + ' – ' + shortTime(task.workAt + task.minutes * 60_000))
    + '</td><td><div class="name">' + safe(task.title) + '</div><div class="more">' + facts + '</div>'
    + task.steps.map((step) => '<div class="more">' + (step.done ? '☑ ' : '☐ ') + safe(step.title) + '</div>').join('')
    + (task.description ? '<div class="more">' + safe(task.description) + '</div>' : '')
    + '</td><td class="state">' + stateOf(task) + '</td></tr></table></div>'
}
/** A readable page of every task by day, then every note. `photos` maps an attachment id to a data address. */
export function planHtml(plan: Pick<Plan, 'tasks' | 'notes'>, photos: Record<string, string>, now: number) {
  const days = new Map<string, Shown[]>()
  for (const task of withDays(plan.tasks, now).filter((item) => item.workAt !== null).sort((a, b) => a.workAt! - b.workAt!)) {
    const day = longDay(task.workAt!)
    days.set(day, [...days.get(day) ?? [], task])
  }
  const anytime = withDays(plan.tasks, now).filter((task) => task.workAt === null)
  const done = plan.tasks.filter(isFinished).length
  const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
  const notes = starredFirst([...plan.notes].sort((a, b) => b.updatedAt - a.updatedAt)).map((note) => {
    const sounds = (note.attachments ?? []).filter((item) => item.kind === 'audio').length
    const documents = (note.attachments ?? []).filter((item) => item.kind === 'pdf')
    return '<div class="note"><div class="name">' + safe(note.title || 'Untitled') + '</div><div class="sub">' + longDay(note.updatedAt) + '</div><div>' + safe(note.body) + '</div>'
      + (note.attachments ?? []).flatMap((item) => photos[item.id] ? ['<img src="' + photos[item.id] + '">'] : []).join('')
      + (sounds ? '<div class="more">' + count(sounds, 'recording') + ' in the app</div>' : '')
      + documents.map((item) => '<div class="more">PDF in the app: ' + safe(item.name || 'Document') + '</div>').join('') + '</div>'
  }).join('')
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + style + '</style></head><body><h1>Daymark</h1><p class="sub">Exported ' + longDay(now) + ', ' + shortTime(now)
    + ' · ' + count(plan.tasks.length, 'task') + ', ' + done + ' done · ' + count(plan.notes.length, 'note') + '</p>'
    + '<h2>Tasks</h2>' + [...days].map(([day, tasks]) => '<h3>' + day + '</h3>' + tasks.map(taskHtml).join('')).join('')
    + (anytime.length ? '<h3>No time set</h3>' + anytime.map(taskHtml).join('') : '') + (plan.tasks.length ? '' : '<p class="sub">No tasks</p>')
    + (notes ? '<h2>Notes</h2>' + notes : '') + '</body></html>'
}
