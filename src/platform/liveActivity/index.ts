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

let art: { catImage: string; mouseImage: string } | undefined
/**
 * The Live Activity runs in the widget extension, which can only read the shared app-group folder.
 * Copy the mascot images there once and hand their file URIs to the activity.
 */
async function mascotArt() {
  if (art) return art
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { Asset } = require('expo-asset') as typeof import('expo-asset')
    const { File } = require('expo-file-system') as typeof import('expo-file-system')
    const { widgetsDirectory } = require('expo-widgets') as typeof import('expo-widgets')
    const copy = async (name: string, module: number) => {
      const target = new File(widgetsDirectory, name)
      if (!target.exists) {
        const [asset] = await Asset.loadAsync(module)
        new File(asset.localUri!).copy(target)
      }
      return target.uri
    }
    art = { catImage: await copy('cat-run.png', require('../../../assets/mascots/cat-run.png')),
      mouseImage: await copy('mouse-run.png', require('../../../assets/mascots/mouse-run.png')) }
    /* eslint-enable @typescript-eslint/no-require-imports */
  } catch {
    art = { catImage: '', mouseImage: '' }
  }
  return art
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
    steps: 'Cat closing in' + (task.steps.length ? ' · ' + done + '/' + task.steps.length + ' checklist' : ''),
    progress: session.plannedSeconds ? 1 - left / session.plannedSeconds : 0,
    catImage: '', mouseImage: '',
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
    const full = { ...props, ...await mascotArt() }
    if (current) await current.update(full)
    else current = live.start(full, 'daymark://focus')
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
