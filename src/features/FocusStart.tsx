import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { focusFromNow, focusFromStart, startTimer, type Task } from '../domain/planner'
import { focusLeft, sessionEnds } from '../domain/rounds'
import { clock, minutesLabel } from '../ui/format'
import { Press, Sheet, T, type IconName } from '../ui/kit'
import { neu, radius } from '../ui/theme'
import { useStore } from './store'

/** Asked when a focus timer is started after the task's planned time: count from the beginning, or from now. */
export function FocusStart() {
  const { lateTask, setLateTask } = useStore()
  return <Sheet visible={!!lateTask} onClose={() => setLateTask(null)} title="Start focus timer">
    {lateTask && <Choice task={lateTask} />}
  </Sheet>
}

function Choice({ task }: { task: Task }) {
  const { plan, colors, beginFocus } = useStore()
  const [tick, setTick] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(timer) }, [])
  const late = focusFromStart(task, tick)
  const start = late && { taskId: task.id, ...startTimer(plan, late, tick) }, fresh = { taskId: task.id, ...startTimer(plan, focusFromNow(task, tick), tick) }
  const minutes = (seconds: number) => minutesLabel(Math.max(1, Math.ceil(seconds / 60)))
  const option = (icon: IconName, title: string, detail: string, primary: boolean, fromStart: boolean) => {
    const ink = primary ? colors.onPrimary : colors.ink
    return <Press label={title + '. ' + detail} onPress={() => void beginFocus(task, fromStart)}
      style={[primary ? neu(colors).primary : neu(colors).raised, { borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 14 }]}>
      <MaterialIcons name={icon} size={26} color={primary ? colors.onPrimary : colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="title" color={ink}>{title}</T>
        <T v="bodySm" color={primary ? colors.onPrimary : colors.muted}>{detail}</T>
      </View>
    </Press>
  }
  return <>
    <View style={{ gap: 2 }}>
      <T v="titleSm" numberOfLines={2}>{task.title}</T>
      <T v="bodySm" color={colors.muted}>Planned {clock(task.workAt!)} – {clock(task.workAt! + task.minutes * 60_000)}. It's {clock(tick)} now.</T>
    </View>
    {start && option('history', 'Start from beginning', minutes(focusLeft(start, tick)) + ' of focus left · ends ' + clock(sessionEnds(start, tick)), true, true)}
    {option('play-arrow', 'Start from now', minutes(focusLeft(fresh, tick)) + ' of focus · ends ' + clock(sessionEnds(fresh, tick)), !start, false)}
  </>
}
