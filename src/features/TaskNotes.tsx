import { useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { noteTaskId, notesOf, noteTasks, type Note, type Task } from '../domain/planner'
import { clock, relativeDay } from '../ui/format'
import { Card, Press, T } from '../ui/kit'
import { neu, radius } from '../ui/theme'
import { AttachmentStrip } from './AttachmentBits'
import { LinkNotes, noteTitle } from './LinkSheets'
import { openTask, useTint } from './TaskBits'
import { useStore } from './store'

/** A task's notes in its details and focus session, with their photos, and buttons to write a new one or link saved ones. */
export function TaskNotes({ task }: { task: Task }) {
  const { plan, now, colors } = useStore()
  const [linking, setLinking] = useState(false)
  const notes = notesOf(plan, task)
  const button = (icon: 'add' | 'link', label: string, onPress: () => void) => <Press label={label} onPress={onPress}
    style={[neu(colors).raised, { flex: 1, borderRadius: radius.full, paddingHorizontal: 12, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }]}>
    <MaterialIcons name={icon} size={18} color={colors.primary} />
    <T v="label" color={colors.primary}>{label}</T>
  </Press>
  return <Card style={{ gap: 4 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 4 }}>
      <MaterialIcons name="sticky-note-2" size={18} color={colors.primary} />
      <T v="titleSm" style={{ flex: 1 }}>Notes{notes.length ? ' · ' + notes.length : ''}</T>
    </View>
    {notes.map((note) => <View key={note.id} style={{ borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <Press label={noteTitle(note)} haptic="select" onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {note.starred && <MaterialIcons name="star" size={15} color={colors.star} accessibilityLabel="Starred" />}
            <T v="titleSm" numberOfLines={1} style={{ flexShrink: 1 }}>{noteTitle(note)}</T>
          </View>
          <T v="mono" color={colors.muted}>{relativeDay(note.updatedAt, now)}, {clock(note.updatedAt)}</T>
          {!!note.title && !!note.body.trim() && <T v="bodySm" color={colors.muted} numberOfLines={1}>{note.body.trim().replace(/\s+/g, ' ')}</T>}
        </View>
        <MaterialIcons name="chevron-right" size={20} color={colors.faint} />
      </Press>
      {!!note.attachments?.length && <View style={{ marginTop: -6, paddingBottom: 4 }}><AttachmentStrip items={note.attachments} /></View>}
    </View>)}
    {!notes.length && <T v="bodySm" color={colors.muted}>Write a note for this task, or link one you already saved.</T>}
    <View style={{ flexDirection: 'row', gap: 10, paddingTop: 10 }}>
      {button('add', 'Add note', () => router.push({ pathname: '/note/[id]', params: { id: 'new', task: noteTaskId(plan.tasks, task) } }))}
      {button('link', 'Link a note', () => setLinking(true))}
    </View>
    <LinkNotes task={task} visible={linking} onClose={() => setLinking(false)} />
  </Card>
}

/** The task a note belongs to, in the task's colour. Tapping opens the task; with `onRemove` it can be unlinked. */
export function TaskTag({ task, onRemove }: { task: Task; onRemove?: () => void }) {
  const tint = useTint(task)
  return <View style={{ alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', backgroundColor: tint.soft, borderRadius: radius.full }}>
    <Press label={'Open task ' + task.title} haptic="select" onPress={() => openTask(task)}
      style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 10, paddingRight: onRemove ? 4 : 10, paddingVertical: 6 }}>
      <MaterialIcons name="check-circle-outline" size={14} color={tint.solid} />
      <T v="labelSm" color={tint.solid} numberOfLines={1} style={{ flexShrink: 1 }}>{task.title}</T>
    </Press>
    {onRemove && <Press label="Unlink from task" haptic="select" onPress={onRemove} style={{ padding: 7 }}><MaterialIcons name="close" size={15} color={tint.solid} /></Press>}
  </View>
}

/** The star of a note: tap to keep the note at the top, tap again to let it go. */
export function StarButton({ on, onPress }: { on: boolean; onPress: () => void }) {
  const { colors } = useStore()
  return <Press label={on ? 'Remove star' : 'Star this note'} role="checkbox" selected={on} haptic="light" onPress={onPress}
    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
    <MaterialIcons name={on ? 'star' : 'star-border'} size={25} color={on ? colors.star : colors.muted} />
  </Press>
}

/** The tasks a note is linked to, in the list of notes. */
export function NoteTaskTag({ note }: { note: Note }) {
  const { plan, colors } = useStore()
  const ids = noteTasks(note), tasks = plan.tasks.filter((item) => ids.includes(item.id))
  return tasks.length ? <View style={{ marginTop: 4, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
    {tasks.slice(0, 2).map((task) => <TaskTag key={task.id} task={task} />)}
    {tasks.length > 2 && <T v="labelSm" color={colors.muted}>+{tasks.length - 2} more</T>}
  </View> : null
}
