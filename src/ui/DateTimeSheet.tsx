import { useEffect, useState } from 'react'
import { View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { addDays } from '../domain/planner'
import { Chip, PrimaryButton, SecondaryButton, Sheet } from './kit'
import { useColors } from './theme'

const nextHalfHour = (from: number) => {
  const date = new Date(from)
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() < 30 ? 30 : 60)
  return date.getTime()
}

/** Bottom sheet with an iOS spinner for picking a date and time, plus quick presets. */
export function DateTimeSheet({ visible, title, value, onClose, onChange, allowClear = true, minimum, maximum }: {
  visible: boolean; title: string; value: number | null; onClose: () => void
  onChange: (value: number | null) => void; allowClear?: boolean; minimum?: number; maximum?: number
}) {
  const colors = useColors()
  const [draft, setDraft] = useState(value ?? nextHalfHour(Date.now()))
  useEffect(() => { if (visible) setDraft(value ?? nextHalfHour(Date.now())) }, [visible, value])
  const at = (days: number, hour: number) => new Date(addDays(Date.now(), days)).setHours(hour, 0, 0, 0)
  const presets: [string, number][] = [
    ['In 1 hour', nextHalfHour(Date.now() + 30 * 60_000)], ['Tonight 9 PM', at(0, 21)],
    ['Tomorrow 9 AM', at(1, 9)], ['Tomorrow 6 PM', at(1, 18)],
  ]
  return <Sheet visible={visible} onClose={onClose} title={title}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {presets.filter(([, time]) => time > Date.now() && (!minimum || time >= minimum) && (!maximum || time <= maximum)).map(([label, time]) =>
        <Chip key={label} label={label} tone="raised" onPress={() => setDraft(time)} selected={draft === time} />)}
    </View>
    <DateTimePicker value={new Date(draft)} mode="datetime" display="spinner" minuteInterval={5}
      minimumDate={minimum ? new Date(minimum) : undefined} maximumDate={maximum ? new Date(maximum) : undefined} textColor={colors.ink}
      themeVariant={colors.scheme} onChange={(_, date) => { if (date) setDraft(date.getTime()) }} />
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {allowClear && value !== null && <SecondaryButton label="Clear" tone="danger" style={{ flex: 1 }}
        onPress={() => { onChange(null); onClose() }} />}
      <PrimaryButton label="Set" style={{ flex: 2 }} onPress={() => { onChange(draft); onClose() }} />
    </View>
  </Sheet>
}
