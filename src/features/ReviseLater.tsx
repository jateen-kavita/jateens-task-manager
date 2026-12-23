import { useEffect, useState } from 'react'
import { ScrollView, TextInput, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { MaterialIcons } from '@expo/vector-icons'
import { addDays, dayStart, defaultRevisionDays, nextGap, revisionLimit, revisionOf, type Task } from '../domain/planner'
import { relativeDateTime } from '../ui/format'
import { Chip, Inset, Press, PrimaryButton, SecondaryButton, Sheet, T } from '../ui/kit'
import { neu, radius, type } from '../ui/theme'
import { forgetKept, useKept } from '../ui/useKept'
import { useAppLock } from './LockGate'
import { useStore } from './store'

/** Asked when a study task is finished: on which days to revise it. */
export function ReviseLater() {
  const { revise, closeRevise, lateTask } = useStore()
  const hidden = useAppLock()?.protectedView ?? false
  const next = revise[0]
  useEffect(() => { if (!next) forgetKept('revise:') }, [next])
  return <Sheet visible={!!next && !hidden && !lateTask} onClose={closeRevise} title={next && revisionOf(next.task.title).count ? 'Revise again?' : 'Plan your revisions'}>
    {next && <Choice key={next.task.id + next.task.workAt} task={next.task} undo={next.undo} />}
  </Sheet>
}

/** "after 10 days", typed or stepped through. */
function Days({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const { colors } = useStore()
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(String(value)) }, [value])
  const ok = (days: number) => days >= 1 && days <= revisionLimit.days
  const button = (icon: 'remove' | 'add', name: string, next: number) => <Press label={name + label} haptic="select" disabled={!ok(next)} onPress={() => onChange(next)}
    style={[neu(colors).raised, { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }]}>
    <MaterialIcons name={icon} size={20} color={ok(next) ? colors.primary : colors.faint} />
  </Press>
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    {button('remove', 'Earlier, ', value - 1)}
    <Inset style={{ borderRadius: radius.full, paddingHorizontal: 6, minHeight: 36, justifyContent: 'center' }}>
      <TextInput value={text} onChangeText={(next) => { const digits = next.replace(/\D/g, ''); setText(digits); if (ok(Number(digits))) onChange(Number(digits)) }}
        onBlur={() => setText(String(value))} keyboardType="number-pad" selectTextOnFocus maxLength={3} accessibilityLabel={'Days until ' + label}
        style={[type.titleSm, { color: colors.ink, width: 36, textAlign: 'center', paddingVertical: 0 }]} />
    </Inset>
    {button('add', 'Later, ', value + 1)}
  </View>
}

function Choice({ task, undo }: { task: Task; undo?: () => void }) {
  const { plan, colors, addRevisions, closeRevise, stopAsking } = useStore()
  const [today] = useState(() => dayStart(Date.now()))
  const { count, topic } = revisionOf(task.title)
  // The same time of day as the topic itself, or 9 AM when it had none.
  const on = (days: number, like: number) => { const time = new Date(like); return new Date(addDays(today, days)).setHours(time.getHours(), time.getMinutes(), 0, 0) }
  const daysTo = (at: number) => Math.round((dayStart(at) - today) / 86_400_000)
  const [times, setTimes] = useKept('revise:' + task.id + task.workAt, () => (count ? [nextGap(task)] : plan.revisionDays?.length ? plan.revisionDays : defaultRevisionDays)
    .map((days) => on(days, task.workAt ?? new Date().setHours(9, 0, 0, 0))))
  const [picking, setPicking] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const change = (index: number, at: number) => setTimes(times.map((time, i) => i === index ? at : time))
  const more = () => {
    const last = Math.max(...times), before = Math.max(today, ...times.filter((time) => time < last))
    setTimes([...times, on(Math.min(revisionLimit.days, daysTo(last) + Math.max(1, daysTo(last) - daysTo(before))), last)])
    setPicking(null)
  }
  // Rows are numbered by date, whatever order they were typed in.
  const numberOf = (index: number) => count + 1 + times.filter((time, i) => time < times[index] || (time === times[index] && i < index)).length
  const add = () => {
    setSaving(true)
    void addRevisions(task, times, count ? undefined : [...new Set(times.map(daysTo))].filter((days) => days > 0).sort((a, b) => a - b)).then((ok) => { setSaving(false); if (ok) closeRevise() })
  }
  return <>
    <View style={{ gap: 2 }}>
      <T v="titleSm" numberOfLines={2}>{topic}</T>
      <T v="bodySm" color={colors.muted}>{count ? 'Revision ' + count + ' is done. ' : ''}After how many days do you want to revise it?</T>
    </View>
    <ScrollView style={{ maxHeight: 400, flexGrow: 0 }} keyboardShouldPersistTaps="handled">
      {times.map((at, i) => <View key={i} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Press label={'Change the time of revision ' + numberOf(i)} haptic="select" onPress={() => setPicking(picking === i ? null : i)} style={{ flex: 1, gap: 2 }}>
            <T v="titleSm">Revision {numberOf(i)}</T>
            <T v="bodySm" color={colors.primary}>{relativeDateTime(at)}</T>
          </Press>
          <Days label={'revision ' + numberOf(i)} value={daysTo(at)} onChange={(days) => change(i, on(days, at))} />
          {times.length > 1 && <Press label={'Remove revision ' + numberOf(i)} onPress={() => { setTimes(times.filter((_, index) => index !== i)); setPicking(null) }} style={{ padding: 6, marginRight: -6 }}>
            <MaterialIcons name="close" size={18} color={colors.muted} />
          </Press>}
        </View>
        {picking === i && <DateTimePicker value={new Date(at)} mode="datetime" display="spinner" minuteInterval={5} minimumDate={new Date()}
          textColor={colors.ink} themeVariant={colors.scheme} onChange={(_, date) => { if (date) change(i, new Date(date).setSeconds(0, 0)) }} />}
      </View>)}
    </ScrollView>
    {times.length < revisionLimit.count && <Chip icon="add" tone="raised" label="Add another revision" onPress={more} />}
    <PrimaryButton icon="event-available" disabled={saving} label={times.length === 1 ? 'Add for ' + relativeDateTime(times[0]) : 'Add ' + times.length + ' revisions'} onPress={add} />
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton label="No revision" style={{ flex: 1 }} onPress={closeRevise} />
      {undo && <SecondaryButton icon="undo" label="Undo tick" style={{ flex: 1 }} onPress={() => { closeRevise(); undo() }} />}
    </View>
    {task.repeat && <SecondaryButton compact label="Stop asking for this task" onPress={() => { closeRevise(); void stopAsking(task) }} />}
  </>
}
