import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { recommendations, remainingSeconds } from '../../domain/planner'
import { useStore } from '../../features/store'
import { TaskChips, TaskRow, openTask } from '../../features/TaskBits'
import { clock, minutesLabel, salutation } from '../../ui/format'
import { Card, Chip, Empty, Field, Press, PrimaryButton, Screen, SecondaryButton, Sheet, T } from '../../ui/kit'
import { neu, radius } from '../../ui/theme'
import { Odometer } from '../../ui/Odometer'

const presets = [10, 15, 25, 30, 45, 60, 90, 120]

export default function Now() {
  const { plan, now, colors, startFocus, run, toast, displayName } = useStore()
  const [sheet, setSheet] = useState(false)
  const [tick, setTick] = useState(Date.now)
  const running = !!plan.session && plan.session.deadline !== null
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setTick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [running])
  const [custom, setCustom] = useState('')
  const { minutes, ranked, activeBlock, nextBlock } = recommendations(plan, now)
  const best = ranked[0]
  const others = ranked.slice(1, 4)
  const session = plan.session
  const focusTask = session && plan.tasks.find((task) => task.id === session.taskId)
  const until = now + minutes * 60_000
  const open = plan.tasks.filter((task) => !task.doneAt)
  const setWindow = (value: number) => run((latest) => ({ ...latest, window: value }))
    .then((ok) => { if (ok) { setSheet(false); toast(value + ' minutes available') } })

  return <Screen tabbar>
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="label" color={colors.primary} numberOfLines={1} style={{ flex: 1 }}>{salutation(now, displayName)}</T>
        <Press label="Settings" onPress={() => router.push('/settings')} style={[neu(colors).raised, { borderRadius: radius.full, padding: 7 }]}>
          <MaterialIcons name="settings" size={18} color={colors.muted} />
        </Press>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
        <T v="display">Now</T>
        <View style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 }]}>
          <T v="labelSm">{activeBlock ? 'Busy until ' + clock(activeBlock.end) : minutes + ' minutes available'}</T>
        </View>
        <View style={{ flex: 1 }} />
        <Press label="Change available time" onPress={() => { setCustom(String(plan.window)); setSheet(true) }}
          style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' }]}>
          <T v="label" color={colors.primary}>Change</T>
        </Press>
      </View>
    </View>

    {focusTask && session && <Press label="Return to focus session" onPress={() => router.push('/focus')}>
      <View style={{ backgroundColor: colors.obsidian, borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingRight: 16 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#1B1E28', alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name={session.deadline === null ? 'pause' : 'timer'} size={20} color="#8982F9" />
        </View>
        <View style={{ flex: 1 }}>
          <T v="labelSm" color="#A8ACB8">{session.deadline === null ? 'FOCUS PAUSED' : 'FOCUS RUNNING'}</T>
          <T v="titleSm" color="#F4F3EE" numberOfLines={1}>{focusTask.title}</T>
        </View>
        <Odometer seconds={remainingSeconds(session, tick)} size={18} color="#F4F3EE" fade={colors.obsidian} />
      </View>
    </Press>}

    {best ? <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Press style={{ flex: 1, gap: 4 }} onPress={() => openTask(best)} label={best.title}>
          <T v="overline" color={colors.primary}>Best fit right now</T>
          <T v="headline">{best.title}</T>
        </Press>
        <View style={[neu(colors).raised, { width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }]}>
          <MaterialCommunityIcons name="timer-outline" size={34} color={colors.primary} />
        </View>
      </View>
      <TaskChips task={best} now={now} />
      <T v="bodySm" color={colors.muted}>{activeBlock ? '' : 'Fits your free time before ' + clock(until)}{nextBlock && minutes < plan.window ? ' · then ' + nextBlock.title : ''}</T>
      <PrimaryButton label={focusTask?.id === best.id ? 'Resume' : 'Start'} onPress={() => focusTask?.id === best.id ? router.push('/focus') : void startFocus(best)} />
    </Card> : <Empty icon={activeBlock ? 'lock-clock' : open.length ? 'clock-fast' : 'tray-arrow-down'}
      title={activeBlock ? 'You\'re in a busy block' : open.length ? 'Nothing fits in ' + minutesLabel(minutes) : 'Your list is clear'}
      body={activeBlock ? activeBlock.title + ' runs until ' + clock(activeBlock.end) + '.' : open.length
        ? 'Every open task needs more time. Increase your available time or split a task.' : 'Add a task and Daymark will suggest what fits the time you have.'}
      action={open.length && !activeBlock ? <SecondaryButton label="Change available time" tone="primary" onPress={() => setSheet(true)} />
        : <PrimaryButton label="Add Task" icon="add" onPress={() => router.push('/task/new')} />} />}

    {others.length > 0 && <>
      <T v="label" color={colors.muted}>Also fits in {minutesLabel(minutes)}</T>
      <Card style={{ paddingVertical: 0 }}>
        {others.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === others.length - 1}
          onStart={focusTask ? undefined : () => void startFocus(task)} />)}
      </Card>
    </>}

    <Press label="See all tasks in Plan" onPress={() => router.navigate('/(tabs)/plan')} style={{ alignSelf: 'center', padding: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <T v="label" color={colors.primary}>See all tasks in Plan</T>
        <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
      </View>
    </Press>

    <Sheet visible={sheet} onClose={() => setSheet(false)} title="Time available">
      <T v="bodySm" color={colors.muted}>How much time do you have right now? Daymark suggests tasks that fit.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {presets.map((value) => <Chip key={value} label={minutesLabel(value)} tone="raised" selected={plan.window === value}
          onPress={() => void setWindow(value)} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Field value={custom} onChangeText={setCustom} inputMode="numeric" maxLength={3} placeholder="Custom minutes" accessibilityLabel="Custom minutes" /></View>
        <PrimaryButton label="Apply" onPress={() => {
          const value = Number(custom)
          if (!Number.isInteger(value) || value < 1 || value > 480) return toast('Enter 1 to 480 minutes')
          void setWindow(value)
        }} />
      </View>
    </Sheet>
  </Screen>
}
