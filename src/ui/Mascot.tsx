import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native'
import { useColors } from './theme'

/** Daymark's mascots, from the design assets: a running cat chasing a running mouse, a sleeping cat, a sassy cat. */
const art = {
  catRun: require('../../assets/mascots/cat-run.png'),
  mouseRun: require('../../assets/mascots/mouse-run.png'),
  catSleep: require('../../assets/mascots/cat-sleep.png'),
  catSassy: require('../../assets/mascots/cat-sassy.png'),
}
// Width ÷ height of each trimmed image.
const ratio = { catRun: 360 / 196, mouseRun: 300 / 149, catSleep: 360 / 216 }

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => undefined)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => sub.remove()
  }, [])
  return reduced
}

/** 0 → 1 → 0 forever; drives the little running bounce. */
function useBounce(duration: number, delay = 0) {
  const still = useReducedMotion()
  const value = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still) { value.setValue(0); return }
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(value, { toValue: 1, duration, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]))
    loop.start()
    return () => loop.stop()
  }, [still, value, duration, delay])
  return value
}

/** A running character that bounces in place. */
function Runner({ who, height, delay = 0, style }: { who: 'cat' | 'mouse'; height: number; delay?: number; style?: StyleProp<ViewStyle> }) {
  const bounce = useBounce(who === 'cat' ? 210 : 170, delay)
  const width = height * (who === 'cat' ? ratio.catRun : ratio.mouseRun)
  return <Animated.View style={[style, { width, height, transform: [
    { translateY: bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.14] }) },
    { rotate: bounce.interpolate({ inputRange: [0, 1], outputRange: ['2deg', '-4deg'] }) }] }]}>
    <Image source={who === 'cat' ? art.catRun : art.mouseRun} style={{ width, height }} resizeMode="contain" />
  </Animated.View>
}

/**
 * The checklist progress bar from the design: the cat runs at the edge of the filled part and
 * the mouse stays just ahead of it. At 100% the cat has caught up.
 */
export function ChaseBar({ value: raw }: { value: number }) {
  const colors = useColors()
  // Accepts 0–1 or a percentage (0–100).
  const value = Math.max(0, Math.min(1, raw > 1 ? raw / 100 : raw))
  const [width, setWidth] = useState(0)
  const fill = useRef(new Animated.Value(value)).current
  useEffect(() => { Animated.spring(fill, { toValue: value, friction: 9, tension: 60, useNativeDriver: false }).start() }, [value, fill])
  const cat = 26, mouse = 20
  const catWidth = cat * ratio.catRun, mouseWidth = mouse * ratio.mouseRun
  const track = Math.max(1, width)
  // The cat's nose follows the edge of the fill, but never leaves the card on the left. The mouse
  // stays a step ahead until it's cornered at the end of the bar.
  const gap = 4
  const start = Math.min(0.99, catWidth / track)
  const catX = fill.interpolate({ inputRange: [0, start, 1], outputRange: [0, 0, Math.max(0, track - catWidth)], extrapolate: 'clamp' })
  const end = Math.max(0, track - mouseWidth)
  const cornered = Math.max(start + 0.001, Math.min(1, (end - gap) / track))
  const mouseX = fill.interpolate({ inputRange: [0, start, cornered, 1],
    outputRange: [catWidth + gap, catWidth + gap, end, end], extrapolate: 'clamp' })
  // The pair shows up after the first tick and fades in; at 100% the cat curls up for a nap.
  const shown = useRef(new Animated.Value(value > 0 && value < 1 ? 1 : 0)).current
  useEffect(() => { Animated.timing(shown, { toValue: value > 0 && value < 1 ? 1 : 0, duration: 350, useNativeDriver: true }).start() }, [value, shown])
  return <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: 34, justifyContent: 'flex-end' }}>
    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.inset, overflow: 'hidden', marginBottom: 4 }}>
      <Animated.View style={{ height: 8, borderRadius: 4, backgroundColor: colors.primary,
        width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'], extrapolate: 'clamp' }) }} />
    </View>
    {width > 0 && value > 0 && value < 1 && <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: mouseX }] }]}>
        <Runner who="mouse" height={mouse} delay={60} style={{ position: 'absolute', bottom: 4 }} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: catX }] }]}>
        <Runner who="cat" height={cat} style={{ position: 'absolute', bottom: 2 }} />
      </Animated.View>
    </Animated.View>}
    {value >= 1 && <SleepingCat height={28} style={{ position: 'absolute', right: 0, bottom: 10 }} />}
  </View>
}
export function RingChase({ size, stroke, fraction }: { size: number; stroke: number; fraction: number }) {
  const radius = (size - stroke) / 2
  // Angles run clockwise from 12 o'clock. The arc's tip moves counter-clockwise as time runs out, so
  // the art is mirrored (facing that way) and turned to follow the ring, feet toward the centre.
  const place = (degrees: number, height: number, ratioWH: number): ViewStyle => {
    const angle = (degrees - 90) * Math.PI / 180
    const w = height * ratioWH
    return { position: 'absolute', width: w, height, left: size / 2 + radius * Math.cos(angle) - w / 2, top: size / 2 + radius * Math.sin(angle) - height / 2,
      transform: [{ rotate: degrees + 'deg' }, { scaleX: -1 }] }
  }
  const left = Math.max(0, Math.min(1, fraction))
  const end = left * 360
  // Time's up: the chase is over and the cat naps on top of the ring.
  if (left <= 0) return <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size }}>
    <SleepingCat height={38} style={{ position: 'absolute', top: -30, alignSelf: 'center' }} />
  </View>
  // They join once there's room behind the arc's tip (about 15% of the time gone), fading in.
  const opacity = Math.max(0, Math.min(1, (1 - left - 0.13) / 0.05))
  if (!opacity) return null
  // Mouse just behind the shrinking tip (it leads the chase); the cat right on its tail.
  return <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, opacity }}>
    <View style={place(end + 14, 18, ratio.mouseRun)}><Runner who="mouse" height={18} delay={80} /></View>
    <View style={place(end + 36, 24, ratio.catRun)}><Runner who="cat" height={24} /></View>
  </View>
}

