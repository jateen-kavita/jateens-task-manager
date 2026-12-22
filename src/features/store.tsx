import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Appearance, AppState, StyleSheet, useColorScheme, View } from 'react-native'
import { router } from 'expo-router'
import { randomUUID } from 'expo-crypto'
import { localScope } from '../data/local'
import { blockToTask, bringBackDay, completeInList, dayStart, deleteInList, finishSession, focusFromNow, focusFromStart, freeToday, healRepeats, isSkipped, occurrenceAt, remainingMinutes, remainingSeconds, reminderOffsets, restoreDeleted, skipDay, tickSleep, undoSkip, undoTick, unskip, type Note, type Plan, type Task } from '../domain/planner'
import { reconcileReminders, watchReminderActions } from '../platform/reminders'
import { syncFocusActivity, watchActivityButtons } from '../platform/liveActivity'
import { syncNextUpWidget } from '../platform/widget'
import { uploadAgain } from './attachments'
import { play, preloadSounds, setSounds, type SoundName } from '../platform/sounds'
import { PrimaryButton, setHaptics, tapFeedback } from '../ui/kit'
import { clock, dayInText } from '../ui/format'
import { dark, light, ThemeContext, type Palette } from '../ui/theme'
import { useAppLock } from './LockGate'
import { useWorkspace } from './useWorkspace'
import { ChaseAcross } from '../ui/Mascot'
import { Toast } from '../ui/Toast'

export type FocusResult = { taskId: string; title: string; seconds: number; minutes: number; done: number; total: number }
type Change = (latest: Plan) => Plan

