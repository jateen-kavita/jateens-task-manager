import { useState } from 'react'
import { Alert, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { randomUUID } from 'expo-crypto'
import { useStore } from '../../features/store'
import { clock, shortDate } from '../../ui/format'
import { Card, Chip, Inset, NavHeader, Press, Screen, SecondaryButton, T, useDiscardGuard } from '../../ui/kit'
import { neu, radius, type } from '../../ui/theme'
import { attachmentLimit, noteLinkLimit, noteTasks, starNote, withTasks, type Attachment, type Note } from '../../domain/planner'
import { discard, pickDocuments, pickPhotos, takePhoto } from '../../features/attachments'
import { LinkTasks } from '../../features/LinkSheets'
import { StarButton, TaskTag } from '../../features/TaskNotes'
import { useNoteDraft } from '../../features/useNoteDraft'
import { AttachmentStrip, useVoiceRecorder } from '../../features/AttachmentBits'
import { mmss } from '../../ui/format'
import { MaterialIcons } from '@expo/vector-icons'
import type { IconName } from '../../ui/kit'

export default function NoteEditor() {
  const { id, task: taskId } = useLocalSearchParams<{ id: string; task?: string }>()
  const { plan, colors, saveNote, setStar, deleteNote, toast } = useStore()
  const [original] = useState<Note | null>(() => plan.notes.find((note) => note.id === id) ?? null)
  const [draft, setDraft] = useState<Note>(() => original ?? { id: randomUUID(), title: '', body: '', updatedAt: Date.now(), ...(taskId ? { taskId } : {}) })
  const files = draft.attachments ?? []
  const dirty = draft.title !== (original?.title ?? '') || draft.body !== (original?.body ?? '') || (!!original && noteTasks(draft).join() !== noteTasks(original).join())
    || files.map((item) => item.id).join() !== (original?.attachments ?? []).map((item) => item.id).join()
  useNoteDraft(original?.id ?? 'new' + (taskId ?? ''), { ...draft, links: noteTasks(draft) }, dirty, ({ links, ...saved }) => {
    setDraft((note) => withTasks({ ...note, ...saved }, links ?? noteTasks(note)))
    toast('Your unsaved changes are back')
  })
  const add = (items: Attachment[]) => setDraft((note) => ({ ...note, attachments: [...(note.attachments ?? []), ...items] }))
  const fail = (error: unknown) => toast(error instanceof Error ? error.message : 'Could not attach that.')
  const voice = useVoiceRecorder((item) => add([item]), toast)
  const guard = useDiscardGuard(dirty || voice.recording, voice.recording ? 'You are still recording. Leaving now loses this recording.' : 'Your saved note stays as it was.')
  const room = attachmentLimit.count - files.length
  const remove = (id: string) => setDraft((note) => ({ ...note, attachments: (note.attachments ?? []).filter((item) => item.id !== id) }))

  const save = () => {
    if (voice.recording) return toast('Stop the recording first')
    if (!draft.title.trim() && !draft.body.trim() && !files.length) return toast('Write something first')
    void saveNote(draft, original).then((ok) => {
      if (!ok) return
      const kept = new Set(files.map((item) => item.id))
      discard((original?.attachments ?? []).filter((item) => !kept.has(item.id)))
      toast('Note saved')
      guard.leave()
    })
  }
  const tool = (icon: IconName, label: string, onPress: () => void) => {
    const tint = icon === 'stop' ? colors.danger : colors.primary
    return <Press key={label} label={label} onPress={onPress} style={[neu(colors).raised,
      { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.md }]}>
      <MaterialIcons name={icon} size={20} color={tint} />
      <T v="labelSm" color={tint}>{label}</T>
    </Press>
  }
  const close = () => router.back()
  // On a saved note the star counts at once, like in the list; a new note takes it along when it is saved.
  const starred = !!(original ? plan.notes.find((note) => note.id === original.id) : draft)?.starred
  const star = () => original ? void setStar(original.id, !starred) : setDraft((note) => starNote(note, !note.starred))
  const ids = noteTasks(draft)
  const linked = plan.tasks.filter((task) => ids.includes(task.id))
  const [linking, setLinking] = useState(false)

  return <Screen header={<NavHeader title={original ? 'Note' : 'New Note'} back="Cancel" onBack={close}
    rightWidth={124} right={<View style={{ flexDirection: 'row', alignItems: 'center' }}><StarButton on={starred} onPress={star} /><Press label="Save" onPress={save} disabled={!dirty} style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 16, minHeight: 38, justifyContent: 'center' }]}>
      <T v="label" color={colors.primary}>Save</T></Press></View>} />}>
    {original && <T v="mono" color={colors.muted}>Edited {shortDate(original.updatedAt)} · {clock(original.updatedAt)}</T>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      {linked.map((task) => <TaskTag key={task.id} task={task} onRemove={() => setDraft((note) => withTasks(note, noteTasks(note).filter((id) => id !== task.id)))} />)}
      <Chip icon="link" tone="raised" label={linked.length ? 'Link more' : 'Link to a task'} onPress={() => setLinking(true)} />
    </View>
    <LinkTasks visible={linking} ids={ids} onClose={() => setLinking(false)} onChange={(next) => next.length > noteLinkLimit ? toast('A note can be linked to ' + noteLinkLimit + ' tasks') : setDraft((note) => withTasks(note, next))} />
    <Card style={{ gap: 12 }}>
      <TextInput value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} placeholder="Title" autoFocus={!original}
        placeholderTextColor={colors.faint} maxLength={160} accessibilityLabel="Note title" style={[type.headline, { color: colors.ink }]} />
      <Inset style={{ borderRadius: radius.lg, padding: 14 }}>
        <TextInput value={draft.body} onChangeText={(body) => setDraft({ ...draft, body })} placeholder="Write something…" multiline
          placeholderTextColor={colors.faint} maxLength={12000} accessibilityLabel="Note text"
          style={[type.body, { color: colors.ink, minHeight: 240, textAlignVertical: 'top' }]} />
      </Inset>
      <T v="labelSm" color={colors.faint} style={{ textAlign: 'right' }}>{draft.body.length.toLocaleString()} / 12,000</T>
      <AttachmentStrip items={files} onRemove={remove} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {tool(voice.recording ? 'stop' : 'mic', voice.recording ? mmss(voice.seconds) : 'Record', () => {
          if (!voice.recording && room <= 0) return toast('A note can hold ' + attachmentLimit.count + ' attachments')
          void voice.toggle()
        })}
        {tool('photo-library', 'Gallery', () => void pickPhotos(room).then(add, fail))}
        {tool('photo-camera', 'Camera', () => void takePhoto(room).then(add, fail))}
        {tool('picture-as-pdf', 'PDF', () => void pickDocuments(room).then(add, fail))}
      </View>
    </Card>
    {original && <View>
      <SecondaryButton label="Delete note" icon="delete-outline" tone="danger" onPress={() => Alert.alert('Delete this note?', original.title, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deleteNote(original.id).then((ok) => {
          if (ok) guard.leave() }) }])} />
    </View>}
  </Screen>
}
