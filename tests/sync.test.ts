import assert from 'node:assert/strict'
import { test } from 'node:test'
import { entityKey, readMutation, type Change, type Mutation } from '../src/domain/sync.ts'
import { acceptChanges, acceptMutation, nextMutation, newWorkspace, queuePlan, resolveConflict } from '../src/domain/workspace.ts'

const id='49ca8975-d09c-43ed-bc4c-830c65eb37ba'
const op='6c072c0a-85f5-4240-84ff-75fb19173443'
const secondOp='df352ff6-cd84-4186-b272-3879129d3023'
const note={id,title:'Outline',body:'First version',updatedAt:1}
const later={...note,body:'Saved while syncing',updatedAt:3}
const remote={...note,body:'Edited on another phone',updatedAt:4}
const key=entityKey('note',id)
const result=(mutation:Mutation,sequence=1):Change=>({
  kind:mutation.kind,id:mutation.id,value:mutation.value,revision:mutation.expectedRevision+1,sequence,
})

test('offline save persists the request and a second edit survives a replayed first response',()=>{
  let stored=newWorkspace()
  stored=queuePlan(stored,{...stored.plan,notes:[note]},true)
  const first=nextMutation(stored,()=>op)
  assert.ok(first.mutation)
  assert.equal(first.mutation.expectedRevision,0)
  stored=JSON.parse(JSON.stringify(first.workspace))
  stored=queuePlan(stored,{...stored.plan,notes:[later]},true)
  assert.deepEqual(nextMutation(stored,()=>secondOp).mutation,first.mutation)
  stored=acceptMutation(stored,first.mutation,result(first.mutation),false)
  assert.deepEqual(stored.plan.notes,[later])
  assert.equal(nextMutation(stored,()=>secondOp).mutation?.expectedRevision,1)
})

test('two device edits pause only that item until the owner picks a version',()=>{
  const stored=acceptChanges(newWorkspace(),[{kind:'note',id,revision:1,sequence:1,value:note}])
  const local=queuePlan(stored,{...stored.plan,notes:[later]},true)
  const conflict=acceptChanges(local,[{kind:'note',id,revision:2,sequence:2,value:remote}])
  assert.deepEqual(conflict.plan.notes,[later])
  assert.equal(nextMutation(conflict,()=>op).mutation,null)
  assert.equal(nextMutation(resolveConflict(conflict,key,'local'),()=>op).mutation?.expectedRevision,2)
  const cloud=resolveConflict(conflict,key,'cloud')
  assert.deepEqual(cloud.plan.notes,[remote])
  assert.equal(cloud.sync.pending[key],undefined)
})

test('remote tombstones do not resurrect items and stale pages cannot replace an applied write',()=>{
  const synced=acceptChanges(newWorkspace(),[{kind:'note',id,revision:1,sequence:1,value:note}])
  const removed=acceptChanges(synced,[{kind:'note',id,revision:2,sequence:2,value:null}])
  const replay=acceptChanges(removed,[{kind:'note',id,revision:1,sequence:1,value:note}])
  assert.deepEqual(replay.plan.notes,[])
  assert.equal(replay.sync.known[key].revision,2)
})

test('validates immutable operation, entity ownership boundary and note constraints',()=>{
  assert.equal(readMutation({kind:'note',id,operationId:op,expectedRevision:0,value:note})?.operationId,op)
  assert.equal(readMutation({kind:'note',id,operationId:op,expectedRevision:0,value:{...note,id:secondOp}}),null)
  assert.equal(readMutation({kind:'note',id,operationId:op,expectedRevision:0,value:{...note,body:'x'.repeat(12_001)}}),null)
})

