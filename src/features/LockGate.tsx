import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, AppState, Modal, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { authenticateFaceId, expoGo, getLock, makeLock, storeLock, supportsFaceId, verifyPin, type LockConfig } from '../platform/appLock'
import { Button, dark, type Palette } from './controls'

type LockControls = {
  config: LockConfig | null
  protectedView: boolean
  manage: (config: LockConfig | null) => Promise<void>
  lock: () => void
}
const Context = createContext<LockControls | null>(null)

export const useAppLock = () => useContext(Context)

export function LockGate({ children }: {children:ReactNode}) {
  const [config,setConfig] = useState<LockConfig | null>(null)
  const [ready,setReady] = useState(false)
  const [locked,setLocked] = useState(false)
  const [covered,setCovered] = useState(AppState.currentState !== 'active')
  const [pin,setPin] = useState('')
  const [message,setMessage] = useState('')
  const [working,setWorking] = useState(false)
  const [canUseFace,setCanUseFace] = useState(false)
  const busy = useRef(false)
  const awayAt = useRef<number | null>(null)
  const load = useCallback(()=>{
    void getLock().then((value)=>{
      setConfig(value)
      setLocked(Boolean(value))
      setReady(true)
      setMessage('')
      void supportsFaceId().then(setCanUseFace).catch(()=>setCanUseFace(false))
    }).catch(()=>setMessage('Daymark could not read your app lock.'))
  },[])
  useEffect(load,[load])
  useEffect(()=>{
    const listener = AppState.addEventListener('change',(state)=>{
      if (!config) return
      if (state!=='active') {
        awayAt.current ??= Date.now()
        setCovered(true)
      } else {
        if (awayAt.current!==null && Date.now()-awayAt.current>=60_000) {
          setLocked(true)
          setPin('')
        }
        awayAt.current=null
        setCovered(false)
      }
    })
    return ()=>listener.remove()
  },[config])
  const manage = async (value: LockConfig | null) => {
    await storeLock(value)
    setConfig(value)
    if (!value) setLocked(false)
  }
  async function unlock(face: boolean) {
    if (busy.current || !config) return
    busy.current=true
    setWorking(true)
    setMessage('')
    try {
      if (face) {
        if (!await authenticateFaceId()) return setMessage('Use your Daymark PIN.')
      } else {
        if (!/^\d{6}$/.test(pin)) return setMessage('Enter your six-digit PIN.')
        const result=await verifyPin(pin,config)
        setConfig(result.config)
        if (!result.ok) return setMessage(Date.now()<result.config.retryAt
          ? 'Try again in '+Math.ceil((result.config.retryAt-Date.now())/1000)+' seconds.' : 'The PIN is incorrect.')
      }
      setLocked(false)
    } catch {
      setMessage('Daymark could not unlock. Please try again.')
    } finally {
      setPin('')
      setWorking(false)
      busy.current=false
    }
  }
  return <Context.Provider value={{config,manage,protectedView:Boolean(config && (locked || covered)),lock:()=>{setMessage('');setLocked(true)}}}>
    {ready && children}
    <Modal visible={!ready || Boolean(config && (covered || locked))} animationType="none" presentationStyle="fullScreen">
      <SafeAreaView style={styles.gate}>
        <Text accessibilityRole="header" style={styles.title}>Daymark</Text>
        {!ready && (message ? <Button colors={dark} label="Retry" onPress={load}/> : <ActivityIndicator color={dark.accent}/>)}
        {ready && locked && <>
          <Text style={styles.text}>Unlock your workspace</Text>
          <TextInput accessibilityLabel="Daymark app PIN" secureTextEntry keyboardType="number-pad" maxLength={6}
            value={pin} onChangeText={setPin} editable={!working} style={styles.input}
            placeholder="Six-digit PIN" placeholderTextColor={dark.muted}/>
          <Button colors={dark} label={working ? 'Checking…' : 'Unlock with PIN'} active onPress={()=>void unlock(false)}/>
          {config?.faceId && canUseFace && <Button colors={dark} label="Use Face ID" onPress={()=>void unlock(true)}/>}
        </>}
        {!!message && <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>}
      </SafeAreaView>
    </Modal>
  </Context.Provider>
}

