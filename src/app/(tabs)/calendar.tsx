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

type Span = { key: string; title: string; tone: 'task' | 'done' | 'block'; range: string; day: number; from: number; to: number; onPress: () => void }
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
  // Everything on the calendar is a span from its start to its end, cut at midnight.
  const spans: Span[] = []
  const add = (item: Omit<Span, 'day' | 'from' | 'to' | 'range'>, start: number, end: number) => {
    for (const day of days) {
      const from = Math.max(start, day), to = Math.min(end, addDays(day, 1))
      if (to > from || (start === end && dayStart(start) === day)) {
        spans.push({ ...item, key: item.key + day, range: rangeLabel(start, end), day, from, to: Math.max(to, from + 1) })
      }
    }
  }
  for (const task of plan.tasks) {
    const length = Math.max(task.minutes, 1) * 60_000
    const tone = task.busy ? 'block' : 'task'
    if (task.workAt !== null) add({ key: 'w' + task.id, title: task.title, tone: task.doneAt ? 'done' : tone, onPress: () => openTask(task) },
      task.workAt, task.workAt + length)
    for (const at of repeatsBetween(task, days[0], addDays(days[2], 1))) {
      add({ key: 'r' + task.id + at, title: task.title, tone, onPress: () => openTask(task) }, at, at + length)
    }
  }
  // Short items still get one full row, so they stay readable.
  const shownEnd = (span: Span) => Math.max(span.to, span.from + HOUR)
  const used: number[] = []
  for (const span of spans) {
    const end = Math.min(shownEnd(span), addDays(span.day, 1))
    for (let at = span.from; at < end; at += HOUR) used.push(new Date(at).getHours())
    used.push(new Date(end - 1).getHours())
  }
  // Overlapping items sit side by side: each takes a lane within its group.
  const lanes = new Map<string, { lane: number; of: number }>()
  for (const day of days) {
    const list = spans.filter((span) => span.day === day).sort((x, z) => x.from - z.from || z.to - x.to)
    let group: Span[] = [], ends: number[] = [], groupEnd = 0
    const close = () => { for (const span of group) lanes.set(span.key, { lane: lanes.get(span.key)!.lane, of: ends.length }); group = []; ends = [] }
    for (const span of list) {
      if (span.from >= groupEnd) close()
      let lane = ends.findIndex((end) => end <= span.from)
      if (lane < 0) { lane = ends.length; ends.push(0) }
      ends[lane] = shownEnd(span)
      lanes.set(span.key, { lane, of: 1 })
      group.push(span)
      groupEnd = Math.max(groupEnd, shownEnd(span))
    }
    close()
  }
  const nowHour = new Date(now).getHours()
  const showNow = days.includes(today)
  // Every hour from 6 AM to 11 PM, plus any earlier hour that has something in it.
  const dayHours = Array.from({ length: 18 }, (_, i) => i + 6)
  const hours = [...new Set([...dayHours, ...used, ...(showNow ? [nowHour] : [])])].sort((a, b) => a - b)
  const toneStyle = (tone: Span['tone']) => ({
    task: [{ backgroundColor: colors.primarySoft, borderRadius: radius.md }, colors.onPrimarySoft, colors.onPrimarySoft],
    done: [{ backgroundColor: colors.successSoft, borderRadius: radius.md }, colors.onSuccessSoft, colors.onSuccessSoft],
    block: [{ ...neu(colors).inset, backgroundColor: colors.high, borderRadius: radius.md }, colors.ink, colors.muted],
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
      <Press label="Add task or busy time" onPress={() => router.push({ pathname: '/task/new', params: { day: String(start) } })}
        style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 14, minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
        <MaterialIcons name="add" size={18} color={colors.primary} />
        <T v="label" color={colors.primary}>Add</T>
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
          return <View key={day} style={{ flex: 1, height: hours.length * ROW }}>
            {hours.map((hour, row) => {
              const at = new Date(day).setHours(hour, 0, 0, 0)
              if (daySpans.some((span) => span.from < at + HOUR && shownEnd(span) > at)) return null
              return <Press key={hour} style={{ position: 'absolute', top: row * ROW, left: 0, right: 0 }} label={'Add task ' + new Date(at).toLocaleString()} haptic="select"
                onPress={() => router.push({ pathname: '/task/new', params: { at: String(at > now ? at : '') } })}>
                <View style={[neu(colors).inset, { height: ROW - 6, justifyContent: 'center', paddingHorizontal: 8 }]}>
                  <SleepingCat height={26} style={at + HOUR < now ? { opacity: 0.45 } : undefined} />
                </View>
              </Press>
            })}
            {daySpans.map((span) => {
              const top = y(span.from)
              const height = Math.max(yEnd(span.to), Math.min(top + ROW, yEnd(addDays(day, 1)))) - top - 6
              const { lane, of } = lanes.get(span.key) ?? { lane: 0, of: 1 }
              const [box, color, sub] = toneStyle(span.tone)
              return <Press key={span.key} label={span.title + ', ' + span.range} onPress={span.onPress}
                style={{ position: 'absolute', top, left: (lane / of * 100) + '%', width: (100 / of) + '%', paddingRight: lane < of - 1 ? 3 : 0 }}>
                <View style={[box, { height, paddingHorizontal: 6, paddingVertical: 6, gap: 2, justifyContent: height > 50 ? 'flex-start' : 'center' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    {span.tone === 'block' && <MaterialIcons name="lock-outline" size={12} color={color} />}
                    {span.tone === 'done' && <MaterialIcons name="check" size={12} color={color} />}
                    <T v="labelSm" color={color} numberOfLines={1} style={{ flex: 1 }}>{span.title}</T>
                  </View>
                  {height > 50 && <T v="labelSm" color={sub} numberOfLines={1} style={{ opacity: 0.8 }}>{span.range}</T>}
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
