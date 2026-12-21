import { useRef, useState, type ComponentRef } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { layoutLanes, taskTimes } from '../../domain/calendar'
import { addDays, dayStart, repeatsBetween } from '../../domain/planner'
import { useStore } from '../../features/store'
import { openTask } from '../../features/TaskBits'
import { clock, dayName, monthLabel, weekStrip } from '../../ui/format'
import { DayStrip, Press, Segmented, T, tapFeedback } from '../../ui/kit'
import { neu, radius, space } from '../../ui/theme'

type Span = { key: string; title: string; tone: 'task' | 'done' | 'block'; range: string; day: number; from: number; to: number; onPress: () => void }
/** Height of one hour. Everything is drawn to scale, so half an hour is half of it. */
const ROW = 64
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
/** Room above midnight, so the first line isn't cut off. */
const TOP = 10
const MIN_HEIGHT = 18
/** The column of times on the left; fits "10:30 AM". */
const GUTTER = 62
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
  const insets = useSafeAreaInsets()
  const today = dayStart(now)
  const [start, setStart] = useState(today)
  const [view, setView] = useState<'day' | 'three'>('three')
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const placed = useRef(false)
  const count = view === 'day' ? 1 : 3
  const days = Array.from({ length: count }, (_, i) => addDays(start, i))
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
    for (const at of repeatsBetween(task, days[0], addDays(days[count - 1], 1))) {
      add({ key: 'r' + task.id + at, title: task.title, tone, onPress: () => openTask(task) }, at, at + length)
    }
  }
  const lanes = new Map(days.flatMap((day) => [...layoutLanes(spans.filter((span) => span.day === day))]))
  const minuteOf = (at: number) => new Date(at).getHours() * 60 + new Date(at).getMinutes()
  /** Vertical position of a moment inside its day column. */
  const y = (at: number) => minuteOf(at) / 60 * ROW
  const toNow = (animated: boolean) => scroller.current?.scrollTo({ y: Math.max(0, y(now) - ROW * 2), animated })
  const labels = [...HOURS.slice(1).map((hour) => hour * 60), ...taskTimes(spans)]
  const showNow = days.includes(today)
  const tones = {
    task: { fill: colors.primary, bar: colors.primary, text: colors.onPrimary },
    done: { fill: colors.successSoft, bar: colors.success, text: colors.onSuccessSoft },
    block: { fill: colors.high, bar: colors.muted, text: colors.ink },
  }
  // The strip follows the selected day once it leaves the days around today.
  const near = start >= addDays(today, -3) && start <= addDays(today, 20)
  const round = [neu(colors).raised, { width: 38, height: 38, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' }] as const

  return <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top + 8 }}>
    <View style={{ paddingHorizontal: space.page, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T v="mono" color={colors.muted}>{monthLabel(start)}</T>
          <T v="headline" accessibilityRole="header">Calendar</T>
        </View>
        <Press label="Add task or busy time" onPress={() => router.push({ pathname: '/task/new', params: { day: String(start) } })}
          style={[neu(colors).primary, { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }]}>
          <MaterialIcons name="add" size={22} color={colors.onPrimary} />
        </Press>
        <Press label="Settings" onPress={() => router.push('/settings')} style={round}>
          <MaterialIcons name="settings" size={18} color={colors.muted} />
        </Press>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Segmented options={[{ value: 'day', label: 'Day' }, { value: 'three', label: '3 Days' }]} value={view} onChange={setView} />
        </View>
        <Press label="Earlier" haptic="select" onPress={() => setStart(addDays(start, -count))} style={round}>
          <MaterialIcons name="chevron-left" size={22} color={colors.muted} />
        </Press>
        <Press label="Go to today" haptic="select" onPress={() => { setStart(today); toNow(true) }}
          style={[neu(colors).raised, { height: 38, borderRadius: radius.full, paddingHorizontal: 14, justifyContent: 'center' }]}>
          <T v="label" color={start === today ? colors.primary : colors.ink}>Today</T>
        </Press>
        <Press label="Later" haptic="select" onPress={() => setStart(addDays(start, count))} style={round}>
          <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
        </Press>
      </View>
      {view === 'day' && <DayStrip days={weekStrip(near ? today : start, 3, 20)} selected={start} today={now} onSelect={setStart} />}
    </View>

    {view === 'three' && <View style={{ flexDirection: 'row', paddingLeft: GUTTER, paddingTop: 12, paddingBottom: 6 }}>
      {days.map((day) => {
        const isToday = day === today
        return <Press key={day} label={'Open ' + new Date(day).toDateString()} haptic="select" onPress={() => { setStart(day); setView('day') }}
          style={{ flex: 1, alignItems: 'center', gap: 2 }}>
          <T v="labelSm" color={isToday ? colors.primary : colors.muted}>{dayName(day)}</T>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: isToday ? colors.primary : undefined }}>
            <T v="title" color={isToday ? colors.onPrimary : colors.ink}>{new Date(day).getDate()}</T>
          </View>
        </Press>
      })}
    </View>}

    <ScrollView ref={scroller} showsVerticalScrollIndicator={false} style={{ flex: 1, borderTopWidth: 1, borderTopColor: colors.line }}
      contentContainerStyle={{ paddingTop: TOP, paddingBottom: space.tabbar + insets.bottom }}
      onContentSizeChange={() => { if (!placed.current) { placed.current = true; toNow(false) } }}>
      <View style={{ height: 24 * ROW, flexDirection: 'row' }}>
        {HOURS.map((hour) => <View key={hour} pointerEvents="none"
          style={{ position: 'absolute', top: hour * ROW, left: GUTTER - 6, right: 0, height: 1, backgroundColor: colors.line }} />)}
        <View style={{ width: GUTTER }}>
          {/* Every hour, plus the exact times tasks start or end; each label is centred on its moment. */}
          {labels.map((at) => <T key={at} v="labelSm" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} color={colors.muted}
            style={{ position: 'absolute', top: at / 60 * ROW - 8, left: 4, right: 10, textAlign: 'right', fontSize: 11, letterSpacing: 0 }}>{timeLabel(at)}</T>)}
        </View>
        {days.map((day) => <View key={day} style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: colors.line }}>
          {/* Tapping free space adds a task at that half hour. */}
          <Pressable accessibilityRole="button" accessibilityLabel={'Add task on ' + new Date(day).toDateString()} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
            onPress={(event) => {
              const half = Math.max(0, Math.min(47, Math.floor(event.nativeEvent.locationY / ROW * 2)))
              const at = new Date(day).setHours(Math.floor(half / 2), half % 2 * 30, 0, 0)
              tapFeedback('select')
              router.push({ pathname: '/task/new', params: { at: String(at > now ? at : '') } })
            }} />
          {spans.filter((span) => span.day === day).map((span) => {
            const top = Math.min(y(span.from), 24 * ROW - MIN_HEIGHT)
            const height = Math.max(y(span.to - 1) + ROW / 60 - top - 2, MIN_HEIGHT)
            const { lane, of } = lanes.get(span.key) ?? { lane: 0, of: 1 }
            const { fill, bar, text } = tones[span.tone]
            const roomy = height > 44, narrow = of * count > 3
            return <Press key={span.key} label={span.title + ', ' + span.range} onPress={span.onPress}
              style={{ position: 'absolute', top: top + 1, left: (lane / of * 100) + '%', width: (100 / of) + '%', paddingLeft: 1, paddingRight: lane === of - 1 ? 5 : 1 }}>
              <View style={{ height, backgroundColor: fill, borderLeftWidth: 3, borderLeftColor: bar, borderRadius: radius.xs, overflow: 'hidden',
                paddingHorizontal: 5, paddingVertical: roomy ? 4 : 0, justifyContent: roomy ? 'flex-start' : 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  {span.tone === 'block' && !narrow && <MaterialIcons name="lock-outline" size={11} color={text} />}
                  {span.tone === 'done' && !narrow && <MaterialIcons name="check" size={11} color={text} />}
                  <T v="labelSm" color={text} numberOfLines={roomy && !narrow ? 2 : 1} style={{ flex: 1, lineHeight: 15, letterSpacing: 0,
                    textDecorationLine: span.tone === 'done' ? 'line-through' : 'none' }}>{span.title}</T>
                </View>
                {height >= 28 && <T v="bodySm" color={text} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
                  style={{ fontSize: 11, lineHeight: 13 }}>{span.range}</T>}
              </View>
            </Press>
          })}
          {showNow && day === today && <View pointerEvents="none" style={{ position: 'absolute', top: y(now) - 5, left: -5, right: 0, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger }} />
            <View style={{ flex: 1, height: 2, backgroundColor: colors.danger }} />
          </View>}
        </View>)}
      </View>
    </ScrollView>
  </View>
}
