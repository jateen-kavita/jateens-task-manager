import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { CloudError, CloudSession, cloudOrigin } from '../data/cloud'
import { clearAttachments, transferAttachments } from './attachments'
import { localScope, readWorkspace, removeWorkspace, writeWorkspace } from '../data/local'
import { settle, type Plan } from '../domain/planner'
import { entityKey } from '../domain/sync'
import { acceptChanges, acceptMutation, newWorkspace, nextMutation, queuePlan, resetSnapshot, resolveConflict, type Workspace } from '../domain/workspace'

type State = { workspace:Workspace; session:CloudSession | null }
type Status = 'local' | 'waiting' | 'syncing' | 'synced' | 'offline' | 'sign-in' | 'error'
const scope = (view:State) => view.session?.scope ?? localScope
/** How often an open app looks at whether to check the server for changes made elsewhere. */
const syncDelay=4_000
/** It checks every 4 seconds while things are changing, then every 15, then every 30 once nothing has changed for a while. */
const quietDelay=(quiet:number)=>quiet<60_000 ? 0 : quiet<300_000 ? 15_000 : 30_000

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
  const lastChange=useRef(Date.now())
  const lastCheck=useRef(0)
  /** Changes the server refused, with the time to try them again. They wait here so that everything else still syncs. */
  const refused=useRef(new Map<string,number>())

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
    // Signed out there is nothing to keep: the phone only caches an account's data.
    if (active.session) await writeWorkspace(scope(active),workspace)
    show({...active,workspace})
  },[show])

  const load=useCallback(()=>{
    setLoadError(false)
    void serial(async()=>{
      const session=await CloudSession.restore()
      // Everything lives in the account; the phone only keeps a cache of it. Drop the old device-only workspace.
      void removeWorkspace(localScope).catch(()=>undefined)
      const workspace=session ? await readWorkspace(session.scope) : newWorkspace()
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
    lastCheck.current=Date.now()
    if (manual) lastChange.current=Date.now()
    const current=()=>state.current?.session===client ? state.current : null
    const start=current()?.workspace.sync
    // Quiet background checks don't flash "Syncing…"; only real uploads and first downloads do.
    if (!start?.bootstrapped || Object.keys(start.pending).length) setStatus('syncing')
    try {
      let more=false
      let outages=0
      for (const [key,until] of refused.current) if (manual || until<=Date.now()) refused.current.delete(key)
      let active=current()
      for (let i=0; active && !active.workspace.sync.bootstrapped && i<20; i++) {
        const {snapshot,after}=active.workspace.sync
        const page=await client.bootstrap(snapshot,after)
        await serial(async()=>{
          const latest=current()
          if (!latest) return
          const accepted=acceptChanges(latest.workspace,page.changes)
          const workspace={...accepted,plan:settle(latest.workspace.plan,accepted.plan,Date.now())}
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
            const next=nextMutation(latest.workspace,randomUUID,new Set(refused.current.keys()))
            await save(latest,next.workspace)
            return next.mutation
          })
          if (!selected) break
          let result
          try { result=await client.mutate(selected) } catch(error) {
            const code=error instanceof CloudError ? error.code : 'invalid'
            // One change that is refused, or that the server fails on, waits; when a second one fails too, the server is down.
            if (code!=='invalid' && (code!=='unavailable' || ++outages>1)) throw error
            refused.current.set(entityKey(selected.kind,selected.id),Date.now()+300_000)
            continue
          }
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
            if (page.changes.length) lastChange.current=Date.now()
            else if (page.cursor===latest.workspace.sync.cursor) return
            const accepted=acceptChanges(latest.workspace,page.changes)
            const workspace={...accepted,plan:settle(latest.workspace.plan,accepted.plan,Date.now())}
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
      const pending=Object.entries(active.workspace.sync.pending).some(([key,entry])=>!entry.conflict && !refused.current.has(key))
      setStatus(more || pending ? 'waiting' : refused.current.size ? 'error' : 'synced')
    } catch(error) {
      if (!current()) return
      const cause=error instanceof CloudError ? error.code : 'invalid'
      if (cause==='offline' || cause==='unavailable') refused.current.clear()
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
    timer.current=setTimeout(()=>{timer.current=null;void sync()},120)
  },[sync])

  useEffect(()=>{
    if (!view?.session) return
    schedule()
    const pulse=setInterval(()=>{if(AppState.currentState==='active' && Date.now()-lastCheck.current>=quietDelay(Date.now()-lastChange.current)) void sync()},syncDelay)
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
      const plan=settle(active.workspace.plan,change(active.workspace.plan),Date.now())
      lastChange.current=Date.now()
      refused.current.clear()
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
      await active.forget()
      await removeWorkspace(active.scope)
      clearAttachments()
      signInRequired.current=false
      show({workspace:newWorkspace(),session:null})
      setStatus('local')
    })
    return active.revoke()
  }

  async function changePassword(current:string,next:string) {
    const active=state.current?.session
    if (!active) throw new CloudError('sign-in')
    await active.changePassword(current,next)
  }

  /** Deletes the account on the server, then its cached copy on this phone. */
  async function deleteAccount(password:string) {
    const active=state.current?.session
    if (!active) throw new CloudError('sign-in')
    await active.deleteAccount(password)
    await serial(async()=>{
      await active.forget()
      await removeWorkspace(active.scope)
      clearAttachments()
      signInRequired.current=false
      show({workspace:newWorkspace(),session:null})
      setStatus('local')
    })
  }

  const lastBackup=useCallback(async()=>state.current?.session?.lastBackup().catch(()=>null) ?? null,[])

  const backupDays=useCallback(async()=>state.current?.session?.backupDays() ?? [],[])
  const backup=useCallback(async(day:string)=>{
    const session=state.current?.session
    if (!session) throw new CloudError('sign-in')
    return session.backup(day)
  },[])

  async function choose(key:string,choice:'local'|'cloud') {
    await serial(async()=>{
      const active=state.current
      if (active?.session) await save(active,resolveConflict(active.workspace,key,choice))
    })
    schedule()
  }

  return {view,loadError,load,mutate,signIn,signOut,changePassword,deleteAccount,choose,lastBackup,backupDays,backup,status,
    configured:!!cloudOrigin,syncNow:()=>void sync(true)}
}
