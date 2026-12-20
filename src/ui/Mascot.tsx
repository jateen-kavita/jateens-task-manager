import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg'

/**
 * Daymark's mascots: Mochi, a round cream cat, and Pip, a small grey mouse. Each is a few SVG
 * layers inside plain Views, so every motion (breathing, blinking, tail swish, hops) runs on the
 * native driver. Moods:
 *  - idle:  Mochi breathes, blinks and swishes; Pip bobs beside her.
 *  - sleep: Mochi naps with drifting z's; Pip keeps watch.
 *  - cheer: both hop in turn with sparkles (task done, all clear).
 *  - focus: Mochi watches calmly while Pip works away.
 */
export type MascotMood = 'idle' | 'sleep' | 'cheer' | 'focus'

const ink = '#3A2E2A'
const fur = '#F6E7CF'
const furShade = '#EBCFA3'
const ginger = '#F2A65A'
const pink = '#F4B6B0'
const nose = '#E07A7A'
const grey = '#B9BDC9'
const greyLight = '#DADDE6'

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => undefined)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => sub.remove()
  }, [])
  return reduced
}

/** A value that loops between 0 and 1 (or runs a custom sequence) while mounted. */
function useLoop(make: (value: Animated.Value) => Animated.CompositeAnimation, enabled: boolean, deps: unknown[] = []) {
  const value = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!enabled) { value.setValue(0); return }
    const animation = Animated.loop(make(value))
    animation.start()
    return () => animation.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps])
  return value
}

