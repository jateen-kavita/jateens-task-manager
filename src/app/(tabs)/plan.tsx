import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { addDays, dayStart, isSleep, missedRepeats, remainingMinutes, reminderOffsets, repeatsBetween, runningAt, weekProgress, type Task } from '../../domain/planner'
import { useStore } from '../../features/store'
import { TaskRow, TaskTile, openTask, useTint } from '../../features/TaskBits'
import { clock, dayName, minutesLabel, monthLabel, progress, relativeDay, weekStrip } from '../../ui/format'
import { Card, Chip, DayStrip, Press, PrimaryButton, Screen, T } from '../../ui/kit'
import { neu, radius } from '../../ui/theme'
import { SleepingCat } from '../../ui/Mascot'
import { useOpenAtNow } from '../../ui/useOpenAtNow'
import { searchTasks } from '../../domain/search'
import { SearchField } from '../../ui/SearchField'

type Item = { at: number; kind: 'task'; task: Task; upcoming?: boolean; missed?: boolean } | { at: number; kind: 'now' }

const weekStart = (day: number) => addDays(dayStart(day), -((new Date(day).getDay() + 6) % 7))

/** A repeating task's week: how many days are done, and a dot for each day. */
function WeekRow({ week, today, last }: { week: ReturnType<typeof weekProgress>[number]; today: number; last: boolean }) {
  const { colors } = useStore()
  const tint = useTint(week.task)
  return <Press label={week.task.title + ', ' + week.done + ' of ' + week.due + ' days done'} haptic="select" onPress={() => openTask(week.task)}
    style={{ gap: 10, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T v="titleSm" numberOfLines={1} style={{ flex: 1 }}>{week.task.title}</T>
      <T v="label" color={week.done === week.due ? colors.success : tint.solid}>{week.done} of {week.due} days</T>
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {week.days.map(({ day, state }) => <View key={day} style={{ alignItems: 'center', gap: 4, opacity: state === 'off' ? 0.35 : 1 }}>
        <T v="labelSm" color={day === today ? colors.primary : colors.muted}>{dayName(day)}</T>
        <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
          backgroundColor: state === 'done' ? tint.solid : state === 'missed' ? colors.dangerSoft : 'transparent',
          borderWidth: state === 'open' || state === 'off' ? 1.5 : 0, borderColor: day === today ? colors.primary : colors.faint }}>
          {state === 'done' ? <MaterialIcons name="check" size={16} color={colors.scheme === 'light' ? '#FFFFFF' : '#1B1E28'} />
            : state === 'missed' ? <MaterialIcons name="close" size={15} color={colors.danger} /> : null}
        </View>
      </View>)}
    </View>
  </Press>
}

/** Room above the first and below the last time label, up to their middles: the now line moves between those two points. */
const EDGE = 23

/** Beside the task card: the start time above the end time, both in the task's colour, and the real time between them while it's going on. */
function Times({ task, share }: { task: Task; share: number | null }) {
  const { colors, now } = useStore()
  const tint = useTint(task).solid
  const color = isSleep(task) ? colors.muted : tint
  return <View style={{ width: 70, alignSelf: 'stretch', justifyContent: 'space-between', paddingVertical: share !== null ? EDGE - 8 : task.busy ? 10 : 15 }}>
    <T v="mono" color={color} style={{ opacity: task.doneAt ? 0.6 : 1 }}>{clock(task.workAt!)}</T>
    <T v="mono" color={color} style={{ opacity: task.doneAt ? 0.6 : 1 }}>{clock(task.workAt! + task.minutes * 60_000)}</T>
    {/* Kept clear of the start and end labels, so it may sit a little off the line near either end. */}
    {share !== null && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: EDGE + 17, bottom: EDGE + 17 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: `${share * 100}%` }}>
        <T v="mono" color={colors.primary} style={{ marginTop: -8, fontWeight: '700' }}>{clock(now)}</T>
      </View>
    </View>}
  </View>
}

