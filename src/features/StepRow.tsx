import { useState } from 'react'
import { TextInput, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import type { Task } from '../domain/planner'
import { Check, Inset, Press, type IconName } from '../ui/kit'
import { radius, type, useColors } from '../ui/theme'
import { useStore } from './store'

/** A checklist step with a coloured pencil to rename it and a red bin to delete it, both inside its pill. Deleting can be undone. */
export function StepRow({ task, step }: { task: Task; step: Task['steps'][number] }) {
  const colors = useColors()
  const { toggleStep, renameStep, deleteStep, toast } = useStore()
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    const title = draft?.trim()
    if (!title) return toast('Write a name for the step')
    if (title === step.title) return setDraft(null)
    void renameStep(task.id, step.id, title).then((ok) => { if (ok) setDraft(null) })
  }
  const button = (icon: IconName, label: string, tint: string, onPress: () => void) => <Press label={label} haptic="select" onPress={onPress}
    style={{ width: 38, height: 40, alignItems: 'center', justifyContent: 'center' }}>
    <MaterialIcons name={icon} size={21} color={tint} />
  </Press>
  if (draft !== null) return <Inset style={{ borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, paddingVertical: 4 }}>
    <TextInput autoFocus value={draft} onChangeText={setDraft} maxLength={160} returnKeyType="done" submitBehavior="submit" onSubmitEditing={save}
      accessibilityLabel={'New name for ' + step.title} style={[type.body, { color: colors.ink, flex: 1, minHeight: 40, paddingVertical: 0 }]} />
    {button('check', 'Save step', colors.success, save)}
    {button('close', 'Cancel', colors.muted, () => setDraft(null))}
  </Inset>
  return <Check checked={step.done} label={step.title} onPress={() => void toggleStep(task.id, step.id)} right={<View style={{ flexDirection: 'row' }}>
    {button('edit', 'Edit ' + step.title, colors.primary, () => setDraft(step.title))}
    {button('delete-outline', 'Delete ' + step.title, colors.danger, () => void deleteStep(task.id, step.id))}
  </View>} />
}
