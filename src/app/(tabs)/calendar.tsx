import { useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { addDays, dayStart, repeatsBetween } from '../../domain/planner'
import { useStore } from '../../features/store'
import { openTask } from '../../features/TaskBits'
import { clock, dayName, monthLabel, weekStrip } from '../../ui/format'
import { Card, DayStrip, IconTile, Press, Screen, T } from '../../ui/kit'
import { neu, radius } from '../../ui/theme'
import { SleepingCat } from '../../ui/Mascot'

type Cell = { key: string; label: string; tone: 'task' | 'done' | 'block' | 'due'; onPress: () => void }
// A non-breaking space keeps "11 PM" on one line.
const hourLabel = (hour: number) => (hour % 12 || 12) + '\u00A0' + (hour < 12 ? 'AM' : 'PM')

export default function Calendar() {
  const { plan, now, colors } = useStore()
  const today = dayStart(now)
  const [start, setStart] = useState(today)
  const days = [0, 1, 2].map((i) => addDays(start, i))
  const cells = new Map<string, Cell[]>()
  const put = (at: number, cell: Cell) => {
    const day = dayStart(at)
    if (!days.includes(day)) return
    const key = day + ':' + new Date(at).getHours()
    cells.set(key, [...(cells.get(key) ?? []), cell])
  }
  for (const task of plan.tasks) {
    if (task.workAt !== null) put(task.workAt, { key: 'w' + task.id, label: task.title, tone: task.doneAt ? 'done' : 'task', onPress: () => openTask(task) })
    for (const at of repeatsBetween(task, days[0], addDays(days[2], 1))) {
      put(at, { key: 'r' + task.id + at, label: task.title, tone: 'task', onPress: () => openTask(task) })
    }
    if (task.dueAt !== null && !task.doneAt) put(task.dueAt, { key: 'd' + task.id, label: 'Due ' + clock(task.dueAt).replace(':00', ''), tone: 'due', onPress: () => openTask(task) })
  }
  for (const block of plan.blocks) put(block.start, { key: 'b' + block.id, label: block.title, tone: 'block',
    onPress: () => router.push({ pathname: '/block', params: { id: block.id } }) })
  const used = [...cells.keys()].map((key) => Number(key.split(':')[1]))
  const nowHour = new Date(now).getHours()
  const showNow = days.includes(today)
  // Every hour from 6 AM to 11 PM, plus any earlier hour that has something in it.
  const dayHours = Array.from({ length: 18 }, (_, i) => i + 6)
  const hours = [...new Set([...dayHours, ...used, ...(showNow ? [nowHour] : [])])].sort((a, b) => a - b)
  // Free time naps: night hours, and every other hour of a free daytime stretch.
  const napping = (day: number, hour: number) => {
    if (hour < 9 || hour >= 21) return true
    let run = 0
    for (let h = hour - 1; h >= 9 && !cells.has(day + ':' + h); h--) run++
    return run % 2 === 1
  }
  const toneStyle = (tone: Cell['tone']) => ({
    task: [{ backgroundColor: colors.primarySoft, borderRadius: radius.md }, colors.onPrimarySoft],
    done: [{ backgroundColor: colors.successSoft, borderRadius: radius.md }, colors.onSuccessSoft],
    due: [{ backgroundColor: colors.dangerSoft, borderRadius: radius.md }, colors.onDangerSoft],
    block: [{ ...neu(colors).inset, backgroundColor: colors.high }, colors.ink],
  } as const)[tone]

  return <Screen tabbar>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile icon="calendar-month-outline" size={46} />
      <View style={{ flex: 1 }}>
        <T v="mono" color={colors.muted}>{monthLabel(start)}</T>
        <T v="display">Calendar</T>
      </View>
      <Press label="Add busy block" onPress={() => router.push({ pathname: '/block', params: { day: String(start) } })}
        style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 14, minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
        <MaterialIcons name="add" size={18} color={colors.primary} />
        <T v="label" color={colors.primary}>Block</T>
      </Press>
      <Press label="Settings" onPress={() => router.push('/settings')} style={[neu(colors).raised, { borderRadius: radius.full, padding: 9 }]}>
        <MaterialIcons name="settings" size={18} color={colors.muted} />
      </Press>
    </View>
    <DayStrip days={weekStrip(today, 3, 20)} selected={start} today={now} onSelect={setStart} />

    <Card style={{ gap: 8, paddingHorizontal: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <T v="titleSm">Full Day Schedule</T>
        <T v="labelSm" color={colors.primary}>{dayName(days[0])} {new Date(days[0]).getDate()} – {dayName(days[2])} {new Date(days[2]).getDate()}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 6 }}>
        <T v="labelSm" color={colors.muted} style={{ width: 46 }}>Time</T>
        {days.map((day) => <T key={day} v="labelSm" color={day === today ? colors.primary : colors.ink} style={{ flex: 1, textAlign: 'center' }}>
          {dayName(day)} {new Date(day).getDate()}</T>)}
      </View>
      {hours.map((hour) => <View key={hour} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'stretch' }}>
          <T v="mono" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} color={showNow && hour === nowHour ? colors.primary : colors.muted} style={{ width: 46, paddingTop: 10 }}>{hourLabel(hour)}</T>
          {days.map((day) => {
            const list = cells.get(day + ':' + hour) ?? []
            const at = new Date(day).setHours(hour, 0, 0, 0)
            if (!list.length) return <Press key={day} style={{ flex: 1 }} label={'Add task ' + new Date(at).toLocaleString()} haptic="select"
              onPress={() => router.push({ pathname: '/task/new', params: { at: String(at > now ? at : '') } })}>
              <View style={[neu(colors).inset, { minHeight: 40, justifyContent: 'center', paddingHorizontal: 8 }]}>
                {at + 3_600_000 < now ? null : napping(day, hour) ? <SleepingCat height={26} />
                  : <T v="labelSm" color={colors.faint}>Open</T>}
              </View>
            </Press>
            return <View key={day} style={{ flex: 1, gap: 4 }}>
              {list.slice(0, 2).map((cell) => {
                const [box, color] = toneStyle(cell.tone)
                return <Press key={cell.key} label={cell.label} onPress={cell.onPress}>
                  <View style={[box, { minHeight: 40, justifyContent: 'center', paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 3 }]}>
                    {cell.tone === 'block' && <MaterialIcons name="lock-outline" size={12} color={color} />}
                    {cell.tone === 'done' && <MaterialIcons name="check" size={12} color={color} />}
                    <T v="labelSm" color={color} numberOfLines={1} style={{ flex: 1 }}>{cell.label}</T>
                  </View>
                </Press>
              })}
              {list.length > 2 && <T v="labelSm" color={colors.muted}>+{list.length - 2} more</T>}
            </View>
          })}
        </View>
        {showNow && hour === nowHour && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T v="mono" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} color={colors.primary} style={{ width: 46, fontSize: 10 }}>{clock(now).replace(' ', '\u00A0')}</T>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
          <View style={{ flex: 1, height: 2, backgroundColor: colors.primary }} />
        </View>}
      </View>)}
    </Card>
    <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
      {([['Task', colors.primarySoft], ['Done', colors.successSoft], ['Due', colors.dangerSoft], ['Busy', colors.high]] as const).map(([label, color]) =>
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
          <T v="labelSm" color={colors.muted}>{label}</T>
        </View>)}
    </View>
  </Screen>
}
