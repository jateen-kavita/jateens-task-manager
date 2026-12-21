import { attachmentLimit, attachmentTypes, reminderLimit, taskColors, type Attachment, type Block, type Note, type Task } from './planner.ts'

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
    return { id, title:title.trim(), start, end }
  }
  if (kind === 'note') {
    const { title, body, updatedAt } = input
    const attachments = readAttachments(input.attachments ?? [])
    if (!attachments || !short(title,160) || !short(body,12_000) || !(title.trim() || body.trim() || attachments.length)
      || !time(updatedAt)) return
    const note: Note = { id, title:title.trim(), body, updatedAt }
    if (attachments.length) note.attachments = attachments
    return note
  }
  const { title, area, minutes, priority, workAt, dueAt, doneAt, focusedSeconds, steps } = input
  // Older clients send one `remindBefore`; it becomes a one-item list.
  const legacy = input.remindBefore ?? null
  const reminders = input.reminders ?? (legacy === null ? [] : [legacy])
  const description = input.description ?? ''
  const repeat = input.repeat ?? null
  const busy = input.busy ?? false
  const color = input.color ?? null
  if (typeof busy !== 'boolean') return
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
    parsed.push({ id:step.id, title:step.title.trim(), done:step.done })
  }
  const task: Task = { id, title:title.trim(), area:area as Task['area'], minutes, priority, workAt, dueAt, doneAt,
    focusedSeconds, steps:parsed }
  if (reminders.length) task.reminders = [...(reminders as number[])].sort((a, b) => b - a)
  const details = (description as string).trim()
  if (details) task.description = details
  if (repeat !== null) task.repeat = readRepeat(repeat)!
  if (busy) task.busy = true
  if (color !== null) task.color = color as Task['color']
  return task
}

function readAttachments(input: unknown): Attachment[] | undefined {
  if (!Array.isArray(input) || input.length > attachmentLimit.count) return
  const parsed: Attachment[] = []
  const seen = new Set<string>()
  for (const item of input) {
    if (!object(item) || !isId(item.id) || seen.has(item.id) || typeof item.mime !== 'string'
      || attachmentTypes[item.mime] === undefined || item.kind !== attachmentTypes[item.mime]
      || !integer(item.size,1,attachmentLimit.bytes) || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)
      || !time(item.createdAt) || (item.seconds !== undefined && !integer(item.seconds,0,86_400))) return
    seen.add(item.id)
    const attachment: Attachment = { id:item.id, kind:attachmentTypes[item.mime], mime:item.mime, size:item.size, sha256:item.sha256, createdAt:item.createdAt }
    if (item.seconds !== undefined) attachment.seconds = item.seconds as number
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
