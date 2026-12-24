import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, AppState, Image, Keyboard, Modal, Pressable, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaView } from 'react-native-safe-area-context'
import { authenticateFaceId, expoGo, getLock, makeLock, storeLock, supportsFaceId, validPin, verifyPin, type LockConfig } from '../platform/appLock'
import { play } from '../platform/sounds'
import { PrimaryButton, SecondaryButton, T } from '../ui/kit'
import { CoverContext, useCovered } from '../ui/cover'
import { dark, ThemeContext, useColors } from '../ui/theme'
import { PinPad } from './PinPad'

const logo = require('../../assets/images/icon.png') as number

type LockControls = {
  config: LockConfig | null
  canUseFace: boolean
  protectedView: boolean
  /** Set when the user chose "Forgot PIN": the account signs out and the PIN is cleared. */
  forgotten: boolean
  setPin: (pin: string) => Promise<void>
  checkPin: (pin: string) => Promise<{ ok: boolean; retryAt: number }>
  clear: () => Promise<void>
  lock: () => void
}
const Context = createContext<LockControls | null>(null)

export const useAppLock = () => useContext(Context)

const waitMessage = (retryAt: number) => 'Too many tries. Wait ' + Math.ceil((retryAt - Date.now()) / 1000) + ' seconds.'

export function LockGate({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<LockConfig | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [locked, setLocked] = useState(false)
  const [covered, setCovered] = useState(AppState.currentState !== 'active')
  const [message, setMessage] = useState('')
  const [canUseFace, setCanUseFace] = useState(false)
  const [forgotten, setForgotten] = useState(false)
  const configRef = useRef<LockConfig | null>(null)
  const awayAt = useRef<number | null>(null)
  const faceTried = useRef(false)
  const faceBusy = useRef(false)

  const apply = useCallback((value: LockConfig | null) => {
    configRef.current = value
    setConfig(value)
  }, [])

  const load = useCallback(() => {
    setFailed(false)
    void Promise.all([getLock(), supportsFaceId().catch(() => false)]).then(([value, face]) => {
      apply(value)
      setCanUseFace(face)
      setLocked(Boolean(value))
      setReady(true)
    }).catch(() => setFailed(true))
  }, [apply])
  useEffect(load, [load])

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (!configRef.current) return
      if (state !== 'active') {
        awayAt.current ??= Date.now()
        setCovered(true)
      } else {
        // Face ID's own prompt briefly makes the app inactive; only a real minute away locks it.
        if (awayAt.current !== null && Date.now() - awayAt.current >= 60_000) {
          faceTried.current = false
          setLocked(true)
        }
        awayAt.current = null
        setCovered(false)
      }
    })
    return () => listener.remove()
  }, [])

  const tryFace = useCallback(async () => {
    if (faceBusy.current) return
    faceBusy.current = true
    faceTried.current = true
    setMessage('')
    try {
      if (await authenticateFaceId()) {
        play('sparkle')
        setLocked(false)
      } else setMessage('Face ID didn\'t work. Enter your PIN.')
    } catch {
      setMessage('Enter your PIN.')
    } finally {
      faceBusy.current = false
    }
  }, [])

  // Face ID always goes first; the PIN pad is there if it fails or is cancelled.
  useEffect(() => {
    if (ready && locked && !covered && canUseFace && !faceTried.current) void tryFace()
  }, [ready, locked, covered, canUseFace, tryFace])

  const checkPin = useCallback(async (pin: string) => {
    const current = configRef.current
    if (!current) return { ok: true, retryAt: 0 }
    if (Date.now() < current.retryAt) return { ok: false, retryAt: current.retryAt }
    const result = await verifyPin(pin, current)
    apply(result.config)
    return { ok: result.ok, retryAt: result.config.retryAt }
  }, [apply])

  const unlockWithPin = async (pin: string) => {
    const result = await checkPin(pin)
    if (result.ok) {
      setMessage('')
      play('sparkle')
      setLocked(false)
      return true
    }
    setMessage(Date.now() < result.retryAt ? waitMessage(result.retryAt) : 'Wrong PIN. Try again.')
    return false
  }

  const controls: LockControls = {
    config, canUseFace, forgotten,
    protectedView: Boolean(config && (locked || covered)),
    setPin: async (pin) => {
      const next = await makeLock(pin)
      await storeLock(next)
      apply(next)
      setForgotten(false)
    },
    checkPin,
    clear: async () => {
      await storeLock(null)
      apply(null)
      setLocked(false)
      setForgotten(false)
    },
    lock: () => { faceTried.current = false; setMessage(''); setLocked(true) },
  }

  const forgot = () => Alert.alert('Forgot your PIN?', 'You\'ll sign out, then sign in with your username and password and choose a new PIN. Anything not yet uploaded is lost.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: () => { setForgotten(true); setLocked(false); setMessage('') } },
  ])

  const showGate = !ready || Boolean(config && (covered || locked))
  useEffect(() => { if (showGate) Keyboard.dismiss() }, [showGate])
  return <Context.Provider value={controls}>
    {/* Not a pop-up itself: iOS shows only one at a time, so an open one would keep the lock screen away. Those close instead. */}
    <CoverContext.Provider value={showGate}>
      <View style={{ flex: 1 }} accessibilityElementsHidden={showGate} importantForAccessibility={showGate ? 'no-hide-descendants' : 'auto'}>{ready && children}</View>
    </CoverContext.Provider>
    {showGate && <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 10, backgroundColor: dark.canvas }]}>
      {/* The lock is always dark, also in the light theme: without this the clock would be black on black. */}
      <StatusBar style="light" />
      <ThemeContext.Provider value={dark}>
        <SafeAreaView style={styles.gate}>
          {!ready || !locked ? <View style={{ alignItems: 'center', gap: 16 }}>
            <Image source={logo} style={styles.logo} accessibilityLabel="Daymark logo" />
            <T v="display" accessibilityRole="header">Daymark</T>
            {!ready && (failed ? <PrimaryButton label="Retry" onPress={load} /> : <ActivityIndicator color={dark.primary} />)}
          </View> : <PinPad title="Enter PIN" subtitle="Unlock your Daymark" message={message}
            onComplete={unlockWithPin} onFaceId={canUseFace ? () => void tryFace() : undefined}
            footer={<Pressable accessibilityRole="button" onPress={forgot} hitSlop={10}>
              <T v="label" color={dark.primary} style={{ fontSize: 17, lineHeight: 24 }}>Forgot PIN?</T>
            </Pressable>} />}
        </SafeAreaView>
      </ThemeContext.Provider>
    </View>}
  </Context.Provider>
}

