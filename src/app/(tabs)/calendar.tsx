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

type Cell = { key: string; label: string; tone: 'task' | 'done'; onPress: () => void }
type Span = { key: string; title: string; range: string; day: number; from: number; to: number; onPress: () => void }
/** Height of one hour row; busy blocks stretch across as many rows as they last. */
const ROW = 50
const HOUR = 3_600_000
/** "1 – 4 PM", or "11 AM – 1 PM" when the halves differ. */
const rangeLabel = (from: number, to: number) => {
  const part = (at: number) => clock(at).replace(':00', '').split(/\s/)
  const [[aTime, aHalf], [bTime, bHalf]] = [part(from), part(to)]
  return (aHalf === bHalf ? aTime : aTime + '\u00A0' + aHalf) + ' – ' + bTime + '\u00A0' + bHalf
}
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
  }
  // Busy blocks are drawn once per day they touch, from their start to their end.
  const spans: Span[] = []
  for (const block of plan.blocks) {
    for (const day of days) {
      const from = Math.max(block.start, day), to = Math.min(block.end, addDays(day, 1))
      if (to <= from) continue
      spans.push({ key: 'b' + block.id + day, title: block.title, range: rangeLabel(block.start, block.end), day, from, to,
        onPress: () => router.push({ pathname: '/block', params: { id: block.id } }) })
    }
  }
  const used = [...cells.keys()].map((key) => Number(key.split(':')[1]))
  for (const span of spans) {
    for (let at = span.from; at < span.to; at += HOUR) used.push(new Date(at).getHours())
    used.push(new Date(span.to - 1).getHours())
  }
  const nowHour = new Date(now).getHours()
  const showNow = days.includes(today)
  // Every hour from 6 AM to 11 PM, plus any earlier hour that has something in it.
  const dayHours = Array.from({ length: 18 }, (_, i) => i + 6)
  const hours = [...new Set([...dayHours, ...used, ...(showNow ? [nowHour] : [])])].sort((a, b) => a - b)
  const toneStyle = (tone: Cell['tone']) => ({
    task: [{ backgroundColor: colors.primarySoft, borderRadius: radius.md }, colors.onPrimarySoft],
    done: [{ backgroundColor: colors.successSoft, borderRadius: radius.md }, colors.onSuccessSoft],
  } as const)[tone]
  /** Vertical position of a moment inside its day column. */
  const y = (at: number) => {
    const hour = new Date(at).getHours()
    return (hours.indexOf(hour) + (at - new Date(at).setHours(hour, 0, 0, 0)) / HOUR) * ROW
  }
  /** Bottom edge of a range that ends at `at` (an end on the hour closes the previous row). */
  const yEnd = (at: number) => y(at - 1)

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
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <View style={{ width: 46 }}>
          {hours.map((hour) => <T key={hour} v="mono" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
            color={showNow && hour === nowHour ? colors.primary : colors.muted} style={{ height: ROW, paddingTop: 12 }}>{hourLabel(hour)}</T>)}
        </View>
        {days.map((day) => {
          const daySpans = spans.filter((span) => span.day === day)
          const covered = (hour: number) => {
            const at = new Date(day).setHours(hour, 0, 0, 0)
            return daySpans.some((span) => span.from < at + HOUR && span.to > at)
          }
          return <View key={day} style={{ flex: 1, height: hours.length * ROW }}>
            {hours.map((hour, row) => {
              const list = cells.get(day + ':' + hour) ?? []
              const at = new Date(day).setHours(hour, 0, 0, 0)
              const busy = covered(hour)
              const top = row * ROW
              if (!list.length) {
                if (busy) return null
                return <Press key={hour} style={{ position: 'absolute', top, left: 0, right: 0 }} label={'Add task ' + new Date(at).toLocaleString()} haptic="select"
                  onPress={() => router.push({ pathname: '/task/new', params: { at: String(at > now ? at : '') } })}>
                  <View style={[neu(colors).inset, { height: ROW - 6, justifyContent: 'center', paddingHorizontal: 8 }]}>
                    <SleepingCat height={26} style={at + HOUR < now ? { opacity: 0.45 } : undefined} />
                  </View>
                </Press>
              }
              // Tasks inside a busy block sit beside it, in the right half.
              const shown = list.length > 2 ? [list[0]] : list
              const chip = (ROW - 6 - (list.length > 1 ? 3 : 0)) / (list.length > 1 ? 2 : 1)
              return <View key={hour} style={{ position: 'absolute', top, right: 0, left: busy ? '52%' : 0, gap: 3 }}>
                {shown.map((cell) => {
                  const [box, color] = toneStyle(cell.tone)
                  return <Press key={cell.key} label={cell.label} onPress={cell.onPress}>
                    <View style={[box, { height: chip, justifyContent: 'center', paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }]}>
                      {cell.tone === 'done' && <MaterialIcons name="check" size={12} color={color} />}
                      <T v="labelSm" color={color} numberOfLines={1} style={{ flex: 1 }}>{cell.label}</T>
                    </View>
                  </Press>
                })}
                {list.length > 2 && <View style={{ height: chip, justifyContent: 'center' }}>
                  <T v="labelSm" color={colors.muted} numberOfLines={1}>+{list.length - 1} more</T>
                </View>}
              </View>
            })}
            {daySpans.map((span) => {
              const top = y(span.from), height = Math.max(yEnd(span.to) - top - 6, 24)
              const shared = hours.some((hour) => cells.has(day + ':' + hour) && span.from < new Date(day).setHours(hour + 1, 0, 0, 0) && span.to > new Date(day).setHours(hour, 0, 0, 0))
              return <Press key={span.key} label={span.title + ', ' + span.range} onPress={span.onPress}
                style={{ position: 'absolute', top, left: 0, right: shared ? '50%' : 0 }}>
                <View style={[neu(colors).inset, { height, backgroundColor: colors.high, borderRadius: radius.md, paddingHorizontal: 8, paddingVertical: 6, gap: 2 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <MaterialIcons name="lock-outline" size={12} color={colors.ink} />
                    <T v="labelSm" color={colors.ink} numberOfLines={1} style={{ flex: 1 }}>{span.title}</T>
                  </View>
                  {height > 36 && <T v="labelSm" color={colors.muted} numberOfLines={1}>{span.range}</T>}
                </View>
              </Press>
            })}
            {showNow && day === today && <View pointerEvents="none" style={{ position: 'absolute', top: y(now) - 4, left: -4, right: 0, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
              <View style={{ flex: 1, height: 2, backgroundColor: colors.primary }} />
            </View>}
          </View>
        })}
      </View>
    </Card>
    <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
      {([['Task', colors.primarySoft], ['Done', colors.successSoft], ['Busy', colors.high]] as const).map(([label, color]) =>
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
          <T v="labelSm" color={colors.muted}>{label}</T>
        </View>)}
    </View>
  </Screen>
}
