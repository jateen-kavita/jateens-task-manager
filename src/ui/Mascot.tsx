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
  const cat = 26, mouse = 20, sleep = 26
  const catWidth = cat * ratio.catRun, mouseWidth = mouse * ratio.mouseRun, sleepWidth = sleep * ratio.catSleep
  const gap = 4
  // While ticking: the cat's back rides the edge of the purple fill (pulling the bar) and the rat
  // runs just ahead of its nose. Both stay inside the card.
  const stop = Math.max(0, width - mouseWidth - gap - catWidth)
  const reach = Math.max(0.001, Math.min(1, stop / Math.max(1, width)))
  const top = Math.max(reach + 0.001, 1)
  const catX = fill.interpolate({ inputRange: [0, reach, top], outputRange: [0, stop, stop], extrapolate: 'clamp' })
  const mouseX = fill.interpolate({ inputRange: [0, reach, top], outputRange: [catWidth + gap, stop + catWidth + gap, stop + catWidth + gap], extrapolate: 'clamp' })
  // Nothing ticked or everything ticked: the cat is asleep at the end of the bar.
  const running = value > 0 && value < 1
  const shown = useRef(new Animated.Value(running ? 1 : 0)).current
  useEffect(() => { Animated.timing(shown, { toValue: running ? 1 : 0, duration: 350, useNativeDriver: true }).start() }, [running, shown])
  return <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: 36, justifyContent: 'flex-end' }}>
    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.inset, overflow: 'hidden', marginBottom: 4 }}>
      <Animated.View style={{ height: 8, borderRadius: 4, backgroundColor: colors.primary,
        width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'], extrapolate: 'clamp' }) }} />
    </View>
    {!running && <SleepingCat height={sleep} style={{ position: 'absolute', right: -sleepWidth * 0.25, bottom: 8 }} />}
    {/* Fade (native driver) and position (follows the JS-driven fill) live on separate views:
        mixing them on one view makes React Native try to move the width animation to native. */}
    {width > 0 && running && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: mouseX }] }]}>
        <Runner who="mouse" height={mouse} delay={60} style={{ position: 'absolute', bottom: 8 }} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: catX }] }]}>
        <Runner who="cat" height={cat} style={{ position: 'absolute', bottom: 6 }} />
      </Animated.View>
    </Animated.View>}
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
  // Time's up: the chase is over and the cat curls up inside the ring, above the clock.
  if (left <= 0) return <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, alignItems: 'center' }}>
    <SleepingCat height={40} style={{ marginTop: stroke + size * 0.1 }} />
  </View>
  // They join once there's room behind the arc's tip (about 15% of the time gone), fading in.
  const opacity = Math.max(0, Math.min(1, (1 - left - 0.13) / 0.05))
  if (!opacity) return null
  // The mouse's nose touches the tip, pushing the timer bar along; the cat chases right behind.
  const half = (height: number, ratioWH: number) => height * ratioWH / 2 / radius * 180 / Math.PI
  const mouseAt = end + half(18, ratio.mouseRun) - 2
  const catAt = mouseAt + half(18, ratio.mouseRun) + half(24, ratio.catRun) + 4
  return <View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, opacity }}>
    <View style={place(mouseAt, 18, ratio.mouseRun)}><Runner who="mouse" height={18} delay={80} /></View>
    <View style={place(catAt, 24, ratio.catRun)}><Runner who="cat" height={24} /></View>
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

/**
 * The cat chases the mouse across the screen: along the bottom when a task is marked done. With `random` (when the app opens)
 * each run picks its own side, height and speed.
 */
export function ChaseAcross({ random = false }: { random?: boolean }) {
  const { width, height } = useWindowDimensions()
  const [route] = useState(() => random ? { back: Math.random() < 0.5, bottom: 104 + Math.random() * height * 0.6, duration: 1700 + Math.random() * 900 }
    : { back: false, bottom: 104, duration: 1700 })
  const still = useReducedMotion()
  const run = useRef(new Animated.Value(0)).current
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (still) { setGone(true); return }
    const anim = Animated.timing(run, { toValue: 1, duration: route.duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
    anim.start(({ finished }) => { if (finished) setGone(true) })
    return () => anim.stop()
  }, [run, still, route])
  if (gone) return null
  const x = run.interpolate({ inputRange: [0, 1], outputRange: route.back ? [width + 40, -200] : [-160, width + 40] })
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: route.bottom, left: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 18,
    transform: [{ translateX: x }, { scaleX: route.back ? -1 : 1 }] }}>
    <Runner who="cat" height={44} />
    <Runner who="mouse" height={30} delay={90} />
  </Animated.View>
}
