import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Tabs, router } from 'expo-router'
import { BlurView } from 'expo-blur'
import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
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

// iOS 26+ renders Apple's Liquid Glass; older systems get the frosted blur.
const liquid = (() => { try { return isLiquidGlassAvailable() } catch { return false } })()
const PAD = 6

/** A floating neumorphic shell: soft extruded shadow outside, Liquid Glass (or frost) inside. */
function GlassShell({ round, style, children }: { round: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { colors } = useStore()
  const light = colors.scheme === 'light'
  const shadow = light
    ? '-6px -6px 16px rgba(255,255,255,0.75), 8px 10px 24px rgba(120,110,95,0.30)'
    : '-4px -4px 12px rgba(255,255,255,0.04), 8px 10px 26px rgba(0,0,0,0.6)'
  const edge = { borderRadius: round, borderWidth: 1, borderColor: light ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.12)' }
  return <View style={[{ borderRadius: round, boxShadow: shadow }, style]}>
    {liquid
      ? <GlassView glassEffectStyle="regular" isInteractive colorScheme={colors.scheme}
          tintColor={light ? 'rgba(246,243,237,0.82)' : 'rgba(31,35,48,0.72)'}
          style={[StyleSheet.absoluteFill, { borderRadius: round }]} />
      : <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round, overflow: 'hidden' }]}>
          <BlurView intensity={40} tint={colors.scheme} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.tabbar }]} />
        </View>}
    {/* Ivory sheen: brighter at the top like light falling on porcelain, so the glass keeps the warm white tone. */}
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round,
      experimental_backgroundImage: light
        ? 'linear-gradient(180deg, rgba(255,255,255,0.62) 0%, rgba(250,247,241,0.30) 55%, rgba(239,236,230,0.18) 100%)'
        : 'linear-gradient(180deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.03) 60%, rgba(0,0,0,0.10) 100%)' } as ViewStyle]} />
    {/* Specular rim: bright top-left edge that sells the glass and neumorphic depth together. */}
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, edge]} />
    {children}
  </View>
}

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { colors } = useStore()
  const insets = useSafeAreaInsets()
  const routes = state.routes.filter((route) => items[route.name])
  const [width, setWidth] = useState(0)
  const slot = width ? (width - PAD * 2) / routes.length : 0
  const active = Math.max(0, routes.findIndex((route) => route.key === state.routes[state.index]?.key))
  const x = useRef(new Animated.Value(0)).current
  const squish = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!slot) return
    // Slide the selection "lens" with a springy squash, like the iOS 26 tab bar.
    Animated.parallel([
      Animated.spring(x, { toValue: active * slot, useNativeDriver: true, friction: 8, tension: 90 }),
      Animated.sequence([
        Animated.timing(squish, { toValue: 1.12, duration: 110, useNativeDriver: true }),
        Animated.spring(squish, { toValue: 1, useNativeDriver: true, friction: 5 }),
      ]),
    ]).start()
  }, [active, slot, x, squish])
  const light = colors.scheme === 'light'

  const bar = <>
    <GlassShell round={radius.full} style={{ flex: 1 }}>
      <View style={styles.row} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {slot > 0 && <Animated.View pointerEvents="none" style={[styles.lens, {
          width: slot, transform: [{ translateX: x }, { scaleX: squish }],
          backgroundColor: light ? 'rgba(234,230,222,0.92)' : 'rgba(10,12,18,0.55)',
          boxShadow: light
            ? 'inset 3px 3px 7px rgba(170,160,145,0.55), inset -3px -3px 7px rgba(255,255,255,0.85)'
            : 'inset 3px 3px 7px rgba(0,0,0,0.55), inset -2px -2px 6px rgba(255,255,255,0.06)',
        }]} />}
        {routes.map((route, index) => {
          const item = items[route.name]
          const focused = index === active
          return <Press key={route.key} role="tab" selected={focused} label={item.label} haptic="select"
            onPress={() => { if (!focused) navigateToTab(route.key) }} style={styles.tab}>
            <MaterialIcons name={item.icon} size={22} color={focused ? colors.primary : colors.muted} />
            <T v="labelSm" color={focused ? colors.primary : colors.muted}>{item.label}</T>
          </Press>
        })}
      </View>
    </GlassShell>
    <GlassShell round={radius.lg} style={styles.cradle}>
      <Press label="Add task" haptic="light" onPress={() => router.push('/task/new')} style={[neu(colors).primary, styles.plus]}>
        <MaterialIcons name="add" size={28} color={colors.onPrimary} />
      </Press>
    </GlassShell>
  </>

  return <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
    {liquid ? <GlassContainer spacing={12} style={styles.group}>{bar}</GlassContainer> : <View style={styles.group}>{bar}</View>}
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
  wrap: { position: 'absolute', left: 16, right: 16 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', padding: PAD },
  lens: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: radius.full },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 54, gap: 1 },
  cradle: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
})
