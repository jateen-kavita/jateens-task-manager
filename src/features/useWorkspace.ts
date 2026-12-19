import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { CloudError, CloudSession, cloudOrigin } from '../data/cloud'
import { transferAttachments } from './attachments'
import { localScope, readWorkspace, removeWorkspace, writeWorkspace } from '../data/local'
import type { Plan } from '../domain/planner'
import { entityKey } from '../domain/sync'
import { acceptChanges, acceptMutation, nextMutation, queuePlan, resetSnapshot, resolveConflict, type Workspace } from '../domain/workspace'

type State = { workspace:Workspace; session:CloudSession | null }
type Status = 'local' | 'waiting' | 'syncing' | 'synced' | 'offline' | 'sign-in' | 'error'
const scope = (view:State) => view.session?.scope ?? localScope
const syncDelay=30_000

export function useWorkspace() {
  const [view,setView]=useState<State|null>(null)
  const [status,setStatus]=useState<Status>('local')
  const [loadError,setLoadError]=useState(false)
  const state=useRef<State|null>(null)
  const queue=useRef<Promise<void>>(Promise.resolve())
  const running=useRef<CloudSession|null>(null)
  const retry=useRef({count:0,until:0})
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const signInRequired=useRef(false)

  const serial=useCallback(function <T>(fn:()=>Promise<T>) {
    const pending=queue.current.then(fn)
    queue.current=pending.then(()=>undefined,()=>undefined)
    return pending
  },[])

  const show=useCallback((value:State)=>{
    state.current=value
    setView(value)
  },[])

  const save=useCallback(async (active:State,workspace:Workspace)=>{
    if (workspace===active.workspace) return
    await writeWorkspace(scope(active),workspace)
    show({...active,workspace})
  },[show])

  const load=useCallback(()=>{
    setLoadError(false)
    void serial(async()=>{
      const session=await CloudSession.restore()
      const workspace=await readWorkspace(session?.scope ?? localScope)
      show({workspace,session})
      setStatus(session ? 'waiting' : 'local')
    }).catch(()=>setLoadError(true))
  },[serial,show])
  useEffect(load,[load])

  const sync=useCallback(async (manual=false)=>{
    const client=state.current?.session
    if (!client || running.current===client || signInRequired.current) return
    if (!manual && Date.now()<retry.current.until) return
    running.current=client
    const current=()=>state.current?.session===client ? state.current : null
    setStatus('syncing')
    try {
      let more=false
      let active=current()
      for (let i=0; active && !active.workspace.sync.bootstrapped && i<20; i++) {
        const {snapshot,after}=active.workspace.sync
        const page=await client.bootstrap(snapshot,after)
        await serial(async()=>{
          const latest=current()
          if (!latest) return
          const workspace=acceptChanges(latest.workspace,page.changes)
          const complete=page.after===null
          await save(latest,{...workspace,sync:{...workspace.sync,
            bootstrapped:complete,cursor:complete ? page.snapshot : workspace.sync.cursor,
            snapshot:complete ? null : page.snapshot,after:page.after}})
        })
        active=current()
      }
      if (!active) return
      if (active.workspace.sync.bootstrapped) {
        for (let i=0;i<60;i++) {
          const selected=await serial(async()=>{
            const latest=current()
            if (!latest) return null
            const next=nextMutation(latest.workspace,randomUUID)
            await save(latest,next.workspace)
            return next.mutation
          })
          if (!selected) break
          const result=await client.mutate(selected)
          await serial(async()=>{
            const latest=current()
            if (latest) await save(latest,acceptMutation(latest.workspace,selected,result.change,result.status==='conflict'))
          })
        }
        for (let i=0;i<20;i++) {
          const latest=current()
          if (!latest) return
          const page=await client.changes(latest.workspace.sync.cursor)
          await serial(async()=>{
            const latest=current()
            if (!latest) return
            const workspace=acceptChanges(latest.workspace,page.changes)
            await save(latest,{...workspace,sync:{...workspace.sync,cursor:page.cursor}})
          })
          more=page.more
          if (!more) break
        }
      } else more=true
      active=current()
      if (!active) return
      retry.current={count:0,until:0}
      void transferAttachments(active.workspace.plan,client)
      const pending=Object.values(active.workspace.sync.pending).some((entry)=>!entry.conflict)
      setStatus(more || pending ? 'waiting' : 'synced')
    } catch(error) {
      if (!current()) return
      const cause=error instanceof CloudError ? error.code : 'invalid'
      if (cause==='reset') {
        await serial(async()=>{
          const latest=current()
          if (latest) await save(latest,resetSnapshot(latest.workspace))
        }).catch(()=>undefined)
        setStatus('waiting')
        return
      }
      if (cause==='sign-in') {
        signInRequired.current=true
        setStatus('sign-in')
        return
      }
      const count=retry.current.count+1
      retry.current={count,until:Date.now()+Math.min(300_000,3000*2**Math.min(count,7))}
      setStatus(cause==='offline' || cause==='unavailable' ? 'offline' : 'error')
    } finally {
      if (running.current===client) running.current=null
    }
  },[save,serial])

  const schedule=useCallback(()=>{
    if (timer.current!==null) clearTimeout(timer.current)
    timer.current=setTimeout(()=>{timer.current=null;void sync()},600)
  },[sync])

  useEffect(()=>{
    if (!view?.session) return
    schedule()
    const pulse=setInterval(()=>{if(AppState.currentState==='active') void sync()},syncDelay)
    const listener=AppState.addEventListener('change',(next)=>{if(next==='active') void sync(true)})
    return ()=>{
      if (timer.current!==null) clearTimeout(timer.current)
      timer.current=null
      clearInterval(pulse)
      listener.remove()
    }
  },[view?.session,schedule,sync])

  useEffect(()=>{
    if (status==='waiting') schedule()
  },[status,schedule,view?.session])

  const mutate=useCallback((change:(latest:Plan)=>Plan)=>{
    const expected=state.current
    return serial(async()=>{
      const active=state.current
      if (!active || !expected || scope(active)!==scope(expected)) throw new Error('Workspace changed')
      const plan=change(active.workspace.plan)
      await save(active,queuePlan(active.workspace,plan,!!active.session))
      if (active.session) schedule()
    })
  },[save,schedule,serial])

  async function signIn(username:string,password:string,create=false) {
    const next=create ? await CloudSession.signUp(username,password) : await CloudSession.signIn(username,password)
    await serial(async()=>{
      const previous=state.current
      if (previous?.session && next.scope!==scope(previous)) {
        next.close()
        void next.revoke()
        throw new Error('Sign out before using a different account.')
      }
      const workspace=await readWorkspace(next.scope)
      await next.store()
      previous?.session?.close()
      show({workspace,session:next})
      retry.current={count:0,until:0}
      signInRequired.current=false
      setStatus('waiting')
    }).catch((error:unknown)=>{next.close();throw error})
  }

  async function signOut() {
    const active=state.current?.session
    if (!active) return true
    await serial(async()=>{
      if (state.current?.session!==active) return
      const workspace=await readWorkspace(localScope)
      await active.forget()
      signInRequired.current=false
      show({workspace,session:null})
      setStatus('local')
    })
    return active.revoke()
  }

  async function changePassword(current:string,next:string) {
    const active=state.current?.session
    if (!active) throw new CloudError('sign-in')
    await active.changePassword(current,next)
  }

  /** Deletes the account on the server, then its copy on this device. The device-only workspace is kept. */
  async function deleteAccount(password:string) {
    const active=state.current?.session
    if (!active) throw new CloudError('sign-in')
    await active.deleteAccount(password)
    await serial(async()=>{
      await active.forget()
      await removeWorkspace(active.scope)
      signInRequired.current=false
      show({workspace:await readWorkspace(localScope),session:null})
      setStatus('local')
    })
  }

  async function importLocal() {
    await serial(async()=>{
      const active=state.current
      if (!active?.session || !active.workspace.sync.bootstrapped) throw new Error('Connect to the account before importing.')
      const local=(await readWorkspace(localScope)).plan
      const { plan,sync }=active.workspace
      const ids=new Set([...Object.keys(sync.known),...plan.tasks.map((task)=>entityKey('task',task.id)),
        ...plan.notes.map((note)=>entityKey('note',note.id))])
      const merged={...plan,tasks:[...plan.tasks,...local.tasks.filter((task)=>!ids.has(entityKey('task',task.id)))],
        notes:[...plan.notes,...local.notes.filter((note)=>!ids.has(entityKey('note',note.id)))]}
      await save(active,queuePlan(active.workspace,merged,true))
    })
    schedule()
  }

  async function choose(key:string,choice:'local'|'cloud') {
    await serial(async()=>{
      const active=state.current
      if (active?.session) await save(active,resolveConflict(active.workspace,key,choice))
    })
    schedule()
  }

  return {view,loadError,load,mutate,signIn,signOut,changePassword,deleteAccount,importLocal,choose,status,
    configured:!!cloudOrigin,syncNow:()=>void sync(true)}
}
