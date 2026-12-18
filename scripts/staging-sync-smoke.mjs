import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'

const origin = process.env.DAYMARK_SMOKE_ORIGIN
const credentials = JSON.parse(process.env.DAYMARK_SMOKE_CREDENTIALS ?? '[]')
if (new URL(origin).hostname !== 'jateens-daymark-staging.netlify.app' || credentials.length !== 2) {
  throw new Error('This test requires the Daymark staging origin and two disposable accounts.')
}

async function call(path,{method='GET',body,token,expected=200}={}) {
  const response=await fetch(new URL(path,origin),{
    method,signal:AbortSignal.timeout(25_000),redirect:'error',
    headers:{...(body ? {'content-type':'application/json'} : {}),...(token ? {authorization:'Bearer '+token} : {})},
    body:body ? JSON.stringify(body) : undefined,
  })
  assert.equal(response.status,expected,method+' '+path)
  return response.status===204 ? null : response.json()
}

for (let attempt=0;attempt<30;attempt++) {
  const response=await fetch(new URL('/v1/sync/bootstrap',origin),{signal:AbortSignal.timeout(10_000)})
    .catch(()=>null)
  if (response?.status===401) break
  if (attempt===29) throw new Error('Staging sync deployment did not become ready')
  await wait(4000)
}
const ready=await call('/v1/health')
assert.deepEqual(ready,{ok:true,environment:'staging',migration:'003_task_note_sync'})
const owner=await call('/v1/auth/sign-in',{method:'POST',body:credentials[0]})
const other=await call('/v1/auth/sign-in',{method:'POST',body:credentials[1]})
assert.notEqual(owner.accountId,other.accountId)
const taskId=randomUUID()
const noteId=randomUUID()
const stepId=randomUUID()
const task={id:taskId,title:'Staging smoke task',area:'Study',minutes:25,priority:2,
  workAt:Date.now()+3600000,dueAt:Date.now()+7200000,doneAt:null,focusedSeconds:120,
  remindBefore:10,steps:[{id:stepId,title:'Review inputs',done:true}]}
const note={id:noteId,title:'Staging smoke note',body:'Text stored in Neon',updatedAt:Date.now()}
const mutation=(kind,value,expectedRevision=0,id=value.id)=>({operationId:randomUUID(),kind,id,expectedRevision,value})
const push=(body,token=owner.accessToken,expected=200)=>call('/v1/sync/mutations',{method:'POST',body,token,expected})
async function snapshot(token) {
  const found=[]
  let page=await call('/v1/sync/bootstrap',{token})
  while(true) {
    found.push(...page.changes)
    if (!page.after) return {found,through:page.snapshot}
    page=await call('/v1/sync/bootstrap?snapshot='+page.snapshot+'&after='+encodeURIComponent(page.after),{token})
  }
}

try {
  const first=mutation('task',task)
  const added=await push(first)
  assert.equal(added.change.revision,1)
  assert.equal(added.change.value.steps[0].done,true)
  assert.deepEqual(await push(first),added,'same delivery is idempotent')
  await push({...first,value:{...task,title:'A different operation'}},owner.accessToken,409)
  const addedNote=await push(mutation('note',note))
  assert.equal(addedNote.change.value.body,note.body)
  const competing=['First edit','Second edit'].map((title)=>mutation('task',{...task,title},1))
  const parallel=await Promise.all(competing.map((candidate)=>fetch(new URL('/v1/sync/mutations',origin),{
    method:'POST',signal:AbortSignal.timeout(25_000),redirect:'error',
    headers:{'content-type':'application/json',authorization:'Bearer '+owner.accessToken},
    body:JSON.stringify(candidate),
  })))
  assert.deepEqual(parallel.map((response)=>response.status).sort((a,b)=>a-b),[200,409])
  const stable=await snapshot(owner.accessToken)
  const saved=stable.found.find((change)=>change.id===taskId)
  assert.equal(saved?.revision,2)
  assert.ok(['First edit','Second edit'].includes(saved.value.title))
  assert.ok(stable.found.some((change)=>change.id===noteId))
  const stale=await push(mutation('task',task,1),owner.accessToken,409)
  assert.equal(stale.status,'conflict')
  assert.equal(stale.change.revision,2)
  assert.ok(!(await snapshot(other.accessToken)).found.some((change)=>[taskId,noteId].includes(change.id)))
  const independent=await push({...first,value:{...task,title:'Other account task'}},other.accessToken)
  assert.equal(independent.change.revision,1)
  assert.equal((await snapshot(owner.accessToken)).found.find((change)=>change.id===taskId).value.title,saved.value.title)

  const removed=await push(mutation('note',null,1,noteId))
  assert.equal(removed.change.value,null)
  const delta=await call('/v1/sync/changes?cursor='+stable.through,{token:owner.accessToken})
  assert.equal(delta.changes.length,1)
  assert.equal(delta.changes[0].id,noteId)
  assert.equal(delta.changes[0].value,null)
  const rotated=await call('/v1/auth/refresh',{method:'POST',body:{refreshToken:owner.refreshToken}})
  assert.equal(rotated.accountId,owner.accountId)
  assert.ok((await snapshot(rotated.accessToken)).found.some((change)=>change.id===taskId))
  await call('/v1/auth/sign-out',{method:'POST',body:{refreshToken:rotated.refreshToken},expected:204})
  await call('/v1/sync/bootstrap',{token:rotated.accessToken,expected:401})
  console.log('Staging task and note persistence, retries, concurrent edits, account isolation, deletes and session rotation passed.')
} finally {
  await Promise.allSettled([owner,other].map((session)=>call('/v1/auth/sign-out',{method:'POST',token:session.accessToken,expected:204})))
}
