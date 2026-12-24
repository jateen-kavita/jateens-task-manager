import * as SecureStore from 'expo-secure-store'
import type { File } from 'expo-file-system'
import type { Note, Task } from '../domain/planner'
import { isId, isKind, readChange, readValue, sequence, type BootstrapPage, type Change, type ChangePage, type Mutation, type MutationResult } from '../domain/sync'

const configured = process.env.EXPO_PUBLIC_API_URL
const vaultKey = 'daymark.cloud.session.v2'
// Readable while the phone is locked (once unlocked since it was switched on), so a background refresh can sign in.
const vaultOptions = { keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }
/** Where older versions kept the session: readable only while unlocked. It moves over the first time the app opens. */
const oldVaultKey = 'daymark.cloud.session.v1'
export const cloudOrigin = (() => {
  try {
    const url=new URL(configured ?? '')
    return url.protocol==='https:' && url.origin===configured?.replace(/\/$/,'') ? url.origin : null
  } catch { return null }
})()

type Credential = { origin:string; accountId:string; username:string; refreshToken:string; access?:string; accessUntil?:number }
/** Access tokens live 15 minutes on the server; reuse a saved one until a minute before then. */
const accessLife=14*60_000
type Tokens = { accountId:string; accessToken:string; refreshToken:string }
let vaultQueue: Promise<void> = Promise.resolve()
function updateVault(write: () => Promise<void>) {
  const pending=vaultQueue.then(write)
  vaultQueue=pending.catch(()=>undefined)
  return pending
}

/** Usernames are exactly six characters. Passwords chosen before this version are too; new ones need at least eight. */
export const usernameLength = 6
export const newPasswordLength = 8
export const passwordLimit = 72
export const normalizeUsername = (value: string) => value.trim().toLowerCase()
export const validUsername = (value: string) => /^[a-z0-9_.-]{6}$/.test(value)
export const validPassword = (value: string) => [...value].length >= 6 && [...value].length <= passwordLimit && !/[\u0000-\u001f\u007f]/.test(value)
export const validNewPassword = (value: string) => validPassword(value) && [...value].length >= newPasswordLength

export class CloudError extends Error {
  constructor(readonly code: 'offline'|'sign-in'|'throttled'|'unavailable'|'invalid'|'reset'|'taken'|'password') {
    super(code)
  }
}

function object(value:unknown): value is Record<string,unknown> {
  return !!value && typeof value==='object' && !Array.isArray(value)
}

const isToken = (value:unknown): value is string => typeof value==='string' && /^[\w-]{43}$/.test(value)
function parseTokens(value: unknown): Tokens {
  if (!object(value) || !isId(value.accountId) || !isToken(value.accessToken)
    || !isToken(value.refreshToken)) throw new CloudError('invalid')
  return {accountId:value.accountId,accessToken:value.accessToken,refreshToken:value.refreshToken}
}

function parseChanges(value: unknown): Change[] {
  if (!Array.isArray(value) || value.length>40) throw new CloudError('invalid')
  return value.map((item)=>{
    const change=readChange(item)
    if (!change || !change.sequence || !change.revision) throw new CloudError('invalid')
    return change
  })
}

async function request(origin:string,path:string,method='GET',body?:unknown,token?:string) {
  const controller=new AbortController()
  const deadline=setTimeout(()=>controller.abort(),12_000)
  try {
    return await fetch(origin+path,{
      method,
      headers:{accept:'application/json',...(body===undefined ? {} : {'content-type':'application/json'}),...(token ? {authorization:'Bearer '+token} : {})},
      body:body===undefined ? undefined : JSON.stringify(body),
      signal:controller.signal,
    })
  } catch {
    throw new CloudError('offline')
  } finally { clearTimeout(deadline) }
}

async function data(response:Response): Promise<unknown> {
  try { return await response.json() } catch { throw new CloudError('invalid') }
}
function check(response:Response) {
  if (response.ok) return
  if (response.status===401) throw new CloudError('sign-in')
  if (response.status===429) throw new CloudError('throttled')
  throw new CloudError(response.status>=500 ? 'unavailable' : 'invalid')
}

export class CloudSession {
  private access: string | null
  private refreshing: Promise<void> | null = null
  private stopped=false
  readonly scope: string
  readonly username: string

  private constructor(private credential: Credential, access: string | null) {
    this.access=access
    this.username=credential.username
    this.scope=credential.origin+'|'+credential.accountId
  }

