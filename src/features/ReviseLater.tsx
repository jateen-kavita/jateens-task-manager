import { useEffect, useState } from 'react'
import { View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { addDays, dayStart, nextGap, revisionOf, type Task } from '../domain/planner'
import { relativeDateTime } from '../ui/format'
import { Chip, PrimaryButton, SecondaryButton, Sheet, T } from '../ui/kit'
import { forgetKept, useKept } from '../ui/useKept'
import { useAppLock } from './LockGate'
import { useStore } from './store'

const gaps = [1, 3, 7, 21]

/** Asked each time a study task is finished: when to revise it next. */
export function ReviseLater() {
  const { revise, closeRevise, lateTask } = useStore()
  const hidden = useAppLock()?.protectedView ?? false
  const next = revise[0]
  useEffect(() => { if (!next) forgetKept('revise:') }, [next])
  return <Sheet visible={!!next && !hidden && !lateTask} onClose={closeRevise} title={next && revisionOf(next.task.title).count ? 'Revise again?' : 'Plan a revision?'}>
    {next && <Choice key={next.task.id + next.task.workAt} task={next.task} undo={next.undo} />}
  </Sheet>
}

function Choice({ task, undo }: { task: Task; undo?: () => void }) {
  const { colors, addRevision, closeRevise, stopAsking } = useStore()
  const [today] = useState(() => dayStart(Date.now()))
  // The same time of day as the topic itself, or 9 AM when it had none.
  const timed = new Date(task.workAt ?? new Date().setHours(9, 0, 0, 0))
  const on = (days: number) => new Date(addDays(today, days)).setHours(timed.getHours(), timed.getMinutes(), 0, 0)
  const suggested = nextGap(task)
  const [at, setAt] = useKept('revise:' + task.id + task.workAt, () => on(suggested))
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const { count, topic } = revisionOf(task.title)
  const add = () => { setSaving(true); void addRevision(task, at).then((ok) => { setSaving(false); if (ok) closeRevise() }) }
  return <>
    <View style={{ gap: 2 }}>
      <T v="titleSm" numberOfLines={2}>{topic}</T>
      <T v="bodySm" color={colors.muted}>{count ? 'Revision ' + count + ' is done.' : 'Done.'} When should revision {count + 1} be?</T>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {gaps.map((days) => <Chip key={days} tone="raised" selected={at === on(days)} onPress={() => { setAt(on(days)); setPicking(false) }}
        label={(days === 1 ? 'Tomorrow' : 'In ' + days + ' days') + (days === suggested ? ' · suggested' : '')} />)}
      <Chip icon="edit-calendar" tone="raised" label="Pick a time" selected={picking} onPress={() => setPicking(!picking)} />
    </View>
    {picking && <DateTimePicker value={new Date(at)} mode="datetime" display="spinner" minuteInterval={5} minimumDate={new Date()}
      textColor={colors.ink} themeVariant={colors.scheme} onChange={(_, date) => { if (date) setAt(new Date(date).setSeconds(0, 0)) }} />}
    <PrimaryButton icon="event-available" disabled={saving} label={'Add for ' + relativeDateTime(at)} onPress={add} />
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton label="No revision" style={{ flex: 1 }} onPress={closeRevise} />
      {undo && <SecondaryButton icon="undo" label="Undo tick" style={{ flex: 1 }} onPress={() => { closeRevise(); undo() }} />}
    </View>
    {task.repeat && <SecondaryButton compact label="Stop asking for this task" onPress={() => { closeRevise(); void stopAsking(task) }} />}
  </>
}
