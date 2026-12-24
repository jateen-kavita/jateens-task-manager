import { useMemo, useState } from 'react'
import { Keyboard, TextInput, View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { MaterialIcons } from '@expo/vector-icons'
import { dayStart, dueTooEarly, withReminders, type Task } from '../domain/planner'
import { clock, minutesLabel, relativeDay } from '../ui/format'
import { Inset, Press, T } from '../ui/kit'
import { neu, radius, type } from '../ui/theme'
import { looksLikeStudy, parseSmartCapture } from './capture'
import { useStore } from './store'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** One line to add a task: "Gym tomorrow 7am 45 min". Shows how it was understood before anything is added. */
export function QuickAdd({ day }: { day: number }) {
  const { colors, now, saveTask, deleteTask, toast } = useStore()
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const parsed = useMemo(() => text.trim() ? parseSmartCapture(text, Date.now(), day > dayStart(Date.now()) ? day : null) : null, [text, day])
  const minutes = parsed?.minutes ?? 25
  const when = !parsed ? '' : parsed.workAt === null ? 'No time set · ' + minutesLabel(minutes)
    : relativeDay(parsed.workAt, now) + ', ' + clock(parsed.workAt) + ' – ' + clock(parsed.workAt + minutes * 60_000)
      + (!parsed.repeat ? '' : parsed.repeat.every === 'day' ? ' · Daily' : ' · ' + parsed.repeat.days.map((index) => weekdays[index]).join(', '))
  const add = async () => {
    if (!parsed || saving) return
    if (!parsed.title) return toast('Add a name for the task')
    setSaving(true)
    const { title, workAt, dueAt, reminder, repeat } = parsed
    const task: Task = withReminders({ id: randomUUID(), title: title.slice(0, 160), area: !repeat && looksLikeStudy(title) ? 'Study' : 'Personal', minutes, priority: 1, workAt, dueAt, doneAt: null,
      focusedSeconds: 0, steps: [], ...(repeat ? { repeat } : {}) }, workAt === null ? [] : reminder !== null ? [reminder] : [10, 0])
    const ok = await saveTask(task, null)
    setSaving(false)
    if (!ok) return
    setText('')
    Keyboard.dismiss()
    toast('Task added', () => void deleteTask(task))
  }
  return <View style={{ gap: 6 }}>
    <Inset style={{ borderRadius: radius.lg, paddingLeft: 14, paddingRight: 6, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50 }}>
      <MaterialIcons name="bolt" size={20} color={colors.primary} />
      <TextInput value={text} onChangeText={setText} maxLength={300} returnKeyType="done" submitBehavior="submit" onSubmitEditing={() => void add()}
        accessibilityLabel="Quick add a task" placeholder="Gym tomorrow 7am 45 min" placeholderTextColor={colors.faint}
        style={[type.body, { color: colors.ink, flex: 1, paddingVertical: 10 }]} />
      {!!parsed && <Press label="Add task" disabled={saving} onPress={() => void add()}
        style={[neu(colors).primary, { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }]}>
        <MaterialIcons name="add" size={22} color={colors.onPrimary} /></Press>}
    </Inset>
    {!!parsed && <View style={{ paddingHorizontal: 14 }}>
      <T v="titleSm" numberOfLines={1}>{parsed.title || 'Name missing'}</T>
      <T v="bodySm" color={colors.primary}>{when}</T>
      {dueTooEarly(parsed) && <T v="bodySm" color={colors.danger}>The deadline is before the start.</T>}
      {parsed.note && <T v="bodySm" color={colors.warning}>{parsed.note}</T>}
    </View>}
  </View>
}
