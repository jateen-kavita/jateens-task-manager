import { Fragment, useState } from 'react'
import { TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { randomUUID } from 'expo-crypto'
import { useStore } from '../../features/store'
import { clock, salutation } from '../../ui/format'
import { Card, Empty, IconTile, Inset, Press, Screen, T, type IconName } from '../../ui/kit'
import { neu, radius, type } from '../../ui/theme'
import { attachmentLimit, starredFirst, type Attachment } from '../../domain/planner'
import { discard, pickDocuments, pickPhotos, takePhoto } from '../../features/attachments'
import { NoteTaskTag, StarButton } from '../../features/TaskNotes'
import { useNoteDraft } from '../../features/useNoteDraft'
import { AttachmentStrip, useVoiceRecorder } from '../../features/AttachmentBits'
import { mmss } from '../../ui/format'
import { searchNotes } from '../../domain/search'
import { SearchField } from '../../ui/SearchField'

const stamp = (value: number) => new Date(value).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + clock(value)

export default function Notes() {
  const { plan, now, colors, saveNote, setStar, toast, displayName } = useStore()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [attached, setAttached] = useState<Attachment[]>([])
  const [query, setQuery] = useState('')
  const searching = !!query.trim()
  const shown = starredFirst(searching ? searchNotes(plan, query) : plan.notes)
  const starred = shown.filter((note) => note.starred).length
  useNoteDraft('instant', { title, body, attachments: attached }, !!(title.trim() || body.trim() || attached.length), (saved) => {
    setTitle(saved.title)
    setBody(saved.body)
    setAttached(saved.attachments ?? [])
    toast('Your unsaved note is back')
  }, true)
  const add = (items: Attachment[]) => setAttached((list) => [...list, ...items])
  const fail = (error: unknown) => toast(error instanceof Error ? error.message : 'Could not attach that.')
  const voice = useVoiceRecorder((item) => add([item]), toast)
  const room = attachmentLimit.count - attached.length
  const save = () => {
    if (voice.recording) return toast('Stop the recording first')
    if (!title.trim() && !body.trim() && !attached.length) return toast('Write something first')
    const note = { id: randomUUID(), title: title.trim(), body, updatedAt: Date.now(), ...(attached.length ? { attachments: attached } : {}) }
    void saveNote(note, null).then((ok) => {
      if (ok) { setTitle(''); setBody(''); setAttached([]); toast('Note saved') }
    })
  }
  const remove = (id: string) => {
    discard(attached.filter((item) => item.id === id))
    setAttached((list) => list.filter((item) => item.id !== id))
  }
  const tool = (icon: IconName, label: string, onPress: () => void, primary = false) => {
    const tint = primary ? colors.onPrimary : icon === 'stop' ? colors.danger : icon === 'mic' ? colors.primary : colors.ink
    return <Press key={label} label={label} onPress={onPress} style={[primary ? neu(colors).primary : neu(colors).raised,
      { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.md }]}>
      <MaterialIcons name={icon} size={20} color={tint} />
      <T v="labelSm" color={tint}>{label}</T>
    </Press>
  }

  return <Screen tabbar>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile icon="notebook-edit-outline" size={46} />
      <View style={{ flex: 1 }}>
        <T v="label" color={colors.primary} numberOfLines={1}>{salutation(now, displayName)}</T>
        <T v="display">Notes</T>
      </View>
      <View style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 }]}>
        <T v="labelSm" color={colors.primary}>{plan.notes.length} saved</T>
      </View>
    </View>

    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T v="overline" color={colors.primary}>Instant note</T>
        <T v="mono" color={colors.muted}>{stamp(now)}</T>
      </View>
      <Inset style={{ borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10 }}>
        <TextInput value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={colors.faint} maxLength={160}
          accessibilityLabel="Note title" style={[type.titleSm, { color: colors.ink, paddingVertical: 4 }]} />
        <TextInput value={body} onChangeText={setBody} placeholder="Type a quick note…" placeholderTextColor={colors.faint} multiline maxLength={12000}
          accessibilityLabel="Note text" style={[type.body, { color: colors.ink, minHeight: 44, paddingVertical: 4 }]} />
      </Inset>
      <AttachmentStrip items={attached} onRemove={remove} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {tool(voice.recording ? 'stop' : 'mic', voice.recording ? mmss(voice.seconds) : 'Mic', () => {
          if (!voice.recording && room <= 0) return toast('A note can hold ' + attachmentLimit.count + ' attachments')
          void voice.toggle()
        })}
        {tool('photo-library', 'Gallery', () => void pickPhotos(room).then(add, fail))}
        {tool('photo-camera', 'Camera', () => void takePhoto(room).then(add, fail))}
        {tool('picture-as-pdf', 'PDF', () => void pickDocuments(room).then(add, fail))}
        {tool('check', 'Save', save, true)}
      </View>
    </Card>

    {plan.notes.length > 0 && <SearchField value={query} onChange={setQuery} placeholder="Search notes" />}
    {searching && <T v="label" color={colors.muted}>{shown.length ? shown.length + (shown.length === 1 ? ' note' : ' notes') : 'No notes match'}</T>}
    {!searching && starred > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <MaterialIcons name="star" size={17} color={colors.star} />
      <T v="label" color={colors.muted}>Starred · {starred}</T>
    </View>}
    {shown.length ? shown.map((note, i) => <Fragment key={note.id}>
      {!searching && i === starred && <T v="label" color={colors.muted}>{starred ? 'Other notes' : 'Recent Notes'}</T>}
      <Card style={{ flexDirection: 'row', gap: 4, paddingRight: 8 }}>
        <Press label={note.title || 'Untitled note'} style={{ flex: 1, flexDirection: 'row', gap: 12 }}
          onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}>
        <IconTile icon="note-text-outline" tint={colors.muted} />
        <View style={{ flex: 1, gap: 3 }}>
          <T v="titleSm" numberOfLines={1}>{note.title || note.body.split('\n')[0] || note.attachments?.find((item) => item.name)?.name || (note.attachments?.length ? 'Media note' : 'Untitled note')}</T>
          <T v="mono" color={colors.muted}>{stamp(note.updatedAt)}</T>
          {!!note.body && <T v="bodySm" color={colors.muted} numberOfLines={2}>{note.body}</T>}
          <NoteTaskTag note={note} />
          {!!note.attachments?.length && <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
            {(['image', 'audio', 'pdf'] as const).map((kind) => {
              const count = note.attachments!.filter((item) => item.kind === kind).length
              return count ? <View key={kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <MaterialIcons name={kind === 'image' ? 'photo' : kind === 'audio' ? 'mic' : 'picture-as-pdf'} size={14} color={colors.primary} />
                <T v="labelSm" color={colors.primary}>{count}</T>
              </View> : null
            })}
          </View>}
        </View>
        </Press>
        <View style={{ marginTop: -8 }}><StarButton on={!!note.starred} onPress={() => void setStar(note.id, !note.starred)} /></View>
      </Card>
    </Fragment>) : searching ? <T v="bodySm" color={colors.muted}>Try another word. Titles, note text and PDF names are searched.</T>
      : <Empty icon="note-outline" title="No notes yet" body="Quick thoughts, lists and things to remember will appear here." />}
  </Screen>
}