const swing = (value: Animated.Value, duration: number, delay = 0) => Animated.sequence([
  Animated.delay(delay),
  Animated.timing(value, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
  Animated.timing(value, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
])
const blink = (value: Animated.Value, every: number) => Animated.sequence([
  Animated.delay(every),
  Animated.timing(value, { toValue: 1, duration: 70, useNativeDriver: true }),
  Animated.delay(90),
  Animated.timing(value, { toValue: 0, duration: 70, useNativeDriver: true }),
])
const hop = (value: Animated.Value, delay: number) => Animated.sequence([
  Animated.delay(delay),
  Animated.timing(value, { toValue: 1, duration: 230, easing: Easing.out(Easing.quad), useNativeDriver: true }),
  Animated.timing(value, { toValue: 0, duration: 230, easing: Easing.in(Easing.quad), useNativeDriver: true }),
  Animated.delay(260),
])

function Cat({ size, mood, still }: { size: number; mood: MascotMood; still: boolean }) {
  const breath = useLoop((v) => swing(v, mood === 'sleep' ? 1900 : 1400), !still, [mood])
  const tail = useLoop((v) => swing(v, mood === 'sleep' ? 1600 : 800), !still, [mood])
  const lid = useLoop((v) => blink(v, 2800), !still && mood !== 'sleep' && mood !== 'cheer', [mood])
  const jump = useLoop((v) => hop(v, 0), !still && mood === 'cheer', [mood])
  const k = size / 120
  const layer = { position: 'absolute' as const, width: size, height: size }
  const lift = jump.interpolate({ inputRange: [0, 1], outputRange: [0, -16 * k] })
  const closedAlways = mood === 'sleep' || mood === 'cheer'
  return <Animated.View style={{ width: size, height: size, transform: [{ translateY: lift }] }}>
    <Animated.View style={[layer, { transformOrigin: [92 * k, 100 * k, 0],
      transform: [{ rotate: tail.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '14deg'] }) }] }]}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Path d="M90 100 C 116 98, 120 66, 104 52" stroke={ink} strokeWidth={13} strokeLinecap="round" fill="none" />
        <Path d="M90 100 C 116 98, 120 66, 104 52" stroke={furShade} strokeWidth={9} strokeLinecap="round" fill="none" />
        <Path d="M108 60 C 110 56, 108 53, 104 52" stroke={ginger} strokeWidth={9} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
    <Animated.View style={[layer, { transformOrigin: [60 * k, 116 * k, 0],
      transform: [{ scaleY: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }) },
        { scaleX: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.99] }) }] }]}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <G stroke={ink} strokeWidth={2.4} strokeLinejoin="round">
          <Ellipse cx={60} cy={94} rx={34} ry={23} fill={fur} />
          <Ellipse cx={47} cy={113} rx={9} ry={5.5} fill={fur} />
          <Ellipse cx={73} cy={113} rx={9} ry={5.5} fill={fur} />
          <Path d="M34 42 L30 13 L55 30 Z" fill={fur} />
          <Path d="M86 42 L90 13 L65 30 Z" fill={fur} />
          <Circle cx={60} cy={57} r={30} fill={fur} />
        </G>
        <Ellipse cx={60} cy={98} rx={18} ry={13} fill="#FFF8EC" />
        <Path d="M37 37 L35 20 L50 31 Z" fill={pink} />
        <Path d="M83 37 L85 20 L70 31 Z" fill={pink} />
        <Path d="M49 29 Q60 22 71 29 Q67 38 60 35 Q53 38 49 29 Z" fill={ginger} />
        <Circle cx={43} cy={67} r={5} fill={pink} opacity={0.75} />
        <Circle cx={77} cy={67} r={5} fill={pink} opacity={0.75} />
        <Path d="M56.5 63 L63.5 63 L60 67.5 Z" fill={nose} />
        <Path d="M60 67.5 Q57 72 53.5 69.5 M60 67.5 Q63 72 66.5 69.5" stroke={ink} strokeWidth={1.8} fill="none" strokeLinecap="round" />
        <Path d="M30 62 L42 64 M30 69 L42 68 M90 62 L78 64 M90 69 L78 68" stroke={ink} strokeWidth={1.3} strokeLinecap="round" opacity={0.55} />
      </Svg>
      {/* Open eyes fade out while the lids (closed arcs) fade in: a blink. */}
      <Animated.View style={[layer, { opacity: closedAlways ? 0 : lid.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Svg width={size} height={size} viewBox="0 0 120 120">
          <Ellipse cx={49} cy={55} rx={3.8} ry={mood === 'focus' ? 3.6 : 4.8} fill="#2B2220" />
          <Ellipse cx={71} cy={55} rx={3.8} ry={mood === 'focus' ? 3.6 : 4.8} fill="#2B2220" />
          <Circle cx={50.3} cy={53.2} r={1.3} fill="#fff" />
          <Circle cx={72.3} cy={53.2} r={1.3} fill="#fff" />
        </Svg>
      </Animated.View>
      <Animated.View style={[layer, { opacity: closedAlways ? 1 : lid }]}>
        <Svg width={size} height={size} viewBox="0 0 120 120">
          <Path d={mood === 'cheer' ? 'M44.5 57 Q49 51 53.5 57 M66.5 57 Q71 51 75.5 57' : 'M44.5 55 Q49 59.5 53.5 55 M66.5 55 Q71 59.5 75.5 55'}
            stroke={ink} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </Animated.View>
  </Animated.View>
}

function Mouse({ size, mood, still }: { size: number; mood: MascotMood; still: boolean }) {
  const bob = useLoop((v) => swing(v, mood === 'focus' ? 260 : 650), !still, [mood])
  const tail = useLoop((v) => swing(v, 700, 150), !still, [mood])
  const lid = useLoop((v) => blink(v, 3400), !still && mood !== 'cheer', [mood])
  const jump = useLoop((v) => hop(v, 240), !still && mood === 'cheer', [mood])
  const k = size / 80
  const layer = { position: 'absolute' as const, width: size, height: size }
  return <Animated.View style={{ width: size, height: size, transform: [
    { translateY: Animated.add(jump.interpolate({ inputRange: [0, 1], outputRange: [0, -14 * k] }),
      bob.interpolate({ inputRange: [0, 1], outputRange: [0, mood === 'focus' ? -1.5 * k : -3 * k] })) }] }}>
    <Animated.View style={[layer, { transformOrigin: [56 * k, 66 * k, 0],
      transform: [{ rotate: tail.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '10deg'] }) }] }]}>
      <Svg width={size} height={size} viewBox="0 0 80 80">
        <Path d="M54 66 C 72 68, 80 52, 70 42 C 66 38, 70 34, 74 36" stroke={pink} strokeWidth={3} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
    <Animated.View style={[layer, { transformOrigin: [40 * k, 70 * k, 0],
      transform: [{ rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ['-2deg', '3deg'] }) }] }]}>
      <Svg width={size} height={size} viewBox="0 0 80 80">
        <G stroke={ink} strokeWidth={2} strokeLinejoin="round">
          <Ellipse cx={40} cy={60} rx={19} ry={15} fill={grey} />
          <Circle cx={25} cy={24} r={10.5} fill={grey} />
          <Circle cx={55} cy={24} r={10.5} fill={grey} />
          <Circle cx={40} cy={39} r={16} fill={grey} />
          <Ellipse cx={33} cy={74} rx={6} ry={3.5} fill={grey} />
          <Ellipse cx={47} cy={74} rx={6} ry={3.5} fill={grey} />
        </G>
        <Ellipse cx={40} cy={63} rx={10} ry={9} fill={greyLight} />
        <Circle cx={25} cy={24} r={6} fill={pink} />
        <Circle cx={55} cy={24} r={6} fill={pink} />
        <Circle cx={31} cy={45} r={3.2} fill={pink} opacity={0.7} />
        <Circle cx={49} cy={45} r={3.2} fill={pink} opacity={0.7} />
        <Circle cx={40} cy={45} r={2.8} fill={nose} />
        <Path d="M22 43 L33 45 M22 48 L33 47 M58 43 L47 45 M58 48 L47 47" stroke={ink} strokeWidth={1} strokeLinecap="round" opacity={0.5} />
        {mood === 'focus' && <Path d="M31 56 L49 56 L47 66 L33 66 Z" fill="#F7F3EA" stroke={ink} strokeWidth={1.6} strokeLinejoin="round" />}
      </Svg>
      <Animated.View style={[layer, { opacity: mood === 'cheer' ? 0 : lid.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx={34.5} cy={38} r={2.6} fill="#2B2220" />
          <Circle cx={45.5} cy={38} r={2.6} fill="#2B2220" />
          <Circle cx={35.4} cy={37} r={0.9} fill="#fff" />
          <Circle cx={46.4} cy={37} r={0.9} fill="#fff" />
        </Svg>
      </Animated.View>
      <Animated.View style={[layer, { opacity: mood === 'cheer' ? 1 : lid }]}>
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path d={mood === 'cheer' ? 'M31.5 39 Q34.5 35 37.5 39 M42.5 39 Q45.5 35 48.5 39' : 'M31.5 38 Q34.5 41 37.5 38 M42.5 38 Q45.5 41 48.5 38'}
            stroke={ink} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </Animated.View>
  </Animated.View>
}

/** Little z's that drift up and fade above a napping Mochi. */
function Snores({ size, still }: { size: number; still: boolean }) {
  const drift = useLoop((v) => Animated.timing(v, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true }), !still)
  const k = size / 120
  return <>{[0, 1].map((i) => {
    const phase = Animated.modulo(Animated.add(drift, i * 0.5), 1)
    return <Animated.Text key={i} style={{ position: 'absolute', left: (84 + i * 10) * k, top: 18 * k,
      fontSize: (14 + i * 5) * k, fontWeight: '700', color: '#8C86C9',
      opacity: phase.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [0, -22 * k] }) },
        { translateX: phase.interpolate({ inputRange: [0, 1], outputRange: [0, 8 * k] }) }] }}>z</Animated.Text>
  })}</>
}