/** First-run PIN setup: choose four digits, confirm them, then Face ID is switched on if the phone has it. */
export function PinSetup() {
  const control = useContext(Context)
  const [first, setFirst] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  if (!control) return null
  const complete = async (pin: string) => {
    if (!validPin(pin)) return false
    if (first === null) {
      setFirst(pin)
      setMessage('')
      return true
    }
    if (pin !== first) {
      setFirst(null)
      setMessage('The PINs didn\'t match. Start again.')
      return false
    }
    await control.setPin(pin)
    play('created')
    // Ask once now so iOS grants Face ID; after this it's always tried first.
    if (control.canUseFace) await authenticateFaceId().catch(() => false)
    return true
  }
  return <ThemeContext.Provider value={dark}>
    <StatusBar style="light" />
    <SafeAreaView style={styles.gate}>
      <PinPad title={first === null ? 'Create your PIN' : 'Confirm your PIN'} message={message} onComplete={complete}
        subtitle={first === null
          ? 'Choose 4 digits to unlock Daymark.' + (control.canUseFace ? ' Face ID is used first; the PIN is the backup.' : '')
          : 'Enter the same 4 digits again.'} />
    </SafeAreaView>
  </ThemeContext.Provider>
}

/** Settings: change the PIN (current PIN first) and lock now. */
export function LockSettings({ close }: { close: () => void }) {
  const colors = useColors()
  const control = useContext(Context)
  const [step, setStep] = useState<'current' | 'new' | 'confirm' | null>(null)
  const [fresh, setFresh] = useState('')
  const [message, setMessage] = useState('')
  const covered = useCovered()
  if (!control?.config) return null
  const { checkPin, setPin, lock, canUseFace } = control

  const complete = async (pin: string) => {
    if (step === 'current') {
      const result = await checkPin(pin)
      if (!result.ok) {
        setMessage(Date.now() < result.retryAt ? waitMessage(result.retryAt) : 'That isn\'t your current PIN.')
        return false
      }
      setMessage('')
      setStep('new')
      return true
    }
    if (step === 'new') {
      setFresh(pin)
      setStep('confirm')
      return true
    }
    if (pin !== fresh) {
      setMessage('The PINs didn\'t match. Enter a new PIN again.')
      setStep('new')
      return false
    }
    await setPin(pin)
    play('saved')
    setStep(null)
    setMessage('')
    return true
  }

  return <View style={{ gap: 10 }}>
    <T v="bodySm" color={colors.muted}>
      {expoGo ? 'Face ID works in the installed app (not Expo Go). Here the 4-digit PIN unlocks Daymark.'
        : canUseFace ? 'Face ID unlocks Daymark first. If it fails, use your 4-digit PIN. Daymark locks after a minute away.'
        : 'Your 4-digit PIN unlocks Daymark. It locks after a minute away.'}
    </T>
    <SecondaryButton icon="pin" label="Change PIN" onPress={() => { setMessage(''); setStep('current') }} />
    <SecondaryButton icon="lock" label="Lock now" onPress={() => { close(); lock() }} />
    <Modal visible={step !== null && !covered} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setStep(null)}>
      <ThemeContext.Provider value={colors}>
        <SafeAreaView style={[styles.gate, { backgroundColor: colors.canvas }]}>
          <PinPad message={message} onComplete={complete}
            title={step === 'current' ? 'Current PIN' : step === 'new' ? 'New PIN' : 'Confirm new PIN'}
            subtitle={step === 'current' ? 'Enter your current 4-digit PIN.' : step === 'new' ? 'Choose 4 new digits.' : 'Enter the new PIN again.'}
            footer={<Pressable accessibilityRole="button" onPress={() => setStep(null)} hitSlop={10}>
              <T v="label" color={colors.primary} style={{ fontSize: 17, lineHeight: 24 }}>Cancel</T>
            </Pressable>} />
        </SafeAreaView>
      </ThemeContext.Provider>
    </Modal>
  </View>
}

const styles = StyleSheet.create({
  gate: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', gap: 16, backgroundColor: dark.canvas },
  logo: { width: 128, height: 128, borderRadius: 32 },
})
