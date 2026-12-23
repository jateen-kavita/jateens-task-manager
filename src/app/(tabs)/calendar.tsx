import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { freeSlots, layoutTiles, shownEnd, taskTimes } from '../../domain/calendar'
import { addDays, dayStart, isSkippedOnce, isSleep, missedRepeats, pastBusy, repeatsBetween, skippedDays, taskColor, type TaskColor } from '../../domain/planner'
import { useStore } from '../../features/store'
import { openTask } from '../../features/TaskBits'
import { clock, dayName, stripDays } from '../../ui/format'
import { Card, DayStrip, IconTile, Press, Screen, Sheet, T } from '../../ui/kit'
import { MonthButton } from '../../ui/MonthSheet'
import { neu, radius, taskTints } from '../../ui/theme'
import { SleepingCat } from '../../ui/Mascot'
import { useDay } from '../../ui/useDay'
import { useOpenAtNow } from '../../ui/useOpenAtNow'

type Span = { key: string; title: string; tone: 'task' | 'done' | 'block' | 'missed' | 'skipped'; color: TaskColor; range: string; day: number; from: number; to: number; onPress: () => void }
/** Height of one hour. Everything is drawn to scale, so half an hour is half a row. */
const ROW = 72
/** Room above the first line for its time label. */
const TOP = 8
const MIN_HEIGHT = 14
/** Fits "10:30 AM" at full size. */
const TIME_WIDTH = 60
const HOUR = 3_600_000
/** Free hours: flat and quiet, so tasks and the beige Sleep tile stand out. */
const emptySlot = { light: '#F9F8F4', dark: '#232734' }
/** "1 – 4 PM", or "11 AM – 1 PM" when the halves differ. */
const rangeLabel = (from: number, to: number) => {
  const part = (at: number) => clock(at).replace(':00', '').split(/\s/)
  const [[aTime, aHalf], [bTime, bHalf]] = [part(from), part(to)]
  return (aHalf === bHalf ? aTime : aTime + '\u00A0' + aHalf) + ' – ' + bTime + '\u00A0' + bHalf
}
/** "9 AM" or "9:30 AM"; a non-breaking space keeps it on one line. */
const timeLabel = (at: number) => {
  const hour = Math.floor(at / 60), minute = at % 60
  return (hour % 12 || 12) + (minute ? ':' + String(minute).padStart(2, '0') : '') + '\u00A0' + (hour < 12 ? 'AM' : 'PM')
}

