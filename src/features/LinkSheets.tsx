import { useEffect, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { linkableTasks, noteTaskId, notesOf, noteTasks, starredFirst, type Note, type Task } from '../domain/planner'
import { matches } from '../domain/search'
import { relativeDateTime, relativeDay, repeatLabel } from '../ui/format'
import { Press, PrimaryButton, Sheet, T, Tick } from '../ui/kit'
import { SearchField } from '../ui/SearchField'
import { forgetKept, useKept } from '../ui/useKept'
import { TaskTile } from './TaskBits'
import { useStore } from './store'

export const noteTitle = (note: Note) => note.title || note.body.trim().split('\n')[0] || note.attachments?.find((item) => item.name)?.name || 'Media note'

function Row({ title, meta, on, fixed, last, lead, onPress }: { title: string; meta: string; on: boolean; fixed?: boolean; last: boolean; lead: React.ReactNode; onPress: () => void }) {
  const { colors } = useStore()
  return <Press role="checkbox" selected={on} disabled={fixed} haptic="select" label={title} onPress={onPress}
    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line, opacity: fixed ? 0.6 : 1 }}>
    {lead}
    <View style={{ flex: 1, gap: 2 }}>
      <T v="titleSm" numberOfLines={1}>{title}</T>
      <T v="bodySm" color={colors.muted} numberOfLines={1}>{meta}</T>
    </View>
    <Tick on={on} />
  </Press>
}

/** Ticks saved notes to link them to a task. */
export function LinkNotes({ task, visible, onClose }: { task: Task; visible: boolean; onClose: () => void }) {
  useEffect(() => { if (!visible) forgetKept('link-notes:') }, [visible])
  return <Sheet visible={visible} onClose={onClose} title="Link notes">{visible && <NoteChoices task={task} onClose={onClose} />}</Sheet>
}
function NoteChoices({ task, onClose }: { task: Task; onClose: () => void }) {
  const { plan, now, colors, setTaskNotes, toast } = useStore()
  const id = noteTaskId(plan.tasks, task)
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  // Notes whose tick was changed here.
  const [flipped, setFlipped] = useKept<string[]>('link-notes:flipped', () => [])
  const linked = (note: Note) => noteTasks(note).includes(id)
  // A revision shows its topic's notes by itself.
  const inherited = useMemo(() => new Set(notesOf(plan, task).filter((note) => !noteTasks(note).includes(id)).map((note) => note.id)), [plan, task, id])
  const shown = starredFirst(plan.notes).filter((note) => !query.trim() || matches(query, note.title, note.body))
  const save = () => {
    const changed = plan.notes.filter((note) => flipped.includes(note.id)), add = changed.filter((note) => !linked(note)), drop = changed.filter(linked)
    if (!changed.length) return onClose()
    setSaving(true)
    void setTaskNotes(id, new Set(add.map((note) => note.id)), new Set(drop.map((note) => note.id))).then((ok) => {
      setSaving(false)
      if (!ok) return
      const count = (n: number) => n + (n === 1 ? ' note' : ' notes')
      toast([add.length ? count(add.length) + ' linked' : '', drop.length ? count(drop.length) + ' unlinked' : ''].filter(Boolean).join(', '))
      onClose()
    })
  }
  return <>
    {plan.notes.length > 4 && <SearchField value={query} onChange={setQuery} placeholder="Search notes" />}
    <ScrollView style={{ maxHeight: 360, flexGrow: 0 }} keyboardShouldPersistTaps="handled">
      {shown.map((note, i) => {
        const photos = note.attachments?.filter((item) => item.kind === 'image').length ?? 0, fixed = inherited.has(note.id)
        const documents = note.attachments?.filter((item) => item.kind === 'pdf').length ?? 0
        return <Row key={note.id} title={noteTitle(note)} fixed={fixed} on={fixed || linked(note) !== flipped.includes(note.id)} last={i === shown.length - 1}
          meta={fixed ? 'From the topic' : relativeDay(note.updatedAt, now) + (photos ? ' · ' + photos + (photos === 1 ? ' photo' : ' photos') : '') + (documents ? ' · ' + documents + (documents === 1 ? ' PDF' : ' PDFs') : '')}
          lead={<MaterialIcons name={photos ? 'photo' : documents ? 'picture-as-pdf' : 'sticky-note-2'} size={22} color={colors.primary} />}
          onPress={() => setFlipped(flipped.includes(note.id) ? flipped.filter((other) => other !== note.id) : [...flipped, note.id])} />
      })}
      {!shown.length && <T v="bodySm" color={colors.muted}>{plan.notes.length ? 'No notes match.' : 'No saved notes yet. Use Add note to write the first one.'}</T>}
    </ScrollView>
    <PrimaryButton label="Done" disabled={saving} onPress={save} />
  </>
}

/** Ticks tasks to link a note to: one-time, daily or custom ones. The note keeps the choice when it is saved. */
export function LinkTasks({ visible, ids, onChange, onClose }: { visible: boolean; ids: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  return <Sheet visible={visible} onClose={onClose} title="Link to tasks">{visible && <TaskChoices ids={ids} onChange={onChange} onClose={onClose} />}</Sheet>
}
function TaskChoices({ ids, onChange, onClose }: { ids: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const { plan, now, colors } = useStore()
  const [query, setQuery] = useState('')
  // Linked tasks come first, as they were when this opened.
  const [first] = useState(ids)
  const searching = !!query.trim()
  const all = linkableTasks(plan.tasks, true)
  const shown = all.filter((task) => searching ? matches(query, task.title, task.description) : task.doneAt === null || first.includes(task.id))
    .sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id)))
  return <>
    <SearchField value={query} onChange={setQuery} placeholder="Search tasks" />
    <ScrollView style={{ maxHeight: 360, flexGrow: 0 }} keyboardShouldPersistTaps="handled">
      {shown.map((task, i) => <Row key={task.id} title={task.title} on={ids.includes(task.id)} last={i === shown.length - 1} lead={<TaskTile task={task} size={36} />}
        meta={task.repeat ? repeatLabel(task.repeat) : (task.doneAt !== null ? 'Done' : 'Once') + (task.workAt === null ? ' · Anytime' : ' · ' + relativeDateTime(task.workAt, now))}
        onPress={() => onChange(ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id])} />)}
      {!shown.length && <T v="bodySm" color={colors.muted}>{searching ? 'No tasks match.' : 'No open tasks.'}</T>}
    </ScrollView>
    <PrimaryButton label="Done" onPress={onClose} />
  </>
}
