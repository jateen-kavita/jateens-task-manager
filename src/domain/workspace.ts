import { emptyPlan, type Block, type Note, type Plan, type Task } from './planner.ts'
import { entityKey, mergeValues, readValue, sameValue, type Change, type Entity, type Mutation } from './sync.ts'

/** `base` is the account's version that this edit started from. */
type Pending = Entity & { flight?: Mutation; conflict?: true; base?: Entity['value'] }
export type Workspace = {
  plan: Plan
  sync: {
    cursor: number
    bootstrapped: boolean
    snapshot: number | null
    after: string | null
    known: Record<string, Change>
    pending: Record<string, Pending>
  }
}

export function newWorkspace(plan: Plan = emptyPlan): Workspace {
  return { plan,sync:{cursor:0,bootstrapped:false,snapshot:null,after:null,known:{},pending:{}} }
}

function remove<T>(records: Record<string,T>, key: string) {
  const result = { ...records }
  delete result[key]
  return result
}

function entities(plan: Plan) {
  return [
    ...plan.tasks.map((task)=>({kind:'task' as const,id:task.id,value:task})),
    ...plan.notes.map((note)=>({kind:'note' as const,id:note.id,value:note})),
    ...plan.blocks.map((block)=>({kind:'block' as const,id:block.id,value:block})),
  ]
}

function replaceEntity(plan: Plan, entity: Entity): Plan {
  const {kind,id,value}=entity
  if (kind==='block') {
    const other=plan.blocks.filter((block)=>block.id!==id)
    return {...plan,blocks:value ? [...other,value as Block].sort((a,b)=>a.start-b.start || a.id.localeCompare(b.id)) : other}
  }
  if (kind==='note') {
    const other=plan.notes.filter((note)=>note.id!==id)
    const notes=value ? [...other,value as Note].sort((a,b)=>b.updatedAt-a.updatedAt || a.id.localeCompare(b.id)) : other
    return {...plan,notes}
  }
  const task=value as Task | null
  const tasks=task && plan.tasks.some((item)=>item.id===id)
    ? plan.tasks.map((item)=>item.id===id ? task : item)
    : task ? [...plan.tasks,task] : plan.tasks.filter((item)=>item.id!==id)
  if (task && task.doneAt===null) return {...plan,tasks}
  const snoozes=plan.snoozes ? remove(plan.snoozes,id) : undefined
  return {...plan,tasks,snoozes,session:plan.session?.taskId===id ? null : plan.session}
}

export function queuePlan(workspace: Workspace, plan: Plan, cloud: boolean): Workspace {
  if (!cloud) return {...workspace,plan}
  const old=entities(workspace.plan)
  const current=entities(plan)
  const oldByKey=new Map(old.map((entity)=>[entityKey(entity.kind,entity.id),entity]))
  const currentKeys=new Set(current.map((entity)=>entityKey(entity.kind,entity.id)))
  const changed: Entity[]=[
    ...current.filter((entity)=>!sameValue(oldByKey.get(entityKey(entity.kind,entity.id))?.value ?? null,entity.value)),
    // Blocks used to be device-only: send any that the account has never seen.
    ...current.filter((entity)=>entity.kind==='block' && sameValue(oldByKey.get(entityKey(entity.kind,entity.id))?.value ?? null,entity.value)
      && !workspace.sync.known[entityKey(entity.kind,entity.id)] && !workspace.sync.pending[entityKey(entity.kind,entity.id)]),
    ...old.filter((entity)=>!currentKeys.has(entityKey(entity.kind,entity.id))).map((entity)=>({...entity,value:null})),
  ]
  const pending={...workspace.sync.pending}
  for (const entity of changed) {
    const key=entityKey(entity.kind,entity.id)
    const value=readValue(entity.kind,entity.id,entity.value)
    if (value===undefined) throw new Error('A task, note or block contains fields that cannot sync.')
    const current=pending[key]
    if (!current?.flight && !current?.conflict && sameValue(workspace.sync.known[key]?.value ?? null,value)) delete pending[key]
    else pending[key]={ base:workspace.sync.known[key]?.value, ...current, ...entity, value }
  }
  return {...workspace,plan,sync:{...workspace.sync,pending}}
}

