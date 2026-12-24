import type { Note, Plan, Task } from './planner.ts'

/** Lower-case, accent-free text, so "Café" matches "cafe". */
export function fold(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** True when every word of the query appears somewhere in the texts (in any order). */
export function matches(query: string, ...texts: (string | undefined)[]) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return false
  const haystack = fold(texts.filter(Boolean).join('\n'))
  return words.every((word) => haystack.includes(word))
}

/** Tasks whose title, description or checklist match. Open tasks first (soonest first), then done ones (latest first). */
export function searchTasks(plan: Plan, query: string): Task[] {
  return plan.tasks
    .filter((task) => matches(query, task.title, task.description, ...task.steps.map((step) => step.title)))
    .sort((a, b) => {
      if (!!a.doneAt !== !!b.doneAt) return a.doneAt ? 1 : -1
      if (a.doneAt && b.doneAt) return b.doneAt - a.doneAt
      return (a.workAt ?? Infinity) - (b.workAt ?? Infinity) || a.title.localeCompare(b.title)
    })
}

/** Notes whose title or text match, most recently edited first. */
export function searchNotes(plan: Plan, query: string): Note[] {
  return plan.notes.filter((note) => matches(query, note.title, note.body, ...(note.attachments ?? []).map((item) => item.name))).sort((a, b) => b.updatedAt - a.updatedAt)
}
