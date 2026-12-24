import { attachmentBytes, attachmentLimit, attachmentTypes, joinSteps, noteLinkLimit, reminderLimit, skipLimit, taskColors, withTasks, type Attachment, type Block, type Note, type Task } from './planner.ts'

export type SyncKind = 'task' | 'note' | 'block'
export type SyncValue = Task | Note | Block
export type Entity = { kind: SyncKind; id: string; value: SyncValue | null }
export type Change = Entity & { revision: number; sequence: number }
export type Mutation = Entity & { operationId: string; expectedRevision: number }
export type MutationResult = { status: 'applied' | 'conflict'; change: Change }
export type ChangePage = { changes: Change[]; cursor: number; more: boolean }
export type BootstrapPage = { changes: Change[]; snapshot: number; after: string | null }

const areas = ['Work','Study','Personal']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value)
export const isKind = (value: unknown): value is SyncKind => value === 'task' || value === 'note' || value === 'block'
export const sequence = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const integer = (value: unknown, min: number, max: number): value is number =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max
const time = (value: unknown): value is number => integer(value,0,253_402_214_399_999)
/** Half of an emoji, left when a text was cut in the middle of one. The database refuses it, so it is dropped. */
const clean = (value: string) => value.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
const optionalTime = (value: unknown): value is number | null => value === null || time(value)
const short = (value: unknown, max: number): value is string => typeof value === 'string' && !value.includes('\u0000') && value.length <= max
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
export const entityKey = (kind: SyncKind, id: string) => kind + ':' + id

export function readValue(kind: SyncKind, id: string, input: unknown): SyncValue | null | undefined {
  if (input === null) return null
  if (!object(input) || input.id !== id) return
  if (kind === 'block') {
    const { title, start, end } = input
    if (!short(title,160) || !title.trim() || !time(start) || !time(end) || end <= start || end - start > 7 * 86_400_000) return
    return { id, title:clean(title).trim() || 'Busy', start, end }
  }
  if (kind === 'note') {
    const { title, body, updatedAt } = input
    const attachments = readAttachments(input.attachments ?? [])
    if (!attachments || !short(title,160) || !short(body,12_000) || !(title.trim() || body.trim() || attachments.length)
      || !time(updatedAt) || (input.taskId !== undefined && !isId(input.taskId))) return
    const note: Note = { id, title:clean(title).trim(), body:clean(body), updatedAt }
    if (attachments.length) note.attachments = attachments
    if (input.starred !== undefined && typeof input.starred !== 'boolean') return
    if (input.starred) note.starred = true
    const also = input.alsoTasks ?? []
    if (!Array.isArray(also) || also.length >= noteLinkLimit || !also.every(isId)) return
    return withTasks(note, [...(input.taskId === undefined ? [] : [input.taskId as string]), ...also as string[]])
  }
  const { title, area, minutes, priority, workAt, dueAt, doneAt, focusedSeconds, steps } = input
  // Older clients send one `remindBefore`; it becomes a one-item list.
  const legacy = input.remindBefore ?? null
  const reminders = input.reminders ?? (legacy === null ? [] : [legacy])
  const description = input.description ?? ''
  const repeat = input.repeat ?? null
  const busy = input.busy ?? false
  const color = input.color ?? null
  const skips = input.skips ?? []
  const carried = input.carried ?? 0
  if (!integer(carried,0,Number.MAX_SAFE_INTEGER)) return
  if (typeof busy !== 'boolean') return
  if (!Array.isArray(skips) || skips.length > skipLimit || !skips.every(time)) return
  if (color !== null && !taskColors.includes(color as (typeof taskColors)[number])) return
  if (!short(description,2000) || (repeat !== null && (!readRepeat(repeat) || workAt === null))) return
  if (!short(title,160) || !title.trim() || typeof area !== 'string' || !areas.includes(area)
    || !integer(minutes,1,1440) || !integer(priority,0,3) || !optionalTime(workAt) || !optionalTime(dueAt)
    || !optionalTime(doneAt) || !integer(focusedSeconds,0,Number.MAX_SAFE_INTEGER)
    || !Array.isArray(reminders) || reminders.length > reminderLimit || new Set(reminders).size !== reminders.length
    || !reminders.every((offset) => integer(offset,0,10080)) || (reminders.length > 0 && workAt === null)
    || !Array.isArray(steps) || steps.length > 160) return
  const parsed: Task['steps'] = []
  const seen = new Set<string>()
  for (const step of steps) {
    if (!object(step) || !isId(step.id) || seen.has(step.id) || !short(step.title,160)
      || !step.title.trim() || typeof step.done !== 'boolean') return
    seen.add(step.id)
    parsed.push({ id:step.id, title:clean(step.title).trim() || '-', done:step.done })
  }
  const task: Task = { id, title:clean(title).trim() || 'Task', area:area as Task['area'], minutes, priority, workAt, dueAt, doneAt,
    focusedSeconds, steps:parsed }
  if (reminders.length) task.reminders = [...(reminders as number[])].sort((a, b) => b - a)
  const details = clean(description as string).trim()
  if (details) task.description = details
  if (repeat !== null) task.repeat = readRepeat(repeat)!
  if (busy) task.busy = true
  if (color !== null) task.color = color as Task['color']
  // A task that stopped repeating keeps its skipped and missed days.
  if (skips.length) task.skips = [...new Set(skips as number[])].sort((a, b) => a - b)
  if (carried) task.carried = carried as number
  return task
}

