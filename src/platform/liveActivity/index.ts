import { Platform } from 'react-native'
import { remainingSeconds, type Plan } from '../../domain/planner'
import { expoGo } from '../appLock'
import type { FocusActivityProps } from './FocusActivity'

type Instance = { update: (props: FocusActivityProps) => Promise<void>; end: (policy?: 'default' | 'immediate') => Promise<void> }
type Factory = { start: (props: FocusActivityProps, url?: string) => Instance; getInstances: () => Instance[] }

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

function propsFor(plan: Plan, now: number): FocusActivityProps | null {
  const session = plan.session
  const task = session && plan.tasks.find((item) => item.id === session.taskId)
  if (!session || !task) return null
  const left = remainingSeconds(session, now)
  const done = task.steps.filter((step) => step.done).length
  const hide = plan.hideTitles !== false
  return {
    title: hide ? 'Focus session' : task.title,
    startedAt: session.deadline === null ? now : session.deadline - session.plannedSeconds * 1000,
    endsAt: session.deadline ?? now + left * 1000,
    paused: session.deadline === null,
    remainingLabel: pad(Math.floor(left / 60)) + ':' + pad(left % 60),
    steps: task.steps.length ? done + '/' + task.steps.length + ' steps' : '',
    progress: session.plannedSeconds ? 1 - left / session.plannedSeconds : 0,
  }
}

/** Starts, updates or ends the focus Live Activity so it mirrors the current session. */
export function syncFocusActivity(plan: Plan) {
  const live = load()
  if (!live) return Promise.resolve()
  const props = propsFor(plan, Date.now())
  // Paused labels change every second; only the state that matters is compared.
  const key = props ? JSON.stringify({ ...props, remainingLabel: props.paused ? props.remainingLabel : '', startedAt: props.paused ? 0 : props.startedAt, progress: 0 }) : ''
  if (key === lastKey) return queue
  lastKey = key
  queue = queue.then(async () => {
    if (!current) current = live.getInstances()[0] ?? null
    if (!props) {
      for (const instance of live.getInstances()) await instance.end('immediate')
      current = null
      return
    }
    if (current) await current.update(props)
    else current = live.start(props, 'daymark://focus')
  }).catch(() => { current = null; lastKey = '' })
  return queue
}
