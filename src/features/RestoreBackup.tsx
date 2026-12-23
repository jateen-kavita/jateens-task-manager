import { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, View } from 'react-native'
import { missingFrom, restoreMissing, type Note, type Task } from '../domain/planner'
import { Chip, PrimaryButton, Sheet, T } from '../ui/kit'
import { uploadAgain } from './attachments'
import { useStore } from './store'

type Saved = { tasks: Task[]; notes: Note[] }
const dayText = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')

/** Brings back tasks and notes from a nightly backup. Only what is missing now is added; nothing is overwritten. */
export function RestoreBackup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return <Sheet visible={visible} onClose={onClose} title="Restore from backup">{visible && <Choose onClose={onClose} />}</Sheet>
}

function Choose({ onClose }: { onClose: () => void }) {
  const { cloud, plan, colors, run, toast } = useStore()
  const [days, setDays] = useState<string[] | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [message, setMessage] = useState('')
  const { backupDays, backup } = cloud
  useEffect(() => { void backupDays().then(setDays, () => { setDays([]); setMessage('Could not load the backups. Check your connection.') }) }, [backupDays])
  const pick = (next: string) => {
    setDay(next); setSaved(null); setMessage('')
    void backup(next).then(setSaved, () => { setDay(null); setMessage('Could not open that backup. Please try again.') })
  }
  const missing = saved && missingFrom(plan, saved)
  const total = missing ? missing.tasks.length + missing.notes.length : 0
  const restore = () => void run((latest) => { uploadAgain(missing!.notes.flatMap((note) => note.attachments ?? [])); return restoreMissing(latest, saved!) }, 'created')
    .then((ok) => { if (ok) { toast('Brought back ' + count(total, 'item')); onClose() } })
  return <>
    <T v="bodySm" color={colors.muted}>Pick a day. Only tasks and notes that are missing now are added; nothing you have is changed.</T>
    {days === null ? <ActivityIndicator color={colors.primary} /> : days.length ? <ScrollView style={{ maxHeight: 220, flexGrow: 0 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 }}>
        {days.map((item) => <Chip key={item} tone="raised" label={dayText(item)} selected={day === item} onPress={() => pick(item)} />)}
      </View>
    </ScrollView> : !message && <T v="bodySm">There is no backup yet. The first one is made tonight.</T>}
    {!!message && <T v="bodySm" color={colors.danger}>{message}</T>}
    {day && !saved && <ActivityIndicator color={colors.primary} />}
    {missing && <T v="titleSm">{total ? count(missing.tasks.length, 'task') + ' and ' + count(missing.notes.length, 'note') + ' from ' + dayText(day!) + ' are missing now.' : 'Nothing from ' + dayText(day!) + ' is missing.'}</T>}
    {total > 0 && <PrimaryButton icon="restore" label={'Bring back ' + count(total, 'item')} onPress={restore} />}
  </>
}
