import { useEffect, useState } from 'react'
import { ScrollView, TextInput, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { MaterialIcons } from '@expo/vector-icons'
import { addDays, dayStart, defaultRevisionDays, minutesBetween, nextGap, revisionLimit, revisionOf, type Revision, type Task } from '../domain/planner'
import { endLabel, minutesLabel, relativeDateTime } from '../ui/format'
import { Chip, Inset, Press, PrimaryButton, SecondaryButton, Sheet, T } from '../ui/kit'
import { lengths } from '../ui/DateTimeSheet'
import { neu, radius, type } from '../ui/theme'
import { useKeyboardOpen } from '../ui/useKeyboardOpen'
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
  const [rows, setRows] = useKept<Revision[]>('revise:' + task.id + task.workAt, () => (count ? [nextGap(task)] : plan.revisionDays?.length ? plan.revisionDays : defaultRevisionDays)
    .map((days) => ({ at: on(days, task.workAt ?? new Date().setHours(9, 0, 0, 0)), minutes: task.minutes })))
  // The one row whose start or end is being changed.
  const [open, setOpen] = useState<{ row: number; what: 'start' | 'end' } | null>(null)
  const [saving, setSaving] = useState(false)
  // While a number is typed the list needs the room.
  const typing = useKeyboardOpen()
  const times = rows.map((row) => row.at)
  const change = (index: number, patch: Partial<Revision>) => setRows(rows.map((row, i) => i === index ? { ...row, ...patch } : row))
  const toggle = (row: number, what: 'start' | 'end') => setOpen(open?.row === row && open.what === what ? null : { row, what })
  const more = () => {
    const last = Math.max(...times), before = Math.max(today, ...times.filter((time) => time < last))
    setRows([...rows, { at: on(Math.min(revisionLimit.days, daysTo(last) + Math.max(1, daysTo(last) - daysTo(before))), last), minutes: rows[times.indexOf(last)].minutes }])
    setOpen(null)
  }
  // Rows are numbered by date, whatever order they were typed in.
  const numberOf = (index: number) => count + 1 + times.filter((time, i) => time < times[index] || (time === times[index] && i < index)).length
  const add = () => {
    setSaving(true)
    void addRevisions(task, rows, count ? undefined : [...new Set(times.map(daysTo))].filter((days) => days > 0).sort((a, b) => a - b)).then((ok) => { setSaving(false); if (ok) closeRevise() })
  }
  return <>
    <View style={{ gap: 2 }}>
      <T v="titleSm" numberOfLines={2}>{topic}</T>
      <T v="bodySm" color={colors.muted}>{count ? 'Revision ' + count + ' is done. ' : ''}After how many days do you want to revise it?</T>
    </View>
    <ScrollView style={{ maxHeight: 400, flexGrow: 0 }} keyboardShouldPersistTaps="handled">
      {rows.map(({ at, minutes }, i) => <View key={i} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 10, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T v="titleSm" style={{ flex: 1 }}>Revision {numberOf(i)}</T>
          <Days label={'revision ' + numberOf(i)} value={daysTo(at)} onChange={(days) => change(i, { at: on(days, at) })} />
          <T v="bodySm" color={colors.muted} style={{ minWidth: 32 }}>{daysTo(at) === 1 ? 'day' : 'days'}</T>
          {rows.length > 1 && <Press label={'Remove revision ' + numberOf(i)} onPress={() => { setRows(rows.filter((_, index) => index !== i)); setOpen(null) }} style={{ padding: 6, marginRight: -6 }}>
            <MaterialIcons name="close" size={18} color={colors.muted} />
          </Press>}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip icon="edit-calendar" tone="raised" label={relativeDateTime(at)} selected={open?.row === i && open.what === 'start'} onPress={() => toggle(i, 'start')} />
          <Chip icon="stop-circle" tone="raised" label={'Ends ' + endLabel(at, at + minutes * 60_000)} selected={open?.row === i && open.what === 'end'} onPress={() => toggle(i, 'end')} />
          <Chip label={minutesLabel(minutes)} />
        </View>
        {open?.row === i && open.what === 'start' && <DateTimePicker value={new Date(at)} mode="datetime" display="spinner" minimumDate={new Date()}
          textColor={colors.ink} themeVariant={colors.scheme} onChange={(_, date) => { if (date) change(i, { at: new Date(date).setSeconds(0, 0) }) }} />}
        {open?.row === i && open.what === 'end' && <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {lengths.map((length) => <Chip key={length} tone="raised" label={minutesLabel(length)} selected={minutes === length} onPress={() => change(i, { minutes: length })} />)}
            {rows.some((row) => row.minutes !== minutes) && <Chip tone="primary" label={minutesLabel(minutes) + ' for all'} onPress={() => setRows(rows.map((row) => ({ ...row, minutes })))} />}
          </View>
          <DateTimePicker value={new Date(at + minutes * 60_000)} mode="datetime" display="spinner" minimumDate={new Date(at + 60_000)} maximumDate={new Date(at + 1440 * 60_000)}
            textColor={colors.ink} themeVariant={colors.scheme} onChange={(_, date) => { if (date) change(i, { minutes: minutesBetween(at, new Date(date).setSeconds(0, 0)) }) }} />
        </>}
      </View>)}
    </ScrollView>
    {!typing && rows.length < revisionLimit.count && <Chip icon="add" tone="raised" label="Add another revision" onPress={more} />}
    <PrimaryButton icon="event-available" disabled={saving} label={times.length === 1 ? 'Add for ' + relativeDateTime(times[0]) : 'Add ' + times.length + ' revisions'} onPress={add} />
    {!typing && <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton label="No revision" style={{ flex: 1 }} onPress={closeRevise} />
      {undo && <SecondaryButton icon="undo" label="Undo tick" style={{ flex: 1 }} onPress={() => { closeRevise(); undo() }} />}
    </View>}
    {!typing && task.repeat && <SecondaryButton compact label="Stop asking for this task" onPress={() => { closeRevise(); void stopAsking(task) }} />}
  </>
}
