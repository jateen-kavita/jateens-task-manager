import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Animated, AppState, StyleSheet, useColorScheme, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { localScope } from '../data/local'
import { completeTask, finishSession, remainingMinutes, remainingSeconds, reminderOffsets, type Block, type Note, type Plan, type Task } from '../domain/planner'
import { reconcileReminders, watchReminderActions } from '../platform/reminders'
import { syncFocusActivity } from '../platform/liveActivity'
import { syncNextUpWidget } from '../platform/widget'
import { discard } from './attachments'
import { play, preloadSounds, setSounds, type SoundName } from '../platform/sounds'
import { PrimaryButton, setHaptics, T, tapFeedback } from '../ui/kit'
import { dark, light, ThemeContext, type Palette } from '../ui/theme'
import { useAppLock } from './LockGate'
import { useWorkspace } from './useWorkspace'
import { Mascots } from '../ui/Mascot'

export type FocusResult = { taskId: string; title: string; seconds: number; minutes: number; done: number; total: number }
type Change = (latest: Plan) => Plan

function useStoreValue() {
  const cloud = useWorkspace()
  const plan = cloud.view?.workspace.plan ?? null
  const scope = cloud.view?.session?.scope ?? localScope
  const system = useColorScheme()
  const colors: Palette = plan?.theme === 'dark' || (plan?.theme !== 'light' && system === 'dark') ? dark : light
  const [now, setNow] = useState(Date.now)
  const [toastText, setToastText] = useState<string | null>(null)
  const [cheers, setCheers] = useState(0)
  const [result, setResult] = useState<FocusResult | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const protectedView = useAppLock()?.protectedView ?? false

  const toast = useCallback((message: string) => {
    setToastText(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastText(null), 2600)
  }, [])

  /** Applies a change; plays `sound` when it lands and a soft error tone when it doesn't. */
  const run = useCallback((change: Change, sound?: SoundName, failure = 'Could not save. Please try again.') =>
    cloud.mutate(change).then(() => {
      if (sound) play(sound)
      return true
    }, (error: unknown) => {
      play('error')
      toast(error instanceof Error && error.message.startsWith('This ') ? error.message : failure)
      return false
    }), [cloud.mutate, toast])

  useEffect(() => { setHaptics(plan?.haptics !== false) }, [plan?.haptics])
  useEffect(() => { setSounds(plan?.sounds !== false) }, [plan?.sounds])
  useEffect(preloadSounds, [])

  // Clock: a slow tick for planning screens; the focus screen runs its own fast tick.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') setNow(Date.now()) })
    return () => { clearInterval(timer); listener.remove() }
  }, [])

  // The Dynamic Island / Lock Screen Live Activity mirrors the focus session (installed app only).
  useEffect(() => { if (plan) void syncFocusActivity(plan) }, [plan])
  useEffect(() => { if (plan) syncNextUpWidget(plan) }, [plan])

  // Local notifications follow the plan.
  useEffect(() => { if (plan) void reconcileReminders(plan, scope).catch(() => undefined) }, [plan, scope])

  // Notification actions (Open Task / Mark Done / Snooze).
  const [pendingAction, setPendingAction] = useState<{ action: string; taskId: string; scope: string } | null>(null)
  useEffect(() => watchReminderActions((action, taskId, from) => setPendingAction({ action, taskId, scope: from })), [])

  const setDone = useCallback((task: Task, done: boolean) => run((latest) => {
    const stamp = Date.now()
    const ended = done && latest.session?.taskId === task.id ? finishSession(latest, stamp, true) : latest
    const snoozes = { ...ended.snoozes }
    delete snoozes[task.id]
    return { ...ended, snoozes, tasks: ended.tasks.map((item) => item.id !== task.id ? item
      : done ? (ended === latest ? completeTask(item, stamp) : item) : { ...item, doneAt: null }) }
  }, done ? 'done' : 'pause').then((ok) => {
    if (ok) {
      tapFeedback(done ? 'success' : 'light')
      if (done) setCheers((count) => count + 1)
      toast(!done ? 'Task reopened' : task.repeat && task.workAt !== null ? 'Done · next one is scheduled' : 'Marked done')
    }
    return ok
  }), [run, toast])

  useEffect(() => {
    if (!plan || protectedView || !pendingAction) return
    setPendingAction(null)
    if (pendingAction.scope !== scope) return
    const task = plan.tasks.find((item) => item.id === pendingAction.taskId && !item.doneAt)
    if (!task) return
    if (pendingAction.action === 'done') void setDone(task, true)
    else if (pendingAction.action === 'snooze') router.push({ pathname: '/notifications', params: { snooze: task.id } })
    else router.push({ pathname: '/task/[id]', params: { id: task.id } })
  }, [pendingAction, plan, protectedView, scope, setDone])

  const startFocus = useCallback(async (task: Task) => {
    const startedAt = Date.now()
    const plannedSeconds = remainingMinutes(task) * 60
    const ok = await run((latest) => {
      if (latest.session?.taskId === task.id) return latest
      if (latest.session) throw new Error('This would replace the running focus session. End it first.')
      if (!latest.tasks.some((item) => item.id === task.id && !item.doneAt)) throw new Error('This task is already done.')
      return { ...latest, session: { taskId: task.id, plannedSeconds, startedAt, deadline: startedAt + plannedSeconds * 1000, pausedSeconds: plannedSeconds } }
    }, 'start')
    if (ok) router.push('/focus')
  }, [run])

  const togglePause = useCallback(() => {
    const stamp = Date.now()
    return run((latest) => !latest.session ? latest : { ...latest, session: latest.session.deadline === null
      ? { ...latest.session, deadline: stamp + latest.session.pausedSeconds * 1000 }
      : { ...latest.session, deadline: null, pausedSeconds: remainingSeconds(latest.session, stamp) } }, 'pause')
  }, [run])

  const completeFocus = useCallback(async () => {
    const session = plan?.session
    const task = session && plan?.tasks.find((item) => item.id === session.taskId)
    if (!session || !task) return
    const stamp = Date.now()
    const seconds = session.plannedSeconds - remainingSeconds(session, stamp)
    const ok = await run((latest) => finishSession(latest, stamp, true), 'done')
    // finishSession completes (or, for repeating tasks, reschedules) the task.
    if (!ok) return
    tapFeedback('success')
    setResult({ taskId: task.id, title: task.title, seconds, minutes: task.minutes,
      done: task.steps.filter((step) => step.done).length, total: task.steps.length })
    router.replace('/completed')
  }, [plan, run])

  /** Stops the clock and records the focused time; the task stays open. */
  const leaveOpen = useCallback(() => run((latest) => finishSession(latest, Date.now(), false), 'saved'), [run])

  const toggleStep = useCallback((taskId: string, stepId: string) => run((latest) => ({ ...latest,
    tasks: latest.tasks.map((item) => item.id === taskId
      ? { ...item, steps: item.steps.map((step) => step.id === stepId ? { ...step, done: !step.done } : step) } : item) })), [run])

  /** Saves a new or edited task. `original` guards against overwriting a newer synced version. */
  const saveTask = useCallback((task: Task, original: Task | null) => run((latest) => {
    const saved = latest.tasks.find((item) => item.id === task.id)
    if (original && JSON.stringify(saved) !== JSON.stringify(original)) throw new Error('This task changed on another device. Reopen it to see the latest version.')
    const snoozes = { ...latest.snoozes }
    if (task.doneAt || saved?.workAt !== task.workAt || String(saved ? reminderOffsets(saved) : []) !== String(reminderOffsets(task))) delete snoozes[task.id]
    return { ...latest, snoozes, tasks: saved
      ? latest.tasks.map((item) => item.id === task.id ? { ...task, focusedSeconds: item.focusedSeconds } : item)
      : [...latest.tasks, task] }
  }, original ? 'saved' : 'created'), [run])

  const deleteTask = useCallback((task: Task) => run((latest) => ({ ...latest,
    tasks: latest.tasks.filter((item) => item.id !== task.id),
    session: latest.session?.taskId === task.id ? null : latest.session }), 'deleted'), [run])

  const saveNote = useCallback((note: Note, original: Note | null) => {
    if (!note.title.trim() && !note.body.trim() && !note.attachments?.length) return Promise.resolve(false)
    if (note.attachments && !note.attachments.length) { const { attachments: _, ...rest } = note; note = rest }
    return run((latest) => {
      const saved = latest.notes.find((item) => item.id === note.id) ?? null
      if (original && JSON.stringify(saved) !== JSON.stringify(original)) throw new Error('This note changed on another device. Reopen it to see the latest version.')
      return { ...latest, notes: [{ ...note, title: note.title.trim(), updatedAt: Date.now() }, ...latest.notes.filter((item) => item.id !== note.id)] }
    }, 'note')
  }, [run])

  const deleteNote = useCallback((id: string) => {
    const files = plan?.notes.find((item) => item.id === id)?.attachments ?? []
    return run((latest) => ({ ...latest, notes: latest.notes.filter((item) => item.id !== id) }), 'deleted').then((ok) => {
      if (ok) discard(files)
      return ok
    })
  }, [run, plan])

  const saveBlock = useCallback((block: Block) => run((latest) => ({ ...latest,
    blocks: [...latest.blocks.filter((item) => item.id !== block.id), block] }), 'saved'), [run])
  const deleteBlock = useCallback((id: string) => run((latest) => ({ ...latest, blocks: latest.blocks.filter((item) => item.id !== id) }), 'deleted'), [run])

  const displayName = plan?.name?.trim() || (cloud.view?.session?.username
    ? cloud.view.session.username.replace(/^./, (c) => c.toUpperCase()) : '')

  return { cloud, plan, scope, colors, now, setNow, toast, toastText, cheers, run, result, setResult, displayName,
    setDone, startFocus, togglePause, completeFocus, leaveOpen, toggleStep, saveTask, deleteTask,
    saveNote, deleteNote, saveBlock, deleteBlock }
}

