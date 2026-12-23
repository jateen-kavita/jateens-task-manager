import { useEffect, useState } from 'react'
import { View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { addDays, minutesBetween } from '../domain/planner'
import { minutesLabel } from './format'
import { Chip, PrimaryButton, SecondaryButton, Sheet, T } from './kit'
import { useColors } from './theme'

const nextHalfHour = (from: number) => {
  const date = new Date(from)
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() < 30 ? 30 : 60)
  return date.getTime()
}

/** Ready-made lengths for an end time. */
export const lengths = [15, 25, 30, 45, 60, 90, 120, 180]

/** Bottom sheet with an iOS spinner for picking a date and time, plus quick presets. */
export function DateTimeSheet({ visible, title, value, onClose, onChange, allowClear = true, minimum, maximum, from }: {
  visible: boolean; title: string; value: number | null; onClose: () => void
  onChange: (value: number | null) => void; allowClear?: boolean; minimum?: number; maximum?: number
  /** Picking the end of something that starts here: offers lengths, and says how long it takes. */
  from?: number
}) {
  const colors = useColors()
  const [draft, setDraft] = useState(value ?? nextHalfHour(Date.now()))
  useEffect(() => { if (visible) setDraft(value ?? nextHalfHour(Date.now())) }, [visible, value])
  const at = (days: number, hour: number) => new Date(addDays(Date.now(), days)).setHours(hour, 0, 0, 0)
  const presets: [string, number][] = from !== undefined ? lengths.map((minutes) => [minutesLabel(minutes), from + minutes * 60_000]) : [
    ['In 1 hour', nextHalfHour(Date.now() + 30 * 60_000)], ['Tonight 9 PM', at(0, 21)],
    ['Tomorrow 9 AM', at(1, 9)], ['Tomorrow 6 PM', at(1, 18)],
  ]
  return <Sheet visible={visible} onClose={onClose} title={title}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {presets.filter(([, time]) => time > Date.now()).map(([label, time]) =>
        <Chip key={label} label={label} tone="raised" onPress={() => setDraft(time)} selected={draft === time} />)}
    </View>
    <DateTimePicker value={new Date(draft)} mode="datetime" display="spinner"
      minimumDate={minimum ? new Date(minimum) : undefined} maximumDate={maximum ? new Date(maximum) : undefined} textColor={colors.ink}
      themeVariant={colors.scheme} onChange={(_, date) => { if (date) setDraft(new Date(date).setSeconds(0, 0)) }} />
    {from !== undefined && <T v="label" color={colors.primary} style={{ textAlign: 'center' }}>Duration: {minutesLabel(minutesBetween(from, draft))}</T>}
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {allowClear && value !== null && <SecondaryButton label="Clear" tone="danger" style={{ flex: 1 }}
        onPress={() => { onChange(null); onClose() }} />}
      <PrimaryButton label="Set" style={{ flex: 2 }} onPress={() => { onChange(draft); onClose() }} />
    </View>
  </Sheet>
}