test('validates note attachments', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const id = '0b5d7d3e-6f1a-4c2b-9a7e-1f2d3c4b5a69'
  const item = { id: '1c5d7d3e-6f1a-4c2b-9a7e-1f2d3c4b5a69', kind: 'image', mime: 'image/jpeg', size: 1200,
    sha256: 'a'.repeat(64), createdAt: 1_700_000_000_000 }
  const note = { id, title: '', body: '', updatedAt: 1_700_000_000_000, attachments: [item] }
  assert.deepEqual(readValue('note', id, note), note)
  assert.equal(readValue('note', id, { ...note, attachments: [{ ...item, kind: 'audio' }] }), undefined)
  assert.equal(readValue('note', id, { ...note, attachments: [{ ...item, size: 5_000_000 }] }), undefined)
  assert.equal(readValue('note', id, { ...note, attachments: [item, item] }), undefined)
  assert.equal(readValue('note', id, { ...note, attachments: [] }), undefined)
  const { attachments, ...plain } = note
  assert.deepEqual(readValue('note', id, { ...plain, body: 'hi', attachments: [] }), { ...plain, body: 'hi' })
})

test('syncs busy blocks, including ones created before block sync', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const id = '2c5d7d3e-6f1a-4c2b-9a7e-1f2d3c4b5a69'
  const block = { id, title: 'Gym', start: 1_700_000_000_000, end: 1_700_003_600_000 }
  assert.deepEqual(readValue('block', id, block), block)
  assert.equal(readValue('block', id, { ...block, end: block.start }), undefined)
  const plan = { ...newWorkspace().plan, blocks: [block] }
  const old = { ...newWorkspace(plan), sync: { ...newWorkspace(plan).sync, bootstrapped: true } }
  // Any later change uploads the block the account has never seen.
  const next = queuePlan(old, { ...plan, window: 45 }, true)
  assert.ok(next.sync.pending[entityKey('block', id)])
  const remote: Change = { kind: 'block', id, revision: 1, sequence: 1, value: { ...block, title: 'Gym (moved)' } }
  assert.equal(acceptChanges(newWorkspace(), [remote]).plan.blocks[0]?.title, 'Gym (moved)')
})

test('tasks carry several reminders, and an old single reminder becomes a list', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const { reminderTimes, withReminders } = await import('../src/domain/planner.ts')
  const id = '3c5d7d3e-6f1a-4c2b-9a7e-1f2d3c4b5a69'
  const base = { id, title: 'Call', area: 'Work', minutes: 30, priority: 1, workAt: 1_700_000_000_000, dueAt: null, doneAt: null,
    focusedSeconds: 0, steps: [] }
  const many = readValue('task', id, { ...base, reminders: [0, 30, 10] }) as { reminders?: number[] }
  assert.deepEqual(many.reminders, [30, 10, 0])
  assert.deepEqual((readValue('task', id, { ...base, remindBefore: 15 }) as { reminders?: number[] }).reminders, [15])
  assert.equal('reminders' in (readValue('task', id, { ...base, remindBefore: null }) as object), false)
  assert.equal(readValue('task', id, { ...base, reminders: [10, 10] }), undefined)
  assert.equal(readValue('task', id, { ...base, reminders: [1, 2, 3, 4, 5, 6, 7] }), undefined)
  assert.equal(readValue('task', id, { ...base, workAt: null, reminders: [10] }), undefined)
  const task = withReminders({ ...base, remindBefore: 5 } as never, [0, 30])
  assert.equal('remindBefore' in task, false)
  assert.deepEqual(reminderTimes(task), [base.workAt - 30 * 60_000, base.workAt])
})

test('task colours sync, and an API that drops them cannot cause endless resends', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const { taskColor, taskColors } = await import('../src/domain/planner.ts')
  const plain = { id, title: 'Gym', area: 'Personal' as const, minutes: 30, priority: 1, workAt: null, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [] }
  const task = { ...plain, color: 'teal' as const }
  assert.deepEqual(readValue('task', id, task), task)
  assert.equal(readValue('task', id, { ...plain, color: 'neon' }), undefined)
  assert.equal(taskColor(task), 'teal')
  assert.equal(taskColor(plain), taskColor({ title: ' gym ' }))
  assert.ok(taskColors.includes(taskColor(plain)))

  let stored = newWorkspace()
  stored = queuePlan(stored, { ...stored.plan, tasks: [task] }, true)
  const sent = nextMutation(stored, () => op)
  assert.ok(sent.mutation)
  stored = acceptMutation(sent.workspace, sent.mutation, { ...result(sent.mutation), value: plain }, false)
  assert.equal(nextMutation(stored, () => secondOp).mutation, null)
  assert.deepEqual(stored.plan.tasks, [task])
})

