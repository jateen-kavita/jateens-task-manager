import { useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { useStore } from '../../features/store'
import { TaskForm } from '../../features/TaskForm'
import { Empty, NavHeader, PrimaryButton, Screen } from '../../ui/kit'

export default function TaskDetails() {
  const { id, at } = useLocalSearchParams<{ id: string; at?: string }>()
  const { plan } = useStore()
  // Freeze the task as it was when opened; TaskForm follows later changes itself.
  const [original] = useState(() => plan.tasks.find((task) => task.id === id) ?? null)
  if (!original) return <Screen header={<NavHeader title="Task Details" back="Back" />}>
    <Empty icon="file-question-outline" title="Task not found" body="It may have been deleted on another device."
      action={<PrimaryButton label="Back" onPress={() => router.back()} />} />
  </Screen>
  return <TaskForm original={original} day={Number(at) > 0 ? Number(at) : null} />
}
