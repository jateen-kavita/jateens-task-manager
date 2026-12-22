import { View } from 'react-native'
import { addDays, dayStart, examsAhead, studySeconds } from '../domain/planner'
import { relativeDateTime } from '../ui/format'
import { Card, Press, T } from '../ui/kit'
import { openTask, useTint } from './TaskBits'
import { useStore } from './store'

const hours = (seconds: number) => {
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '')
}
const daysLeft = (days: number) => days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days + ' days'

/** The next exam, how many days are left, and how much was studied this week and last. Hidden without an exam. */
export function ExamCard() {
  const { plan, now, colors } = useStore()
  const exams = examsAhead(plan.tasks, now)
  const tint = useTint(exams[0]?.task ?? { title: '' })
  if (!exams.length) return null
  const [{ task, days }, ...others] = exams
  const monday = addDays(dayStart(now), -((new Date(now).getDay() + 6) % 7))
  const stat = (label: string, value: string) => <View style={{ flex: 1, gap: 2 }}>
    <T v="bodySm" color={colors.muted}>{label}</T>
    <T v="titleSm">{value}</T>
  </View>
  return <Card style={{ gap: 12 }}>
    <Press label={task.title + ', ' + daysLeft(days)} onPress={() => openTask(task)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="headline" numberOfLines={2}>{task.title}</T>
        <T v="mono" color={colors.muted}>{relativeDateTime(task.workAt!, now)}</T>
      </View>
      {days > 1 ? <View style={{ alignItems: 'center' }}>
        <T v="display" color={tint.solid}>{days}</T>
        <T v="labelSm" color={colors.muted}>days left</T>
      </View> : <T v="headline" color={tint.solid}>{daysLeft(days)}</T>}
    </Press>
    <View style={{ flexDirection: 'row', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
      {stat('Studied this week', hours(studySeconds(plan.tasks, monday, addDays(monday, 7))))}
      {stat('Last week', hours(studySeconds(plan.tasks, addDays(monday, -7), monday)))}
    </View>
    {others.slice(0, 2).map((exam) => <Press key={exam.task.id} label={exam.task.title} onPress={() => openTask(exam.task)} style={{ flexDirection: 'row', gap: 12 }}>
      <T v="bodySm" numberOfLines={1} style={{ flex: 1 }}>{exam.task.title}</T>
      <T v="bodySm" color={colors.muted}>{daysLeft(exam.days)}</T>
    </Press>)}
  </Card>
}
