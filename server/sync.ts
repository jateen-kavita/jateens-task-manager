import type { PoolClient } from '@neondatabase/serverless'
import { isId, isKind, sequence, readChange, type BootstrapPage, type Change, type ChangePage, type Mutation, type MutationResult } from '../src/domain/sync.ts'
import { isSkippedOnce, type Block, type Note, type Task } from '../src/domain/planner.ts'
import { database, transaction } from './database.ts'
import { hash } from './auth.ts'

type ChangeRow = { entity: Change['kind']; record_id: string; sequence: string; revision: string; value: Change['value'] }
const pageSize = 40

function readRow(row: ChangeRow): Change {
  const change = readChange({kind:row.entity,id:row.record_id,sequence:Number(row.sequence),revision:Number(row.revision),value:row.value})
  if (!change) throw new Error('Invalid stored sync change')
  return change
}

const timestamp = (value: number | null) => value === null ? null : new Date(value).toISOString()
const stepKey = (taskId: string, stepId: string) => {
  const digest = hash(taskId + ':' + stepId)
  return [digest.slice(0,8),digest.slice(8,12),'5'+digest.slice(13,16),'8'+digest.slice(17,20),digest.slice(20,32)].join('-')
}

async function persistTask(client: PoolClient, ownerId: string, id: string, revision: number, task: Task | null) {
  if (!task) {
    await client.query('UPDATE tasks SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND id=$2',[ownerId,id,revision])
    await client.query('UPDATE task_occurrences SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND id=$2',[ownerId,id,revision])
    await client.query('UPDATE occurrence_checklist_items SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND occurrence_id=$2',[ownerId,id,revision])
    await client.query('UPDATE reminder_rules SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND occurrence_id=$2',[ownerId,id,revision])
    return
  }
  await client.query(
    `INSERT INTO tasks (owner_id,id,title,estimate_minutes,priority,timezone,daymark_area,revision,description,recurrence)
     VALUES ($1,$2,$3,$4,$5,'UTC',$6,$7,$8,$9::jsonb)
     ON CONFLICT (owner_id,id) DO UPDATE SET title=excluded.title,estimate_minutes=excluded.estimate_minutes,
       priority=excluded.priority,daymark_area=excluded.daymark_area,revision=excluded.revision,
       description=excluded.description,recurrence=excluded.recurrence,updated_at=now(),deleted_at=NULL`,
    [ownerId,id,task.title,task.minutes,task.priority,task.area,revision,task.description ?? '',
      task.repeat ? JSON.stringify(task.repeat) : null])
  await client.query(
    `INSERT INTO task_occurrences
       (owner_id,id,task_id,occurrence_key,work_start,work_end,due_at,timezone,status,completed_at,revision,focused_seconds)
     VALUES ($1,$2,$2,'single',$3,$4,$5,'UTC',$6,$7,$8,$9)
     ON CONFLICT (owner_id,id) DO UPDATE SET work_start=excluded.work_start,work_end=excluded.work_end,
       due_at=excluded.due_at,status=excluded.status,completed_at=excluded.completed_at,
       revision=excluded.revision,focused_seconds=excluded.focused_seconds,updated_at=now(),deleted_at=NULL`,
    [ownerId,id,timestamp(task.workAt),timestamp(task.workAt===null ? null : task.workAt+task.minutes*60_000),
      timestamp(task.dueAt),task.doneAt===null ? 'open' : isSkippedOnce(task) ? 'skipped' : 'completed',timestamp(isSkippedOnce(task) ? null : task.doneAt),revision,task.focusedSeconds])
  const checklist = task.steps.map((step,position) => ({ id:stepKey(id,step.id), title:step.title, position, done:step.done }))
  await client.query(
    `UPDATE occurrence_checklist_items SET deleted_at=now(), updated_at=now(), revision=$3
     WHERE owner_id=$1 AND occurrence_id=$2 AND deleted_at IS NULL AND NOT (id = ANY($4::uuid[]))`,
    [ownerId,id,revision,checklist.map((step)=>step.id)])
  if (checklist.length) {
    await client.query(
      `INSERT INTO occurrence_checklist_items (owner_id,id,occurrence_id,title,position,checked_at,revision)
       SELECT $1,step.id,$2,step.title,step.position,CASE WHEN step.done THEN now() END,$3
       FROM jsonb_to_recordset($4::jsonb) AS step(id uuid,title text,position integer,done boolean)
       ON CONFLICT (owner_id,id) DO UPDATE SET title=excluded.title,position=excluded.position,
          checked_at=CASE WHEN excluded.checked_at IS NULL THEN NULL
            ELSE COALESCE(occurrence_checklist_items.checked_at,excluded.checked_at) END,
          revision=excluded.revision,updated_at=now(),deleted_at=NULL`,
      [ownerId,id,revision,JSON.stringify(checklist)])
  }
  // reminder_rules keeps the earliest alert; the full list travels in the synced task value.
  const remindBefore = task.reminders?.[0] ?? null
  if (remindBefore==null) {
    await client.query('UPDATE reminder_rules SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL',[ownerId,id,revision])
  } else {
    await client.query(
      `INSERT INTO reminder_rules (owner_id,id,occurrence_id,anchor,offset_minutes,revision)
       VALUES ($1,$2,$2,'work',$3,$4)
       ON CONFLICT (owner_id,id) DO UPDATE SET offset_minutes=excluded.offset_minutes,
        revision=excluded.revision,updated_at=now(),deleted_at=NULL`,[ownerId,id,remindBefore,revision])
  }
}