/** `refused` holds the keys of changes the server would not take a moment ago; the others go first. */
export function nextMutation(workspace: Workspace, createId: () => string, refused: ReadonlySet<string> = new Set()) {
  const ready=Object.entries(workspace.sync.pending).filter(([key,entry])=>!entry.conflict && !refused.has(key))
  const selected=ready.find(([,entry])=>entry.flight) ?? ready[0]
  if (!selected) return {workspace,mutation:null}
  const [key,entry]=selected
  if (entry.flight) return {workspace,mutation:entry.flight}
  const mutation: Mutation={kind:entry.kind,id:entry.id,value:entry.value,
    expectedRevision:workspace.sync.known[key]?.revision ?? 0,operationId:createId()}
  return {workspace:{...workspace,sync:{...workspace.sync,pending:{...workspace.sync.pending,[key]:{...entry,flight:mutation}}}},mutation}
}

export function acceptMutation(workspace: Workspace, sent: Mutation, change: Change, conflict: boolean): Workspace {
  const key=entityKey(sent.kind,sent.id)
  const entry=workspace.sync.pending[key]
  if (!entry || entry.flight?.operationId!==sent.operationId) return workspace
  const current=workspace.sync.known[key]
  const newer=current && current.revision>change.revision
  // An older API may not know a new field and leave it out of its answer. The write still landed, so keep what
  // was sent instead of sending it again and again.
  const settled=!conflict && !newer && sameValue(entry.value,sent.value)
  const latest=newer ? current : settled ? {...change,value:sent.value} : change
  const known={...workspace.sync.known,[key]:latest}
  const merged=conflict ? mergeValues(entry.kind,entry.id,entry.base ?? current?.value,entry.value,latest.value) : undefined
  const value=merged ?? entry.value
  const same=sameValue(value,latest.value)
  const pending=same ? remove(workspace.sync.pending,key)
    : {...workspace.sync.pending,[key]:{kind:entry.kind,id:entry.id,value,base:latest.value,conflict:conflict && !merged ? true as const : undefined}}
  return {...workspace,plan:same ? replaceEntity(workspace.plan,latest) : merged ? replaceEntity(workspace.plan,{...entry,value:merged}) : workspace.plan,
    sync:{...workspace.sync,known,pending}}
}

export function acceptChanges(workspace: Workspace, incoming: Change[]): Workspace {
  let plan=workspace.plan
  const pending={...workspace.sync.pending}
  const known={...workspace.sync.known}
  for (const change of incoming) {
    const key=entityKey(change.kind,change.id)
    if (known[key] && known[key].revision>=change.revision) continue
    const before=known[key]?.value
    known[key]=change
    const entry=pending[key]
    if (entry) {
      if (sameValue(entry.value,change.value) && !entry.flight) {
        delete pending[key]
        plan=replaceEntity(plan,change)
      } else if (!entry.flight) {
        const merged=entry.conflict ? undefined : mergeValues(entry.kind,entry.id,entry.base ?? before,entry.value,change.value)
        if (!merged) pending[key]={...entry,conflict:true}
        else {
          plan=replaceEntity(plan,{...entry,value:merged})
          if (sameValue(merged,change.value)) delete pending[key]
          else pending[key]={kind:entry.kind,id:entry.id,value:merged,base:change.value}
        }
      }
    } else plan=replaceEntity(plan,change)
  }
  return {...workspace,plan,sync:{...workspace.sync,known,pending}}
}

export function resolveConflict(workspace: Workspace, key: string, choice: 'local' | 'cloud'): Workspace {
  const entry=workspace.sync.pending[key]
  if (!entry?.conflict) return workspace
  if (choice==='local') {
    const pending={...workspace.sync.pending,[key]:{kind:entry.kind,id:entry.id,value:entry.value,base:workspace.sync.known[key]?.value}}
    return {...workspace,sync:{...workspace.sync,pending}}
  }
  const cloud=workspace.sync.known[key] ?? {...entry,value:null}
  return {...workspace,plan:replaceEntity(workspace.plan,cloud),
    sync:{...workspace.sync,pending:remove(workspace.sync.pending,key)}}
}

export function resetSnapshot(workspace: Workspace): Workspace {
  let plan=workspace.plan
  for (const [key,entry] of Object.entries(workspace.sync.known)) {
    if (!workspace.sync.pending[key]) plan=replaceEntity(plan,{...entry,value:null})
  }
  return {...workspace,plan,sync:{...workspace.sync,known:{},cursor:0,bootstrapped:false,snapshot:null,after:null}}
}
