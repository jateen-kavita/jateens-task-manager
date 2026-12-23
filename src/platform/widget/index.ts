import { Platform } from 'react-native'
import type { Plan } from '../../domain/planner'
import { widgetEntries } from '../../domain/widget'
import { expoGo } from '../appLock'
import type { NextUpProps } from './NextUpWidget'

type Widget = { updateTimeline: (entries: { date: Date; props: NextUpProps }[]) => void }
let widget: Widget | null | undefined
/** Widgets need the installed app (not Expo Go). */
function load(): Widget | null {
  if (widget !== undefined) return widget
  widget = null
  if (Platform.OS !== 'ios' || expoGo) return widget
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    widget = (require('./NextUpWidget') as { default: Widget }).default
  } catch { widget = null }
  return widget
}

let lastKey = ''
/**
 * Writes the widget's timeline for the next day (see widgetEntries), so it stays right on its own while Daymark is closed.
 */
export function syncNextUpWidget(plan: Plan) {
  const target = load()
  if (!target) return
  const entries = widgetEntries(plan, Date.now()).map(({ at, props }) => ({ date: new Date(at), props }))
  const key = JSON.stringify(entries.map((entry) => [Math.round(entry.date.getTime() / 60_000), entry.props]))
  if (key === lastKey) return
  lastKey = key
  try { target.updateTimeline(entries) } catch { /* the widget is a bonus */ }
}
