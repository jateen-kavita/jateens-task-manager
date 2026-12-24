import { Platform } from 'react-native'
import { remainingSeconds, type Plan } from '../../domain/planner'
import { onBreak, sessionAt } from '../../domain/rounds'
import { expoGo } from '../appLock'
import { clock } from '../../ui/format'
import type { FocusActivityProps } from './FocusActivity'

type Instance = { update: (props: FocusActivityProps, staleDate?: Date) => Promise<void>; end: (policy?: 'default' | 'immediate') => Promise<void> }
type Factory = { start: (props: FocusActivityProps, url?: string, staleDate?: Date) => Instance; getInstances: () => Instance[] }

let factory: Factory | null | undefined
/** Live Activities need the installed app (not Expo Go) on iOS 16.2 or later. */
function load(): Factory | null {
  if (factory !== undefined) return factory
  factory = null
  if (Platform.OS !== 'ios' || expoGo || Number.parseFloat(String(Platform.Version)) < 16.2) return factory
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    factory = (require('./FocusActivity') as { default: Factory }).default
  } catch {
    factory = null
  }
  return factory
}

let queue: Promise<void> = Promise.resolve()
let current: Instance | null = null
let lastKey = ''

const pad = (n: number) => String(n).padStart(2, '0')
/** 9:39 or 1:05:00, the way iOS writes its own timers. */
const timerLabel = (seconds: number) => {
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60
  return (hours ? hours + ':' + pad(minutes) : minutes) + ':' + pad(seconds % 60)
}

function propsFor(plan: Plan, now: number): FocusActivityProps | null {
  const session = plan.session && sessionAt(plan.session, now)
  const task = session && plan.tasks.find((item) => item.id === session.taskId)
  if (!session || !task) return null
  const left = remainingSeconds(session, now)
  const done = task.steps.filter((step) => step.done).length
  const hide = plan.hideTitles !== false
  const paused = session.deadline === null
  const endsAt = session.deadline ?? now + left * 1000
  const next = paused ? undefined : session.rounds?.[(session.round ?? 0) + 1]
  const name = (resting: boolean) => resting ? 'Break' : hide ? 'Focus session' : task.title
  return {
    title: name(onBreak(session)),
    resting: onBreak(session),
    nextTitle: next ? name(next.kind === 'break') : '',
    nextResting: next?.kind === 'break',
    nextEndsAt: next ? endsAt + next.seconds * 1000 : 0,
    nextEndsLabel: next ? clock(endsAt + next.seconds * 1000) : '',
    startedAt: paused ? now : session.deadline! - session.plannedSeconds * 1000,
    endsAt,
    paused,
    remainingLabel: timerLabel(left),
    elapsedLabel: paused ? timerLabel(session.plannedSeconds - left) : '',
    elapsedShare: paused ? 1 - left / Math.max(1, session.plannedSeconds) : 0,
    endsLabel: paused ? '' : clock(endsAt),
    stepsDone: done,
    stepsTotal: task.steps.length,
  }
}

/** Starts, updates or ends the focus Live Activity so it mirrors the current session. */
export function syncFocusActivity(plan: Plan) {
  const live = load()
  if (!live) return Promise.resolve()
  const props = propsFor(plan, Date.now())
  // Paused labels change every second; only the state that matters is compared.
  const key = props ? JSON.stringify({ ...props, remainingLabel: props.paused ? props.remainingLabel : '', startedAt: props.paused ? 0 : props.startedAt, endsAt: props.paused ? 0 : props.endsAt }) : ''
  if (key === lastKey) return queue
  lastKey = key
  queue = queue.then(async () => {
    if (!current) current = live.getInstances()[0] ?? null
    if (!props) {
      for (const instance of live.getInstances()) await instance.end('immediate')
      current = null
      return
    }
    // Marked out of date when the time is up, so the countdown rests at 0:00 even while Daymark is suspended.
    const staleDate = props.paused ? undefined : new Date(props.endsAt)
    if (current) await current.update(props, staleDate)
    else current = live.start(props, 'daymark://focus', staleDate)
  }).catch(() => { current = null; lastKey = '' })
  return queue
}

/**
 * Pause / Resume and Mark done in the Live Activity. iOS runs the tap in Daymark's process (waking it
 * in the background if needed) and expo-widgets reports the button's target here.
 */
export function watchActivityButtons(handler: (target: 'pause' | 'done') => void) {
  if (!load()) return () => undefined
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { addUserInteractionListener } = require('expo-widgets') as typeof import('expo-widgets')
    const subscription = addUserInteractionListener((event) => {
      // Only the focus Live Activity has buttons, so the target alone identifies the tap.
      if (event.target === 'pause' || event.target === 'done') handler(event.target)
    })
    return () => subscription.remove()
  } catch {
    return () => undefined
  }
}
