import { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { monthDays, monthMarks, type Task } from '../domain/planner'
import { monthLabel, shortDate } from './format'
import { Chip, Press, Sheet, T } from './kit'
import { neu, radius, taskTints, useColors } from './theme'

const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** The month above the title; tapping it opens the month to jump to any day. */
export function MonthButton({ day, tasks, today, onSelect }: { day: number; tasks: Task[]; today: number; onSelect: (day: number) => void }) {
  const colors = useColors()
  const [open, setOpen] = useState(false)
  return <>
    <Press label={'Choose a day, ' + monthLabel(day)} haptic="select" onPress={() => setOpen(true)}
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, minHeight: 32, paddingRight: 8 }}>
      <T v="mono" color={colors.primary}>{monthLabel(day)}</T>
      <MaterialIcons name="expand-more" size={18} color={colors.primary} />
    </Press>
    <MonthSheet visible={open} selected={day} tasks={tasks} today={today} onClose={() => setOpen(false)} onSelect={(next) => { onSelect(next); setOpen(false) }} />
  </>
}

function MonthSheet({ visible, selected, tasks, today, onSelect, onClose }: {
  visible: boolean; selected: number; tasks: Task[]; today: number; onSelect: (day: number) => void; onClose: () => void
}) {
  const colors = useColors()
  const first = (day: number) => new Date(new Date(day).getFullYear(), new Date(day).getMonth(), 1).getTime()
  const [month, setMonth] = useState(() => first(selected))
  useEffect(() => { if (visible) setMonth(first(selected)) }, [visible, selected])
  const days = useMemo(() => monthDays(month), [month])
  const marks = useMemo(() => visible ? monthMarks(tasks, month) : new Map(), [visible, tasks, month])
  const move = (count: number) => setMonth(new Date(new Date(month).getFullYear(), new Date(month).getMonth() + count, 1).getTime())
  const tints = taskTints[colors.scheme]
  const arrow = (icon: 'chevron-left' | 'chevron-right', label: string, count: number) =>
    <Press label={label} haptic="select" onPress={() => move(count)} style={[neu(colors).raised, { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }]}>
      <MaterialIcons name={icon} size={24} color={colors.primary} />
    </Press>
  return <Sheet visible={visible} onClose={onClose} title="Go to a day">
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {arrow('chevron-left', 'Previous month', -1)}
      <T v="titleSm" accessibilityLiveRegion="polite">{monthLabel(month)}</T>
      {arrow('chevron-right', 'Next month', 1)}
    </View>
    <View>
      <View style={{ flexDirection: 'row' }}>
        {names.map((name) => <T key={name} v="labelSm" color={colors.muted} style={{ flex: 1, textAlign: 'center' }}>{name}</T>)}
      </View>
      {Array.from({ length: days.length / 7 }, (_, row) => <View key={row} style={{ flexDirection: 'row' }}>
        {days.slice(row * 7, row * 7 + 7).map((day, i) => {
          if (day === null) return <View key={'e' + i} style={{ flex: 1, height: 48 }} />
          const active = day === selected, isToday = day === today
          const colours = marks.get(day) ?? []
          return <Press key={day} haptic="select" selected={active} onPress={() => onSelect(day)}
            label={shortDate(day) + (colours.length ? ', ' + colours.length + (colours.length === 1 ? ' task' : ' tasks') : '')}
            style={{ flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <View style={[{ width: 40, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 3 }, active && neu(colors).primary, active && { borderRadius: radius.md }]}>
              <T v="label" color={active ? colors.onPrimary : isToday ? colors.primary : colors.ink}>{new Date(day).getDate()}</T>
              <View style={{ flexDirection: 'row', gap: 3, height: 5 }}>
                {colours.slice(0, 3).map((color: keyof typeof tints, index: number) => <View key={index} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: active ? colors.onPrimary : tints[color].solid }} />)}
              </View>
            </View>
          </Press>
        })}
      </View>)}
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T v="bodySm" color={colors.muted} style={{ flex: 1 }}>Dots mark one-time tasks and deadlines. Repeating tasks are left out.</T>
      <Chip icon="today" label="Today" tone="raised" onPress={() => onSelect(today)} />
    </View>
  </Sheet>
}