function readAttachments(input: unknown): Attachment[] | undefined {
  if (!Array.isArray(input) || input.length > attachmentLimit.count) return
  const parsed: Attachment[] = []
  const seen = new Set<string>()
  for (const item of input) {
    if (!object(item) || !isId(item.id) || seen.has(item.id) || typeof item.mime !== 'string'
      || attachmentTypes[item.mime] === undefined || item.kind !== attachmentTypes[item.mime]
      || !integer(item.size,1,attachmentBytes(attachmentTypes[item.mime])) || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)
      || !time(item.createdAt) || (item.seconds !== undefined && !integer(item.seconds,0,86_400))
      || (item.name !== undefined && !short(item.name,120))) return
    seen.add(item.id)
    const attachment: Attachment = { id:item.id, kind:attachmentTypes[item.mime], mime:item.mime, size:item.size, sha256:item.sha256, createdAt:item.createdAt }
    if (item.seconds !== undefined) attachment.seconds = item.seconds as number
    const name = clean((item.name ?? '') as string).trim()
    if (name) attachment.name = name
    parsed.push(attachment)
  }
  return parsed
}

function readRepeat(input: unknown): Task['repeat'] | undefined {
  if (!object(input)) return
  if (input.every === 'day' && Object.keys(input).length === 1) return { every:'day' }
  if (input.every !== 'week' || Object.keys(input).length !== 2 || !Array.isArray(input.days)) return
  const days = [...new Set(input.days)].sort()
  if (!days.length || !days.every((day) => integer(day,0,6))) return
  return { every:'week', days:days as number[] }
}

export function readMutation(input: unknown): Mutation | null {
  if (!object(input) || !isKind(input.kind) || !isId(input.id) || !isId(input.operationId)
    || !sequence(input.expectedRevision)) return null
  const value = readValue(input.kind,input.id,input.value)
  if (value === undefined) return null
  return { kind:input.kind, id:input.id, operationId:input.operationId, expectedRevision:input.expectedRevision, value }
}

export function readChange(input: unknown): Change | null {
  if (!object(input) || !isKind(input.kind) || !isId(input.id) || !sequence(input.revision)
    || !sequence(input.sequence)) return null
  const value = readValue(input.kind,input.id,input.value)
  if (value === undefined || (input.revision === 0) !== (input.sequence === 0)
    || input.revision > input.sequence || (input.revision === 0 && value !== null)) return null
  return { kind:input.kind,id:input.id,revision:input.revision,sequence:input.sequence,value }
}

export function sameValue(left: SyncValue | null, right: SyncValue | null) {
  return JSON.stringify(left) === JSON.stringify(right)
}

/**
 * Joins two edits of the same item made at the same time, when they touched different things: a new colour here and a new title
 * there. Returns undefined when both changed the same field differently, or either side deleted the item.
 */
export function mergeValues(kind: SyncKind, id: string, base: SyncValue | null | undefined, mine: SyncValue | null, theirs: SyncValue | null): SyncValue | undefined {
  if (!base || !mine || !theirs) return
  const b = base as unknown as Record<string, unknown>, m = mine as unknown as Record<string, unknown>, t = theirs as unknown as Record<string, unknown>
  const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)
  const merged: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(t)])) {
    let value: unknown
    if (same(m[key], t[key]) || same(m[key], b[key])) value = t[key]
    else if (same(t[key], b[key])) value = m[key]
    else if (key === 'steps' && b.steps && m.steps && t.steps) {
      value = joinSteps(b.steps as Task['steps'], m.steps as Task['steps'], t.steps as Task['steps'])
      if (!value) return
    } else if (key === 'updatedAt') value = Math.max(m[key] as number, t[key] as number)
    else if (key === 'focusedSeconds') value = Math.max(0, (m[key] as number) + (t[key] as number) - (b[key] as number))
    else if (key === 'doneAt' && m[key] !== null && t[key] !== null) value = Math.min(m[key] as number, t[key] as number)
    else return
    if (value !== undefined) merged[key] = value
  }
  return readValue(kind, id, merged) ?? undefined
}
