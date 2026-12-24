import { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { dayStart, isFinished, isSleep, remainingMinutes, remainingSeconds, timeline, type Task } from '../../domain/planner'
import { focusLeft, onBreak, sessionAt } from '../../domain/rounds'
import { SyncNotice } from '../../features/SyncNotice'
import { useStore } from '../../features/store'
import { MissedCard } from '../../features/MissedPlanner'
import { TaskChips, TaskRow, TaskTile, openTask, useTint } from '../../features/TaskBits'
import { clock, minutesLabel, relativeDateTime, salutation } from '../../ui/format'
import { Card, Chip, Empty, Press, PrimaryButton, ProgressBar, Screen, SecondaryButton, T } from '../../ui/kit'
import { neu, radius } from '../../ui/theme'
import { Odometer } from '../../ui/Odometer'

/** "in 45 min", "in 2h 10m", or the day for anything further out. */
function startsIn(at: number, now: number) {
  const minutes = Math.max(1, Math.round((at - now) / 60_000))
  return minutes < 24 * 60 ? 'in ' + minutesLabel(minutes) : relativeDateTime(at, now)
}

export default function Now() {
  const { plan, now, colors, setPlanning, startFocus, setDone, togglePause, displayName } = useStore()
  const [tick, setTick] = useState(Date.now)
  const running = !!plan.session && plan.session.deadline !== null
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setTick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [running])
  const session = plan.session && sessionAt(plan.session, tick)
  const focusTask = session && plan.tasks.find((task) => task.id === session.taskId)
  const { current, focused, block, upcoming, missed, anytime, hasTasks } = useMemo(() => timeline(plan, now), [plan, now])
  const next = upcoming[0]
  const doneToday = plan.tasks.filter((task) => isFinished(task) && !isSleep(task) && task.doneAt! >= dayStart(now)).sort((a, b) => b.doneAt! - a.doneAt!)
  const later = current || block ? upcoming.slice(0, 4) : upcoming.slice(1, 5)
  // The button says what a tap does to the timer: pause it while it runs, resume it while it is paused. A break, and a timer that
  // has run out, are dealt with on the focus screen.
  const timer: TimerState = !focusTask || !session ? 'none' : session.deadline === null ? 'paused' : onBreak(session) || focusLeft(session, tick) === 0 ? 'open' : 'running'
  const start = (task: Task) => focusTask?.id === task.id ? router.push('/focus') : void startFocus(task)

  return <Screen tabbar>
    <View>
      <T v="label" color={colors.primary} numberOfLines={1}>{salutation(now, displayName)}</T>
      <T v="display" style={{ marginTop: 2 }}>Now</T>
    </View>

    <SyncNotice />

    {focusTask && session && <Press label="Return to focus session" onPress={() => router.push('/focus')}>
      <View style={{ backgroundColor: colors.obsidian, borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingRight: 16 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#1B1E28', alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name={session.deadline === null ? 'pause' : 'timer'} size={20} color="#8982F9" />
        </View>
        <View style={{ flex: 1 }}>
          <T v="labelSm" color="#A8ACB8">{session.deadline === null ? 'FOCUS PAUSED' : onBreak(session) ? 'ON A BREAK' : 'FOCUS RUNNING'}</T>
          <T v="titleSm" color="#F4F3EE" numberOfLines={1}>{focusTask.title}</T>
        </View>
        <Odometer seconds={remainingSeconds(session, tick)} size={18} color="#F4F3EE" fade={colors.obsidian} />
      </View>
    </Press>}

    {current ? <CurrentCard task={current} now={now} timer={focused ? timer : 'none'} onTimer={() => focused && (timer === 'running' || timer === 'paused') ? void togglePause() : start(current)} onDone={() => void setDone(current, true)} />
      : block ? <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[neu(colors).inset, styles.badge]}><MaterialCommunityIcons name="lock-clock" size={30} color={colors.primary} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="headline" numberOfLines={2}>{block.title}</T>
            <T v="mono" color={colors.muted}>{clock(block.start)} – {clock(block.end)} · ends {startsIn(block.end, now)}</T>
          </View>
        </View>
      </Card>
      : next ? <Card style={{ gap: 12 }}>
        <Press label={next.title} onPress={() => openTask(next)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TaskTile task={next} size={60} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="labelSm" color={colors.muted}>UP NEXT</T>
            <T v="headline" numberOfLines={2}>{next.title}</T>
            <T v="mono" color={colors.primary}>{relativeDateTime(next.workAt!, now)}{next.workAt! - now < 86_370_000 ? ' · ' + startsIn(next.workAt!, now) : ''}</T>
          </View>
        </Press>
        <TaskChips task={next} now={now} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <SecondaryButton style={{ flex: 1 }} label="Details" onPress={() => openTask(next)} />
          <PrimaryButton style={{ flex: 1 }} icon="play-arrow" label="Start early" onPress={() => start(next)} />
        </View>
      </Card>
      : <Empty icon={hasTasks ? 'coffee-outline' : 'tray-arrow-down'} mascot={hasTasks ? 'sleep' : 'sassy'}
        title={hasTasks ? 'Nothing scheduled' : 'No tasks yet'}
        body={hasTasks ? 'Pick something from Anytime below, or plan a time for it.' : 'Add your first task and it will show up here when it\'s time.'}
        action={<PrimaryButton label="Add Task" icon="add" onPress={() => router.push('/task/new')} />} />}

    {later.length > 0 && <>
      <T v="label" color={colors.muted}>Up next</T>
      <Card style={{ paddingVertical: 0 }}>
        {later.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === later.length - 1}
          meta={[relativeDateTime(task.workAt!, now), ...(task.workAt! - now < 86_370_000 ? [startsIn(task.workAt!, now)] : []), minutesLabel(task.minutes)].join(' · ')} />)}
      </Card>
    </>}

    {!missed.length && <MissedCard />}
    {missed.length > 0 && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="label" color={colors.warning}>Missed earlier{missed.length > 3 ? ' · ' + missed.length : ''}</T>
        <Chip icon="event-repeat" tone="primary" label="Plan them" onPress={() => setPlanning(true)} />
      </View>
      <Card style={{ paddingVertical: 0 }}>
        {missed.slice(0, 3).map((task, i, list) => <TaskRow key={task.id} task={task} now={now} last={i === list.length - 1}
          meta={'Was ' + relativeDateTime(task.workAt!, now) + ' · tap to reschedule'} />)}
      </Card>
    </>}

    {anytime.length > 0 && <>
      <T v="label" color={colors.muted}>Anytime</T>
      <Card style={{ paddingVertical: 0 }}>
        {anytime.slice(0, 4).map((task, i, list) => <TaskRow key={task.id} task={task} now={now} last={i === list.length - 1}
          onStart={focusTask ? undefined : () => void startFocus(task)} />)}
      </Card>
    </>}

    {doneToday.length > 0 && <>
      <T v="label" color={colors.success}>Done today · {doneToday.length}</T>
      <Card style={{ paddingVertical: 0 }}>
        {doneToday.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === doneToday.length - 1} meta={'Done at ' + clock(task.doneAt!)} />)}
      </Card>
    </>}

    <Press label="See all tasks in Plan" onPress={() => router.navigate('/(tabs)/plan')} style={{ alignSelf: 'center', padding: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <T v="label" color={colors.primary}>See all tasks in Plan</T>
        <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
      </View>
    </Press>
  </Screen>
}

type TimerState = 'none' | 'running' | 'paused' | 'open'
const timerButton = { none: ['play-arrow', 'Start focus'], running: ['pause', 'Pause'], paused: ['play-arrow', 'Resume'], open: ['timer', 'Open focus'] } as const

/** The task happening now: its slot, time left in it, and the actions. */
function CurrentCard({ task, now, timer, onTimer, onDone }: { task: Task; now: number; timer: TimerState; onTimer: () => void; onDone: () => void }) {
  const { colors } = useStore()
  const tint = useTint(task)
  const slot = task.workAt !== null && task.workAt <= now
  const end = slot ? task.workAt! + task.minutes * 60_000 : null
  const left = end ? Math.max(1, Math.round((end - now) / 60_000)) : remainingMinutes(task)
  return <Card style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Press style={{ flex: 1, gap: 4 }} onPress={() => openTask(task)} label={task.title}>
        <T v="headline">{task.title}</T>
        <T v="mono" color={colors.muted}>{slot ? clock(task.workAt!) + ' – ' + clock(end!) + ' · ' : ''}{minutesLabel(left)} left</T>
      </Press>
      <View style={[neu(colors).raised, styles.badge, { backgroundColor: tint.tile }]}>
        <MaterialCommunityIcons name={timer !== 'none' ? 'timer-sand' : 'timer-outline'} size={32} color={tint.sign} />
      </View>
    </View>
    {slot && <ProgressBar value={(now - task.workAt!) / (task.minutes * 60_000) * 100} />}
    <TaskChips task={task} now={now} />
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton style={{ flex: 1 }} icon="check" tone="primary" label={task.repeat ? 'Done for now' : 'Mark done'} onPress={onDone} />
      <PrimaryButton style={{ flex: 1 }} icon={timerButton[timer][0]} label={timerButton[timer][1]} onPress={onTimer} />
    </View>
  </Card>
}

const styles = { badge: { width: 60, height: 60, borderRadius: 18, alignItems: 'center' as const, justifyContent: 'center' as const } }
