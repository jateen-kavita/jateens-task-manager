import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { addDays, dayStart } from '../domain/planner'
import { freeStarts, nextFree, takenTimes } from '../domain/slots'
import { clock, minutesLabel, relativeDateTime, weekStrip } from '../ui/format'
import { Chip, DayStrip, PrimaryButton, SecondaryButton, Sheet, T } from '../ui/kit'
import { useStore } from './store'

const hourOf = (at: number) => new Date(at).getHours()

/** Picks when a task starts. Only times that are still free for its whole length are listed. */
export function FreeTimeSheet({ visible, title, value, minutes, taskId, onClose, onChange, allowClear = true }: {
  visible: boolean; title: string; value: number | null; minutes: number; taskId?: string; onClose: () => void
  onChange: (value: number | null) => void; allowClear?: boolean
}) {
  const { plan, now, colors } = useStore()
  const [draft, setDraft] = useState(now)
  useEffect(() => {
    if (visible) setDraft(value !== null && value > Date.now() ? nextFree(plan, value, minutes, taskId) : nextFree(plan, Date.now(), minutes, taskId))
    // Only when it opens: a sync while choosing must not move the choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])
  const day = dayStart(draft)
  const taken = takenTimes(plan, day, addDays(day, 2), taskId)
  const starts = freeStarts(taken, day, minutes, now)
  const hours = [...new Set(starts.map(hourOf))]
  const inHour = starts.filter((at) => hourOf(at) === hourOf(draft))
  const chosen = starts.includes(draft)
  const pickDay = (next: number) => {
    const free = freeStarts(takenTimes(plan, next, addDays(next, 2), taskId), next, minutes, Date.now())
    const same = new Date(next).setHours(hourOf(draft), new Date(draft).getMinutes(), 0, 0)
    setDraft(free.find((at) => at >= same) ?? free[0] ?? same)
  }
  return <Sheet visible={visible} onClose={onClose} title={title}>
    <DayStrip days={weekStrip(now, 0, 30)} selected={draft} today={now} onSelect={pickDay} />
    <ScrollView style={{ maxHeight: 330 }} contentContainerStyle={{ gap: 12, paddingBottom: 6 }} showsVerticalScrollIndicator={false}>
      <T v="bodySm" color={colors.muted}>{starts.length ? 'Times free for ' + minutesLabel(minutes) + '. Times already taken are hidden.'
        : 'Nothing is free for ' + minutesLabel(minutes) + ' on this day. Try another day or a shorter time.'}</T>
      {hours.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {hours.map((hour) => <Chip key={hour} label={(hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM')} tone="raised" selected={hour === hourOf(draft)}
          onPress={() => setDraft(starts.find((at) => hourOf(at) === hour)!)} />)}
      </View>}
      {inHour.length > 0 && <>
        <T v="label" color={colors.muted}>Start at</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {inHour.map((at) => <Chip key={at} label={clock(at)} tone="raised" selected={at === draft} onPress={() => setDraft(at)} />)}
        </View>
      </>}
    </ScrollView>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {allowClear && value !== null && <SecondaryButton label="Clear" tone="danger" style={{ flex: 1 }} onPress={() => { onChange(null); onClose() }} />}
      <PrimaryButton label={chosen ? 'Set ' + relativeDateTime(draft, now) : 'Pick a time'} disabled={!chosen} style={{ flex: 2 }} onPress={() => { onChange(draft); onClose() }} />
    </View>
  </Sheet>
}