  static async restore() {
    if (!cloudOrigin) return null
    const current=await SecureStore.getItemAsync(vaultKey,vaultOptions)
    const raw=current ?? await SecureStore.getItemAsync(oldVaultKey)
    if (!raw) return null
    if (!current) {
      await SecureStore.setItemAsync(vaultKey,raw,vaultOptions)
      await SecureStore.deleteItemAsync(oldVaultKey)
    }
    const saved:unknown=JSON.parse(raw)
    if (!object(saved) || saved.origin!==cloudOrigin || !isId(saved.accountId)
      || typeof saved.username!=='string' || !isToken(saved.refreshToken)) return null
    const fresh=isToken(saved.access) && typeof saved.accessUntil==='number' && saved.accessUntil>Date.now() ? saved.access : null
    return new CloudSession({origin:cloudOrigin,accountId:saved.accountId,username:saved.username,refreshToken:saved.refreshToken,
      ...(fresh ? {access:fresh,accessUntil:saved.accessUntil as number} : {})},fresh)
  }

  static async signIn(username: string,password: string) {
    return CloudSession.start('/v1/auth/sign-in',username,password)
  }

  /** Creates the account, then signs in to it. */
  static async signUp(username: string,password: string) {
    return CloudSession.start('/v1/auth/sign-up',username,password)
  }

  private static async start(path: string,username: string,password: string) {
    if (!cloudOrigin) throw new CloudError('unavailable')
    const normalized=normalizeUsername(username)
    if (!validUsername(normalized) || !validPassword(password)) throw new CloudError('invalid')
    const response=await request(cloudOrigin,path,'POST',{username:normalized,password})
    if (response.status===409) throw new CloudError('taken')
    check(response)
    const tokens=parseTokens(await data(response))
    return new CloudSession({origin:cloudOrigin,accountId:tokens.accountId,username:normalized,refreshToken:tokens.refreshToken,
      access:tokens.accessToken,accessUntil:Date.now()+accessLife},tokens.accessToken)
  }

  async store() {
    await updateVault(async()=>{
      if (!this.stopped) await SecureStore.setItemAsync(vaultKey,JSON.stringify(this.credential),vaultOptions)
    })
  }

  close() { this.stopped=true }

  async forget() {
    this.close()
    await updateVault(async()=>{
      await SecureStore.deleteItemAsync(vaultKey,vaultOptions)
      await SecureStore.deleteItemAsync(oldVaultKey)
    })
  }

  async revoke() {
    const secret=this.credential.refreshToken
    try {
      const response=await request(this.credential.origin,'/v1/auth/sign-out','POST',{refreshToken:secret},this.access ?? undefined)
      return response.ok
    } catch { return false }
  }

  private async refresh() {
    if (this.stopped) throw new CloudError('sign-in')
    if (!this.refreshing) {
      this.refreshing=(async()=>{
        const response=await request(this.credential.origin,'/v1/auth/refresh','POST',{refreshToken:this.credential.refreshToken})
        check(response)
        const tokens=parseTokens(await data(response))
        if (this.stopped || tokens.accountId!==this.credential.accountId) throw new CloudError('sign-in')
        this.credential={...this.credential,refreshToken:tokens.refreshToken,access:tokens.accessToken,accessUntil:Date.now()+accessLife}
        this.access=tokens.accessToken
        await this.store()
      })().finally(()=>{this.refreshing=null})
    }
    await this.refreshing
  }

  private async authenticated(path:string,method='GET',body?:unknown) {
    if (this.stopped) throw new CloudError('sign-in')
    if (!this.access) await this.refresh()
    let response=await request(this.credential.origin,path,method,body,this.access ?? undefined)
    if (response.status===401) {
      await this.refresh()
      response=await request(this.credential.origin,path,method,body,this.access ?? undefined)
    }
    return response
  }

  private async withToken<T extends {status:number}>(run:(token:string)=>Promise<T>) {
    if (this.stopped) throw new CloudError('sign-in')
    if (!this.access) await this.refresh()
    let result=await run(this.access!).catch(()=>{ throw new CloudError('offline') })
    if (result.status===401) {
      await this.refresh()
      result=await run(this.access!).catch(()=>{ throw new CloudError('offline') })
    }
    return result
  }

  /** Changes the password. Other devices are signed out; this one stays signed in. */
  async changePassword(currentPassword:string,newPassword:string) {
    const response=await this.authenticated('/v1/auth/password','POST',{currentPassword,newPassword})
    if (response.status===403) throw new CloudError('password')
    check(response)
  }

  /** Permanently deletes the account and everything in it on the server. */
  async deleteAccount(password:string) {
    const response=await this.authenticated('/v1/account/delete','POST',{password})
    if (response.status===403) throw new CloudError('password')
    check(response)
  }

  /** The day of the newest nightly backup, or null when there is none yet (or the server is older). */
  async lastBackup(): Promise<string | null> {
    return (await this.backupDays().catch(()=>[]))[0] ?? null
  }