export default function Calendar() {
  const { plan, now, colors } = useStore()
  const today = dayStart(now)
  const openAt = useOpenAtNow()
  const [start, setStart] = useDay(today)
  // Items with no room in the grid open in a list.
  const [crowd, setCrowd] = useState<Span[]>([])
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
  const missed = useMemo(() => missedRepeats(plan.tasks, start, addDays(start, 3), today), [plan.tasks, start, today])
  for (const { task, at } of missed) add({ key: 'm' + task.id + at, title: task.title, color: taskColor(task), tone: 'missed', onPress: () => openTask({ ...task, workAt: at }) },
    at, at + Math.max(task.minutes, 1) * 60_000)
  for (const { task, at } of pastBusy(plan.tasks, start, addDays(start, 3), today)) add({ key: 'b' + task.id + at, title: task.title, color: taskColor(task), tone: 'block', onPress: () => openTask({ ...task, workAt: at }) },
    at, at + task.minutes * 60_000)
  // Skipped days stay, crossed out.
  for (const { task, at } of skippedDays(plan.tasks, days[0], addDays(days[2], 1))) {
    add({ key: 's' + task.id + at, title: task.title, color: taskColor(task), tone: 'skipped', onPress: () => openTask({ ...task, workAt: at }) }, at, at + Math.max(task.minutes, 1) * 60_000)
  }
  for (const task of plan.tasks) {
    if (isSkippedOnce(task)) continue
    const length = Math.max(task.minutes, 1) * 60_000
    const tone = task.busy ? 'block' : 'task'
    if (task.workAt !== null) add({ key: 'w' + task.id, title: task.title, color: taskColor(task), tone: task.doneAt ? 'done' : tone, onPress: () => openTask(task) },
      task.workAt, task.workAt + length)
    for (const at of repeatsBetween(task, task.busy ? days[0] : Math.max(days[0], today), addDays(days[2], 1), plan.tasks)) {
      add({ key: 'r' + task.id + at, title: task.title, color: taskColor(task), tone, onPress: () => openTask({ ...task, workAt: at }) }, at, at + length)
    }
  }
  const used: number[] = []
  for (const span of spans) {
    const end = Math.min(shownEnd(span), addDays(span.day, 1))
    for (let at = span.from; at < end; at += HOUR) used.push(new Date(at).getHours())
    used.push(new Date(end - 1).getHours())
  }
  // Overlapping items show their name only: no time on the tile or in the left column.
  const clear = new Set(spans.filter((span) => !spans.some((other) => other !== span && other.tone !== 'skipped' && other.day === span.day && other.from < span.to && other.to > span.from)).map((span) => span.key))
  const byKey = new Map(spans.map((span) => [span.key, span]))
  const nowHour = new Date(now).getHours()
  const showNow = days.includes(today)
  // Every hour from 6 AM to 11 PM, plus any earlier hour that has something in it.
  const dayHours = Array.from({ length: 18 }, (_, i) => i + 6)
  const hours = [...new Set([...dayHours, ...used, ...(showNow ? [nowHour] : [])])].sort((a, b) => a - b)
  // Labels that would touch the real time make room for it.
  const nowMinute = showNow ? nowHour * 60 + new Date(now).getMinutes() : null
  const labels = [...hours.map((hour) => hour * 60), ...taskTimes(spans.filter((span) => clear.has(span.key)))].filter((at) => nowMinute === null || Math.abs(at - nowMinute) >= 14)
  if (nowMinute !== null) labels.push(nowMinute)
  const tints = taskTints[colors.scheme]
  // On the selected day (the first column) every time from a task's start to its end takes that task's colour. Where one task
  // ends and the next starts, the one starting wins. An end at midnight belongs to the bottom of the day, not to 12 AM at the top.
  const minuteOf = (at: number) => new Date(at).getHours() * 60 + new Date(at).getMinutes()
  const timed = spans.filter((span) => span.day === days[0] && clear.has(span.key))
    .map((span) => ({ from: minuteOf(span.from), to: span.to < addDays(span.day, 1) ? minuteOf(span.to) : 24 * 60, color: isSleep(span) ? colors.muted : tints[span.color].solid }))
  const timeColor = (at: number) => (timed.find((span) => at >= span.from && at < span.to) ?? timed.find((span) => at === span.to))?.color ?? colors.muted
  /** Vertical position of a moment inside its day column. */
  const y = (at: number) => {
    const hour = new Date(at).getHours()
    return (hours.indexOf(hour) + (at - new Date(at).setHours(hour, 0, 0, 0)) / HOUR) * ROW
  }
  /** Bottom edge of a range that ends at `at` (an end on the hour closes the previous row). */
  const yEnd = (at: number) => y(at - 1)

  return <Screen tabbar openAt={openAt}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile icon="calendar-month-outline" size={46} />
      <View style={{ flex: 1 }}>
        <MonthButton day={start} tasks={plan.tasks} today={today} onSelect={setStart} />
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
    <DayStrip days={stripDays(today, start)} selected={start} today={now} onSelect={setStart} />

    <Card style={{ gap: 8, paddingHorizontal: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <T v="titleSm">Full Day Schedule</T>
        <T v="labelSm" color={colors.primary}>{dayName(days[0])} {new Date(days[0]).getDate()} – {dayName(days[2])} {new Date(days[2]).getDate()}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 6 }}>
        <T v="labelSm" color={colors.muted} style={{ width: TIME_WIDTH }}>Time</T>
        {days.map((day) => <T key={day} v="labelSm" color={day === today ? colors.primary : colors.ink} style={{ flex: 1, textAlign: 'center' }}>
          {dayName(day)} {new Date(day).getDate()}</T>)}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, paddingTop: TOP }}>
        <View style={{ width: TIME_WIDTH, height: hours.length * ROW }}>
          {/* Every hour, the exact times tasks start or end, and the real time beside the now line; each label is centred on its moment. */}
          {labels.map((at) => <T key={at} v="mono" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}
            color={at === nowMinute ? colors.primary : timeColor(at)}
            style={{ position: 'absolute', top: (hours.indexOf(Math.floor(at / 60)) + at % 60 / 60) * ROW - 8, left: 0, right: 0 }}>{timeLabel(at)}</T>)}
        </View>
        {days.map((day) => {
          const daySpans = spans.filter((span) => span.day === day)
          return <View key={day} style={{ flex: 1, height: hours.length * ROW }}>
            {hours.map((hour, row) => <View key={'l' + hour} pointerEvents="none" style={{ position: 'absolute', top: row * ROW, left: 0, right: 0, height: 1, backgroundColor: colors.line }} />)}
            {hours.flatMap((hour, row) => freeSlots(daySpans, new Date(day).setHours(hour, 0, 0, 0)).map(({ at, minutes }) => {
              const past = at + minutes * 60_000 < now
              return <Press key={at} style={{ position: 'absolute', top: (row + new Date(at).getMinutes() / 60) * ROW + 3, left: 0, right: 0 }}
                label={'Add task ' + new Date(at).toLocaleString()} haptic="select"
                onPress={() => router.push({ pathname: '/task/new', params: { at: String(at > now ? at : '') } })}>
                <View style={[{ backgroundColor: emptySlot[colors.scheme], borderRadius: radius.md, height: minutes / 60 * ROW - 6, justifyContent: 'center', paddingHorizontal: 8 }]}>
                  <MaterialIcons name="add" size={14} color={colors.faint} style={{ opacity: past ? 0.25 : 0.6 }} />
                </View>
              </Press>
            }))}
            {layoutTiles(daySpans).map((tile) => {
              const top = Math.min(y(tile.from), hours.length * ROW - MIN_HEIGHT)
              const height = Math.max(yEnd(tile.to) - top - 2, MIN_HEIGHT)
              const rows = tile.keys.length + (tile.more ? 1 : 0)
              const each = (height - (rows - 1)) / rows
              const inside = daySpans.filter((span) => span.from < tile.to && shownEnd(span) > tile.from).sort((a, b) => a.from - b.from)
              return <View key={tile.keys[0] + tile.from} style={{ position: 'absolute', top, left: 0, right: 0, gap: 1 }}>
                {tile.keys.map((key) => {
                  const span = byKey.get(key)!
                  const sleep = isSleep(span)
                  const { solid, soft, on: color } = sleep ? { solid: colors.faint, soft: colors.inset, on: colors.ink } : tints[span.color]
                  return <Press key={key} label={span.title + ', ' + span.range} onPress={span.onPress}>
                    <View style={{ height: each, backgroundColor: soft, borderLeftWidth: 3, borderLeftColor: solid, opacity: span.tone !== 'task' && span.tone !== 'block' ? 0.6 : 1, borderStyle: span.tone === 'missed' || span.tone === 'skipped' ? 'dashed' : 'solid', paddingHorizontal: 6,
                      paddingVertical: each > 50 ? 6 : 0, borderRadius: each > 50 ? radius.md : radius.xs, overflow: 'hidden', ...(sleep && { boxShadow: colors.shadow.inset, borderLeftWidth: 0, paddingLeft: 9 }), justifyContent: each > 50 ? 'flex-start' : 'center' }}>
                      {tile.titled && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        {span.tone === 'block' && <MaterialIcons name="lock-outline" size={12} color={color} />}
                        {span.tone === 'missed' && <MaterialIcons name="close" size={12} color={colors.danger} />}
                        {span.tone === 'skipped' && <MaterialIcons name="event-busy" size={12} color={color} />}
                        {span.tone === 'done' && <MaterialIcons name="check" size={12} color={color} />}
                        <T v="labelSm" color={color} numberOfLines={1} style={{ flex: 1, textDecorationLine: span.tone === 'done' || span.tone === 'skipped' ? 'line-through' : 'none' }}>{span.title}</T>
                      </View>}
                      {tile.titled && each >= 32 && clear.has(key) && <T v="labelSm" color={color} numberOfLines={each >= 56 ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontSize: 11, lineHeight: 14, letterSpacing: 0, opacity: 0.85 }}>{span.tone === 'missed' ? 'Missed' : span.tone === 'skipped' ? 'Skipped' : span.range}</T>}
                      {tile.titled && each >= 68 && sleep && <SleepingCat height={24} style={{ marginTop: 3 }} />}
                    </View>
                  </Press>
                })}
                {tile.more > 0 && <Press label={'Show ' + inside.length + ' items at this time'} onPress={() => setCrowd(inside)}>
                  <View style={{ height: each, borderRadius: radius.xs, backgroundColor: colors.high, justifyContent: 'center', paddingHorizontal: 6 }}>
                    <T v="labelSm" numberOfLines={1}>{tile.keys.length ? '+' + tile.more + ' more' : tile.more + ' tasks'}</T>
                  </View>
                </Press>}
              </View>
            })}
            {showNow && day === today && <View pointerEvents="none" ref={openAt.line} collapsable={false} style={{ position: 'absolute', top: y(now) - 4, left: -4, right: 0, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
              <View style={{ flex: 1, height: 2, backgroundColor: colors.primary }} />
            </View>}
          </View>
        })}
      </View>
    </Card>
    <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
      {([['Done', 'check'], ['Missed', 'close'], ['Skipped', 'event-busy'], ['Busy', 'lock-outline']] as const).map(([label, icon]) =>
        <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <MaterialIcons name={icon} size={13} color={colors.muted} />
          <T v="labelSm" color={colors.muted}>{label}</T>
        </View>)}
    </View>
    <Sheet visible={crowd.length > 0} onClose={() => setCrowd([])} title="At this time">
      {crowd.map((span) => <Press key={span.key} label={span.title + ', ' + span.range} onPress={() => { setCrowd([]); span.onPress() }}>
        <View style={{ backgroundColor: tints[span.color].soft, borderLeftWidth: 3, borderLeftColor: tints[span.color].solid, borderRadius: radius.sm, padding: 12 }}>
          <T v="titleSm" color={tints[span.color].on}>{span.title}</T>
          <T v="bodySm" color={tints[span.color].on}>{span.range}</T>
        </View>
      </Press>)}
    </Sheet>
  </Screen>
}
