import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { pinLength } from '../platform/appLock'
import { play } from '../platform/sounds'
import { tapFeedback } from '../ui/feedback'
import { T } from '../ui/kit'
import { neu, useColors } from '../ui/theme'

/** Between keys. */
const GAP = 24
const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'face', '0', 'back'] as const

/**
 * Four dots and a number pad. `onComplete` runs when the fourth digit lands;
 * return false to shake the dots and start over.
 */
export function PinPad({ title, subtitle, message, onComplete, onFaceId, footer, busy }: {
  title: string; subtitle?: string; message?: string; busy?: boolean
  onComplete: (pin: string) => Promise<boolean | void> | boolean | void
  onFaceId?: () => void; footer?: ReactNode
}) {
  const colors = useColors()
  const { width, height } = useWindowDimensions()
  // As large as the screen allows: three keys across, and four rows that leave room for the title and dots on a short phone.
  const key = Math.round(Math.max(68, Math.min(98, (width - 48 - GAP * 2) / 3, (height - 380) / 4 - 16)))
  const size = { width: key, height: key }
  const [pin, setPin] = useState('')
  const shake = useRef(new Animated.Value(0)).current
  const working = useRef(false)

  useEffect(() => {
    if (pin.length !== pinLength || working.current) return
    working.current = true
    void Promise.resolve(onComplete(pin)).then((ok) => {
      if (ok === false) {
        play('error')
        tapFeedback('light')
        Animated.sequence([10, -10, 7, -7, 3, 0].map((toValue) =>
          Animated.timing(shake, { toValue, duration: 45, useNativeDriver: true }))).start()
      }
    }).finally(() => {
      working.current = false
      setPin('')
    })
  }, [pin, onComplete, shake])

  const press = (key: typeof keys[number]) => {
    if (busy || working.current) return
    if (key === 'face') return onFaceId?.()
    tapFeedback('select')
    setPin((value) => key === 'back' ? value.slice(0, -1) : value.length < pinLength ? value + key : value)
  }

  return <View style={styles.wrap}>
    <View style={{ alignItems: 'center', gap: 8 }}>
      <T v="display" style={{ textAlign: 'center' }} accessibilityRole="header">{title}</T>
      {!!subtitle && <T v="body" color={colors.muted} style={{ textAlign: 'center', fontSize: 17, lineHeight: 24 }}>{subtitle}</T>}
    </View>
    <Animated.View accessibilityLabel={pin.length + ' of ' + pinLength + ' digits entered'}
      style={[styles.dots, { transform: [{ translateX: shake }] }]}>
      {Array.from({ length: pinLength }, (_, i) => <View key={i} style={[styles.dot,
        i < pin.length ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.faint }]} />)}
    </Animated.View>
    <T v="bodySm" accessibilityLiveRegion="polite" color={colors.danger} style={{ minHeight: 20, textAlign: 'center' }}>{message ?? ''}</T>
    <View style={[styles.grid, { width: key * 3 + GAP * 2 }]}>
      {keys.map((name) => {
        if (name === 'face' && !onFaceId) return <View key={name} style={size} />
        const label = name === 'face' ? 'Use Face ID' : name === 'back' ? 'Delete' : name
        return <Pressable key={name} accessibilityRole="button" accessibilityLabel={label} onPress={() => press(name)}
          style={({ pressed }) => [styles.key, size, name.length === 1 && [neu(colors).raised, { borderRadius: key / 2 }],
            pressed && { transform: [{ scale: 0.93 }], opacity: 0.85 }]}>
          {name === 'face' ? <MaterialCommunityIcons name="face-recognition" size={36} color={colors.primary} />
            : name === 'back' ? <MaterialIcons name="backspace" size={30} color={colors.muted} />
            : <T v="title" style={styles.digit}>{name}</T>}
        </Pressable>
      })}
    </View>
    {footer}
  </View>
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 20, width: '100%' },
  dots: { flexDirection: 'row', gap: 24, marginTop: 10 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: 16, justifyContent: 'center' },
  key: { alignItems: 'center', justifyContent: 'center' },
  // Its own line height: the title style's 22pt line would clip a 38pt digit.
  digit: { fontSize: 38, lineHeight: 46, textAlign: 'center', includeFontPadding: false },
})
