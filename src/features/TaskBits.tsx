import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { isSkippedOnce, isSleep, remainingMinutes, taskColor, type Task } from '../domain/planner'
import { dueLabel, minutesLabel, progress } from '../ui/format'
import { Chip, IconTile, Press, PrimaryButton, T, Tick } from '../ui/kit'
import { sleepTint, taskTints, useColors } from '../ui/theme'

export const openTask = (task: Task) => router.push({ pathname: '/task/[id]', params: { id: task.id, ...(task.workAt === null ? {} : { at: String(task.workAt) }) } })

/** The colours a task is drawn in, for the current theme. Sleep is always beige. */
export function useTint(task: Pick<Task, 'title' | 'color'>) {
  const { scheme } = useColors()
  return isSleep(task) ? sleepTint[scheme] : taskTints[scheme][taskColor(task)]
}
export function TaskTile({ task, size }: { task: Task; size?: number }) {
  const tint = useTint(task)
  return <IconTile size={size} tint={tint.solid} fill={tint.soft} icon={task.busy ? 'lock-outline' : undefined} />
}

/** Compact list row: icon tile, title, one-line meta and an optional Start button. */
export function TaskRow({ task, now, onStart, onToggle, onToday, meta, last }: { task: Task; now: number; onStart?: () => void; onToggle?: () => void; onToday?: () => void; meta?: string; last?: boolean }) {
  const colors = useColors()
  const p = progress(task)
  const skipped = isSkippedOnce(task)
  const line = meta ?? [minutesLabel(remainingMinutes(task)), p.total && p.summary, !p.total && dueLabel(task, now)].filter(Boolean).join(' · ')
  return <Press onPress={() => openTask(task)} label={task.title} haptic="select">
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
      borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
      <TaskTile task={task} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="titleSm" numberOfLines={2} color={task.doneAt ? colors.faint : colors.ink}
          style={task.doneAt ? { textDecorationLine: 'line-through' } : undefined}>{task.title}</T>
        <T v="bodySm" color={colors.muted} numberOfLines={1}>{line}</T>
        {onToday && <View style={{ alignSelf: 'flex-start', marginTop: 4 }}><Chip icon="today" label="Do today" tone="primary" onPress={onToday} /></View>}
      </View>
      {onToggle ? <Press label={skipped ? 'Bring back ' + task.title : task.doneAt ? 'Reopen task' : 'Mark done'} haptic={false} onPress={onToggle} style={{ padding: 6, marginRight: -6 }}>
        {skipped ? <MaterialIcons name="undo" size={25} color={colors.primary} /> : <Tick on={!!task.doneAt} />}
      </Press> : skipped ? <MaterialIcons name="event-busy" size={22} color={colors.warning} accessibilityLabel="Skipped" /> : task.doneAt !== null && <Tick on size={24} label="Done" />}
      {onStart && <PrimaryButton label="Start" compact onPress={onStart} />}
    </View>
  </Press>
}

/** Chips used on cards: duration, due, checklist progress. */
export function TaskChips({ task, now, showDue = true }: { task: Task; now: number; showDue?: boolean }) {
  const p = progress(task)
  const due = showDue ? dueLabel(task, now) : null
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
    <Chip icon="schedule" label={minutesLabel(remainingMinutes(task))} tone="raised" />
    {due && <Chip label={due} tone={due === 'Overdue' ? 'danger' : 'warning'} />}
    {p.total > 0 && <Chip icon="checklist" label={p.summary!} tone="primary" />}
    {isSkippedOnce(task) ? <Chip icon="event-busy" label="Skipped" tone="warning" /> : task.doneAt !== null && <Chip icon="check" label="Done" tone="success" />}
  </View>
}
