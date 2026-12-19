import { useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet, View, type ViewStyle } from 'react-native'
import { fonts } from './theme'
import { T } from './kit'

/**
 * One rolling digit. The strip reads top-to-bottom `0, max, max-1, … 1, 0`, so a countdown always
 * rolls upward: 5 → 4 → … → 0, and the wrap 0 → max jumps invisibly from the bottom 0 to the top 0
 * before rolling on — the mechanical carry-over from the Stitch timer.
 */
function Wheel({ digit, max, height, size, color, animate }: {
  digit: number; max: number; height: number; size: number; color: string; animate: boolean
}) {
  const strip = [0, ...Array.from({ length: max }, (_, i) => max - i)] // 0, max … 1
  strip.push(0)
  const slot = (value: number) => (value === 0 ? strip.length - 1 : max + 1 - value)
  const y = useRef(new Animated.Value(-slot(digit) * height)).current
  const current = useRef(digit)

  useEffect(() => {
    const previous = current.current
    current.current = digit
    if (previous === digit) return
    let target = slot(digit)
    if (!animate) { y.setValue(-target * height); return }
    // Counting down across zero (0 → max): restart from the identical top 0, then roll on.
    if (previous === 0 && digit === max) y.setValue(0)
    // Counting up across max (max → 0) uses the top 0 so it still rolls the short way.
    if (previous === max && digit === 0) target = 0
    Animated.timing(y, { toValue: -target * height, duration: 420, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true })
      .start(({ finished }) => { if (finished && target === 0) y.setValue(-slot(0) * height) })
  }, [digit, animate, height, max, y])

  return <View style={{ height, overflow: 'hidden' }}>
    <Animated.View style={{ transform: [{ translateY: y }] }}>
      {strip.map((value, index) => <T key={index} v="mono" color={color}
        style={{ height, lineHeight: height, fontSize: size, fontFamily: fonts.mono, textAlign: 'center', width: size * 0.62 }}>{value}</T>)}
    </Animated.View>
  </View>
}

/** MM:SS countdown with rolling digits and masked top/bottom edges. */
export function Odometer({ seconds, size = 34, color, fade, animate = true, style }: {
  seconds: number; size?: number; color: string; fade: string; animate?: boolean; style?: ViewStyle
}) {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  const secs = total % 60
  const height = Math.round(size * 1.25)
  const minuteDigits = String(minutes).padStart(2, '0').split('').map(Number)
  const mask = (direction: 'top' | 'bottom') => ({
    position: 'absolute', left: 0, right: 0, height: height * 0.32, [direction]: 0,
    experimental_backgroundImage: `linear-gradient(${direction === 'top' ? '180deg' : '0deg'}, ${fade} 0%, transparent 100%)`,
  }) as ViewStyle
  return <View accessible accessibilityRole="timer" accessibilityLabel={`${minutes} minutes ${secs} seconds remaining`}
    style={[styles.row, { height }, style]}>
    {minuteDigits.map((digit, index) => <Wheel key={'m' + (minuteDigits.length - index)} digit={digit} max={9}
      height={height} size={size} color={color} animate={animate} />)}
    <T v="mono" color={color} style={{ fontSize: size, lineHeight: height, fontFamily: fonts.mono, marginHorizontal: size * 0.02 }}>:</T>
    <Wheel digit={Math.floor(secs / 10)} max={5} height={height} size={size} color={color} animate={animate} />
    <Wheel digit={secs % 10} max={9} height={height} size={size} color={color} animate={animate} />
    <View pointerEvents="none" style={mask('top')} />
    <View pointerEvents="none" style={mask('bottom')} />
  </View>
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' } })
