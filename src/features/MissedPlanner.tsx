import { useEffect, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { fitMissed, missedWork, plannedAt, type Missed } from '../domain/planner'
import { minutesLabel, relativeDateTime } from '../ui/format'
import { Card, Chip, IconTile, Press, PrimaryButton, SecondaryButton, Sheet, T, Tick } from '../ui/kit'
import { forgetKept, useKept } from '../ui/useKept'
import { useAppLock } from './LockGate'
import { useStore } from './store'
import { TaskTile } from './TaskBits'

const nextHour = (now: number) => new Date(now).setMinutes(60, 0, 0)
const keyOf = (item: Missed) => item.task.id + '@' + item.at

/** Offers to plan everything that was missed; nothing is shown when there is nothing to plan. */
export function MissedCard() {
  const { plan, now, colors, setPlanning } = useStore()
  const count = useMemo(() => missedWork(plan, now).length, [plan, now])
  if (!count) return null
  return <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
    <IconTile size={40} icon="calendar-refresh-outline" />
    <View style={{ flex: 1 }}>
      <T v="titleSm">{count} missed {count === 1 ? 'task' : 'tasks'}</T>
      <T v="bodySm" color={colors.muted}>Choose when to do them</T>
    </View>
    <PrimaryButton compact label="Plan" onPress={() => setPlanning(true)} />
  </Card>
}

/** Shows where each missed task would go before anything moves. */
export function MissedPlanner() {
  const { planning, setPlanning } = useStore()
  useEffect(() => { if (!planning) forgetKept('missed:') }, [planning])
  const hidden = useAppLock()?.protectedView ?? false
  return <Sheet visible={planning && !hidden} onClose={() => setPlanning(false)} title="Plan missed work">
    {planning && <Choices />}
  </Sheet>
}

function Choices() {
  const { plan, colors, planMissed, setPlanning } = useStore()
  // The times stay as shown while this is open.
  const [stamp] = useKept('missed:stamp', Date.now)
  const items = useMemo(() => missedWork(plan, stamp), [plan, stamp])
  const [flipped, setFlipped] = useKept<Record<string, boolean>>('missed:flipped', () => ({}))
  const [saving, setSaving] = useState(false)
  const isOn = (item: Missed) => item.optional === !!flipped[keyOf(item)]
  const chosen = items.filter(isOn)
  // Times the person chose; the others are fitted around them.
  const [picked, setPicked] = useKept<Record<string, number>>('missed:picked', () => ({}))
  const [open, setOpen] = useState<string | null>(null)
  const times = fitMissed(plan, chosen, stamp, chosen.map((item) => picked[keyOf(item)]))
  const moves = chosen.flatMap((item, i) => times[i] === null ? [] : [{ task: item.task, at: item.at, to: times[i]! }])
  /** What a chosen time overlaps with: something planned, or another missed task in this list. */
  const clashOf = (item: Missed) => {
    const at = picked[keyOf(item)]
    if (at === undefined) return null
    const others = moves.filter((move) => move.task !== item.task).map(({ task, to }) => ({ ...task, workAt: to, repeat: undefined }))
    return plannedAt({ ...plan, tasks: [...plan.tasks, ...others] }, at, item.task.minutes)
  }
  const dropPick = (key: string) => { const { [key]: _, ...rest } = picked; setPicked(rest); setOpen(null) }
  const apply = () => {
    setSaving(true)
    void planMissed(moves).then((ok) => { setSaving(false); if (ok) setPlanning(false) })
  }
  return <>
    <ScrollView style={{ maxHeight: 440, flexGrow: 0 }}>
      {items.map((item, i) => {
        const on = isOn(item), time = on ? times[chosen.indexOf(item)] : null
        const key = keyOf(item), clash = on ? clashOf(item) : null, last = i === items.length - 1
        return <View key={key} style={{ borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
          <Press role="checkbox" selected={on} haptic="select" label={item.task.title}
          onPress={() => { setFlipped({ ...flipped, [key]: !flipped[key] }); if (open === key) setOpen(null) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, paddingBottom: on ? 6 : 12 }}>
            <TaskTile task={item.task} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="titleSm" numberOfLines={2}>{item.task.title}</T>
              <T v="bodySm" color={colors.muted}>{relativeDateTime(item.at, stamp)} · {minutesLabel(item.task.minutes)}</T>
              {!on && <T v="bodySm" color={colors.muted}>{item.optional ? 'Has its own turn today' : 'Stays missed'}</T>}
              {on && time === null && <T v="bodySm" color={colors.danger}>No free time in the next 7 days</T>}
              {time !== null && item.task.dueAt !== null && time + item.task.minutes * 60_000 > item.task.dueAt && <T v="bodySm" color={colors.danger}>After its deadline, {relativeDateTime(item.task.dueAt, stamp)}</T>}
            </View>
            <Tick on={on} />
          </View>
        </Press>
        {on && <View style={{ paddingLeft: 52, paddingBottom: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip icon="edit-calendar" tone="raised" selected={open === key} label={time === null ? 'Pick a time' : relativeDateTime(time, stamp)}
              onPress={() => { if (open !== key && time === null) setPicked({ ...picked, [key]: nextHour(Date.now()) }); setOpen(open === key ? null : key) }} />
            {picked[key] !== undefined && <Chip icon="auto-awesome" tone="raised" label="Next free time" onPress={() => dropPick(key)} />}
          </View>
          {clash && <T v="bodySm" color={colors.warning}>Overlaps with {clash}</T>}
        </View>}
        {on && open === key && time !== null && <DateTimePicker value={new Date(time)} mode="datetime" display="spinner" minuteInterval={5} minimumDate={new Date()}
          textColor={colors.ink} themeVariant={colors.scheme} onChange={(_, date) => { if (date) setPicked({ ...picked, [key]: new Date(date).setSeconds(0, 0) }) }} />}
        </View>
      })}
    </ScrollView>
    {!items.length && <T v="bodySm" color={colors.muted}>Nothing left to plan.</T>}
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton label="Cancel" style={{ flex: 1 }} onPress={() => setPlanning(false)} />
      <PrimaryButton label={moves.length ? 'Move ' + moves.length + (moves.length === 1 ? ' task' : ' tasks') : 'Nothing to move'} disabled={!moves.length || saving} style={{ flex: 2 }} onPress={apply} />
    </View>
  </>
}