function useStoreValue() {
  const cloud = useWorkspace()
  const plan = cloud.view?.workspace.plan ?? null
  const scope = cloud.view?.session?.scope ?? localScope
  const system = useColorScheme()
  const colors: Palette = plan?.theme === 'dark' || (plan?.theme !== 'light' && system === 'dark') ? dark : light
  // iOS draws its own parts (clock, keyboard, glass, alerts) in the phone's theme unless told that the app uses another one.
  const theme = plan?.theme ?? 'system'
  useEffect(() => { Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme) }, [theme])
  const [now, setNow] = useState(Date.now)
  const [toastText, setToastText] = useState<string | null>(null)
  const [toastUndo, setToastUndo] = useState<{ run: () => void } | null>(null)
  const [cheers, setCheers] = useState(0)
  const [hellos, setHellos] = useState(0)
  const [result, setResult] = useState<FocusResult | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const protectedView = useAppLock()?.protectedView ?? false

  /** A short message at the top; with `undo` it stays a little longer and offers an Undo button. */
  const toast = useCallback((message: string, undo?: () => void) => {
    setToastText(message)
    setToastUndo(undo ? { run: undo } : null)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastText(null), undo ? 5000 : 2600)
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

  // The cat and mouse also run when the app opens: on a fresh start, and after half an hour or more away. Behind the lock they wait.
  const greet = useRef(true)
  useEffect(() => {
    let left = 0
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'background') left = Date.now()
      else if (state === 'active' && left && Date.now() - left > 30 * 60_000) greet.current = true
    })
    return () => listener.remove()
  }, [])
  const ready = !!plan && !protectedView
  useEffect(() => {
    if (!ready || !greet.current) return
    const timer = setTimeout(() => { greet.current = false; setHellos((count) => count + 1) }, 500)
    return () => clearTimeout(timer)
  }, [ready, now])

  // The Dynamic Island / Lock Screen Live Activity mirrors the focus session (installed app only).
  useEffect(() => { if (plan) void syncFocusActivity(plan) }, [plan])
  useEffect(() => { if (plan) syncNextUpWidget(plan) }, [plan])

  // Sleep ticks itself once it's over, quietly; if saving fails, the next clock tick tries again.
  useEffect(() => {
    if (plan && tickSleep(plan, now) !== plan) void cloud.mutate((latest) => tickSleep(latest, now)).catch(() => undefined)
  }, [plan, now, cloud.mutate])

  // Repeating tasks that another app (like Muse) closed or left on a finished day go back to their next day.
  useEffect(() => {
    if (plan && healRepeats(plan.tasks, Date.now()) !== plan.tasks) {
      void cloud.mutate((latest) => ({ ...latest, tasks: healRepeats(latest.tasks, Date.now()) })).catch(() => undefined)
    }
  }, [plan?.tasks, cloud.mutate])

  // Local notifications follow the plan.
  useEffect(() => { if (plan) void reconcileReminders(plan, scope).catch(() => undefined) }, [plan, scope])

  // Notification actions (Open Task / Mark Done / Snooze).
  const [pendingAction, setPendingAction] = useState<{ action: string; taskId: string; scope: string; at: number | null } | null>(null)
  useEffect(() => watchReminderActions((action, taskId, from, at) => setPendingAction({ action, taskId, scope: from, at })), [])

  const setDone = useCallback((task: Task, done: boolean) => {
    let before: Task | undefined
    return run((latest) => {
      const stamp = Date.now()
      before = latest.tasks.find((item) => item.id === task.id)
      // Ticking another day of a repeating task leaves its running focus session alone.
      const open = latest.tasks.some((item) => item.id === task.id && (!item.repeat || item.workAt === task.workAt))
      const working = latest.session?.taskId === task.id && (!task.repeat || (latest.session.at ?? before?.workAt) === task.workAt)
      const ended = done && working ? finishSession(latest, stamp, true) : latest
      const snoozes = { ...ended.snoozes }
      if (open) delete snoozes[task.id]
      if (!done) return { ...ended, snoozes, tasks: ended.tasks.map((item) => item.id === task.id ? { ...item, doneAt: null } : item) }
      return { ...ended, snoozes, tasks: ended !== latest ? ended.tasks : completeInList(ended.tasks, task.id, stamp, task.workAt ?? undefined) }
    }, done ? 'done' : 'pause').then((ok) => {
      if (ok) {
        tapFeedback(done ? 'success' : 'light')
        if (done) setCheers((count) => count + 1)
        toast(!done ? 'Task reopened' : task.repeat && task.workAt !== null ? 'Done · next one is scheduled' : 'Marked done',
          done && before && !before.doneAt ? () => void run((latest) => ({ ...latest, tasks: undoTick(latest.tasks, before!, task.workAt) }), 'pause')
            .then((undone) => { if (undone) toast('Tick undone') }) : undefined)
      }
      return ok
    })
  }, [run, toast])

  /** Moves a task into the next free time today. */
  const doToday = useCallback((task: Task) => {
    let at: number | null = null, previous: number | null = null
    return run((latest) => {
      const saved = latest.tasks.find((item) => item.id === task.id)
      at = saved ? freeToday(latest, saved, Date.now()) : null
      if (at === null) throw new Error('This task needs more free time than is left today.')
      previous = saved!.workAt
      return { ...latest, tasks: latest.tasks.map((item) => item.id === task.id ? { ...item, workAt: at } : item) }
    }, 'saved').then((ok) => {
      if (ok) toast('Moved to ' + clock(at!) + ' today', () => void run((latest) => ({ ...latest,
        tasks: latest.tasks.map((item) => item.id === task.id && item.workAt === at ? { ...item, workAt: previous } : item) }), 'pause')
        .then((undone) => { if (undone) toast('Moved back') }))
      return ok
    })
  }, [run, toast])

  useEffect(() => {
    if (!plan || protectedView || !pendingAction) return
    setPendingAction(null)
    if (pendingAction.scope !== scope) return
    const task = plan.tasks.find((item) => item.id === pendingAction.taskId && !item.doneAt)
    if (!task) return
    // The alert was about one day of a repeating task, which may not be its oldest open one.
    const at = task.repeat ? pendingAction.at ?? occurrenceAt(task, Date.now(), plan.tasks) : task.workAt
    if (pendingAction.action === 'done') void setDone({ ...task, workAt: at }, true)
    else if (pendingAction.action === 'snooze') router.push({ pathname: '/notifications', params: { snooze: task.id } })
    else router.push({ pathname: '/task/[id]', params: { id: task.id, ...(at === null ? {} : { at: String(at) }) } })
  }, [pendingAction, plan, protectedView, scope, setDone])

  // A task whose planned time is already under way: ask whether the timer counts from its start or from now (see FocusStart).
  const [lateTask, setLateTask] = useState<Task | null>(null)
  const beginFocus = useCallback(async (task: Task, fromStart: boolean) => {
    setLateTask(null)
    const stamp = Date.now()
    const timer = (fromStart && focusFromStart(task, stamp)) || focusFromNow(task, stamp)
    const ok = await run((latest) => {
      if (latest.session?.taskId === task.id) return latest
      if (latest.session) throw new Error('This would replace the running focus session. End it first.')
      if (!latest.tasks.some((item) => item.id === task.id && !item.doneAt)) throw new Error('This task is already done.')
      const saved = latest.tasks.find((item) => item.id === task.id)
      const at = task.repeat && task.workAt !== null && task.workAt !== saved?.workAt ? { at: task.workAt } : {}
      return { ...latest, session: { taskId: task.id, ...timer, ...at } }
    }, 'start')
    if (ok) router.push('/focus')
  }, [run])
  const busyFocusing = !!plan?.session
  const startFocus = useCallback(async (task: Task) => {
    if (!busyFocusing && focusFromStart(task, Date.now())) setLateTask(task)
    else await beginFocus(task, false)
  }, [beginFocus, busyFocusing])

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

  // Buttons in the Live Activity / Dynamic Island.
  const activity = useRef({ togglePause, completeFocus })
  activity.current = { togglePause, completeFocus }
  useEffect(() => watchActivityButtons((target) => {
    if (target === 'pause') void activity.current.togglePause()
    else void activity.current.completeFocus()
  }), [])

  /** Stops the clock and records the focused time; the task stays open. */
  const leaveOpen = useCallback(() => run((latest) => finishSession(latest, Date.now(), false), 'saved'), [run])

  const toggleStep = useCallback((taskId: string, stepId: string) => run((latest) => ({ ...latest,
    tasks: latest.tasks.map((item) => item.id === taskId
      ? { ...item, steps: item.steps.map((step) => step.id === stepId ? { ...step, done: !step.done } : step) } : item) })), [run])

  const setSteps = useCallback((taskId: string, change: (steps: Task['steps']) => Task['steps'], sound?: SoundName) => run((latest) => ({ ...latest,
    tasks: latest.tasks.map((item) => item.id === taskId ? { ...item, steps: change(item.steps) } : item) }), sound), [run])
  const renameStep = useCallback((taskId: string, stepId: string, title: string) =>
    setSteps(taskId, (steps) => steps.map((step) => step.id === stepId ? { ...step, title } : step), 'saved'), [setSteps])
  const addStep = useCallback((taskId: string, title: string) => setSteps(taskId, (steps) => {
    if (steps.length >= 160) throw new Error('This task already has 160 steps, the most it can hold.')
    return [...steps, { id: randomUUID(), title, done: false }]
  }, 'saved'), [setSteps])
  /** Deletes a checklist step; Undo puts it back in its place. */
  const deleteStep = useCallback((taskId: string, stepId: string) => {
    let removed: Task['steps'][number] | undefined, index = 0
    return setSteps(taskId, (steps) => {
      index = steps.findIndex((step) => step.id === stepId)
      removed = steps[index]
      return steps.filter((step) => step.id !== stepId)
    }, 'deleted').then((ok) => {
      if (ok && removed) toast('Step deleted', () => void setSteps(taskId, (steps) => steps.some((step) => step.id === stepId) ? steps
        : [...steps.slice(0, index), removed!, ...steps.slice(index)], 'pause'))
      return ok
    })
  }, [setSteps, toast])

  /** Saves a new or edited task. `original` guards against overwriting a newer synced version. */
  const saveTask = useCallback((task: Task, original: Task | null) => run((latest) => {
    const saved = latest.tasks.find((item) => item.id === task.id)
    if (original && JSON.stringify(saved) !== JSON.stringify(original)) throw new Error('This task changed on another device. Reopen it to see the latest version.')
    const snoozes = { ...latest.snoozes }
    if (task.doneAt || saved?.workAt !== task.workAt || String(saved ? reminderOffsets(saved) : []) !== String(reminderOffsets(task))) delete snoozes[task.id]
    // Moving a repeating task onto a day that was left out brings that day back.
    if (task.workAt !== null && saved?.workAt !== task.workAt && isSkipped(task, task.workAt)) task = unskip(task, task.workAt)
    return { ...latest, snoozes, tasks: saved
      ? latest.tasks.map((item) => item.id === task.id ? { ...task, focusedSeconds: item.focusedSeconds } : item)
      : [...latest.tasks, task] }
  }, original ? 'saved' : 'created'), [run])

  /** Brings a deleted task or note back. */
  const restore = useCallback((id: string) => run((latest) => {
    const item = latest.trash?.find((entry) => entry.value.id === id)
    if (item?.kind === 'note') uploadAgain(item.value.attachments ?? [])
    return restoreDeleted(latest, id)
  }, 'pause').then((ok) => { if (ok) toast('Brought back'); return ok }), [run, toast])

  const deleteTask = useCallback((task: Task) => run((latest) => ({ ...latest,
    tasks: deleteInList(latest.tasks, task.id, Date.now()),
    session: latest.session?.taskId === task.id ? null : latest.session }), 'deleted').then((ok) => {
      if (ok) toast('Task deleted', () => void restore(task.id))
      return ok
    }), [run, toast, restore])

  /** Leaves out one day of a repeating task. */
  const skipTask = useCallback((task: Task, at: number) => {
    let before: Task | undefined
    return run((latest) => {
      before = latest.tasks.find((item) => item.id === task.id)
      const day = latest.session?.at ?? before?.workAt
      const open = day != null && dayStart(day) === dayStart(at)
      return { ...latest, tasks: skipDay(latest.tasks, task.id, at, Date.now()), session: open && latest.session?.taskId === task.id ? null : latest.session }
    }, 'saved').then((ok) => {
      if (ok && before && !isSkipped(before, at)) toast('Skipped ' + dayInText(at), () => void run((latest) => ({ ...latest,
        tasks: undoSkip(latest.tasks, before!, at) }), 'pause').then((undone) => { if (undone) toast('Skip undone') }))
      return ok
    })
  }, [run, toast])

  /** Makes a skipped day an open task again. */
  const bringBack = useCallback((task: Task, at: number) => run((latest) => ({ ...latest, tasks: bringBackDay(latest.tasks, task.id, at) }), 'pause')
    .then((ok) => { if (ok) toast(task.title + ' is back'); return ok }), [run, toast])

  const saveNote = useCallback((note: Note, original: Note | null) => {
    if (!note.title.trim() && !note.body.trim() && !note.attachments?.length) return Promise.resolve(false)
    if (note.attachments && !note.attachments.length) { const { attachments: _, ...rest } = note; note = rest }
    return run((latest) => {
      const saved = latest.notes.find((item) => item.id === note.id) ?? null
      if (original && JSON.stringify(saved) !== JSON.stringify(original)) throw new Error('This note changed on another device. Reopen it to see the latest version.')
      return { ...latest, notes: [{ ...note, title: note.title.trim(), updatedAt: Date.now() }, ...latest.notes.filter((item) => item.id !== note.id)] }
    }, 'note')
  }, [run])

  const deleteNote = useCallback((id: string) => run((latest) => ({ ...latest, notes: latest.notes.filter((item) => item.id !== id) }), 'deleted').then((ok) => {
    if (ok) toast('Note deleted', () => void restore(id))
    return ok
  }), [run, toast, restore])

  // Busy blocks are now busy tasks: convert any old ones (from the account or an older app) once, quietly.
  const converting = useRef('')
  const legacy = plan?.blocks.map((block) => block.id).join(',') ?? ''
  useEffect(() => {
    if (!legacy || converting.current === legacy) return
    converting.current = legacy
    void cloud.mutate((latest) => {
      if (!latest.blocks.length) return latest
      const ids = new Set(latest.tasks.map((task) => task.id))
      return { ...latest, blocks: [], tasks: [...latest.tasks, ...latest.blocks.filter((block) => !ids.has(block.id)).map(blockToTask)] }
    }).catch(() => { converting.current = '' })
  }, [legacy, cloud.mutate])

  const displayName = plan?.name?.trim() || (cloud.view?.session?.username
    ? cloud.view.session.username.replace(/^./, (c) => c.toUpperCase()) : '')

  return { cloud, plan, scope, colors, now, setNow, toast, toastText, toastUndo, cheers, hellos, run, result, setResult, displayName,
    setDone, doToday, startFocus, beginFocus, lateTask, setLateTask, togglePause, completeFocus, leaveOpen, toggleStep, renameStep, addStep, deleteStep, saveTask, deleteTask, skipTask, bringBack, restore,
    saveNote, deleteNote }
}

export type Store = ReturnType<typeof useStoreValue> & { plan: Plan }
const StoreContext = createContext<Store | null>(null)

export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used inside StoreProvider')
  return store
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
    <Toast text={value.toastText} undo={value.toastUndo?.run ?? null} colors={value.colors} />
    {value.cheers > 0 && <ChaseAcross key={value.cheers} />}
    {value.hellos > 0 && <ChaseAcross key={'hello' + value.hellos} random />}
  </ThemeContext.Provider>
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
})
