import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { randomUUID } from 'expo-crypto'
import { useStore } from '../../features/store'
import { clock } from '../../ui/format'
import { Card, Empty, IconTile, Inset, Press, Screen, T, type IconName } from '../../ui/kit'
import { neu, radius, type } from '../../ui/theme'

const stamp = (value: number) => new Date(value).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + clock(value)

export default function Notes() {
  const { plan, now, colors, saveNote, toast } = useStore()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const save = () => {
    if (!title.trim() && !body.trim()) return toast('Write something first')
    void saveNote({ id: randomUUID(), title: title.trim(), body, updatedAt: Date.now() }, null).then((ok) => {
      if (ok) { setTitle(''); setBody(''); toast('Note saved') }
    })
  }
  const media = (label: string) => toast(label + ' capture is coming with attachment sync')
  const tool = (icon: IconName, label: string, onPress: () => void, primary = false) =>
    <Press key={label} label={label} onPress={onPress} style={[primary ? neu(colors).primary : neu(colors).raised,
      { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.md }]}>
      <MaterialIcons name={icon} size={20} color={primary ? colors.onPrimary : label === 'Mic' ? colors.primary : colors.ink} />
      <T v="labelSm" color={primary ? colors.onPrimary : label === 'Mic' ? colors.primary : colors.ink}>{label}</T>
    </Press>

  return <Screen tabbar>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <IconTile icon="notebook-edit-outline" size={46} />
      <View style={{ flex: 1 }}>
        <T v="mono" color={colors.muted}>{stamp(now).toUpperCase()}</T>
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
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {tool('mic', 'Mic', () => media('Voice'))}
        {tool('photo-library', 'Gallery', () => media('Gallery'))}
        {tool('photo-camera', 'Camera', () => media('Camera'))}
        {tool('check', 'Save', save, true)}
      </View>
    </Card>

    <T v="label" color={colors.muted}>Recent Notes</T>
    {plan.notes.length ? plan.notes.map((note) => <Press key={note.id} label={note.title || 'Untitled note'}
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}>
      <Card style={{ flexDirection: 'row', gap: 12 }}>
        <IconTile icon="note-text-outline" tint={colors.muted} />
        <View style={{ flex: 1, gap: 3 }}>
          <T v="titleSm" numberOfLines={1}>{note.title || note.body.split('\n')[0] || 'Untitled note'}</T>
          <T v="mono" color={colors.muted}>{stamp(note.updatedAt)}</T>
          {!!note.body && <T v="bodySm" color={colors.muted} numberOfLines={2}>{note.body}</T>}
        </View>
      </Card>
    </Press>) : <Empty icon="note-outline" title="No notes yet" body="Quick thoughts, lists and things to remember will appear here." />}
  </Screen>
}