/** The now line across a running task's card, as far down as the task is through. It sits behind the text. */
function NowMark({ share }: { share: number }) {
  const { colors } = useStore()
  return <View pointerEvents="none" style={{ position: 'absolute', left: -5, right: 0, top: EDGE, bottom: EDGE }}>
    <View style={{ position: 'absolute', left: 0, right: 0, top: `${share * 100}%`, marginTop: -5, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} />
      <View style={{ flex: 1, height: 2, backgroundColor: colors.primary }} />
    </View>
  </View>
}

export default function PlanScreen() {
  const { plan, now, colors, setDone, doToday } = useStore()
  const [date, setDate] = useState(() => dayStart(Date.now()))
  const [query, setQuery] = useState('')
  const [showOld, setShowOld] = useState(false)
  const [showWeek, setShowWeek] = useState(false)
  const found = query.trim() ? searchTasks(plan, query) : null
  const today = dayStart(now)
  const openAt = useOpenAtNow()
  const isToday = date === today
  const end = addDays(date, 1)
  const missed = useMemo(() => missedRepeats(plan.tasks, date, end, today), [plan.tasks, date, end, today])
  const items: Item[] = [
    ...plan.tasks.filter((task) => task.workAt !== null && task.workAt >= date && task.workAt < end).map((task) => ({ at: task.workAt!, kind: 'task' as const, task })),
    // Later occurrences of repeating tasks, so every day they repeat shows them.
    ...plan.tasks.flatMap((task) => repeatsBetween(task, task.busy ? date : Math.max(date, today), end, plan.tasks).map((at) => ({ at, kind: 'task' as const, task: { ...task, workAt: at }, upcoming: true }))),
    ...missed.map(({ task, at }) => ({ at, kind: 'task' as const, task: { ...task, workAt: at }, missed: true })),
  ].sort((a, b) => a.at - b.at)
  const scheduled = items.filter((item) => item.kind === 'task' && !item.task.busy).length
  // While a task is going on, the now line crosses its card; otherwise it sits between tasks.
  const going = isToday ? runningAt(items.map((item) => ({ from: item.at, to: item.kind === 'task' ? item.at + item.task.minutes * 60_000 : item.at })), now) : null
  const runningItem = going && items[going.index]
  if (isToday && !going) {
    const index = items.findIndex((item) => item.at > now)
    items.splice(index === -1 ? items.length : index, 0, { at: now, kind: 'now' })
  }
  const weeks = useMemo(() => weekProgress(plan.tasks, date, today), [plan.tasks, date, today])
  const weekLabel = weekStart(date) === weekStart(today) ? 'This week' : 'Week of ' + relativeDay(weekStart(date), now)
  const due = plan.tasks.filter((task) => task.dueAt !== null && task.dueAt >= date && task.dueAt < end && (task.workAt === null || dayStart(task.workAt) !== date))
  // Ticked tasks stay in their list, crossed out, below the open ones.
  const doneLast = (a: Task, b: Task) => Number(!!a.doneAt) - Number(!!b.doneAt) || (b.doneAt ?? 0) - (a.doneAt ?? 0)
  // Finished before today: folded away under one row, never removed.
  const anytime = plan.tasks.filter((task) => task.workAt === null && !task.busy).sort(doneLast)
  const unscheduled = anytime.filter((task) => !task.doneAt || task.doneAt >= today)
  const oldDone = anytime.filter((task) => task.doneAt && task.doneAt < today)
  const openCount = unscheduled.filter((task) => !task.doneAt).length
  const overdue = isToday ? plan.tasks.filter((task) => (!task.doneAt || task.doneAt >= today) && !isSleep(task) && task.workAt! + task.minutes * 60_000 <= now && !task.busy && task.workAt !== null && task.workAt < today).sort(doneLast) : []
  const title = isToday ? 'Today\'s Tasks' : relativeDay(date, now) + '\'s Tasks'

  return <Screen tabbar openAt={openAt}>
    <View>
      <T v="mono" color={colors.muted}>{monthLabel(date)}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="display" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1 }}>{title}</T>
        {!isToday && <Chip label="Today" tone="raised" onPress={() => setDate(today)} />}
      </View>
    </View>
    <SearchField value={query} onChange={setQuery} placeholder="Search tasks" />
    {found ? <>
      <T v="label" color={colors.muted}>{found.length ? found.length + (found.length === 1 ? ' task' : ' tasks') : 'No tasks match'}</T>
      {found.length ? <Card style={{ paddingVertical: 0 }}>
        {found.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === found.length - 1}
          meta={task.doneAt ? 'Done · ' + relativeDay(task.doneAt, now)
            : task.workAt !== null ? relativeDay(task.workAt, now) + ', ' + clock(task.workAt) + ' · ' + minutesLabel(task.minutes)
            : 'Anytime · ' + minutesLabel(task.minutes)} />)}
      </Card> : <T v="bodySm" color={colors.muted}>Try another word. Titles, descriptions and checklist steps are searched.</T>}
    </> : <>
    <DayStrip days={weekStrip(today, 3, 20)} selected={date} today={now} onSelect={setDate} />

    {overdue.length > 0 && <Card style={{ gap: 4, paddingVertical: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 6 }}>
        <MaterialIcons name="error-outline" size={18} color={colors.danger} />
        <T v="label" color={colors.danger}>Carried over from earlier</T>
      </View>
      {overdue.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === overdue.length - 1} onToday={task.doneAt || task.repeat ? undefined : () => void doToday(task)} onToggle={() => void setDone(task, !task.doneAt)}
        meta={relativeDay(task.workAt!, now) + ', ' + clock(task.workAt!) + ' – ' + clock(task.workAt! + task.minutes * 60_000)} />)}
    </Card>}

    <View style={{ gap: 12 }}>
      {items.map((item) => {
        if (item.kind === 'now') return <View key="now" ref={openAt.line} collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="mono" color={colors.primary} style={{ width: 70 }}>{clock(now)}</T>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} />
          <View style={{ flex: 1, height: 2, backgroundColor: colors.primary, borderRadius: 1 }} />
        </View>
        const task = item.task
        const share = item === runningItem ? going!.share : null
        const row = { ref: share === null ? undefined : openAt.line, collapsable: false,
          style: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, minHeight: share === null ? undefined : 96 } }
        // The line breaks around the name and the tick, so a running task never looks crossed out.
        const gap = share === null ? undefined : { alignSelf: 'flex-start' as const, backgroundColor: task.busy || isSleep(task) ? colors.inset : colors.raised, paddingHorizontal: 8, marginHorizontal: -8 }
        if (task.busy) return <View key={task.id + ':' + item.at} {...row}>
          <Times task={task} share={share} />
          <Press style={{ flex: 1 }} label={task.title} onPress={() => openTask(task)}>
            <View style={[neu(colors).inset, { borderRadius: radius.lg, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: row.style.minHeight }]}>
              {share !== null && <NowMark share={share} />}
              {isSleep(task) ? <SleepingCat height={44} /> : <TaskTile task={task} size={34} />}
              <View style={{ flex: 1 }}>
                <T v="titleSm" color={task.doneAt ? colors.faint : colors.ink} style={[task.doneAt ? { textDecorationLine: 'line-through' } : undefined, gap]}>{task.title}</T>
                <T v="mono" color={colors.muted} style={gap}>{task.doneAt ? 'Done' : 'Busy'} · {minutesLabel(task.minutes)}</T>
              </View>
            </View>
          </Press>
        </View>
        const upcoming = !!item.upcoming
        const p = progress(task)
        return <View key={task.id + ':' + item.at} {...row}>
          <Times task={task} share={share} />
          <Press style={{ flex: 1 }} label={task.title} onPress={() => openTask(task)}>
            <Card style={[{ flexDirection: 'row', gap: 12, padding: 14, minHeight: row.style.minHeight, opacity: task.doneAt || item.missed ? 0.7 : 1 }, isSleep(task) && [neu(colors).inset, { borderRadius: radius.xl, borderColor: 'transparent' }]]}>
              {share !== null && <NowMark share={share} />}
              {isSleep(task) ? <SleepingCat height={44} /> : <TaskTile task={task} size={40} />}
              <View style={{ flex: 1, gap: 6 }}>
                <T v="titleSm" color={task.doneAt ? colors.faint : colors.ink} style={[task.doneAt ? { textDecorationLine: 'line-through' } : undefined, gap]}>{task.title}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Chip label={minutesLabel(task.minutes)} />
                  {p.total > 0 && <Chip label={p.fraction} tone="primary" />}
                  {item.missed ? <Chip icon="close" label="Missed" tone="danger" />
                    : task.doneAt ? <Chip icon="check" label="Done" tone="success" />
                    : p.status && <Chip label={p.status} tone={p.done ? 'primary' : 'inset'} />}
                  {task.repeat && <Chip icon="repeat" label={task.repeat.every === 'day' ? 'Daily' : task.repeat.days.length + '×/wk'} />}
                  {reminderOffsets(task).length > 0 && <Chip icon="notifications-none" label={reminderOffsets(task).length > 1 ? String(reminderOffsets(task).length) : reminderOffsets(task)[0] ? reminderOffsets(task)[0] + 'm' : 'At start'} />}
                </View>
              </View>
              {upcoming && !isToday ? <View accessibilityLabel="Repeats on this day" style={{ alignSelf: 'center', padding: 4 }}>
                <MaterialIcons name="event-repeat" size={24} color={colors.faint} />
              </View> : <Press label={task.doneAt ? 'Reopen task' : 'Mark done'} haptic={false} onPress={() => void setDone(task, !task.doneAt)}
                style={{ alignSelf: 'center', padding: 4, ...(gap && { backgroundColor: gap.backgroundColor, borderRadius: 17 }) }}>
                <MaterialIcons name={task.doneAt ? 'check-circle' : 'radio-button-unchecked'} size={26} color={task.doneAt ? colors.success : colors.faint} />
              </Press>}
            </Card>
          </Press>
        </View>
      })}
      {scheduled === 0 && <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
        <MaterialCommunityIcons name="calendar-blank-outline" size={36} color={colors.faint} />
        <T v="titleSm">No work blocks {isToday ? 'today' : 'on this day'}</T>
        <PrimaryButton compact label="Add Task" icon="add" onPress={() => router.push({ pathname: '/task/new', params: { day: String(date) } })} />
      </Card>}
    </View>

    {due.length > 0 && <>
      <T v="label" color={colors.muted}>Due {isToday ? 'today' : relativeDay(date, now).toLowerCase()}</T>
      <Card style={{ paddingVertical: 0 }}>{due.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === due.length - 1} onToggle={() => void setDone(task, !task.doneAt)}
        meta={'Due ' + clock(task.dueAt!) + ' · ' + minutesLabel(remainingMinutes(task))} />)}</Card>
    </>}

    <T v="label" color={colors.muted}>Unscheduled · {openCount}</T>
    {unscheduled.length ? <Card style={{ paddingVertical: 0 }}>
      {unscheduled.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === unscheduled.length - 1} onToggle={() => void setDone(task, !task.doneAt)}
        meta={task.doneAt ? 'Done · ' + relativeDay(task.doneAt, now) : undefined} />)}
    </Card> : <T v="bodySm" color={colors.muted}>Every open task has a work block.</T>}
    {oldDone.length > 0 && <Card style={{ paddingVertical: 0 }}>
      <Press label={(showOld ? 'Hide ' : 'Show ') + oldDone.length + ' finished tasks'} haptic="select" onPress={() => setShowOld(!showOld)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
        <MaterialIcons name="check-circle" size={20} color={colors.success} />
        <T v="label" style={{ flex: 1 }}>Done · {oldDone.length}</T>
        <MaterialIcons name={showOld ? 'expand-less' : 'expand-more'} size={24} color={colors.muted} />
      </Press>
      {showOld && oldDone.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === oldDone.length - 1}
        onToggle={() => void setDone(task, false)} meta={'Done · ' + relativeDay(task.doneAt!, now)} />)}
    </Card>}

    {weeks.length > 0 && <Card style={{ paddingVertical: 0 }}>
      <Press label={(showWeek ? 'Hide ' : 'Show ') + weekLabel.toLowerCase()} haptic="select" onPress={() => setShowWeek(!showWeek)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
        <MaterialIcons name="bar-chart" size={20} color={colors.primary} />
        <T v="label" style={{ flex: 1 }}>{weekLabel}</T>
        <MaterialIcons name={showWeek ? 'expand-less' : 'expand-more'} size={24} color={colors.muted} />
      </Press>
      {showWeek && weeks.map((week, i) => <WeekRow key={week.task.id} week={week} today={today} last={i === weeks.length - 1} />)}
    </Card>}
    </>}
  </Screen>
}
