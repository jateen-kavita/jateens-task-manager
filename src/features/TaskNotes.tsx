import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { noteTaskId, notesOf, type Note, type Task } from '../domain/planner'
import { clock, relativeDay } from '../ui/format'
import { Card, Press, T } from '../ui/kit'
import { neu, radius } from '../ui/theme'
import { openTask, useTint } from './TaskBits'
import { useStore } from './store'

const noteTitle = (note: Note) => note.title || note.body.trim().split('\n')[0] || 'Media note'

/** A task's notes in its details and focus session, with a button to add one. They also show in Notes. */
export function TaskNotes({ task }: { task: Task }) {
  const { plan, now, colors } = useStore()
  const notes = notesOf(plan, task)
  return <Card style={{ gap: 4 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 4 }}>
      <MaterialIcons name="sticky-note-2" size={18} color={colors.primary} />
      <T v="titleSm" style={{ flex: 1 }}>Notes{notes.length ? ' · ' + notes.length : ''}</T>
      <Press label="Add note" onPress={() => router.push({ pathname: '/note/[id]', params: { id: 'new', task: noteTaskId(plan.tasks, task) } })}
        style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 14, minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
        <MaterialIcons name="add" size={18} color={colors.primary} />
        <T v="label" color={colors.primary}>Add note</T>
      </Press>
    </View>
    {notes.map((note, i) => <Press key={note.id} label={noteTitle(note)} haptic="select" onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: i === notes.length - 1 ? 0 : 1, borderBottomColor: colors.line }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="titleSm" numberOfLines={1}>{noteTitle(note)}</T>
        <T v="mono" color={colors.muted}>{relativeDay(note.updatedAt, now)}, {clock(note.updatedAt)}</T>
        {!!note.title && !!note.body.trim() && <T v="bodySm" color={colors.muted} numberOfLines={1}>{note.body.trim().replace(/\s+/g, ' ')}</T>}
      </View>
      {!!note.attachments?.length && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <MaterialIcons name="attach-file" size={15} color={colors.muted} /><T v="labelSm" color={colors.muted}>{note.attachments.length}</T></View>}
      <MaterialIcons name="chevron-right" size={20} color={colors.faint} />
    </Press>)}
    {!notes.length && <T v="bodySm" color={colors.muted}>Notes you add here also show in Notes.</T>}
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

export function NoteTaskTag({ note }: { note: Note }) {
  const { plan } = useStore()
  const task = note.taskId ? plan.tasks.find((item) => item.id === note.taskId) : undefined
  return task ? <View style={{ marginTop: 4 }}><TaskTag task={task} /></View> : null
}
