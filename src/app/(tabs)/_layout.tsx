import { StyleSheet, View } from 'react-native'
import { Tabs, router } from 'expo-router'
import { BlurView } from 'expo-blur'
import { MaterialIcons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs'
import { useStore } from '../../features/store'
import { neu, radius } from '../../ui/theme'
import { Press, T, type IconName } from '../../ui/kit'

const items: Record<string, { label: string; icon: IconName }> = {
  now: { label: 'Now', icon: 'bolt' },
  plan: { label: 'Plan', icon: 'checklist' },
  notes: { label: 'Notes', icon: 'edit-note' },
  calendar: { label: 'Calendar', icon: 'calendar-month' },
}

function Frost({ round = radius.full }: { round?: number }) {
  const { colors } = useStore()
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, overflow: 'hidden' }]}>
    <BlurView intensity={40} tint={colors.scheme} style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.tabbar }]} />
  </View>
}

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { colors } = useStore()
  const insets = useSafeAreaInsets()
  return <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
    <View style={[styles.pill, { borderColor: colors.shadow.edge, boxShadow: colors.shadow.card }]}>
      <Frost />
      {state.routes.map((route, index) => {
        const item = items[route.name]
        if (!item) return null
        const focused = state.index === index
        return <Press key={route.key} role="tab" selected={focused} label={item.label} haptic="select"
          onPress={() => { if (!focused) navigateToTab(route.key) }}
          style={[styles.tab, focused && neu(colors).inset, focused && { borderRadius: radius.full }]}>
          <MaterialIcons name={item.icon} size={21} color={focused ? colors.primary : colors.muted} />
          <T v="labelSm" color={focused ? colors.primary : colors.muted}>{item.label}</T>
        </Press>
      })}
    </View>
    <View style={[styles.cradle, { borderColor: colors.shadow.edge, boxShadow: colors.shadow.card }]}>
      <Frost round={radius.lg} />
      <Press label="Add task" haptic="light" onPress={() => router.push('/task/new')}
        style={[neu(colors).primary, styles.plus]}>
        <MaterialIcons name="add" size={28} color={colors.onPrimary} />
      </Press>
    </View>
  </View>
}

export default function TabsLayout() {
  const { colors } = useStore()
  return <Tabs tabBar={(props) => <TabBar {...props} />}
    screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.canvas }, animation: 'fade' }}>
    <Tabs.Screen name="now" />
    <Tabs.Screen name="plan" />
    <Tabs.Screen name="notes" />
    <Tabs.Screen name="calendar" />
  </Tabs>
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: { flex: 1, flexDirection: 'row', borderRadius: radius.full, borderWidth: 1, padding: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52, gap: 1 },
  cradle: { width: 70, height: 70, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
})
