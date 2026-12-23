import { useEffect, useRef, useState } from 'react'
import { Alert, View } from 'react-native'
import { router } from 'expo-router'
import Svg, { Circle } from 'react-native-svg'
import { MaterialIcons } from '@expo/vector-icons'
import { comingUp, remainingSeconds } from '../domain/planner'
import { focusedIn, focusLeft, onBreak, sessionAt, type Round } from '../domain/rounds'
import { BreaksSheet } from '../features/BreaksSheet'
import { useStore } from '../features/store'
import { AddStepRow, StepRow } from '../features/StepRow'
import { TaskNotes } from '../features/TaskNotes'
import { TaskRow } from '../features/TaskBits'
import { clock, dueLabel, minutesLabel, mmss, progress, relativeDateTime } from '../ui/format'
import { Card, Chip, Empty, Inset, NavHeader, PrimaryButton, ProgressBar, Screen, SecondaryButton, Sheet, SlideAction, T, tapFeedback } from '../ui/kit'
import { neu, radius } from '../ui/theme'
import { Odometer } from '../ui/Odometer'
import { play } from '../platform/sounds'
import { ChaseBar, RingChase } from '../ui/Mascot'

const SIZE = 220
const STROKE = 22

/** The rounds around the current one, longest first in width, with the current one pressed in. */
function Rounds({ rounds, index, next }: { rounds: Round[]; index: number; next: number | null }) {
  const { colors } = useStore()
  const from = Math.max(0, Math.min(index - 1, rounds.length - 5)), upcoming = rounds[index + 1]
  return <View style={{ alignSelf: 'stretch', gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {rounds.slice(from, from + 5).map((round, i) => {
        const at = from + i, on = at === index, done = at < index, minutes = Math.max(1, Math.round(round.seconds / 60))
        return <View key={at} accessible accessibilityLabel={(round.kind === 'break' ? 'Break, ' : 'Focus, ') + minutes + ' minutes' + (on ? ', now' : done ? ', done' : '')}
          style={[on ? neu(colors).pressed : neu(colors).inset, { flexGrow: round.kind === 'break' ? 1 : 3, flexBasis: 0, minWidth: 36, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, done && { backgroundColor: colors.primarySoft }]}>
          <T v="labelSm" color={on ? colors.onPrimary : done ? colors.onPrimarySoft : round.kind === 'break' ? colors.success : colors.muted}>{(done ? '✓ ' : '') + minutes}</T>
        </View>
      })}
    </View>
    <T v="bodySm" color={colors.muted} style={{ textAlign: 'center' }}>{!upcoming ? 'Last round' + (next ? ', until ' + clock(next) : '')
      : 'Next: ' + Math.max(1, Math.round(upcoming.seconds / 60)) + ' min ' + (upcoming.kind === 'break' ? 'break' : 'focus') + (next ? ' at ' + clock(next) : '')}</T>
  </View>
}

export default function Focus() {
  const { plan, colors, togglePause, completeFocus, leaveOpen, endBreak, addBreak } = useStore()
  const [tick, setTick] = useState(Date.now)
  const [ending, setEnding] = useState(false)
  const [breaks, setBreaksOpen] = useState(false)
  useEffect(() => { const timer = setInterval(() => setTick(Date.now()), 250); return () => clearInterval(timer) }, [])
  const session = plan.session && sessionAt(plan.session, tick)
  const task = session && plan.tasks.find((item) => item.id === session.taskId)
  // Hooks stay above the early return below: ending a session must not change how many hooks run.
  const finished = !!session && focusLeft(session, tick) === 0
  const wasFinished = useRef(finished)
  useEffect(() => {
    // The moment the countdown reaches zero on screen.
    if (finished && !wasFinished.current) { play('finish'); tapFeedback('success') }
    wasFinished.current = finished
  }, [finished])
  if (!session || !task) return <Screen header={<NavHeader title="Focus Session" back="Back" />}>
    <Empty icon="timer-off-outline" title="No focus session running" body="Start a task from Now or Plan to begin a focus session."
      action={<PrimaryButton label="Go to Now" onPress={() => router.replace('/(tabs)/now')} />} />
  </Screen>

  const left = remainingSeconds(session, tick)
  const fraction = session.plannedSeconds ? left / session.plannedSeconds : 0
  const paused = session.deadline === null
  const resting = onBreak(session)
  const rounds = session.rounds ?? []
  const index = session.round ?? 0
  const focuses = rounds.filter((round) => round.kind === 'focus').length
  const number = rounds.slice(0, index + 1).filter((round) => round.kind === 'focus').length
  const several = rounds.length > 1
  const p = progress(task)
  const next = comingUp(plan, tick, 2, task.id)
  const circumference = Math.PI * (SIZE - STROKE)
  const due = dueLabel(task, tick)

  const markDone = () => {
    if (p.total && p.done < p.total) Alert.alert('Mark done with unchecked steps?', p.done + ' of ' + p.total + ' steps are checked.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Mark done', onPress: () => void completeFocus() }])
    else void completeFocus()
  }

  return <Screen header={<NavHeader title="Focus Session" back="Now" />} footer={<SlideAction label="Mark as done →" icon="check" onPress={markDone} />}>
    <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 20 }}>
      <T v="overline" color={colors.primary}>{finished ? 'Time is up' : paused ? 'Paused' : resting ? 'Break ' + number + ' of ' + (focuses - 1) : several ? 'Focus ' + number + ' of ' + focuses : 'Current task'}</T>
      <T v="headline" style={{ textAlign: 'center' }}>{resting ? 'Take a break' : task.title}</T>
      <T v="bodySm" color={colors.muted}>{resting ? task.title : several ? minutesLabel(Math.ceil(focusLeft(session, tick) / 60)) + ' of focus left' : minutesLabel(Math.round(session.plannedSeconds / 60))}{due && !resting ? ' · ' + due : ''}</T>
      <View style={[neu(colors).card, { width: SIZE + 24, height: SIZE + 24, borderRadius: (SIZE + 24) / 2, alignItems: 'center', justifyContent: 'center', marginVertical: 14 }]}>
        <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={(SIZE - STROKE) / 2} stroke={colors.inset} strokeWidth={STROKE} fill="none" />
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={(SIZE - STROKE) / 2} stroke={colors.primary} strokeWidth={STROKE} fill="none"
            strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - fraction)} />
        </Svg>
        <RingChase size={SIZE} stroke={STROKE} fraction={fraction} />
        <View style={{ position: 'absolute', alignItems: 'center', gap: 4 }}>
          <Inset style={{ borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 2 }}>
            <Odometer seconds={left} size={34} color={colors.ink} fade={colors.inset} />
          </Inset>
          <T v="labelSm" color={colors.primary}>{Math.round(fraction * 100)}% left</T>
        </View>
      </View>
      {several && !finished && <Rounds rounds={rounds} index={index} next={paused ? null : session.deadline} />}
      <View style={{ paddingVertical: 6 }}><Chip icon="timelapse" tone="raised" label={plan.pomodoro?.on ? 'Breaks: ' + plan.pomodoro.focus + ' / ' + plan.pomodoro.rest + ' min' : 'Add breaks'} onPress={() => setBreaksOpen(true)} /></View>
      {resting && !finished ? <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
        <SecondaryButton style={{ flex: 2 }} icon="skip-next" tone="primary" label="Skip break" onPress={() => void endBreak()} />
        <SecondaryButton style={{ flex: 1 }} icon="add" label="5 min" onPress={() => void addBreak(5)} />
      </View> : finished ? <View style={{ alignSelf: 'stretch', gap: 10 }}>
        <PrimaryButton label="Mark as done" icon="check" onPress={markDone} />
        <SecondaryButton label="Reschedule remaining work" icon="event-repeat" tone="primary" onPress={() => router.push('/replan')} />
      </View> : <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
        <SecondaryButton style={{ flex: 2 }} icon={paused ? 'play-arrow' : 'pause'} label={paused ? 'Resume' : 'Pause'} onPress={() => void togglePause()} />
        <SecondaryButton style={{ flex: 1 }} icon="stop" label="End" tone="danger" onPress={() => setEnding(true)} />
      </View>}
    </Card>

    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="titleSm">Checklist</T>
        {p.total > 0 && <Chip label={p.summary!} tone="primary" />}
      </View>
      {p.total > 0 && <ChaseBar value={p.percent} />}
      {task.steps.map((step) => <StepRow key={step.id} task={task} step={step} />)}
      <AddStepRow task={task} />
    </Card>

    <TaskNotes task={task} />

    {next.length > 0 && <>
      <T v="overline" color={colors.muted}>Up next</T>
      <Card style={{ paddingVertical: 0 }}>{next.map((item, i) => <TaskRow key={item.id} task={item} now={tick} last={i === next.length - 1}
        meta={relativeDateTime(item.workAt!, tick) + ' · ' + minutesLabel(item.minutes)} />)}</Card>
    </>}

    <BreaksSheet visible={breaks} onClose={() => setBreaksOpen(false)} />
    <Sheet visible={ending} onClose={() => setEnding(false)} title="End session">
      <T v="bodySm" color={colors.muted}>{mmss(focusedIn(session, tick))} focused so far. What would you like to do with the rest?</T>
      <PrimaryButton label="Mark task done" icon="check" onPress={() => { setEnding(false); markDone() }} />
      <SecondaryButton label="Reschedule remaining work" icon="event-repeat" tone="primary" onPress={() => { setEnding(false); router.push('/replan') }} />
      <SecondaryButton label="Stop and keep task open" icon="stop" onPress={() => {
        setEnding(false)
        void leaveOpen().then((ok) => { if (ok) router.back() })
      }} />
    </Sheet>
  </Screen>
}