async function persistNote(client: PoolClient, ownerId: string, id: string, revision: number, note: Note | null) {
  if (!note) {
    await client.query('UPDATE notes SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND id=$2',[ownerId,id,revision])
    await client.query('UPDATE note_attachments SET deleted_at=now(), updated_at=now() WHERE owner_id=$1 AND note_id=$2 AND deleted_at IS NULL',[ownerId,id])
    return
  }
  await client.query(
    `INSERT INTO notes (owner_id,id,title,body,updated_at,revision) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (owner_id,id) DO UPDATE SET title=excluded.title,body=excluded.body,
       updated_at=excluded.updated_at,revision=excluded.revision,deleted_at=NULL`,
    [ownerId,id,note.title,note.body,timestamp(note.updatedAt),revision])
  // Attachment rows track which files a note owns; the bytes are uploaded separately.
  const attachments = note.attachments ?? []
  await client.query(
    `UPDATE note_attachments SET deleted_at=now(), updated_at=now()
      WHERE owner_id=$1 AND note_id=$2 AND deleted_at IS NULL AND NOT (id = ANY($3::uuid[]))`,
    [ownerId,id,attachments.map((item) => item.id)])
  for (const item of attachments) {
    await client.query(
      `INSERT INTO note_attachments (owner_id,id,note_id,object_key,mime_type,size_bytes,sha256,revision)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (owner_id,id) DO UPDATE SET note_id=excluded.note_id, mime_type=excluded.mime_type,
         size_bytes=excluded.size_bytes, sha256=excluded.sha256, revision=excluded.revision, updated_at=now(), deleted_at=NULL,
         uploaded_at=CASE WHEN note_attachments.sha256=excluded.sha256 AND note_attachments.size_bytes=excluded.size_bytes
           THEN note_attachments.uploaded_at ELSE NULL END`,
      [ownerId,item.id,id,ownerId+'/'+item.id,item.mime,item.size,item.sha256,revision])
  }
}

async function persistBlock(client: PoolClient, ownerId: string, id: string, revision: number, block: Block | null) {
  if (!block) {
    await client.query('UPDATE time_blocks SET deleted_at=now(), updated_at=now(), revision=$3 WHERE owner_id=$1 AND id=$2',[ownerId,id,revision])
    return
  }
  await client.query(
    `INSERT INTO time_blocks (owner_id,id,title,kind,starts_at,ends_at,timezone,revision) VALUES ($1,$2,$3,'busy',$4,$5,'device',$6)
     ON CONFLICT (owner_id,id) DO UPDATE SET title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,
       revision=excluded.revision,updated_at=now(),deleted_at=NULL`,
    [ownerId,id,block.title,timestamp(block.start),timestamp(block.end),revision])
}

