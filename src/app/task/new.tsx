import { useLocalSearchParams } from 'expo-router'
import { TaskForm } from '../../features/TaskForm'

export default function NewTask() {
  const { at, day } = useLocalSearchParams<{ at?: string; day?: string }>()
  const exact = Number(at)
  const date = Number(day)
  const fromDay = Number.isFinite(date) && date > 0
    ? (() => { const value = new Date(date).setHours(9, 0, 0, 0); return value > Date.now() ? value : null })() : null
  return <TaskForm original={null} initialWorkAt={Number.isFinite(exact) && exact > Date.now() ? exact : fromDay} />
}
