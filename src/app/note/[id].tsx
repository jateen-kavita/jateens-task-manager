import { useRef, useState } from 'react'
import { Alert, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { randomUUID } from 'expo-crypto'
import { useStore } from '../../features/store'
import { clock, shortDate } from '../../ui/format'
import { Card, Inset, NavHeader, Press, Screen, SecondaryButton, T } from '../../ui/kit'
import { neu, radius, type } from '../../ui/theme'
import type { Note } from '../../domain/planner'

export default function NoteEditor() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { plan, colors, saveNote, deleteNote, toast } = useStore()
  const [original] = useState<Note | null>(() => plan.notes.find((note) => note.id === id) ?? null)
  const [draft, setDraft] = useState<Note>(() => original ?? { id: randomUUID(), title: '', body: '', updatedAt: Date.now() })
  const leaving = useRef(false)
  const dirty = draft.title !== (original?.title ?? '') || draft.body !== (original?.body ?? '')

  const save = () => {
    if (!draft.title.trim() && !draft.body.trim()) return toast('Write something first')
    void saveNote(draft, original).then((ok) => { if (ok) { leaving.current = true; toast('Note saved'); router.back() } })
  }
  const close = () => {
    if (!dirty || leaving.current) return router.back()
    Alert.alert('Discard changes?', 'Your saved note stays as it was.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { leaving.current = true; router.back() } }])
  }

  return <Screen header={<NavHeader title={original ? 'Note' : 'New Note'} back="Cancel" onBack={close}
    right={<Press label="Save" onPress={save} disabled={!dirty} style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 16, minHeight: 38, justifyContent: 'center' }]}>
      <T v="label" color={colors.primary}>Save</T></Press>} />}>
    {original && <T v="mono" color={colors.muted}>Edited {shortDate(original.updatedAt)} · {clock(original.updatedAt)}</T>}
    <Card style={{ gap: 12 }}>
      <TextInput value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} placeholder="Title" autoFocus={!original}
        placeholderTextColor={colors.faint} maxLength={160} accessibilityLabel="Note title" style={[type.headline, { color: colors.ink }]} />
      <Inset style={{ borderRadius: radius.lg, padding: 14 }}>
        <TextInput value={draft.body} onChangeText={(body) => setDraft({ ...draft, body })} placeholder="Write something…" multiline
          placeholderTextColor={colors.faint} maxLength={12000} accessibilityLabel="Note text"
          style={[type.body, { color: colors.ink, minHeight: 240, textAlignVertical: 'top' }]} />
      </Inset>
      <T v="labelSm" color={colors.faint} style={{ textAlign: 'right' }}>{draft.body.length.toLocaleString()} / 12,000</T>
    </Card>
    {original && <View>
      <SecondaryButton label="Delete note" icon="delete-outline" tone="danger" onPress={() => Alert.alert('Delete this note?', original.title, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deleteNote(original.id).then((ok) => {
          if (ok) { leaving.current = true; toast('Note deleted'); router.back() } }) }])} />
    </View>}
  </Screen>
}
