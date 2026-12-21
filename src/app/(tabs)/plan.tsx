import { useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { addDays, dayStart, remainingMinutes, reminderOffsets, repeatsBetween, type Task } from '../../domain/planner'
import { freeGaps } from '../../domain/calendar'
import { useStore } from '../../features/store'
import { TaskRow, TaskTile, openTask } from '../../features/TaskBits'
import { clock, minutesLabel, monthLabel, progress, relativeDay, weekStrip } from '../../ui/format'
import { Card, Chip, DayStrip, Press, PrimaryButton, Screen, T } from '../../ui/kit'
import { neu, radius } from '../../ui/theme'
import { SleepingCat } from '../../ui/Mascot'
import { searchTasks } from '../../domain/search'
import { SearchField } from '../../ui/SearchField'

type Item = { at: number; kind: 'task'; task: Task; upcoming?: boolean } | { at: number; kind: 'now' } | { at: number; kind: 'free'; to: number }

export default function PlanScreen() {
  const { plan, now, colors, setDone } = useStore()
  const [date, setDate] = useState(() => dayStart(Date.now()))
  const [query, setQuery] = useState('')
  const found = query.trim() ? searchTasks(plan, query) : null
  const today = dayStart(now)
  const isToday = date === today
  const end = addDays(date, 1)
  const items: Item[] = [
    ...plan.tasks.filter((task) => task.workAt !== null && task.workAt >= date && task.workAt < end).map((task) => ({ at: task.workAt!, kind: 'task' as const, task })),
    // Later occurrences of repeating tasks, so every day they repeat shows them.
    ...plan.tasks.flatMap((task) => repeatsBetween(task, date, end).map((at) => ({ at, kind: 'task' as const, task: { ...task, workAt: at }, upcoming: true }))),
  ].sort((a, b) => a.at - b.at)
  const scheduled = items.filter((item) => item.kind === 'task' && !item.task.busy).length
  const spans = items.flatMap((item) => item.kind === 'task' ? [{ from: item.at, to: item.at + item.task.minutes * 60_000 }] : [])
  // Rest starts at 11 PM, or when the last task ends if that is later.
  const sleepAt = Math.max(new Date(date).setHours(23, 0, 0, 0), ...spans.map((span) => span.to))
  if (isToday) {
    const index = items.findIndex((item) => item.at > now)
    items.splice(index === -1 ? items.length : index, 0, { at: now, kind: 'now' })
  }
  // Free time between tasks is shown, so the list never jumps from noon to night.
  if (scheduled) items.push(...freeGaps(spans, sleepAt, isToday ? now : undefined).map((gap) => ({ at: gap.from, to: gap.to, kind: 'free' as const })))
  items.sort((a, b) => a.at - b.at)
  const due = plan.tasks.filter((task) => task.dueAt !== null && task.dueAt >= date && task.dueAt < end && (task.workAt === null || dayStart(task.workAt) !== date))
  // Ticked tasks stay in their list, crossed out, below the open ones.
  const doneLast = (a: Task, b: Task) => Number(!!a.doneAt) - Number(!!b.doneAt) || (b.doneAt ?? 0) - (a.doneAt ?? 0)
  const unscheduled = plan.tasks.filter((task) => task.workAt === null && !task.busy).sort(doneLast)
  const openCount = unscheduled.filter((task) => !task.doneAt).length
  const overdue = isToday ? plan.tasks.filter((task) => (!task.doneAt || task.doneAt >= today) && !task.busy && task.workAt !== null && task.workAt < today).sort(doneLast) : []
  const title = isToday ? 'Today\'s Tasks' : relativeDay(date, now) + '\'s Tasks'

  return <Screen tabbar>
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
      {overdue.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === overdue.length - 1}
        meta={'Was ' + relativeDay(task.workAt!, now) + ', ' + clock(task.workAt!) + ' · ' + (task.doneAt ? 'Done today' : minutesLabel(remainingMinutes(task)))} />)}
    </Card>}

    <View style={{ gap: 12 }}>
      {items.map((item) => {
        if (item.kind === 'now') return <View key="now" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="mono" color={colors.primary} style={{ width: 70 }}>{clock(now)}</T>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} />
          <View style={{ flex: 1, height: 2, backgroundColor: colors.primary, borderRadius: 1 }} />
        </View>
        if (item.kind === 'free') return <View key={'free' + item.at} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="mono" color={colors.muted} style={{ width: 70 }}>{item.at === now ? '' : clock(item.at)}</T>
          <Press style={{ flex: 1 }} label={'Free until ' + clock(item.to) + ', add a task'} haptic="select"
            onPress={() => router.push({ pathname: '/task/new', params: { at: String(item.at) } })}>
            <View style={[neu(colors).inset, { borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              <T v="bodySm" color={colors.muted} style={{ flex: 1 }}>Free until {clock(item.to)} · {minutesLabel(Math.round((item.to - item.at) / 60_000))}</T>
              <MaterialIcons name="add" size={18} color={colors.faint} />
            </View>
          </Press>
        </View>
        const task = item.task
        if (task.busy) return <View key={task.id + ':' + item.at} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="mono" color={colors.muted} style={{ width: 70 }}>{clock(task.workAt!)}</T>
          <Press style={{ flex: 1 }} label={task.title} onPress={() => openTask(task)}>
            <View style={[neu(colors).inset, { borderRadius: radius.lg, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
              <TaskTile task={task} size={34} />
              <View style={{ flex: 1 }}>
                <T v="titleSm" color={task.doneAt ? colors.faint : colors.ink} style={task.doneAt ? { textDecorationLine: 'line-through' } : undefined}>{task.title}</T>
                <T v="mono" color={colors.muted}>{task.doneAt ? 'Done' : 'Busy'} · {clock(task.workAt!)}–{clock(task.workAt! + task.minutes * 60_000)}</T>
              </View>
            </View>
          </Press>
        </View>
        const upcoming = !!item.upcoming
        const p = progress(task)
        const past = task.workAt! + remainingMinutes(task) * 60_000 < now
        return <View key={task.id + ':' + item.at} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="mono" color={!past && isToday && !task.doneAt ? colors.primary : colors.muted} style={{ width: 70 }}>{clock(task.workAt!)}</T>
          <Press style={{ flex: 1 }} label={task.title} onPress={() => openTask(task)}>
            <Card style={{ flexDirection: 'row', gap: 12, padding: 14, opacity: task.doneAt ? 0.7 : 1 }}>
              <TaskTile task={task} size={40} />
              <View style={{ flex: 1, gap: 6 }}>
                <T v="titleSm" color={task.doneAt ? colors.faint : colors.ink} style={task.doneAt ? { textDecorationLine: 'line-through' } : undefined}>{task.title}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Chip label={minutesLabel(task.minutes)} />
                  {p.total > 0 && <Chip label={p.fraction} tone="primary" />}
                  {task.doneAt ? <Chip icon="check" label="Done" tone="success" />
                    : p.status && <Chip label={p.status} tone={p.done ? 'primary' : 'inset'} />}
                  {task.repeat && <Chip icon="repeat" label={task.repeat.every === 'day' ? 'Daily' : task.repeat.days.length + '×/wk'} />}
                  {reminderOffsets(task).length > 0 && <Chip icon="notifications-none" label={reminderOffsets(task).length > 1 ? String(reminderOffsets(task).length) : reminderOffsets(task)[0] ? reminderOffsets(task)[0] + 'm' : 'At start'} />}
                </View>
              </View>
              {upcoming ? <View accessibilityLabel="Repeats on this day" style={{ alignSelf: 'center', padding: 4 }}>
                <MaterialIcons name="event-repeat" size={24} color={colors.faint} />
              </View> : <Press label={task.doneAt ? 'Reopen task' : 'Mark done'} haptic={false} onPress={() => void setDone(task, !task.doneAt)}
                style={{ alignSelf: 'center', padding: 4 }}>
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T v="mono" color={colors.muted} style={{ width: 70 }}>{clock(sleepAt)}</T>
        <View style={[neu(colors).inset, { flex: 1, borderRadius: radius.lg, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
          <SleepingCat height={44} />
          <View style={{ flex: 1 }}>
            <T v="titleSm">Free & Sleep <T v="labelSm" color={colors.primary}>zZ</T></T>
            <T v="bodySm" color={colors.muted}>Rest window · Snoring away</T>
          </View>
        </View>
      </View>
    </View>

    {due.length > 0 && <>
      <T v="label" color={colors.muted}>Due {isToday ? 'today' : relativeDay(date, now).toLowerCase()}</T>
      <Card style={{ paddingVertical: 0 }}>{due.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === due.length - 1}
        meta={'Due ' + clock(task.dueAt!) + ' · ' + minutesLabel(remainingMinutes(task))} />)}</Card>
    </>}

    <T v="label" color={colors.muted}>Unscheduled · {openCount}</T>
    {unscheduled.length ? <Card style={{ paddingVertical: 0 }}>
      {unscheduled.map((task, i) => <TaskRow key={task.id} task={task} now={now} last={i === unscheduled.length - 1}
        meta={task.doneAt ? 'Done · ' + relativeDay(task.doneAt, now) : undefined} />)}
    </Card> : <T v="bodySm" color={colors.muted}>Every open task has a work block.</T>}
    </>}
  </Screen>
}
