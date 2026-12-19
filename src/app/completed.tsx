import { useEffect, useRef } from 'react'
import { Animated, View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { recommendations } from '../domain/planner'
import { useStore } from '../features/store'
import { minutesLabel } from '../ui/format'
import { Card, Chip, PrimaryButton, Screen, SecondaryButton, T } from '../ui/kit'
import { neu } from '../ui/theme'

export default function Completed() {
  const { plan, now, colors, result, startFocus } = useStore()
  const pop = useRef(new Animated.Value(0.6)).current
  useEffect(() => { Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start() }, [pop])
  const next = recommendations(plan, now).ranked[0]
  const focused = result ? Math.max(1, Math.round(result.seconds / 60)) : 0
  const leave = () => { if (router.canDismiss()) router.dismissAll() }
  const home = () => { leave(); router.replace('/') }

  return <Screen>
    <View style={{ height: 40 }} />
    <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 32 }}>
      <Animated.View style={[neu(colors).card, { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pop }] }]}>
        <View style={[neu(colors).primary, { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' }]}>
          <MaterialIcons name="check" size={44} color={colors.onPrimary} />
        </View>
      </Animated.View>
      <T v="overline" color={colors.primary} style={{ marginTop: 10 }}>Session complete</T>
      <T v="display" style={{ textAlign: 'center' }}>Task Completed!</T>
      {result && <>
        <T v="body" color={colors.muted} style={{ textAlign: 'center' }}>{result.title} · {minutesLabel(result.minutes)}</T>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Chip icon="timer" label={focused + ' min focused'} tone="primary" />
          {result.total > 0 && <Chip icon="checklist" label={result.done + '/' + result.total + ' · ' + Math.round(result.done / result.total * 100) + '% completed'} tone="success" />}
        </View>
      </>}
    </Card>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <SecondaryButton label="View Plan" style={{ flex: 1 }} onPress={() => { leave(); router.replace('/(tabs)/plan') }} />
      {next ? <PrimaryButton label="Next Task →" style={{ flex: 1 }} onPress={() => { leave(); void startFocus(next) }} />
        : <PrimaryButton label="Done" style={{ flex: 1 }} onPress={() => { leave(); router.replace('/(tabs)/now') }} />}
    </View>
    {next && <T v="bodySm" color={colors.muted} style={{ textAlign: 'center' }}>Next: {next.title}</T>}
    <SecondaryButton label="Back to Home" tone="primary" onPress={home} />
  </Screen>
}
