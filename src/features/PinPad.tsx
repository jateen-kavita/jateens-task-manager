import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Pressable, StyleSheet, View } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { pinLength } from '../platform/appLock'
import { play } from '../platform/sounds'
import { tapFeedback } from '../ui/feedback'
import { T } from '../ui/kit'
import { neu, useColors } from '../ui/theme'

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
    <View style={{ alignItems: 'center', gap: 6 }}>
      <T v="title" accessibilityRole="header">{title}</T>
      {!!subtitle && <T v="body" color={colors.muted} style={{ textAlign: 'center' }}>{subtitle}</T>}
    </View>
    <Animated.View accessibilityLabel={pin.length + ' of ' + pinLength + ' digits entered'}
      style={[styles.dots, { transform: [{ translateX: shake }] }]}>
      {Array.from({ length: pinLength }, (_, i) => <View key={i} style={[styles.dot,
        i < pin.length ? { backgroundColor: colors.primary, borderColor: colors.primary } : { borderColor: colors.faint }]} />)}
    </Animated.View>
    <T v="bodySm" accessibilityLiveRegion="polite" color={colors.danger} style={{ minHeight: 20, textAlign: 'center' }}>{message ?? ''}</T>
    <View style={styles.grid}>
      {keys.map((key) => {
        if (key === 'face' && !onFaceId) return <View key={key} style={styles.key} />
        const label = key === 'face' ? 'Use Face ID' : key === 'back' ? 'Delete' : key
        return <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} onPress={() => press(key)}
          style={({ pressed }) => [styles.key, key.length === 1 && [neu(colors).raised, styles.round],
            pressed && { transform: [{ scale: 0.93 }], opacity: 0.85 }]}>
          {key === 'face' ? <MaterialCommunityIcons name="face-recognition" size={28} color={colors.primary} />
            : key === 'back' ? <MaterialIcons name="backspace" size={24} color={colors.muted} />
            : <T v="title" style={styles.digit}>{key}</T>}
        </Pressable>
      })}
    </View>
    {footer}
  </View>
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 18, width: '100%' },
  dots: { flexDirection: 'row', gap: 18, marginTop: 6 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 3 * 76 + 2 * 22, columnGap: 22, rowGap: 16, justifyContent: 'center' },
  key: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: 38 },
  // Its own line height: the title style's 22pt line would clip a 30pt digit.
  digit: { fontSize: 30, lineHeight: 38, textAlign: 'center', includeFontPadding: false },
})
