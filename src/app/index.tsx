import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { recommendations, remainingMinutes } from '../domain/planner'
import { useStore } from '../features/store'
import { clock, greeting, minutesLabel, relativeDay, remindersCount } from '../ui/format'
import { Card, IconTile, Press, PrimaryButton, Screen, SecondaryButton, T } from '../ui/kit'
import { neu, radius } from '../ui/theme'

export default function Welcome() {
  const { plan, now, colors, displayName } = useStore()
  const upcoming = plan.tasks.filter((task) => !task.doneAt && task.workAt !== null && task.workAt + task.minutes * 60_000 > now)
    .sort((a, b) => a.workAt! - b.workAt!)
  const best = recommendations(plan, now).ranked
  const ready = [...upcoming, ...best.filter((task) => !upcoming.includes(task))].slice(0, 2)
  const enter = (path: '/(tabs)/now' | '/(tabs)/calendar' | '/(tabs)/notes') => router.replace(path)
  const stamp = new Date(now).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase() + ' · ' + clock(now)

  return <Screen>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <T v="mono" color={colors.muted}>{stamp}</T>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={[neu(colors).inset, { borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 }]}>
          <T v="labelSm" color={colors.primary} style={{ letterSpacing: 1.2 }}>DAYMARK</T>
        </View>
        <Press label="Settings" onPress={() => router.push('/settings')} style={[neu(colors).raised, { borderRadius: radius.full, padding: 7 }]}>
          <MaterialIcons name="settings" size={18} color={colors.muted} />
        </Press>
      </View>
    </View>

    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 20 }}>
      <IconTile icon="weather-sunset" size={60} tint={colors.warning} />
      <View style={{ flex: 1 }}>
        <T v="title" color={colors.primary}>{greeting(now)}{displayName ? ',' : ''}</T>
        <T v="display" numberOfLines={1} adjustsFontSizeToFit>{displayName || 'Welcome'}</T>
      </View>
    </Card>

    <View style={{ height: 24 }} />
    <T v="label" color={colors.muted}>Ready for your next block</T>
    <Card style={{ paddingVertical: 4 }}>
      {ready.map((task) => <Press key={task.id} haptic="select" label={task.title} onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line }}>
          <IconTile title={task.title} />
          <View style={{ flex: 1 }}>
            <T v="titleSm" numberOfLines={1}>{task.title}</T>
            <T v="bodySm" color={colors.muted} numberOfLines={1}>{[minutesLabel(remainingMinutes(task)),
              task.workAt !== null ? relativeDay(task.workAt, now) + ' ' + clock(task.workAt) : 'Anytime',
              remindersCount(task) ? (remindersCount(task) > 1 ? remindersCount(task) + ' reminders' : 'Reminder set') : task.dueAt ? 'Due ' + relativeDay(task.dueAt, now) : null].filter(Boolean).join(' · ')}</T>
          </View>
        </View>
      </Press>)}
      {!ready.length && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <IconTile icon="tray" />
        <View style={{ flex: 1 }}>
          <T v="titleSm">Nothing scheduled yet</T>
          <T v="bodySm" color={colors.muted}>Add a task to plan your next block</T>
        </View>
      </View>}
      <Press haptic="select" label="Quick notes" onPress={() => enter('/(tabs)/notes')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
          <IconTile icon="notebook-edit-outline" tint={colors.muted} />
          <View style={{ flex: 1 }}>
            <T v="titleSm">Quick Notes Ready</T>
            <T v="bodySm" color={colors.muted}>{plan.notes.length ? plan.notes.length + (plan.notes.length === 1 ? ' note' : ' notes') + ' saved' : 'Capture a thought before it slips'}</T>
          </View>
          <MaterialIcons name="chevron-right" size={20} color={colors.faint} />
        </View>
      </Press>
    </Card>

    <View style={{ height: 24 }} />
    {plan.session && <SecondaryButton label="Resume focus session" icon="play-arrow" tone="primary" onPress={() => router.push('/focus')} />}
    <PrimaryButton label="Open Now" icon="arrow-forward" onPress={() => enter('/(tabs)/now')} />
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <SecondaryButton label="View Calendar" style={{ flex: 1 }} onPress={() => enter('/(tabs)/calendar')} />
      <SecondaryButton label="Quick Note" tone="primary" style={{ flex: 1 }} onPress={() => {
        enter('/(tabs)/notes')
        setTimeout(() => router.push({ pathname: '/note/[id]', params: { id: 'new' } }), 50)
      }} />
    </View>
  </Screen>
}
