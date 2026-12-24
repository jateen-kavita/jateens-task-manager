import { useState } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CloudError, newPasswordLength, passwordLimit, validNewPassword, validPassword } from '../data/cloud'
import { play } from '../platform/sounds'
import { Field, PrimaryButton, SecondaryButton, T } from '../ui/kit'
import { useCovered } from '../ui/cover'
import { ThemeContext, useColors } from '../ui/theme'
import type { useWorkspace } from './useWorkspace'

type WorkspaceControls = ReturnType<typeof useWorkspace>
type Step = 'password' | 'delete' | null

const failure = (error: unknown, deleting: boolean) => {
  if (error instanceof CloudError) {
    if (error.code === 'password') return deleting ? 'That password is not correct.' : 'Your current password is not correct.'
    if (error.code === 'throttled') return 'Too many attempts. Try again later.'
    if (error.code === 'offline') return 'Could not connect. Check your connection and try again.'
    if (error.code === 'sign-in') return 'Sign in again, then try once more.'
    if (error.code === 'invalid') return `A new password needs at least ${newPasswordLength} characters.`
  }
  return 'Something went wrong. Try again later.'
}

/** Settings rows for changing the password and deleting the account, each in its own sheet. */
export function AccountActions({ cloud }: { cloud: WorkspaceControls }) {
  const colors = useColors()
  const covered = useCovered()
  const [step, setStep] = useState<Step>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [done, setDone] = useState('')
  const [working, setWorking] = useState(false)
  const [sure, setSure] = useState(false)

  function open(which: Step) {
    setCurrent(''); setNext(''); setConfirm(''); setMessage(''); setSure(false); setStep(which)
  }
  const close = () => { if (!working) setStep(null) }

  async function submit() {
    if (working) return
    if (step === 'password') {
      if (!validPassword(current)) return setMessage('Enter your current password.')
      if (!validNewPassword(next)) return setMessage(`The new password needs at least ${newPasswordLength} characters.`)
      if (next !== confirm) return setMessage('The new passwords don\'t match.')
      if (next === current) return setMessage('Choose a password different from the current one.')
    } else {
      if (!sure) return setMessage('Tick the box to confirm you understand.')
      if (!validPassword(current)) return setMessage('Enter your password.')
    }
    setWorking(true)
    setMessage('')
    try {
      if (step === 'password') {
        await cloud.changePassword(current, next)
        play('saved')
        setDone('Password changed. Other devices were signed out.')
        setStep(null)
      } else {
        await cloud.deleteAccount(current)
        play('deleted')
        setStep(null)
      }
    } catch (error) {
      setMessage(failure(error, step === 'delete'))
    } finally {
      setWorking(false)
    }
  }

  const deleting = step === 'delete'
  return <View style={styles.group}>
    <SecondaryButton icon="password" label="Change password" onPress={() => { setDone(''); open('password') }} />
    <SecondaryButton icon="delete-forever" tone="danger" label="Delete account" onPress={() => { setDone(''); open('delete') }} />
    {!!done && <T v="bodySm" accessibilityLiveRegion="polite" color={colors.muted}>{done}</T>}
    <Modal visible={step !== null && !covered} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <ThemeContext.Provider value={colors}>
        <SafeAreaView style={[styles.sheet, { backgroundColor: colors.canvas }]}>
          <View style={styles.header}>
            <T v="headline" accessibilityRole="header">{deleting ? 'Delete account' : 'Change password'}</T>
            <Pressable accessibilityRole="button" onPress={close} hitSlop={10} disabled={working}>
              <T v="label" color={colors.primary}>Cancel</T>
            </Pressable>
          </View>
          {deleting
            ? <T v="body" color={colors.muted}>This permanently deletes your account, every task, note, busy block, photo, voice clip and PDF on the server, and the copy on this phone. It can't be undone.</T>
            : <T v="body" color={colors.muted}>Use at least {newPasswordLength} characters. A few words you'll remember work well. Other devices will need the new one.</T>}
          <Field label={deleting ? 'Password' : 'Current password'} secureTextEntry maxLength={passwordLimit} value={current}
            onChangeText={setCurrent} editable={!working} textContentType="password" autoCapitalize="none" autoCorrect={false} />
          {!deleting && <>
            <Field label={`New password · ${[...next].length} of ${newPasswordLength}+`} secureTextEntry maxLength={passwordLimit} value={next}
              onChangeText={setNext} editable={!working} textContentType="newPassword" autoCapitalize="none" autoCorrect={false} />
            <Field label="Confirm new password" secureTextEntry maxLength={passwordLimit} value={confirm}
              onChangeText={setConfirm} editable={!working} textContentType="newPassword" autoCapitalize="none" autoCorrect={false} />
          </>}
          {deleting && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: sure }} onPress={() => setSure(!sure)} style={styles.check}>
            <View style={[styles.box, { borderColor: sure ? colors.danger : colors.faint, backgroundColor: sure ? colors.danger : 'transparent' }]}>
              {sure && <T v="labelSm" color="#fff">✓</T>}
            </View>
            <T v="bodySm" style={{ flex: 1 }}>I understand everything in this account will be deleted.</T>
          </Pressable>}
          {!!message && <T v="bodySm" accessibilityLiveRegion="polite" color={colors.danger}>{message}</T>}
          {deleting
            ? <SecondaryButton tone="danger" icon="delete-forever" label={working ? 'Deleting…' : 'Delete my account'} onPress={() => void submit()} disabled={working} />
            : <PrimaryButton label={working ? 'Saving…' : 'Change password'} onPress={() => void submit()} disabled={working} />}
        </SafeAreaView>
      </ThemeContext.Provider>
    </Modal>
  </View>
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  sheet: { flex: 1, padding: 20, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
})