/** Sparkles that pop around the pair when they cheer. */
function Sparkles({ width, height, still }: { width: number; height: number; still: boolean }) {
  const pop = useLoop((v) => Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: true }), !still)
  const spots = [[0.12, 0.2, '#F5B452'], [0.48, 0.02, '#8982F9'], [0.86, 0.18, '#5EE099'], [0.3, 0.05, '#F4B6B0'], [0.7, 0.04, '#F5B452']] as const
  return <>{spots.map(([x, y, color], i) => {
    const phase = Animated.modulo(Animated.add(pop, i * 0.2), 1)
    return <Animated.View key={i} style={{ position: 'absolute', left: x * width, top: y * height,
      opacity: phase.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ scale: phase.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.3, 1.1, 0.6] }) },
        { rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }}>
      <Svg width={14} height={14} viewBox="0 0 20 20">
        <Path d="M10 0 L12.5 7.5 L20 10 L12.5 12.5 L10 20 L7.5 12.5 L0 10 L7.5 7.5 Z" fill={color} />
      </Svg>
    </Animated.View>
  })}</>
}

/** Mochi and Pip together. `size` is the cat's height; Pip is drawn at about half that. */
export function Mascots({ mood = 'idle', size = 110, style }: { mood?: MascotMood; size?: number; style?: StyleProp<ViewStyle> }) {
  const still = useReducedMotion()
  const mouse = Math.round(size * 0.58)
  const width = size + mouse - size * 0.06
  const label = mood === 'sleep' ? 'Mochi the cat is napping next to Pip the mouse'
    : mood === 'cheer' ? 'Mochi the cat and Pip the mouse are cheering'
    : mood === 'focus' ? 'Mochi the cat watches Pip the mouse work' : 'Mochi the cat and Pip the mouse'
  return <View accessible accessibilityRole="image" accessibilityLabel={label}
    style={[{ width, height: size, flexDirection: 'row', alignItems: 'flex-end' }, style]}>
    <Cat size={size} mood={mood} still={still} />
    <View style={{ marginLeft: -size * 0.06, marginBottom: size * 0.02 }}><Mouse size={mouse} mood={mood} still={still} /></View>
    {mood === 'sleep' && <View style={StyleSheet.absoluteFill} pointerEvents="none"><Snores size={size} still={still} /></View>}
    {mood === 'cheer' && <View style={StyleSheet.absoluteFill} pointerEvents="none"><Sparkles width={width} height={size} still={still} /></View>}
  </View>
}
