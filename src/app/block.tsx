import { useState } from 'react'
import { Alert, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { randomUUID } from 'expo-crypto'
import { MaterialIcons } from '@expo/vector-icons'
import { useStore } from '../features/store'
import { DateTimeSheet } from '../ui/DateTimeSheet'
import { relativeDateTime } from '../ui/format'
import { Card, Chip, Field, NavHeader, PrimaryButton, Row, Screen, SecondaryButton, T } from '../ui/kit'

const quick = ['Meeting', 'Commute', 'Lunch', 'Dinner', 'Gym', 'Class']

export default function BlockEditor() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>()
  const { plan, now, colors, saveBlock, deleteBlock, toast } = useStore()
  const [original] = useState(() => plan.blocks.find((block) => block.id === id) ?? null)
  const defaultStart = (() => {
    const base = Number(day) > 0 ? new Date(Number(day)) : new Date()
    if (Number(day) > 0 && base.toDateString() !== new Date().toDateString()) return base.setHours(9, 0, 0, 0)
    base.setMinutes(0, 0, 0)
    return base.getTime() + 3_600_000
  })()
  const [title, setTitle] = useState(original?.title ?? '')
  const [start, setStart] = useState(original?.start ?? defaultStart)
  const [end, setEnd] = useState(original?.end ?? defaultStart + 3_600_000)
  const [picker, setPicker] = useState<'start' | 'end' | null>(null)

  const save = () => {
    if (!title.trim()) return toast('Name this block')
    if (end <= start) return toast('End must be after start')
    void saveBlock({ id: original?.id ?? randomUUID(), title: title.trim().slice(0, 160), start, end })
      .then((ok) => { if (ok) { toast('Busy block saved'); router.back() } })
  }

  return <Screen header={<NavHeader title={original ? 'Busy Block' : 'New Busy Block'} back="Cancel" />}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <MaterialIcons name="lock-outline" size={18} color={colors.muted} />
      <T v="bodySm" color={colors.muted} style={{ flex: 1 }}>Busy blocks reduce the time Now suggests for tasks. They sync to your account.</T>
    </View>
    <Field label="Title" value={title} onChangeText={setTitle} placeholder="Team sync" maxLength={160} autoFocus={!original} />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {quick.map((label) => <Chip key={label} label={label} tone="raised" selected={title === label} onPress={() => setTitle(label)} />)}
    </View>
    <Card style={{ paddingVertical: 6 }}>
      <Row icon="play-circle-outline" label="Starts" value={relativeDateTime(start, now)} onPress={() => setPicker('start')} />
      <Row icon="stop-circle" label="Ends" value={relativeDateTime(end, now)} onPress={() => setPicker('end')} last />
    </Card>
    <PrimaryButton label="Save block" onPress={save} />
    {original && <SecondaryButton label="Delete block" icon="delete-outline" tone="danger" onPress={() => Alert.alert('Delete this block?', original.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteBlock(original.id).then((ok) => { if (ok) router.back() }) }])} />}
    <DateTimeSheet visible={picker === 'start'} title="Starts" value={start} allowClear={false} onClose={() => setPicker(null)}
      onChange={(value) => { if (value) { setEnd(value + Math.max(15 * 60_000, end - start)); setStart(value) } }} />
    <DateTimeSheet visible={picker === 'end'} title="Ends" value={end} allowClear={false} minimum={start} onClose={() => setPicker(null)}
      onChange={(value) => { if (value) setEnd(value) }} />
  </Screen>
}