export function LockSettings({colors,close}: {colors:Palette;close:()=>void}) {
  const control=useContext(Context)
  const [mode,setMode]=useState<'pin'|'disable'|'face' | null>(null)
  const [oldPin,setOldPin]=useState('')
  const [pin,setPin]=useState('')
  const [confirm,setConfirm]=useState('')
  const [message,setMessage]=useState('')
  const busy=useRef(false)
  if (!control) return null
  const {config,manage,lock}=control
  async function submit() {
    if (busy.current) return
    setMessage('')
    if (mode==='pin' && (!/^\d{6}$/.test(pin) || pin!==confirm)) return setMessage('Enter and confirm the same six-digit PIN.')
    if (config && !/^\d{6}$/.test(oldPin)) return setMessage('Enter the current PIN.')
    busy.current=true
    try {
      if (config) {
        const result=await verifyPin(oldPin,config)
        await manage(result.config)
        if (!result.ok) return setMessage(Date.now()<result.config.retryAt
          ? 'PIN attempts are temporarily locked. Try again later.' : 'The current PIN is incorrect.')
      }
      if (mode==='disable') await manage(null)
      if (mode==='pin') await manage(await makeLock(pin,config?.faceId ?? false))
      if (mode==='face' && config) {
        if (!config.faceId && !await authenticateFaceId()) return setMessage('Face ID setup did not complete.')
        await manage({...config,faceId:!config.faceId,failures:0,retryAt:0})
      }
      setMode(null)
      setOldPin('')
      setPin('')
      setConfirm('')
    } catch {
      setMessage('The app lock settings could not be saved.')
    } finally {
      busy.current=false
    }
  }
  const box=[styles.input,{backgroundColor:colors.surface,color:colors.ink,borderColor:colors.line}]
  return <View style={{gap:10}}>
    <Text style={{color:colors.muted}}>{config ? 'App lock is on.' : 'Protect the local workspace with a six-digit app PIN.'}</Text>
    <Button colors={colors} label={config ? 'Change PIN' : 'Set up App Lock'} onPress={()=>setMode('pin')}/>
    {config && <>
      <Button colors={colors} label="Lock now" onPress={()=>{close();lock()}}/>
      <Button colors={colors} label="Disable app lock" onPress={()=>setMode('disable')}/>
      {expoGo ? <Text style={{color:colors.muted}}>Face ID requires the installed Daymark app.</Text>
        : <Button colors={colors} label={config.faceId ? 'Turn off Face ID' : 'Use Face ID'} onPress={()=>{
          void supportsFaceId().then((available)=>{
            if (available || config.faceId) setMode('face')
            else Alert.alert('Face ID unavailable','Continue using your Daymark PIN.')
          }).catch(()=>setMessage('Face ID availability could not be checked.'))
        }}/>}
    </>}
    {mode && <>
      {config && <TextInput accessibilityLabel="Current PIN" style={box} value={oldPin} onChangeText={setOldPin}
        maxLength={6} keyboardType="number-pad" secureTextEntry placeholder="Current PIN" placeholderTextColor={colors.muted}/>}
      {mode==='pin' && <>
        <TextInput accessibilityLabel="New PIN" style={box} value={pin} onChangeText={setPin}
          maxLength={6} keyboardType="number-pad" secureTextEntry placeholder="New PIN" placeholderTextColor={colors.muted}/>
        <TextInput accessibilityLabel="Confirm new PIN" style={box} value={confirm} onChangeText={setConfirm}
          maxLength={6} keyboardType="number-pad" secureTextEntry placeholder="Confirm PIN" placeholderTextColor={colors.muted}/>
      </>}
      <Button colors={colors} label="Confirm" active onPress={()=>void submit()}/>
      <Button colors={colors} label="Cancel app lock change" onPress={()=>{setMode(null);setOldPin('');setPin('');setConfirm('');setMessage('')}}/>
    </>}
    {!!message && <Text accessibilityLiveRegion="polite" style={{color:colors.danger}}>{message}</Text>}
  </View>
}
const styles=StyleSheet.create({
  gate:{flex:1,padding:24,justifyContent:'center',gap:14,backgroundColor:dark.canvas},
  title:{color:dark.ink,fontSize:40,fontWeight:'800'},text:{color:dark.muted,fontSize:16},
  input:{borderWidth:1,borderColor:dark.line,borderRadius:14,backgroundColor:dark.surface,color:dark.ink,padding:14,minHeight:48,fontSize:16},
})