export function applyMutation(ownerId: string, mutation: Mutation): Promise<MutationResult | 'operation-reused'> {
  return transaction(async (client) => {
    const { kind,id,value,operationId,expectedRevision } = mutation
    const requestHash = hash(JSON.stringify(mutation))
    await client.query('INSERT INTO sync_cursors(owner_id) VALUES ($1) ON CONFLICT DO NOTHING',[ownerId])
    await client.query('SELECT high_water FROM sync_cursors WHERE owner_id=$1 FOR UPDATE',[ownerId])
    const previous = await client.query('SELECT request_hash,result FROM applied_mutations WHERE owner_id=$1 AND operation_id=$2',[ownerId,operationId])
    if (previous.rows[0]) return previous.rows[0].request_hash === requestHash
      ? previous.rows[0].result as MutationResult : 'operation-reused'
    const records = await client.query<ChangeRow>(
      `SELECT entity,record_id,revision,sequence,value FROM sync_changes
       WHERE owner_id=$1 AND entity=$2 AND record_id=$3 ORDER BY sequence DESC LIMIT 1`,[ownerId,kind,id])
    const current = records.rows[0] ? readRow(records.rows[0]) : {kind,id,revision:0,sequence:0,value:null}
    if (current.revision !== expectedRevision) return { status:'conflict',change:current }
    const revision = current.revision + 1
    if (kind === 'task') await persistTask(client,ownerId,id,revision,value as Task | null)
    else if (kind === 'note') await persistNote(client,ownerId,id,revision,value as Note | null)
    else await persistBlock(client,ownerId,id,revision,value as Block | null)
    const cursor = await client.query('UPDATE sync_cursors SET high_water=high_water+1 WHERE owner_id=$1 RETURNING high_water',[ownerId])
    const change = {kind,id,value,revision,sequence:Number(cursor.rows[0].high_water)}
    await client.query(
      'INSERT INTO sync_changes(owner_id,sequence,entity,record_id,revision,value) VALUES ($1,$2,$3,$4,$5,$6::jsonb)',
      [ownerId,change.sequence,kind,id,revision,value===null ? null : JSON.stringify(value)])
    const result = { status:'applied',change } as const
    await client.query('INSERT INTO applied_mutations(owner_id,operation_id,request_hash,result) VALUES ($1,$2,$3,$4::jsonb)',
      [ownerId,operationId,requestHash,JSON.stringify(result)])
    return result
  })
}

export async function pullChanges(ownerId: string, cursor: number): Promise<ChangePage | null> {
  const result = await database().query<ChangeRow>(
    `SELECT entity,record_id,revision,sequence,value FROM sync_changes WHERE owner_id=$1 AND sequence>$2
     ORDER BY sequence LIMIT $3`,[ownerId,cursor,pageSize+1])
  const changes = result.rows.slice(0,pageSize).map(readRow)
  // Old versions are forgotten after 30 days (see forgetOld): a gap means this cursor is too old to catch up from.
  if (changes.some((change,i)=>change.sequence!==cursor+i+1)) return null
  if (!changes.length && cursor > 0) {
    const current = await database().query('SELECT high_water FROM sync_cursors WHERE owner_id=$1',[ownerId])
    if (cursor > Number(current.rows[0]?.high_water ?? 0)) return null
  }
  return {changes,cursor:changes.at(-1)?.sequence ?? cursor,more:result.rows.length>pageSize}
}

export async function bootstrap(ownerId: string, snapshot: number | null, after: string | null): Promise<BootstrapPage | null> {
  const [entity, id, trailing] = after?.split(':') ?? []
  if (after !== null && (snapshot===null || !isKind(entity) || !isId(id) || trailing!==undefined)) return null
  const current = await database().query('SELECT high_water FROM sync_cursors WHERE owner_id=$1',[ownerId])
  const latest = Number(current.rows[0]?.high_water ?? 0)
  const through = snapshot ?? latest
  if (!sequence(through) || through > latest) return null
  const result=await database().query<ChangeRow>(
    `SELECT DISTINCT ON(entity,record_id) entity,record_id,revision,sequence,value FROM sync_changes
     WHERE owner_id=$1 AND sequence<=$2 AND ($3::text IS NULL OR (entity,record_id)>($3::text,$4::uuid))
     ORDER BY entity,record_id,sequence DESC LIMIT $5`,[ownerId,through,entity ?? null,id ?? null,pageSize+1])
  const changes=result.rows.slice(0,pageSize).map(readRow)
  const last=changes.at(-1)
  return { changes,snapshot:through,after:result.rows.length>pageSize && last ? last.kind+':'+last.id : null }
}

/** The newest version of every open task, and of the closed ones planned from `since` on: all that is needed to look at a day. */
export async function currentTasks(ownerId: string, since: number): Promise<Change[]> {
  const result=await database().query<ChangeRow>(
    `SELECT * FROM (SELECT DISTINCT ON(record_id) entity,record_id,revision,sequence,value FROM sync_changes
       WHERE owner_id=$1 AND entity='task' ORDER BY record_id,sequence DESC) latest
     WHERE value IS NOT NULL AND (value->>'doneAt' IS NULL OR (value->>'workAt')::numeric>=$2)`,[ownerId,since])
  return result.rows.map(readRow)
}
