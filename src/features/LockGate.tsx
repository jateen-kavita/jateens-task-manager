import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, AppState, Modal, StyleSheet, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { authenticateFaceId, expoGo, getLock, makeLock, storeLock, supportsFaceId, verifyPin, type LockConfig } from '../platform/appLock'
import { Field, PrimaryButton, SecondaryButton, T } from '../ui/kit'
import { dark, neu, ThemeContext, useColors } from '../ui/theme'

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
      <ThemeContext.Provider value={dark}>
        <SafeAreaView style={styles.gate}>
          <View style={[neu(dark).primary, styles.badge]}><MaterialIcons name="lock-outline" size={34} color={dark.onPrimary}/></View>
          <T v="display" accessibilityRole="header">Daymark</T>
          {!ready && (message ? <PrimaryButton label="Retry" onPress={load}/> : <ActivityIndicator color={dark.primary}/>)}
          {ready && locked && <>
            <T v="body" color={dark.muted}>Unlock your workspace</T>
            <Field accessibilityLabel="Daymark app PIN" secureTextEntry keyboardType="number-pad" maxLength={6}
              value={pin} onChangeText={setPin} editable={!working} placeholder="Six-digit PIN"
              onSubmitEditing={()=>void unlock(false)} style={{fontSize:22,letterSpacing:8,textAlign:'center'}}/>
            <PrimaryButton label={working ? 'Checking…' : 'Unlock with PIN'} onPress={()=>void unlock(false)}/>
            {config?.faceId && canUseFace && <SecondaryButton icon="face" label="Use Face ID" onPress={()=>void unlock(true)}/>}
          </>}
          {!!message && <T v="bodySm" accessibilityLiveRegion="polite" color={dark.muted}>{message}</T>}
        </SafeAreaView>
      </ThemeContext.Provider>
    </Modal>
  </Context.Provider>
}

export function LockSettings({close}: {close:()=>void}) {
  const colors=useColors()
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
  const box={keyboardType:'number-pad' as const,secureTextEntry:true,maxLength:6}
  return <View style={{gap:10}}>
    <T v="bodySm" color={colors.muted}>{config ? 'App lock is on. Daymark locks after a minute away.' : 'Protect your workspace with a six-digit app PIN.'}</T>
    <SecondaryButton icon="pin" label={config ? 'Change PIN' : 'Set up App Lock'} onPress={()=>setMode('pin')}/>
    {config && <>
      <SecondaryButton icon="lock" label="Lock now" onPress={()=>{close();lock()}}/>
      <SecondaryButton icon="lock-open" tone="danger" label="Turn off app lock" onPress={()=>setMode('disable')}/>
      {expoGo ? <T v="bodySm" color={colors.muted}>Face ID works in the installed Daymark app (not Expo Go).</T>
        : <SecondaryButton icon="face" label={config.faceId ? 'Turn off Face ID' : 'Use Face ID'} onPress={()=>{
          void supportsFaceId().then((available)=>{
            if (available || config.faceId) setMode('face')
            else Alert.alert('Face ID unavailable','Continue using your Daymark PIN.')
          }).catch(()=>setMessage('Face ID availability could not be checked.'))
        }}/>}
    </>}
    {mode && <>
      {config && <Field accessibilityLabel="Current PIN" {...box} value={oldPin} onChangeText={setOldPin} placeholder="Current PIN"/>}
      {mode==='pin' && <>
        <Field accessibilityLabel="New PIN" {...box} value={pin} onChangeText={setPin} placeholder="New six-digit PIN"/>
        <Field accessibilityLabel="Confirm new PIN" {...box} value={confirm} onChangeText={setConfirm} placeholder="Confirm PIN"/>
      </>}
      <View style={{flexDirection:'row',gap:10}}>
        <SecondaryButton style={{flex:1}} label="Cancel" onPress={()=>{setMode(null);setOldPin('');setPin('');setConfirm('');setMessage('')}}/>
        <PrimaryButton style={{flex:1}} label="Confirm" onPress={()=>void submit()}/>
      </View>
    </>}
    {!!message && <T v="bodySm" accessibilityLiveRegion="polite" color={colors.danger}>{message}</T>}
  </View>
}
const styles=StyleSheet.create({
  gate:{flex:1,padding:24,justifyContent:'center',gap:16,backgroundColor:dark.canvas},
  badge:{width:72,height:72,borderRadius:24,alignItems:'center',justifyContent:'center'},
})
