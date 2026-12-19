import { useRef, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { CloudError } from '../data/cloud'
import { Field, PrimaryButton, SecondaryButton, T } from '../ui/kit'
import { useColors } from '../ui/theme'
import type { useWorkspace } from './useWorkspace'
import { AccountActions } from './AccountSheet'

type WorkspaceControls = ReturnType<typeof useWorkspace>
const labels: Record<WorkspaceControls['status'], string> = {
  local:'Tasks and notes are saved on this device.',
  waiting:'Local changes are waiting to sync.',
  syncing:'Syncing with your account…',
  synced:'Tasks and notes are up to date.',
  offline:'Offline. Changes are saved on this device and will retry.',
  'sign-in':'Sign in again to resume sync. Local changes are saved.',
  error:'Sync needs attention. Changes are saved on this device.',
}

const messageFor=(error:unknown) => {
  if (error instanceof CloudError) {
    if (error.code==='sign-in' || error.code==='invalid') return 'Check your username and password (6 characters each).'
    if (error.code==='throttled') return 'Too many attempts. Try again later.'
    if (error.code==='offline') return 'Could not connect. Check your connection and try again.'
    return 'Cloud sync is unavailable. Try again later.'
  }
  return 'Could not complete the request. Your data is still on this device.'
}

export function CloudSettings({cloud}: {cloud:WorkspaceControls}) {
  const colors=useColors()
  const session=cloud.view?.session
  const [username,setUsername]=useState(session?.username ?? '')
  const [password,setPassword]=useState('')
  const [working,setWorking]=useState(false)
  const [message,setMessage]=useState('')
  const busy=useRef(false)
  const sync=cloud.view?.workspace.sync
  const entries=Object.entries(sync?.pending ?? {})
  const conflicts=entries.filter(([,entry])=>entry.conflict)
  const pending=entries.length-conflicts.length

  function action(work:()=>Promise<void>) {
    if (busy.current) return
    busy.current=true
    setWorking(true)
    setMessage('')
    void work().catch((error:unknown)=>setMessage(messageFor(error))).finally(()=>{
      busy.current=false
      setWorking(false)
    })
  }

  return <View style={styles.group}>
    <T v="bodySm" accessibilityLiveRegion="polite" color={cloud.status==='error' || cloud.status==='sign-in' ? colors.danger : colors.muted}>{labels[cloud.status]}</T>
    {!cloud.configured && <T v="bodySm" color={colors.muted}>Cloud sync requires a Daymark API URL for this build.</T>}
    {!!session && <T v="titleSm">Signed in as {session.username}</T>}
    {cloud.configured && (!session || cloud.status==='sign-in') && <>
      {!session && <Field accessibilityLabel="Username" autoCapitalize="none" autoCorrect={false}
        textContentType="username" maxLength={6} value={username} onChangeText={setUsername}
        editable={!working} placeholder="Username"/>}
      <Field accessibilityLabel="Password" secureTextEntry maxLength={6} value={password}
        onChangeText={setPassword} editable={!working} textContentType="password" placeholder="Password"/>
      <PrimaryButton label={working ? 'Connecting…' : 'Sign in to Daymark'} onPress={()=>{
        const secret=password
        if (!secret) return setMessage('Enter your password.')
        setPassword('')
        action(()=>cloud.signIn(session?.username ?? username,secret))
      }}/>
    </>}
    {!!session && cloud.status!=='sign-in' && <SecondaryButton icon="sync" tone="primary" label={cloud.status==='syncing' ? 'Syncing…' : 'Sync now'} onPress={cloud.syncNow}/>}
    {!!session && pending>0 && <T v="bodySm" color={colors.muted}>{pending} {pending===1 ? 'change' : 'changes'} waiting to sync</T>}
    {!!session && !!sync?.bootstrapped && <SecondaryButton icon="upload" label="Copy local tasks and notes to account" onPress={()=>{
      Alert.alert('Copy local tasks and notes?', 'Tasks and notes already in this account are kept. Your local workspace stays on this device.', [
        {text:'Cancel',style:'cancel'},
        {text:'Copy',onPress:()=>action(async()=>{await cloud.importLocal();setMessage('Local items are ready to sync.')})},
      ])
    }}/>}
    {!!conflicts.length && <T v="titleSm" accessibilityRole="header">Changes to review</T>}
    {conflicts.map(([key,entry])=>{
      const cloudVersion=sync?.known[key]
      const label=entry.value?.title || cloudVersion?.value?.title || (entry.kind==='task' ? 'Task' : entry.kind==='block' ? 'Busy block' : 'Untitled note')
      return <View key={key} style={styles.group}>
        <T v="titleSm">{label}</T>
        <T v="bodySm" color={colors.muted}>{cloudVersion?.value ? 'This item also changed in the cloud.' : 'This item was removed in the cloud.'}</T>
        <View style={styles.row}>
          <SecondaryButton compact label={entry.value ? 'Keep my edit' : 'Keep my deletion'} onPress={()=>action(()=>cloud.choose(key,'local'))}/>
          <SecondaryButton compact tone="primary" label="Use cloud version" onPress={()=>action(()=>cloud.choose(key,'cloud'))}/>
        </View>
      </View>
    })}
    {!!session && cloud.status!=='sign-in' && <AccountActions cloud={cloud}/>}
    {!!session && <SecondaryButton icon="logout" tone="danger" label="Sign out" onPress={()=>{
      Alert.alert('Sign out of Daymark?', 'Pending changes stay private to this account on this device.', [
        {text:'Cancel',style:'cancel'},
        {text:'Sign out',onPress:()=>action(async()=>{
          const revoked=await cloud.signOut()
          setPassword('')
          if (!revoked) setMessage('Signed out on this device. The cloud session could not be revoked while offline.')
        })},
      ])
    }}/>}
    {!!message && <T v="bodySm" accessibilityLiveRegion="polite" color={colors.muted}>{message}</T>}
  </View>
}

const styles=StyleSheet.create({
  group:{gap:10},
  row:{flexDirection:'row',flexWrap:'wrap',gap:8},
})