test('edits to different things of one task are joined; the same thing still asks', () => {
  const task = { id, title: 'Call', area: 'Work' as const, minutes: 30, priority: 1, workAt: 1_700_000_000_000, dueAt: null, doneAt: null, focusedSeconds: 60, steps: [] }
  const key = entityKey('task', id)
  const start = acceptChanges(newWorkspace(), [{ kind: 'task', id, revision: 1, sequence: 1, value: task }])
  const mine = queuePlan(start, { ...start.plan, tasks: [{ ...task, color: 'teal', focusedSeconds: 100 }] }, true)
  const theirs = { ...task, title: 'Call Mihir', focusedSeconds: 90 }
  const joined = acceptChanges(mine, [{ kind: 'task', id, revision: 2, sequence: 2, value: theirs }])
  assert.deepEqual(joined.plan.tasks, [{ ...theirs, color: 'teal', focusedSeconds: 130 }])
  assert.equal(nextMutation(joined, () => op).mutation?.expectedRevision, 2)
  // The same, when the clash is only noticed by the server's answer to an upload.
  const sent = nextMutation(mine, () => op)
  const answered = acceptMutation(sent.workspace, sent.mutation!, { kind: 'task', id, revision: 2, sequence: 2, value: theirs }, true)
  assert.deepEqual(answered.plan.tasks, joined.plan.tasks)
  assert.equal(answered.sync.pending[key].conflict, undefined)
  // An upload whose answer was lost, with a background download in between.
  const pulled = acceptChanges(sent.workspace, [{ kind: 'task', id, revision: 2, sequence: 2, value: theirs }])
  assert.deepEqual(acceptMutation(pulled, sent.mutation!, { kind: 'task', id, revision: 2, sequence: 2, value: theirs }, true).plan.tasks, joined.plan.tasks)
  const clash = acceptChanges(mine, [{ kind: 'task', id, revision: 2, sequence: 2, value: { ...task, color: 'red' } }])
  assert.equal(clash.sync.pending[key].conflict, true)
  const removed = acceptChanges(mine, [{ kind: 'task', id, revision: 2, sequence: 2, value: null }])
  assert.equal(removed.sync.pending[key].conflict, true)
})

test('skipped days sync, and bad ones are refused', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const task = { id, title: 'Gym', area: 'Personal', minutes: 30, priority: 1, workAt: 1_700_000_000_000, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [] }
  const repeat = { every: 'day' }
  assert.deepEqual((readValue('task', id, { ...task, repeat, skips: [5, 3, 5] }) as { skips?: number[] }).skips, [3, 5])
  // A task that stopped repeating keeps them.
  assert.deepEqual((readValue('task', id, { ...task, skips: [5] }) as { skips?: number[] }).skips, [5])
  assert.equal(readValue('task', id, { ...task, repeat, skips: ['x'] }), undefined)
})

test('a note keeps its task link through sync, and a bad link is refused', async () => {
  const { readValue } = await import('../src/domain/sync.ts')
  const linked = { ...note, taskId: secondOp }
  assert.deepEqual(readValue('note', id, linked), linked)
  assert.equal(readValue('note', id, { ...note, taskId: 'x' }), undefined)
  assert.equal(readValue('note', id, { ...note, taskId: null }), undefined)
  const start = acceptChanges(newWorkspace(), [{ kind: 'note', id, revision: 1, sequence: 1, value: linked }])
  const edited = queuePlan(start, { ...start.plan, notes: [{ ...linked, body: 'More' }] }, true)
  assert.deepEqual(nextMutation(edited, () => op).mutation?.value, { ...linked, body: 'More' })
  const unlinked = queuePlan(start, { ...start.plan, notes: [note] }, true)
  assert.equal('taskId' in (nextMutation(unlinked, () => op).mutation!.value as object), false)
})
