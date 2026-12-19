import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { Animated, Easing, PanResponder, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { play } from '../platform/sounds'
import { tapFeedback } from './feedback'
import { neu, radius, type, useColors } from './theme'

const KNOB = 50
const PAD = 5
const DONE_AT = 0.85
const gold = '#F5C451'

// Fixed star field across the track; it is revealed as the knob moves past.
const STARS = Array.from({ length: 18 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
  return { left: i / 18 + r(1) * 0.04, top: 0.12 + r(2) * 0.62, size: 7 + Math.round(r(3) * 9), gold: r(4) > 0.55, group: i % 3 }
})

/**
 * Slide-to-confirm: drag the knob to the end to run the action. A trail of
 * twinkling stars fills in behind it. VoiceOver users activate it like a button.
 */
export function SlideAction({ label, icon = 'keyboard-double-arrow-right', onPress, style }: {
  label: string; icon?: ComponentProps<typeof MaterialIcons>['name']; onPress: () => void; style?: StyleProp<ViewStyle>
}) {
  const colors = useColors()
  const [width, setWidth] = useState(0)
  const max = Math.max(1, width - PAD * 2 - KNOB)
  const x = useRef(new Animated.Value(0)).current
  const twinkle = useRef([0, 1, 2].map(() => new Animated.Value(0))).current
  const [done, setDone] = useState(false)
  const live = useRef({ max, onPress, done: false, step: 0 })
  live.current = { ...live.current, max, onPress }

  useEffect(() => {
    const loops = twinkle.map((value, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 260),
      Animated.timing(value, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ])))
    loops.forEach((loop) => loop.start())
    return () => loops.forEach((loop) => loop.stop())
  }, [twinkle])

  const reset = () => {
    live.current.done = false
    live.current.step = 0
    setDone(false)
    Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 7, tension: 60 }).start()
  }

  const complete = () => {
    live.current.done = true
    setDone(true)
    play('sparkle')
    tapFeedback('success')
    Animated.timing(x, { toValue: live.current.max, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(() => {
      live.current.onPress()
      setTimeout(reset, 900)
    })
  }

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !live.current.done,
    onMoveShouldSetPanResponderCapture: (_, g) => !live.current.done && Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      const { max: limit } = live.current
      const next = Math.max(0, Math.min(limit, g.dx))
      x.setValue(next)
      // A light tick each quarter of the way.
      const step = Math.floor((next / limit) * 4)
      if (step > live.current.step) tapFeedback('light')
      live.current.step = step
    },
    onPanResponderRelease: (_, g) => {
      const { max: limit } = live.current
      if (g.dx >= limit * DONE_AT) return complete()
      if (Math.abs(g.dx) < 4) {
        // A tap nudges the knob to show it slides.
        Animated.sequence([
          Animated.timing(x, { toValue: Math.min(36, limit), duration: 160, useNativeDriver: false }),
          Animated.spring(x, { toValue: 0, useNativeDriver: false, friction: 4 }),
        ]).start()
        return
      }
      reset()
    },
    onPanResponderTerminate: reset,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [])

  const trailWidth = Animated.add(x, KNOB)
  const labelOpacity = x.interpolate({ inputRange: [0, max * 0.55], outputRange: [1, 0], extrapolate: 'clamp' })
  const glow = x.interpolate({ inputRange: [0, max], outputRange: [0.35, 1], extrapolate: 'clamp' })
  const trackWidth = width - PAD * 2

  return <View
    accessible accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Slide right to confirm"
    accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => onPress()}
    onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    style={[neu(colors).inset, styles.track, style]} {...pan.panHandlers}>
    <Animated.Text numberOfLines={1} style={[type.label, styles.label, { color: colors.primary, opacity: labelOpacity }]}>{label}</Animated.Text>
    <Animated.View pointerEvents="none" style={[styles.trail, { width: trailWidth, backgroundColor: colors.primarySoft, opacity: glow }]}>
      {width > 0 && STARS.map((star, i) => {
        const value = twinkle[star.group]
        return <Animated.View key={i} style={{ position: 'absolute', left: star.left * trackWidth, top: star.top * KNOB,
          opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
          transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.15] }) }] }}>
          <MaterialCommunityIcons name={star.gold ? 'star-four-points' : 'star-four-points-outline'} size={star.size}
            color={star.gold ? gold : colors.primary} />
        </Animated.View>
      })}
    </Animated.View>
    <Animated.View pointerEvents="none" style={[neu(colors).primary, styles.knob, { transform: [{ translateX: x }] }]}>
      <MaterialIcons name={done ? 'check' : icon} size={22} color={colors.onPrimary} />
    </Animated.View>
  </View>
}

const styles = StyleSheet.create({
  track: { borderRadius: radius.full, minHeight: KNOB + PAD * 2, justifyContent: 'center', overflow: 'hidden' },
  label: { position: 'absolute', left: KNOB + PAD * 2, right: 12, textAlign: 'center', fontSize: 15 },
  trail: { position: 'absolute', left: PAD, top: PAD, height: KNOB, borderRadius: KNOB / 2, overflow: 'hidden' },
  knob: { position: 'absolute', left: PAD, top: PAD, width: KNOB, height: KNOB, borderRadius: KNOB / 2, alignItems: 'center', justifyContent: 'center' },
})
