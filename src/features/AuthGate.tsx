import { useEffect, useRef, useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CloudError, credentialLength, normalizeUsername, validPassword, validUsername } from '../data/cloud'
import { play } from '../platform/sounds'
import { Field, PrimaryButton, Segmented, T } from '../ui/kit'
import { neu, radius } from '../ui/theme'
import { PinSetup, useAppLock } from './LockGate'
import { useStore } from './store'

type Mode = 'create' | 'sign-in'

function reason(error: unknown, mode: Mode) {
  if (error instanceof CloudError) {
    if (error.code === 'taken') return 'An account named that already exists. If it\'s yours, sign in instead.'
    if (error.code === 'invalid') return 'Username and password must each be exactly ' + credentialLength + ' characters.'
    if (error.code === 'sign-in') return mode === 'create' ? 'Could not create the account.' : 'Wrong username or password.'
    if (error.code === 'throttled') return 'Too many attempts. Try again in a few minutes.'
    if (error.code === 'offline') return 'No connection. Check your internet and try again.'
  }
  return 'Daymark could not reach your account. Try again.'
}

/** Create an account or sign in. Shown the first time Daymark opens and after signing out. */
function AuthScreen() {
  const { cloud, colors } = useStore()
  const [mode, setMode] = useState<Mode>('create')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [reveal, setReveal] = useState(false)
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [taken, setTaken] = useState(false)
  const busy = useRef(false)
  const name = normalizeUsername(username)
  const ready = validUsername(name) && validPassword(password) && (mode === 'sign-in' || confirm === password)

  const submit = async () => {
    if (busy.current) return
    if (!validUsername(name)) return setMessage('Username must be exactly 6 characters: letters, numbers, . _ or -')
    if (!validPassword(password)) return setMessage('Password must be exactly 6 characters.')
    if (mode === 'create' && confirm !== password) return setMessage('The passwords don\'t match.')
    busy.current = true
    setWorking(true)
    setMessage('')
    setTaken(false)
    try {
      await cloud.signIn(name, password, mode === 'create')
      play(mode === 'create' ? 'created' : 'sparkle')
    } catch (error) {
      play('error')
      setTaken(error instanceof CloudError && error.code === 'taken')
      setMessage(reason(error, mode))
    } finally {
      busy.current = false
      setWorking(false)
    }
  }

  const counter = (value: string) => <T v="mono" color={[...value].length === credentialLength ? colors.success : colors.faint}>
    {[...value].length}/{credentialLength}</T>

  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
        <View style={{ alignItems: 'center', gap: 10 }}>
          <View style={[neu(colors).primary, styles.badge]}><MaterialIcons name="event-available" size={34} color={colors.onPrimary} /></View>
          <T v="display" accessibilityRole="header">Daymark</T>
          <T v="body" color={colors.muted} style={{ textAlign: 'center' }}>
            {mode === 'create' ? 'Create your account to keep tasks and notes in sync.' : 'Welcome back. Sign in to your account.'}
          </T>
        </View>
        <Segmented<Mode> value={mode} onChange={(next) => { setMode(next); setMessage(''); setConfirm(''); setTaken(false) }}
          options={[{ value: 'create', label: 'Create account' }, { value: 'sign-in', label: 'Sign in' }]} />
        <View style={{ gap: 12 }}>
          <View style={styles.labelRow}><T v="label">Username</T>{counter(username)}</View>
          <Field accessibilityLabel="Username, exactly 6 characters" autoCapitalize="none" autoCorrect={false} autoComplete="username"
            textContentType="username" maxLength={credentialLength} value={username} editable={!working} placeholder="6 characters"
            onChangeText={(value) => setUsername(value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))} />
          <View style={styles.labelRow}><T v="label">Password</T>{counter(password)}</View>
          <View>
            <Field accessibilityLabel="Password, exactly 6 characters" secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
              textContentType={mode === 'create' ? 'newPassword' : 'password'} maxLength={credentialLength} value={password}
              onChangeText={setPassword} editable={!working} placeholder="6 characters" style={{ paddingRight: 48 }}
              onSubmitEditing={() => { if (mode === 'sign-in') void submit() }} />
            <Pressable accessibilityRole="button" accessibilityLabel={reveal ? 'Hide password' : 'Show password'} hitSlop={8}
              onPress={() => setReveal(!reveal)} style={styles.eye}>
              <MaterialIcons name={reveal ? 'visibility-off' : 'visibility'} size={22} color={colors.muted} />
            </Pressable>
          </View>
          {mode === 'create' && <>
            <View style={styles.labelRow}><T v="label">Confirm password</T>
              {!!confirm && <MaterialIcons name={confirm === password ? 'check-circle' : 'error-outline'} size={18}
                color={confirm === password ? colors.success : colors.danger} />}</View>
            <Field accessibilityLabel="Confirm password" secureTextEntry={!reveal} autoCapitalize="none" autoCorrect={false}
              textContentType="newPassword" maxLength={credentialLength} value={confirm} onChangeText={setConfirm}
              editable={!working} placeholder="Same 6 characters" onSubmitEditing={() => void submit()} />
          </>}
        </View>
        {!!message && <T v="bodySm" accessibilityLiveRegion="polite" color={colors.danger}>{message}</T>}
        {taken && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { setMode('sign-in'); setTaken(false); setMessage(''); setConfirm('') }}
          style={[neu(colors).raised, { borderRadius: radius.full, paddingVertical: 12, alignItems: 'center' }]}>
          <T v="label" color={colors.primary}>Sign in as {name} →</T>
        </Pressable>}
        <PrimaryButton label={working ? (mode === 'create' ? 'Creating…' : 'Signing in…') : mode === 'create' ? 'Create account' : 'Sign in'}
          onPress={() => void submit()} disabled={!ready || working} />
        <T v="bodySm" color={colors.faint} style={{ textAlign: 'center' }}>
          Usernames use lowercase letters, numbers, dots, dashes or underscores.
        </T>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>
}

/**
 * Account first, then a PIN, then the app. Signing out (or "Forgot PIN")
 * clears the PIN so the next account sets its own.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { cloud } = useStore()
  const lock = useAppLock()
  const session = cloud.view?.session ?? null

  useEffect(() => {
    if (lock?.forgotten && session) void cloud.signOut().catch(() => undefined)
  }, [lock?.forgotten, session, cloud])

  useEffect(() => {
    if (!session && lock?.config) void lock.clear()
  }, [session, lock])

  if (!cloud.configured) return <>{children}</>
  if (!session || lock?.forgotten) return <AuthScreen />
  if (lock && !lock.config) return <PinSetup />
  return <>{children}</>
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 22 },
  badge: { width: 72, height: 72, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -4 },
  eye: { position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' },
})
