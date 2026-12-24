import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Appearance, AppState, Settings, StyleSheet, useColorScheme, View } from 'react-native'
import { router } from 'expo-router'
import { randomUUID } from 'expo-crypto'
import { localScope } from '../data/local'
import { focusedIn, changeBreaks, longerBreak, onBreak, sessionAt, skipBreak, type Breaks } from '../domain/rounds'
import { advanceSession, startTimer, asksRevision, blockToTask, bringBackDay, completeInList, dayOf, dayStart, deleteInList, finishSession, focusFromNow, focusFromStart, freeToday, healRepeats, isCopyOf, isSkipped, isSkippedOnce, linkNotes, reopen, starNote, skipOnce, moveDay, openDay, rebase, occurrenceAt, placeMissed, releaseCopy, revertTasks, revisionAhead, revisionTasks, saveSeries, wholeSeries, remainingSeconds, reminderOffsets, restoreDeleted, skipDay, tickSleep, undoSkip, undoTick, unskip, type Note, type Plan, type Revision, type Task } from '../domain/planner'
import { mergeValues } from '../domain/sync'
import { reconcileReminders, watchReminderActions } from '../platform/reminders'
import { syncFocusActivity, watchActivityButtons } from '../platform/liveActivity'
import { syncNextUpWidget } from '../platform/widget'
import { uploadAgain } from './attachments'
import { play, preloadSounds, setSounds, type SoundName } from '../platform/sounds'
import { PrimaryButton, setHaptics, tapFeedback } from '../ui/kit'
import { clock, dayInText, relativeDateTime } from '../ui/format'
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
  // Until the plan is read, the theme it had last time, so a dark app doesn't open with a light flash.
  const [last] = useState<Plan['theme']>(() => Settings?.get?.('daymarkTheme'))
  const chosen = plan ? plan.theme : last
  const colors: Palette = chosen === 'dark' || (chosen !== 'light' && system === 'dark') ? dark : light
  // iOS draws its own parts (clock, keyboard, glass, alerts) in the phone's theme unless told that the app uses another one.
  const theme = chosen ?? 'system'
  useEffect(() => { if (plan) Settings?.set?.({ daymarkTheme: plan.theme ?? 'system' }) }, [plan?.theme, !plan])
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

  // Finished study tasks waiting for "when should you revise this?". They wait a moment, so the tick is seen first.
  const [revise, setRevise] = useState<{ task: Task; undo?: () => void }[]>([])
  const askRevision = useCallback((task: Task, tasks: Task[], undo?: () => void) => {
    if (!asksRevision(task) || revisionAhead(tasks, task)) return () => undefined
    const item = { task, undo }
    const timer = setTimeout(() => setRevise((list) => [...list, item]), 900)
    // Undoing the tick takes the question back too.
    return () => { clearTimeout(timer); setRevise((list) => list.filter((other) => other !== item)) }
  }, [])
  const closeRevise = useCallback(() => setRevise((list) => list.slice(1)), [])

  const setDone = useCallback((task: Task, done: boolean) => {
    let before: Task | undefined, list: Task[] = []
    return run((latest) => {
      const stamp = Date.now()
      list = latest.tasks
      before = latest.tasks.find((item) => item.id === task.id)
      // Ticking another day of a repeating task leaves its running focus session alone.
      const open = latest.tasks.some((item) => item.id === task.id && (!item.repeat || item.workAt === task.workAt))
      const working = latest.session?.taskId === task.id && (!task.repeat || (latest.session.at ?? before?.workAt) === task.workAt)
      const ended = done && working ? finishSession(latest, stamp, true) : latest
      const snoozes = { ...ended.snoozes }
      if (open) delete snoozes[task.id]
      if (!done) return { ...ended, snoozes, tasks: ended.tasks.map((item) => item.id === task.id ? reopen(item) : item) }
      return { ...ended, snoozes, tasks: ended !== latest ? ended.tasks : completeInList(ended.tasks, task.id, stamp, task.workAt ?? undefined) }
    }, done ? 'done' : 'pause').then((ok) => {
      if (ok) {
        tapFeedback(done ? 'success' : 'light')
        if (done) setCheers((count) => count + 1)
        let forget: () => void = () => undefined
        const undo = done && before && !before.doneAt ? () => void (forget(), run)((latest) => ({ ...latest, tasks: undoTick(latest.tasks, before!, task.workAt) }), 'pause')
          .then((undone) => { if (undone) toast('Tick undone') }) : undefined
        toast(!done ? 'Task reopened' : task.repeat && task.workAt !== null ? 'Done · next one is scheduled' : 'Marked done', undo)
        if (undo) forget = askRevision({ ...before!, workAt: task.workAt }, list, undo)
      }
      return ok
    })
  }, [run, toast, askRevision])

  /** Moves a task into the next free time today. Of a repeating task, only its open day moves. */
  const doToday = useCallback((task: Task) => {
    let at: number | null = null, before: Task[] = [], after: Task[] = []
    return run((latest) => {
      const saved = latest.tasks.find((item) => item.id === task.id)
      at = saved ? freeToday(latest, saved, Date.now()) : null
      if (at === null) throw new Error('This task needs more free time than is left today.')
      before = latest.tasks
      after = saved!.repeat && saved!.workAt !== null ? placeMissed(before, [{ task: saved!, at: saved!.workAt, to: at }], randomUUID, Date.now())
        : before.map((item) => item.id === task.id ? { ...item, workAt: at } : item)
      return { ...latest, tasks: after }
    }, 'saved').then((ok) => {
      if (ok) toast('Moved to ' + clock(at!) + ' today', () => void run((latest) => ({ ...latest, tasks: revertTasks(latest.tasks, before, after) }), 'pause')
        .then((undone) => { if (undone) toast('Moved back') }))
      return ok
    })
  }, [run, toast])

  /** Moves missed work to the times shown in the planner; one Undo takes all of it back. */
  const [planning, setPlanning] = useState(false)
  const planMissed = useCallback((moves: { task: Task; at: number; to: number }[]) => {
    let before: Task[] = [], after: Task[] = []
    return run((latest) => {
      before = latest.tasks
      after = placeMissed(before, moves, randomUUID, Date.now())
      return { ...latest, tasks: after }
    }, 'saved').then((ok) => {
      if (ok) toast(moves.length + (moves.length === 1 ? ' task' : ' tasks') + ' planned', () => void run((latest) => ({ ...latest,
        tasks: revertTasks(latest.tasks, before, after) }), 'pause').then((undone) => { if (undone) toast('Moved back') }))
      return ok
    })
  }, [run, toast])

  /** Plans the revisions of a finished topic; `days` is remembered for the next topic. */
  const addRevisions = useCallback((task: Task, planned: Revision[], days?: number[]) => {
    const made = revisionTasks(task, planned, randomUUID)
    let before: Task[] = [], after: Task[] = []
    return run((latest) => {
      before = latest.tasks
      after = [...before, ...made]
      return { ...latest, tasks: after, ...(days ? { revisionDays: days } : {}) }
    }, 'created').then((ok) => {
      if (ok) toast(made.length === 1 ? 'Revision planned for ' + relativeDateTime(planned[0].at) : made.length + ' revisions planned', () => void run((latest) => ({ ...latest,
        tasks: revertTasks(latest.tasks, before, after) }), 'pause').then((undone) => { if (undone) toast('Revisions removed') }))
      return ok
    })
  }, [run, toast])
  const stopAsking = useCallback((task: Task) => run((latest) => ({ ...latest,
    tasks: latest.tasks.map((item) => item.id === task.id ? { ...item, area: 'Personal' as const } : item) }), 'saved'), [run])

  useEffect(() => {
    if (!plan || protectedView || !pendingAction) return
    setPendingAction(null)
    if (pendingAction.scope !== scope) return
    if (pendingAction.action === 'focus') { if (plan.session) router.navigate('/focus'); return }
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
      // Another day than the open one gets a place of its own first, so its steps and focus time stay apart.
      const { tasks, day } = task.workAt === null ? { tasks: latest.tasks, day: latest.tasks.find((item) => item.id === task.id) ?? null } : openDay(latest.tasks, task.id, task.workAt)
      if (!day || day.doneAt !== null) throw new Error('This task is already done.')
      const running = latest.session
      if (running && (running.taskId === day.id || (running.taskId === task.id && running.at === task.workAt))) return latest
      if (running) throw new Error('This would replace the running focus session. End it first.')
      // The day is always noted: the task may move on meanwhile, when it is ticked on another device.
      const at = day.repeat && day.workAt !== null ? { at: day.workAt } : {}
      return { ...latest, tasks, session: { taskId: day.id, ...startTimer(latest, timer, stamp), ...at } }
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
    return run((latest) => {
      if (!latest.session) return latest
      const session = sessionAt(latest.session, stamp)
      return { ...latest, session: session.deadline === null ? { ...session, deadline: stamp + session.pausedSeconds * 1000 }
        : { ...session, deadline: null, pausedSeconds: remainingSeconds(session, stamp) } }
    }, 'pause')
  }, [run])
  /** Saves the break lengths, and splits the rest of the running session with them. */
  const setBreaks = useCallback((breaks: Breaks & { on: boolean }) => run((latest) => ({ ...latest, pomodoro: breaks,
    session: latest.session && changeBreaks(latest.session, breaks.on ? breaks : null, Date.now()) }), 'saved'), [run])
  const endBreak = useCallback(() => run((latest) => ({ ...latest, session: latest.session && skipBreak(latest.session, Date.now()) }), 'start'), [run])
  const addBreak = useCallback((minutes: number) => run((latest) => ({ ...latest, session: latest.session && longerBreak(latest.session, minutes, Date.now()) }), 'pause'), [run])

  // Focus and break rounds follow each other by the clock.
  const session = plan?.session ?? null
  useEffect(() => {
    if (!session?.rounds || session.deadline === null || (session.round ?? 0) >= session.rounds.length - 1) return
    const follow = () => {
      const next = sessionAt(session, Date.now())
      if (next === session) return
      if (Date.now() - next.startedAt < 5000) play(onBreak(next) ? 'finish' : 'start')
      void cloud.mutate((latest) => advanceSession(latest, Date.now())).catch(() => undefined)
    }
    const wait = session.deadline - Date.now()
    if (wait <= 0) return follow()
    const timer = setTimeout(follow, Math.min(wait + 30, 2_000_000_000))
    return () => clearTimeout(timer)
  }, [session, now, cloud.mutate])

  const completeFocus = useCallback(async () => {
    const session = plan?.session
    const task = session && plan?.tasks.find((item) => item.id === session.taskId)
    if (!session || !task) return
    const stamp = Date.now()
    const seconds = focusedIn(session, stamp)
    const ok = await run((latest) => finishSession(latest, stamp, true), 'done')
    // finishSession completes (or, for repeating tasks, reschedules) the task.
    if (!ok) return
    tapFeedback('success')
    setResult({ taskId: task.id, title: task.title, seconds, minutes: task.minutes,
      done: task.steps.filter((step) => step.done).length, total: task.steps.length })
    router.replace('/completed')
    askRevision({ ...task, workAt: session.at ?? task.workAt }, plan.tasks)
  }, [plan, run, askRevision])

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

  /** Ticks or unticks a step on another day than a repeating task's open one. That day is then opened on its own; returns it. */
  const toggleStepOn = useCallback(async (taskId: string, at: number, stepId: string) => {
    let opened: Task | null = null
    const ok = await run((latest) => {
      const { tasks, day } = openDay(latest.tasks, taskId, at)
      if (!day) throw new Error('This day is already ticked.')
      opened = { ...day, steps: day.steps.map((step) => step.id === stepId ? { ...step, done: !step.done } : step) }
      return { ...latest, tasks: tasks.map((item) => item.id === day.id ? opened! : item) }
    })
    return ok ? opened as Task | null : null
  }, [run])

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

  /**
   * Saves a new or edited task. `original` is the version it was edited from. Every day of a repeating task is
   * changed; `day` is the one it was edited on.
   */
  const saveTask = useCallback((edited: Task, original: Task | null, day?: number | null) => run((latest) => {
    let task = edited
    const saved = latest.tasks.find((item) => item.id === task.id)
    // Changed on another device meanwhile: only what was edited here is put on top of it, so neither side is lost.
    if (original && saved && JSON.stringify(saved) !== JSON.stringify(original)) {
      const seen = (item: Task) => item.repeat && day != null ? dayOf(item, day) : item
      task = rebase(seen(original), task, seen(saved))
    }
    // Ticks seen on another day are not the open day's: that one keeps its own.
    if (saved?.repeat && saved.workAt !== null && day != null && dayStart(day) !== dayStart(saved.workAt)) {
      const ticked = new Map(saved.steps.map((step) => [step.id, step.done]))
      task = { ...task, steps: task.steps.map((step) => ({ ...step, done: ticked.get(step.id) ?? false })) }
    }
    const snoozes = { ...latest.snoozes }
    if (task.doneAt || saved?.workAt !== task.workAt || String(saved ? reminderOffsets(saved) : []) !== String(reminderOffsets(task))) delete snoozes[task.id]
    // Moving a repeating task onto a day that was left out brings that day back.
    // Planning a skipped task again, at a new time or as a repeating one, opens it.
    if (saved && isSkippedOnce(saved) && (task.workAt !== saved.workAt || task.repeat)) {
      const { skips: _, ...open } = task, { skips } = reopen(saved)
      task = { ...open, doneAt: null, ...(skips ? { skips } : {}) }
    }
    if (saved?.repeat && saved.workAt !== null) task = saveSeries(latest.tasks, saved, wholeSeries(saved, day ?? saved.workAt, task), Date.now())
    if (task.workAt !== null && saved?.workAt !== task.workAt && isSkipped(task, task.workAt)) task = unskip(task, task.workAt)
    return { ...latest, snoozes, tasks: saved
      ? releaseCopy(latest.tasks, saved, task).map((item) => item.id === task.id ? { ...task, focusedSeconds: item.focusedSeconds } : item)
      : [...latest.tasks, task] }
  }, original ? 'saved' : 'created'), [run])

  /** Changes one day of a repeating task (`at`); it becomes a task of its own and the other days stay as they are. Returns it. */
  const changeDay = useCallback(async (original: Task, at: number, value: Task) => {
    const { repeat: _, skips: __, ...rest } = value
    const next: Task = { ...rest, id: randomUUID() }
    let made: Task | null = null
    const ok = await run((latest) => {
      const saved = latest.tasks.find((item) => item.id === original.id)
      if (!saved?.repeat) throw new Error('This task no longer repeats. Reopen it to see the latest version.')
      if (latest.tasks.some((item) => item.doneAt !== null && isCopyOf(item, original.id) && dayStart(item.workAt!) === dayStart(at))) throw new Error('This day is already ticked.')
      const mine = rebase(dayOf(original, at), next, dayOf(saved, at))
      if (latest.session?.taskId === original.id && (latest.session.at ?? saved!.workAt) === at) throw new Error('This day has a focus session running. End it first.')
      const tasks = moveDay(latest.tasks, original.id, at, { ...mine, id: next.id, focusedSeconds: dayOf(saved!, at).focusedSeconds }, Date.now())
      made = tasks[tasks.length - 1]
      return { ...latest, tasks }
    }, 'saved')
    return ok ? made : null
  }, [run])

  /** Brings a deleted task or note back. */
  const restore = useCallback((id: string) => run((latest) => {
    const item = latest.trash?.find((entry) => entry.value.id === id)
    if (item?.kind === 'note') uploadAgain(item.value.attachments ?? [])
    return restoreDeleted(latest, id)
  }, 'pause').then((ok) => { if (ok) toast('Brought back'); return ok }), [run, toast])

  const deleteTask = useCallback((task: Task) => run((latest) => {
    const tasks = deleteInList(latest.tasks, task.id, Date.now())
    // Deleting every day can take the day being focused on along.
    const session = latest.session && tasks.some((item) => item.id === latest.session!.taskId) ? latest.session : null
    return { ...latest, tasks, session }
  }, 'deleted').then((ok) => {
    if (ok) toast('Task deleted', () => void restore(task.id))
    return ok
  }), [run, toast, restore])

  /** Skips a task, or one day (`at`) of a repeating one. */
  const skipTask = useCallback((task: Task, at: number | null) => {
    let before: Task | undefined
    if (!task.repeat || at === null) return run((latest) => {
      before = latest.tasks.find((item) => item.id === task.id)
      if (!before || before.repeat) throw new Error('This task changed. Reopen it to see the latest version.')
      if (before.doneAt !== null) throw new Error('This task is already closed.')
      return { ...latest, tasks: skipOnce(latest.tasks, task.id, Date.now()), session: latest.session?.taskId === task.id ? null : latest.session }
    }, 'saved').then((ok) => {
      if (ok) toast('Skipped ' + task.title, () => void run((latest) => ({ ...latest, tasks: latest.tasks.map((item) => item.id === task.id && isSkippedOnce(item) ? reopen(item) : item) }), 'pause')
        .then((undone) => { if (undone) toast('Skip undone') }))
      return ok
    })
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

  /** Makes a skipped task, or a skipped day (`at`) of a repeating one, open again. */
  const bringBack = useCallback((task: Task, at: number | null) => run((latest) => ({ ...latest, tasks: at !== null && task.repeat ? bringBackDay(latest.tasks, task.id, at)
    : latest.tasks.map((item) => item.id === task.id && isSkippedOnce(item) ? reopen(item) : item) }), 'pause')
    .then((ok) => { if (ok) toast(task.title + ' is back'); return ok }), [run, toast])

  const saveNote = useCallback((note: Note, original: Note | null) => {
    if (!note.title.trim() && !note.body.trim() && !note.attachments?.length) return Promise.resolve(false)
    if (note.attachments && !note.attachments.length) { const { attachments: _, ...rest } = note; note = rest }
    let copied = false
    return run((latest) => {
      const saved = latest.notes.find((item) => item.id === note.id) ?? null
      if (original && saved && JSON.stringify(saved) !== JSON.stringify(original)) {
        // Changed on another device meanwhile: joined when the edits don't touch each other, otherwise both are kept.
        const joined = mergeValues('note', note.id, original, { ...note, updatedAt: Date.now() }, saved) as Note | undefined
        if (joined) return { ...latest, notes: [{ ...joined, updatedAt: Date.now() }, ...latest.notes.filter((item) => item.id !== note.id)] }
        copied = true
        const added = note.attachments?.filter((item) => ![...(saved.attachments ?? []), ...(original.attachments ?? [])].some((other) => other.id === item.id))
        return { ...latest, notes: [{ ...note, id: randomUUID(), title: ((note.title.trim() || 'Note').slice(0, 148) + ' (my copy)'), updatedAt: Date.now(),
          // Photos added here move to the copy; the ones the note already had stay where they are.
          attachments: added?.length ? added : undefined }, ...latest.notes] }
      }
      return { ...latest, notes: [{ ...note, title: note.title.trim(), updatedAt: Date.now() }, ...latest.notes.filter((item) => item.id !== note.id)] }
    }, 'note').then((ok) => { if (ok && copied) setTimeout(() => toast('It also changed elsewhere, so yours was saved as a copy'), 50); return ok })
  }, [run, toast])

  /** Stars a note, which keeps it at the top, or takes the star away. */
  const setStar = useCallback((id: string, on: boolean) => run((latest) => ({ ...latest,
    notes: latest.notes.map((note) => note.id === id ? starNote(note, on) : note) }), on ? 'saved' : undefined), [run])

  /** Links the chosen notes to a task and unlinks the others. */
  const setTaskNotes = useCallback((taskId: string, linked: Set<string>, unlinked: Set<string>) => run((latest) => ({ ...latest,
    notes: linkNotes(latest.notes, taskId, linked, unlinked) }), 'saved'), [run])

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
    setDone, doToday, startFocus, beginFocus, lateTask, setLateTask, togglePause, completeFocus, leaveOpen, toggleStep, toggleStepOn, renameStep, addStep, deleteStep, saveTask, changeDay, deleteTask, skipTask, bringBack, restore, setBreaks, endBreak, addBreak,
    planning, setPlanning, planMissed, revise, closeRevise, addRevisions, stopAsking,
    saveNote, setStar, setTaskNotes, deleteNote }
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