  /** The days that have a nightly backup, newest first. */
  async backupDays(): Promise<string[]> {
    const response=await this.authenticated('/v1/backups')
    check(response)
    const value=await data(response)
    return (object(value) && Array.isArray(value.days) ? value.days : []).filter((day): day is string => typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day))
  }

  /** The tasks and notes of one nightly backup. */
  async backup(day:string): Promise<{tasks:Task[];notes:Note[]}> {
    const response=await this.authenticated('/v1/backups/'+day)
    check(response)
    const value=await data(response)
    if (!object(value) || !Array.isArray(value.items)) throw new CloudError('invalid')
    const tasks:Task[]=[], notes:Note[]=[]
    for (const item of value.items as unknown[]) {
      if (!object(item) || !isKind(item.entity) || !isId(item.record_id)) continue
      const saved=readValue(item.entity,item.record_id,item.value)
      if (!saved) continue
      if (item.entity==='task') tasks.push(saved as Task)
      else if (item.entity==='note') notes.push(saved as Note)
    }
    return {tasks,notes}
  }

  /** Sends one part of a large attachment. Returns false while its note has not reached the server yet. */
  async uploadPart(id:string,part:number,bytes:Uint8Array,mime:string) {
    const result=await this.withToken((token)=>fetch(this.credential.origin+'/v1/attachments/'+id+'?part='+part,
      {method:'PUT',headers:{authorization:'Bearer '+token,'content-type':mime},body:bytes as unknown as BodyInit}))
    if (result.status===409) return false
    check(result)
    return true
  }

  /** Uploads an attachment's bytes. Returns false while its note has not reached the server yet. */
  async uploadAttachment(id:string,file:File,mime:string) {
    const result=await this.withToken((token)=>file.upload(this.credential.origin+'/v1/attachments/'+id,
      {httpMethod:'PUT',headers:{authorization:'Bearer '+token,'content-type':mime}}))
    if (result.status===409) return false
    if (result.status<200 || result.status>=300) check(new Response(null,{status:result.status}))
    return true
  }

  /** Downloads an attachment, or one part of a large one; null when it has not been uploaded yet. */
  async downloadAttachment(id:string,part?:number) {
    const response=await this.withToken((token)=>fetch(this.credential.origin+'/v1/attachments/'+id+(part===undefined ? '' : '?part='+part),
      {headers:{authorization:'Bearer '+token}}))
    if (response.status===404) return null
    check(response)
    return new Uint8Array(await response.arrayBuffer())
  }

  async mutate(mutation:Mutation): Promise<MutationResult> {
    const response=await this.authenticated('/v1/sync/mutations','POST',mutation)
    if (response.status!==409) check(response)
    const value=await data(response)
    if (!object(value) || (value.status!=='applied' && value.status!=='conflict')) throw new CloudError('invalid')
    const change=readChange(value.change)
    if (!change || change.kind!==mutation.kind || change.id!==mutation.id
      || (response.status===409)!==(value.status==='conflict')
      || (value.status==='applied' && change.revision!==mutation.expectedRevision+1)) throw new CloudError('invalid')
    return {status:value.status,change}
  }

  async bootstrap(snapshot:number|null,after:string|null): Promise<BootstrapPage> {
    const params=new URLSearchParams()
    if (snapshot!==null) params.set('snapshot',String(snapshot))
    if (after!==null) params.set('after',after)
    const response=await this.authenticated('/v1/sync/bootstrap?'+params.toString())
    check(response)
    const result=await data(response)
    if (!object(result) || !sequence(result.snapshot) || (snapshot!==null && result.snapshot!==snapshot)
      || (result.after!==null && (typeof result.after!=='string' || result.after===after))) throw new CloudError('invalid')
    const changes=parseChanges(result.changes)
    const through=result.snapshot
    if (changes.some((change)=>change.sequence>through)) throw new CloudError('invalid')
    return {changes,snapshot:through,after:result.after}
  }

  async changes(cursor:number): Promise<ChangePage> {
    const response=await this.authenticated('/v1/sync/changes?cursor='+cursor)
    if (response.status===409) throw new CloudError('reset')
    check(response)
    const result=await data(response)
    if (!object(result) || !sequence(result.cursor) || typeof result.more!=='boolean') throw new CloudError('invalid')
    const changes=parseChanges(result.changes)
    if (changes.some((change,i)=>change.sequence!==cursor+i+1)
      || result.cursor!==cursor+changes.length || (result.more && !changes.length)) throw new CloudError('invalid')
    return {changes,cursor:result.cursor,more:result.more}
  }
}
