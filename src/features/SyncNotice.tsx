import { View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { Press, T } from '../ui/kit'
import { radius } from '../ui/theme'
import { useStore } from './store'

/** Says on the main screens that changes have stopped reaching the account because the login ended. */
export function SyncNotice() {
  const { cloud, colors } = useStore()
  if (cloud.status !== 'sign-in') return null
  return <Press label="Sign in again to keep saving" onPress={() => router.push('/settings')}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.warningSoft, borderRadius: radius.lg, padding: 14 }}>
      <MaterialIcons name="cloud-off" size={20} color={colors.warning} />
      <View style={{ flex: 1 }}>
        <T v="titleSm" color={colors.onWarningSoft}>Sign in again to keep saving</T>
        <T v="bodySm" color={colors.onWarningSoft}>Changes stay only on this phone until you do.</T>
      </View>
      <MaterialIcons name="chevron-right" size={20} color={colors.warning} />
    </View>
  </Press>
}