export type Store = ReturnType<typeof useStoreValue> & { plan: Plan }
const StoreContext = createContext<Store | null>(null)

export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside StoreProvider')
  return store
}

/** Mochi and Pip pop up and cheer for a moment whenever a task is marked done. */
function Celebration() {
  const insets = useSafeAreaInsets()
  const show = useRef(new Animated.Value(0)).current
  const [gone, setGone] = useState(false)
  useEffect(() => {
    const run = Animated.sequence([
      Animated.spring(show, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
      Animated.delay(1500),
      Animated.timing(show, { toValue: 0, duration: 260, useNativeDriver: true }),
    ])
    run.start(({ finished }) => { if (finished) setGone(true) })
    return () => run.stop()
  }, [show])
  if (gone) return null
  return <Animated.View pointerEvents="none" style={[styles.cheer, { bottom: insets.bottom + 96, opacity: show,
    transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
      { scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
    <Mascots mood="cheer" size={92} />
  </Animated.View>
}

function Toast({ text, colors }: { text: string | null; colors: Palette }) {
  const insets = useSafeAreaInsets()
  const opacity = useRef(new Animated.Value(0)).current
  const [shown, setShown] = useState(text)
  useEffect(() => {
    if (text) setShown(text)
    Animated.timing(opacity, { toValue: text ? 1 : 0, duration: text ? 180 : 260, useNativeDriver: true }).start()
  }, [text, opacity])
  return <Animated.View pointerEvents="none" style={[styles.toast, { top: insets.top + 8, opacity,
    backgroundColor: colors.scheme === 'light' ? '#17181C' : '#F4F3EE' }]}>
    <T v="label" accessibilityLiveRegion="polite" color={colors.scheme === 'light' ? '#F4F3EE' : '#17181C'}>{shown}</T>
  </Animated.View>
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue()
  const content = useMemo(() => value.plan ? children : null, [value.plan, children])
  return <ThemeContext.Provider value={value.colors}>
    {value.plan ? <StoreContext.Provider value={value as Store}>{content}</StoreContext.Provider>
      : <View style={[styles.center, { backgroundColor: value.colors.canvas }]}>
        {value.cloud.loadError ? <PrimaryButton label="Retry opening Daymark" onPress={value.cloud.load} />
          : <ActivityIndicator color={value.colors.primary} />}
      </View>}
    <Toast text={value.toastText} colors={value.colors} />
    {value.cheers > 0 && <Celebration key={value.cheers} />}
  </ThemeContext.Provider>
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cheer: { position: 'absolute', alignSelf: 'center' },
  toast: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, maxWidth: '88%' },
})
