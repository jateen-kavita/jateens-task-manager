import { useCallback, useEffect, useState } from 'react'
import { AppState, Linking, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { reminderTimes, repeatsBetween, type Task } from '../domain/planner'
import { readPermission, reconcileReminders, requestPermission } from '../platform/reminders'
import { useStore } from '../features/store'
import { openTask } from '../features/TaskBits'
import { clock, progress, relativeDateTime } from '../ui/format'
import { Card, Chip, Empty, IconTile, NavHeader, Press, PrimaryButton, Screen, SecondaryButton, Sheet, T } from '../ui/kit'
import { neu, radius } from '../ui/theme'

const snoozeOptions = [{ minutes: 10, label: '10 minutes' }, { minutes: 30, label: '30 minutes' }, { minutes: 60, label: '1 hour' }]

export default function Notifications() {
  const { snooze: snoozeId } = useLocalSearchParams<{ snooze?: string }>()
  const { plan, now, colors, run, scope, toast, setDone } = useStore()
  const [granted, setGranted] = useState<boolean | null>(null)
  const [snoozing, setSnoozing] = useState<Task | null>(() => plan.tasks.find((task) => task.id === snoozeId) ?? null)
  const check = useCallback(() => void readPermission().then(setGranted).catch(() => setGranted(null)), [])
  useEffect(() => {
    check()
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') check() })
    return () => listener.remove()
  }, [check])

  // The next alert still to come: a snooze, or the soonest reminder that hasn't fired yet.
  const snoozedTo = (task: Task) => (plan.snoozes?.[task.id] ?? 0) > now ? plan.snoozes![task.id] : null
  const alertAt = (task: Task) => snoozedTo(task) ?? reminderTimes(task).find((at) => at > now) ?? null
  const upcoming = plan.tasks.filter((task) => !task.doneAt).map((task) => {
    // A repeating task may still be open on a missed day: show the day its next alert is about.
    const day = alertAt(task) ? undefined : repeatsBetween(task, now, now + 7 * 86_400_000, plan.tasks).find((workAt) => reminderTimes({ ...task, workAt }).some((at) => at > now))
    return day === undefined ? task : { ...task, workAt: day }
  }).filter((task) => (alertAt(task) ?? 0) > now).sort((a, b) => alertAt(a)! - alertAt(b)!)
  const preview = upcoming[0]

  const snooze = (task: Task, minutes: number) => void run((latest) => ({ ...latest, snoozes: { ...latest.snoozes, [task.id]: Date.now() + minutes * 60_000 } }), 'saved')
    .then((ok) => { if (ok) { setSnoozing(null); toast('Snoozed until ' + clock(Date.now() + minutes * 60_000)) } })

  return <Screen header={<NavHeader title="Notifications & Snooze" back="Back" />}>
    {granted === false && <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile icon="bell-off-outline" tint={colors.warning} />
      <View style={{ flex: 1 }}>
        <T v="titleSm">Notifications disabled</T>
        <T v="bodySm" color={colors.muted}>Enable iOS alerts to receive reminders before work blocks.</T>
      </View>
      <PrimaryButton compact label="Allow" onPress={() => void requestPermission().then((ok) => {
        setGranted(ok)
        if (ok) void reconcileReminders(plan, scope).catch(() => toast('Reminders could not be scheduled'))
        else void Linking.openSettings()
      }).catch(() => toast('Notification permission is unavailable'))} />
    </Card>}

    {preview && <>
      <T v="label" color={colors.muted}>Next alert preview</T>
      <View style={{ backgroundColor: colors.scheme === 'light' ? 'rgba(255,255,255,0.7)' : 'rgba(42,47,64,0.9)', borderRadius: 22, padding: 14, gap: 10, boxShadow: colors.shadow.raised }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[neu(colors).primary, { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }]}>
            <MaterialIcons name="check" size={14} color={colors.onPrimary} />
          </View>
          <T v="labelSm" color={colors.muted} style={{ flex: 1 }}>DAYMARK</T>
          <T v="labelSm" color={colors.muted}>{clock(alertAt(preview)!)}</T>
        </View>
        <T v="titleSm">{plan.hideTitles !== false ? 'Daymark reminder' : preview.title}</T>
        <T v="bodySm" color={colors.muted}>{plan.hideTitles !== false ? 'You have a task reminder.'
          : 'Work block at ' + clock(preview.workAt!) + (progress(preview).summary ? ' · ' + progress(preview).summary : '')}</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <SecondaryButton compact style={{ flex: 1 }} label="Open Task" onPress={() => openTask(preview)} />
          <SecondaryButton compact style={{ flex: 1 }} label="Mark Done" onPress={() => void setDone(preview, true)} />
          <SecondaryButton compact style={{ flex: 1 }} tone="primary" label="Snooze" onPress={() => setSnoozing(preview)} />
        </View>
      </View>
      <T v="bodySm" color={colors.muted}>Snoozing delays this alert only; your planned work block and deadline stay unchanged.</T>
    </>}

    <T v="label" color={colors.muted}>Upcoming reminders</T>
    {upcoming.length ? <Card style={{ paddingVertical: 4 }}>
      {upcoming.map((task, i) => <View key={task.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
        borderBottomWidth: i === upcoming.length - 1 ? 0 : 1, borderBottomColor: colors.line }}>
        <Press style={{ flex: 1 }} label={task.title} onPress={() => openTask(task)}>
          <T v="titleSm" numberOfLines={1}>{task.title}</T>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
            <Chip icon="notifications-active" label={relativeDateTime(alertAt(task)!, now)} tone="primary" />
            {snoozedTo(task) && <Chip label="Snoozed" tone="warning" />}
          </View>
        </Press>
        <Press label={'Snooze ' + task.title} onPress={() => setSnoozing(task)} style={[neu(colors).raised, { borderRadius: radius.full, padding: 8 }]}>
          <MaterialIcons name="snooze" size={20} color={colors.primary} />
        </Press>
      </View>)}
    </Card> : <Empty icon="bell-sleep-outline" title="No upcoming reminders" body="Add a reminder to a task with a work time and it will show up here." />}

    <Sheet visible={!!snoozing} onClose={() => setSnoozing(null)} title="Snooze Reminder">
      {snoozing && <T v="bodySm" color={colors.muted}>{snoozing.title}</T>}
      {snoozing && snoozeOptions.map((option) => <Press key={option.minutes} label={option.label} onPress={() => snooze(snoozing, option.minutes)}>
        <View style={[neu(colors).raised, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: radius.lg }]}>
          <T v="titleSm">{option.label}</T>
          <T v="mono" color={colors.primary}>{clock(now + option.minutes * 60_000)}</T>
        </View>
      </Press>)}
    </Sheet>
  </Screen>
}
