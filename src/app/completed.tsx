import { useEffect, useRef } from 'react'
import { Animated, Image, Pressable, StyleSheet, View, type ViewStyle } from 'react-native'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaView } from 'react-native-safe-area-context'
import { nextTask } from '../domain/planner'
import { useStore } from '../features/store'
import { clock, minutesLabel } from '../ui/format'
import { T } from '../ui/kit'

/** The purple "Task Completed!" screen from the Daymark design, shown when a focus session finishes a task. */
const purple = '#5B53C7'
const card: ViewStyle = { backgroundColor: purple, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)',
  boxShadow: '10px 10px 24px rgba(48,42,128,0.55), -8px -8px 20px rgba(120,112,224,0.35)' }
const inset: ViewStyle = { backgroundColor: '#5149BA', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  boxShadow: 'inset 5px 5px 12px rgba(42,36,114,0.65), inset -5px -5px 12px rgba(120,112,224,0.28)' }
const glassInset: ViewStyle = { backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  boxShadow: 'inset 4px 4px 10px rgba(38,32,108,0.52), inset -4px -4px 10px rgba(145,138,240,0.24)' }
const raised: ViewStyle = { experimental_backgroundImage: 'linear-gradient(145deg, #6A62D8, #5048BC)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
  boxShadow: '6px 6px 14px rgba(42,36,118,0.6), -5px -5px 12px rgba(132,124,234,0.38), inset 1px 1px 3px rgba(255,255,255,0.28)' }
const white: ViewStyle = { experimental_backgroundImage: 'linear-gradient(145deg, #FFFFFF, #F2EFFA)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)',
  boxShadow: '7px 7px 18px rgba(42,36,118,0.55), -5px -5px 14px rgba(136,128,238,0.38), inset 1px 1px 3px rgba(255,255,255,0.9)' }
const onPurple = '#FFFFFF'
const soft = '#E8E6FA'

function Button({ label, onPress, style, color = onPurple, tall }: { label: string; onPress: () => void; style: ViewStyle; color?: string; tall?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.button, tall && { minHeight: 56 }, style, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
    <T v={tall ? 'title' : 'label'} color={color}>{label}</T>
  </Pressable>
}

export default function Completed() {
  const { plan, now, result, startFocus } = useStore()
  const pop = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.spring(pop, { toValue: 1, friction: 5, tension: 110, useNativeDriver: true }).start() }, [pop])
  const next = nextTask(plan, now)
  const leave = () => { if (router.canDismiss()) router.dismissAll() }
  const percent = result && result.total > 0 ? Math.round(result.done / result.total * 100) : null

  return <SafeAreaView style={[styles.page, { backgroundColor: purple }]}>
    <StatusBar style="light" />
    <View style={styles.middle}>
      <View style={[styles.card, card]}>
        <Animated.View style={[styles.badge, inset, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
          <Image source={require('../../assets/mascots/trophy.png')} style={styles.trophy} accessibilityLabel="Task completed badge" />
        </Animated.View>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <T v="labelSm" color={soft} style={{ letterSpacing: 0.6 }}>SESSION COMPLETE</T>
          <T v="display" color={onPurple} accessibilityRole="header" style={{ textAlign: 'center' }}>Task Completed!</T>
          {result && <T v="body" color={soft} style={{ textAlign: 'center' }}>{result.title} · {minutesLabel(result.minutes)}</T>}
        </View>
        <View style={[styles.pill, inset]}>
          <T v="label" color={onPurple} style={{ fontVariant: ['tabular-nums'] }}>
            {percent !== null ? `${result!.done}/${result!.total} · ${percent}% completed`
              : `${Math.max(1, Math.round((result?.seconds ?? 60) / 60))} min focused`}
          </T>
        </View>
        {next && <View style={[styles.next, white]} accessible accessibilityLabel={'Up next: ' + next.title + (next.workAt === null ? '' : ', ' + clock(next.workAt))}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="labelSm" color={purple} style={{ letterSpacing: 0.6 }}>UP NEXT</T>
            <T v="title" color="#241E78" numberOfLines={2}>{next.title}</T>
          </View>
          <T v="label" color={purple}>{next.workAt === null ? minutesLabel(next.minutes) : clock(next.workAt)}</T>
        </View>}
        <View style={styles.row}>
          <Button label="View Plan" style={{ ...glassInset, flex: 1 }} onPress={() => { leave(); router.replace('/(tabs)/plan') }} />
          {next ? <Button label="Next Task →" style={{ ...raised, flex: 1 }} onPress={() => { leave(); void startFocus(next) }} />
            : <Button label="All done ✓" style={{ ...raised, flex: 1 }} onPress={() => { leave(); router.replace('/(tabs)/now') }} />}
        </View>
      </View>
    </View>
    <Button label="Back to Home" tall color={purple} style={white} onPress={() => { leave(); router.replace('/') }} />
  </SafeAreaView>
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24, paddingBottom: 16 },
  middle: { flex: 1, justifyContent: 'center' },
  card: { borderRadius: 32, paddingHorizontal: 24, paddingVertical: 40, minHeight: 520, alignItems: 'center', justifyContent: 'center', gap: 24 },
  badge: { width: 128, height: 128, borderRadius: 64, padding: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  trophy: { width: '100%', height: '100%', borderRadius: 999 },
  pill: { borderRadius: 999, paddingHorizontal: 22, paddingVertical: 10 },
  next: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 14 },
  row: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', paddingTop: 4 },
  button: { minHeight: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
})
