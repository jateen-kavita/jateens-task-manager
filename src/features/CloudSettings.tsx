import { useRef, useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native'
import { CloudError } from '../data/cloud'
import { Button, type Palette } from './controls'
import type { useWorkspace } from './useWorkspace'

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
    if (error.code==='sign-in') return 'Check your username and password.'
    if (error.code==='throttled') return 'Too many attempts. Try again later.'
    if (error.code==='offline') return 'Could not connect. Check your connection and try again.'
    return 'Cloud sync is unavailable. Try again later.'
  }
  return 'Could not complete the request. Your data is still on this device.'
}

export function CloudSettings({cloud,colors}: {cloud:WorkspaceControls;colors:Palette}) {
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
    <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{labels[cloud.status]}</Text>
    {!cloud.configured && <Text style={{color:colors.muted}}>Cloud sync requires a Daymark API URL for this build.</Text>}
    {!!session && <Text style={{color:colors.ink}}>{session.username}</Text>}
    {cloud.configured && (!session || cloud.status==='sign-in') && <>
      {!session && <TextInput accessibilityLabel="Username" autoCapitalize="none" autoCorrect={false}
        textContentType="username" maxLength={80} value={username} onChangeText={setUsername}
        editable={!working} style={[styles.field,{borderColor:colors.line,color:colors.ink}]}
        placeholder="Username" placeholderTextColor={colors.muted}/>}
      <TextInput accessibilityLabel="Password" secureTextEntry maxLength={256} value={password}
        onChangeText={setPassword} editable={!working} textContentType="password"
        style={[styles.field,{borderColor:colors.line,color:colors.ink}]}
        placeholder="Password" placeholderTextColor={colors.muted}/>
      <Button colors={colors} active label={working ? 'Connecting…' : 'Sign in to Daymark'} onPress={()=>{
        const secret=password
        if (!secret) return setMessage('Enter your password.')
        setPassword('')
        action(()=>cloud.signIn(session?.username ?? username,secret))
      }}/>
    </>}
    {!!session && cloud.status!=='sign-in' && <Button colors={colors} label="Sync now" onPress={cloud.syncNow}/>}
    {!!session && pending>0 && <Text style={{color:colors.muted}}>{pending} {pending===1 ? 'change' : 'changes'} waiting to sync</Text>}
    {!!session && !!sync?.bootstrapped && <Button colors={colors} label="Copy local tasks and notes to account" onPress={()=>{
      Alert.alert('Copy local tasks and notes?', 'Tasks and notes already in this account are kept. Your local workspace stays on this device.', [
        {text:'Cancel',style:'cancel'},
        {text:'Copy',onPress:()=>action(async()=>{await cloud.importLocal();setMessage('Local items are ready to sync.')})},
      ])
    }}/>}
    {!!conflicts.length && <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>Changes to review</Text>}
    {conflicts.map(([key,entry])=>{
      const cloudVersion=sync?.known[key]
      const label=entry.value?.title || cloudVersion?.value?.title || (entry.kind==='task' ? 'Task' : 'Untitled note')
      return <View key={key} style={styles.group}>
        <Text style={{color:colors.ink}}>{label}</Text>
        <Text style={{color:colors.muted}}>{cloudVersion?.value ? 'This item also changed in the cloud.' : 'This item was removed in the cloud.'}</Text>
        <View style={styles.row}>
          <Button colors={colors} label={entry.value ? 'Keep my edit' : 'Keep my deletion'} onPress={()=>action(()=>cloud.choose(key,'local'))}/>
          <Button colors={colors} label="Use cloud version" onPress={()=>action(()=>cloud.choose(key,'cloud'))}/>
        </View>
      </View>
    })}
    {!!session && <Button colors={colors} label="Sign out" onPress={()=>{
      Alert.alert('Sign out of Daymark?', 'Pending changes stay private to this account on this device.', [
        {text:'Cancel',style:'cancel'},
        {text:'Sign out',onPress:()=>action(async()=>{
          const revoked=await cloud.signOut()
          setPassword('')
          if (!revoked) setMessage('Signed out on this device. The cloud session could not be revoked while offline.')
        })},
      ])
    }}/>}
    {!!message && <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{message}</Text>}
  </View>
}

const styles=StyleSheet.create({
  group:{gap:10},
  row:{flexDirection:'row',flexWrap:'wrap',gap:8},
  field:{borderWidth:1,borderRadius:14,padding:12,minHeight:48,fontSize:16},
})
