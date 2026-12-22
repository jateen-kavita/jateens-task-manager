import { useState } from 'react'
import { View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import type { Task } from '../domain/planner'
import { Check, Field, Press, type IconName } from '../ui/kit'
import { useColors } from '../ui/theme'
import { useStore } from './store'

/** A checklist step with a blue pencil to rename it and a red bin to delete it. Deleting can be undone. */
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
  const button = (icon: IconName, label: string, tint: string, fill: string, onPress: () => void) => <Press label={label} haptic="select" onPress={onPress}
    style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: fill }}>
    <MaterialIcons name={icon} size={20} color={tint} />
  </Press>
  if (draft !== null) return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    <View style={{ flex: 1 }}><Field autoFocus value={draft} onChangeText={setDraft} maxLength={160} returnKeyType="done" submitBehavior="submit"
      onSubmitEditing={save} accessibilityLabel={'New name for ' + step.title} /></View>
    {button('check', 'Save step', colors.success, colors.successSoft, save)}
    {button('close', 'Cancel', colors.muted, colors.inset, () => setDraft(null))}
  </View>
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
    <View style={{ flex: 1 }}><Check checked={step.done} label={step.title} onPress={() => void toggleStep(task.id, step.id)} /></View>
    {button('edit', 'Edit ' + step.title, colors.primary, colors.primarySoft, () => setDraft(step.title))}
    {button('delete-outline', 'Delete ' + step.title, colors.danger, colors.dangerSoft, () => void deleteStep(task.id, step.id))}
  </View>
}
