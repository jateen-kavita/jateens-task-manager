import { useState } from 'react'
import { Alert, View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { randomUUID } from 'expo-crypto'
import { addDays, dayOf, finishSession, moveDay, planRest, remainingMinutes, reminderTimes, revertTasks, type Task } from '../domain/planner'
import { focusedIn, focusLeft } from '../domain/rounds'
import { useStore } from '../features/store'
import { DateTimeSheet } from '../ui/DateTimeSheet'
import { clock, minutesLabel, progress, relativeDateTime } from '../ui/format'
import { Card, Empty, IconTile, NavHeader, PrimaryButton, Row, Screen, SecondaryButton, T } from '../ui/kit'
import { radius } from '../ui/theme'

export default function Replan() {
  const { plan, now, colors, run, toast } = useStore()
  const session = plan.session
  const [task] = useState<Task | null>(() => {
    const found = session && plan.tasks.find((item) => item.id === session.taskId)
    // The day of a repeating task that was worked on.
    return found ? dayOf(found, session.at ?? found.workAt ?? 0) : null
  })
  // With the time used up there is no rest to go by: then it is planned at its full length again. Kept as it was once applied.
  const [settled, setSettled] = useState<number | null>(null)
  const left = settled ?? (session && focusLeft(session, Date.now()) > 0 ? Math.ceil(focusLeft(session, Date.now()) / 60) : task ? session ? task.minutes : remainingMinutes(task) : 0)
  const [workAt, setWorkAt] = useState(() => {
    const base = task?.workAt ?? new Date().setHours(18, 0, 0, 0)
    const date = new Date(addDays(Date.now(), 1))
    date.setHours(new Date(base).getHours(), new Date(base).getMinutes(), 0, 0)
    return date.getTime()
  })
  const [picking, setPicking] = useState(false)
  const [applied, setApplied] = useState<{ before: Task[]; after: Task[]; next: number } | null>(null)
  if (!task) return <Screen header={<NavHeader title="Replan" back="Back" />}>
    <Empty icon="calendar-question" title="Nothing to replan" body="Replanning works on the task from your focus session." />
  </Screen>

  const reminderAt = reminderTimes({ ...task, workAt })[0] ?? null
  const crossesDue = task.dueAt !== null && workAt + left * 60_000 > task.dueAt
  const p = progress(task)

  function apply() {
    let before: Task[] = [], after: Task[] = []
    const go = () => void run((latest) => {
      const stamp = Date.now()
      const running = latest.session?.taskId === task!.id ? latest.session : null
      const saved = latest.tasks.find((item) => item.id === task!.id)
      if (!saved) throw new Error('This task was deleted.')
      const at = task!.workAt
      if (!saved.repeat || at === null) {
        const ended = running ? finishSession(latest, stamp, false) : latest
        before = ended.tasks
        after = before.map((item) => item.id === task!.id ? planRest(item, workAt, left) : item)
        return { ...ended, tasks: after }
      }
      // Only the day that was worked on moves; it takes its focus time and ticked steps along.
      const spent = running ? focusedIn(running, stamp) : 0
      const today = dayOf(saved, at)
      before = latest.tasks
      after = moveDay(before, saved.id, at, planRest({ ...today, id: randomUUID(), focusedSeconds: today.focusedSeconds + spent }, workAt, left), stamp)
        .map((item) => item.id === saved.id ? { ...item, steps: item.steps.map((step) => ({ ...step, done: false })) } : item)
      return { ...latest, session: running ? null : latest.session, tasks: after }
    }, 'saved').then((ok) => { if (ok) { setSettled(left); setApplied({ before, after, next: workAt }) } })
    if (crossesDue) Alert.alert('This runs past the deadline', 'The due date stays where it is.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Apply anyway', onPress: go }])
    else go()
  }

  function undo() {
    if (!applied) return
    void run((latest) => ({ ...latest, tasks: revertTasks(latest.tasks, applied.before, applied.after) }), 'saved').then((ok) => { if (ok) { setApplied(null); setSettled(null); toast('Previous work block restored') } })
  }

  const leave = () => { if (router.canDismiss()) router.dismissAll(); router.replace('/(tabs)/plan') }

  return <Screen header={<NavHeader title="Replan Remaining Work" back={applied ? undefined : 'Focus'} />}>
    {applied && <Card style={{ gap: 8, backgroundColor: colors.successSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialIcons name="check-circle" size={20} color={colors.success} />
        <T v="titleSm" color={colors.onSuccessSoft} style={{ flex: 1 }}>{relativeDateTime(applied.next, now)}–{clock(applied.next + left * 60_000)} applied</T>
        <SecondaryButton compact label="Undo" tone="primary" onPress={undo} />
      </View>
      <T v="bodySm" color={colors.onSuccessSoft}>{reminderAt ? 'Reminder set for ' + clock(reminderAt) : 'No reminder'}{task.dueAt ? ' · Due ' + relativeDateTime(task.dueAt, now) + ', unchanged' : ''}</T>
    </Card>}

    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <IconTile size={48} />
        <View style={{ flex: 1 }}>
          <T v="overline" color={colors.primary}>{minutesLabel(left)} left</T>
          <T v="title">{task.title}</T>
        </View>
      </View>
      <T v="bodySm" color={colors.muted}>Estimated remaining: {minutesLabel(left)}{p.summary ? ' · ' + p.summary : ''}{task.repeat ? '. Only this day moves; the other days stay as they are.' : ''}</T>
    </Card>

    <Card style={{ paddingVertical: 6 }}>
      <Row icon="event" label="Work on" value={relativeDateTime(workAt, now) + '–' + clock(workAt + left * 60_000)} onPress={applied ? undefined : () => setPicking(true)} />
      <Row icon="notifications-active" label="Remind me" value={reminderAt ? relativeDateTime(reminderAt, now) : 'Off'} />
      <Row icon="flag" iconColor={crossesDue ? colors.danger : colors.warning} label="Due" last
        value={task.dueAt ? relativeDateTime(task.dueAt, now) + ', unchanged' : 'No deadline'} />
    </Card>
    {crossesDue && !applied && <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: 12 }}>
      <MaterialIcons name="warning-amber" size={18} color={colors.onDangerSoft} />
      <T v="bodySm" color={colors.onDangerSoft} style={{ flex: 1 }}>This work block ends after the deadline.</T>
    </View>}

    {applied ? <PrimaryButton label="Done" icon="arrow-forward" onPress={leave} />
      : <View style={{ flexDirection: 'row', gap: 10 }}>
        <SecondaryButton label="Edit" style={{ flex: 1 }} onPress={() => setPicking(true)} />
        <PrimaryButton label="Apply" style={{ flex: 2 }} onPress={apply} />
      </View>}

    <DateTimeSheet visible={picking} title="Work on" value={workAt} allowClear={false} minimum={Date.now()}
      onClose={() => setPicking(false)} onChange={(value) => { if (value) setWorkAt(value) }} />
  </Screen>
}