/** The sleeping cat with "zZ" drifting up, for free time. */
export function SleepingCat({ height = 34, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  const colors = useColors()
  const still = useReducedMotion()
  const drift = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still) return
    const loop = Animated.loop(Animated.timing(drift, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [still, drift])
  const breathe = drift.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.03, 1] })
  return <View accessible accessibilityLabel="Sleeping cat" style={[{ flexDirection: 'row', alignItems: 'flex-end' }, style]}>
    <Animated.Image source={art.catSleep} resizeMode="contain"
      style={{ width: height * ratio.catSleep, height, transformOrigin: 'bottom', transform: [{ scaleY: breathe }] }} />
    <View style={{ width: height * 0.6, height }}>
      {[0, 1].map((i) => {
        const phase = Animated.modulo(Animated.add(drift, i * 0.5), 1)
        return <Animated.Text key={i} style={{ position: 'absolute', left: i * height * 0.22, bottom: height * 0.35,
          fontSize: height * (i ? 0.42 : 0.32), fontWeight: '700', color: colors.primary,
          opacity: still ? 1 : phase.interpolate({ inputRange: [0, 0.2, 0.75, 1], outputRange: [0, 1, 1, 0] }),
          transform: still ? [] : [{ translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.4] }) }] }}>
          {i ? 'Z' : 'z'}</Animated.Text>
      })}
    </View>
  </View>
}

/** The sassy cat in a round inset frame, for welcome and empty screens. */
export function SassyCat({ size = 96 }: { size?: number }) {
  const colors = useColors()
  return <View accessible accessibilityLabel="Daymark cat" style={{ width: size, height: size, borderRadius: size / 2, padding: 5,
    backgroundColor: colors.inset, boxShadow: colors.shadow.inset }}>
    <Image source={art.catSassy} style={{ width: '100%', height: '100%', borderRadius: size }} />
  </View>
}

/** When a task is marked done, the cat chases the mouse across the bottom of the screen. */
export function ChaseAcross() {
  const { width } = useWindowDimensions()
  const still = useReducedMotion()
  const run = useRef(new Animated.Value(0)).current
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (still) { setGone(true); return }
    const anim = Animated.timing(run, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
    anim.start(({ finished }) => { if (finished) setGone(true) })
    return () => anim.stop()
  }, [run, still])
  if (gone) return null
  const x = run.interpolate({ inputRange: [0, 1], outputRange: [-160, width + 40] })
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: 104, left: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 18,
    transform: [{ translateX: x }] }}>
    <Runner who="cat" height={44} />
    <Runner who="mouse" height={30} delay={90} />
  </Animated.View>
}
