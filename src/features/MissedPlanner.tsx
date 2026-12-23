import { useEffect, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { fitMissed, missedWork, type Missed } from '../domain/planner'
import { minutesLabel, relativeDateTime } from '../ui/format'
import { Card, IconTile, Press, PrimaryButton, SecondaryButton, Sheet, T, Tick } from '../ui/kit'
import { forgetKept, useKept } from '../ui/useKept'
import { useAppLock } from './LockGate'
import { useStore } from './store'
import { TaskTile } from './TaskBits'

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
      <T v="bodySm" color={colors.muted}>Move to your next free time</T>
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
  const times = fitMissed(plan, chosen, stamp)
  const moves = chosen.flatMap((item, i) => times[i] === null ? [] : [{ task: item.task, at: item.at, to: times[i]! }])
  const apply = () => {
    setSaving(true)
    void planMissed(moves).then((ok) => { setSaving(false); if (ok) setPlanning(false) })
  }
  return <>
    <ScrollView style={{ maxHeight: 380, flexGrow: 0 }}>
      {items.map((item, i) => {
        const on = isOn(item), time = on ? times[chosen.indexOf(item)] : null
        return <Press key={keyOf(item)} role="checkbox" selected={on} haptic="select" label={item.task.title}
          onPress={() => setFlipped({ ...flipped, [keyOf(item)]: !flipped[keyOf(item)] })}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i === items.length - 1 ? 0 : 1, borderBottomColor: colors.line }}>
            <TaskTile task={item.task} size={40} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="titleSm" numberOfLines={2}>{item.task.title}</T>
              <T v="bodySm" color={colors.muted}>{relativeDateTime(item.at, stamp)} · {minutesLabel(item.task.minutes)}</T>
              <T v="bodySm" color={!on ? colors.muted : time === null ? colors.danger : colors.primary}>
                {!on ? (item.optional ? 'Has its own turn today' : 'Stays missed') : time === null ? 'No free time in the next 7 days' : '→ ' + relativeDateTime(time, stamp)}</T>
              {time !== null && item.task.dueAt !== null && time + item.task.minutes * 60_000 > item.task.dueAt && <T v="bodySm" color={colors.danger}>After its deadline, {relativeDateTime(item.task.dueAt, stamp)}</T>}
            </View>
            <Tick on={on} />
          </View>
        </Press>
      })}
    </ScrollView>
    {!items.length && <T v="bodySm" color={colors.muted}>Nothing left to plan.</T>}
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton label="Cancel" style={{ flex: 1 }} onPress={() => setPlanning(false)} />
      <PrimaryButton label={moves.length ? 'Move ' + moves.length + (moves.length === 1 ? ' task' : ' tasks') : 'Nothing to move'} disabled={!moves.length || saving} style={{ flex: 2 }} onPress={apply} />
    </View>
  </>
}
