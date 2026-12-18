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
