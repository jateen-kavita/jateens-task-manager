import * as Haptics from 'expo-haptics'
import { play } from '../platform/sounds'

let hapticsOn = true
export const setHaptics = (value: boolean) => { hapticsOn = value }
export const tapFeedback = (kind: 'light' | 'success' | 'select' = 'light') => {
  // Selection changes (checkboxes, toggles, tabs, chips) get a soft tick.
  if (kind === 'select') play('tick')
  if (!hapticsOn) return
  if (kind === 'success') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
  else if (kind === 'select') void Haptics.selectionAsync().catch(() => undefined)
  else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
}
