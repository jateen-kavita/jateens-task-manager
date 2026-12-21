import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
import { Button, HStack, Image, ProgressView, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui'
import {
  Animation, animation, background, buttonStyle, clipShape, contentTransition, font, foregroundStyle, frame, labelsHidden, lineLimit,
  minimumScaleFactor, monospacedDigit, multilineTextAlignment, offset, padding, resizable, shapes, tint,
} from '@expo/ui/swift-ui/modifiers'

export type FocusActivityProps = {
  title: string
  /** Epoch ms when the session started (for the time bar when there is no checklist). */
  startedAt: number
  /** Epoch ms when the countdown reaches zero; ignored while paused. */
  endsAt: number
  paused: boolean
  /** While paused the system timers are frozen, so the app sends their text: time left, time done, and the share done (0–1). */
  remainingLabel: string
  elapsedLabel: string
  elapsedShare: number
  /** "1:25 PM", or empty while paused. */
  endsLabel: string
  /** Checklist steps done and in total. */
  stepsDone: number
  stepsTotal: number
}

/**
 * Dynamic Island and Lock Screen layout for a running focus session laid out like the iOS music player.
 * The countdown uses SwiftUI's own timer, so it keeps ticking while Daymark is in the background. The
 * logo and mascots ship inside the widget extension (environment.resourcesURL), not the app group.
 * iOS cuts off anything taller than 160 points, in both the Lock Screen card and the expanded island.
 */
const FocusActivity = (props: FocusActivityProps, environment: LiveActivityEnvironment) => {
  'widget'
  const primary = '#8982F9'
  const ink = '#F4F3EE'
  const variant = '#A8ACB8'
  const track = '#161922'
  const res = (environment as { resourcesURL?: string }).resourcesURL ?? ''
  const range = { lower: new Date(props.startedAt), upper: new Date(props.endsAt) }
  const dimmed = environment.isLuminanceReduced

  // iOS gives a ticking timer all the width it can find, so each one is sized to the digits it shows: 9:59, 59:59 or 1:59:59.
  const seconds = (props.endsAt - props.startedAt) / 1000
  const digits = props.paused ? props.remainingLabel.length : seconds > 36000 ? 8 : seconds > 3600 ? 7 : seconds >= 600 ? 5 : 4
  // Odometer-style: iOS is asked to roll each digit as it changes. The countdown uses the plain timer style, the one iOS is known
  // to roll; it would count up again after the end, so it rests at 0:00 once the activity is out of date.
  const timer = (countsDown: boolean, size: number, color: string, alignment: 'center' | 'leading' | 'trailing') => {
    const mods = [font({ size, weight: countsDown ? 'bold' : 'medium', design: 'monospaced' }), monospacedDigit(), foregroundStyle(color),
      multilineTextAlignment(alignment), lineLimit(1), minimumScaleFactor(0.6),
      contentTransition('numericText', { countsDown }), animation(Animation.smooth({ duration: 0.4 }), props.endsAt),
      frame({ width: Math.ceil(digits * size * 0.63) + 2, alignment })]
    return props.paused ? <Text modifiers={mods}>{countsDown ? props.remainingLabel : props.elapsedLabel}</Text>
      : countsDown ? environment.isStale ? <Text modifiers={mods}>0:00</Text> : <Text date={range.upper} dateStyle="timer" modifiers={mods} />
      : <Text timerInterval={range} countsDown={false} modifiers={mods} />
  }
  // The window is shaded like a drum: dark at the top and bottom edges, lighter across the middle.
  const odometer = (size: number) => <HStack modifiers={[padding({ horizontal: 8, vertical: 2 }),
    background({ type: 'linearGradient', colors: ['#0C0E14', '#2A2F40', '#0C0E14'], startPoint: { x: 0.5, y: 0 }, endPoint: { x: 0.5, y: 1 } },
      shapes.roundedRectangle({ cornerRadius: 9 }))]}>{timer(true, size, props.paused ? variant : ink, 'center')}</HStack>

  const logo = (size: number) => res
    ? <Image uiImage={res + 'daymark-logo.png'} modifiers={[resizable(), frame({ width: size, height: size }), clipShape('roundedRectangle', size * 0.25)]} />
    : <Image systemName="timer" color={primary} size={size * 0.7} />
  const mascot = (name: string, width: number, height: number) => res
    ? <Image uiImage={res + name} modifiers={[resizable(), frame({ width, height })]} /> : null

  // Logo, title and what's going on, with the time left on the right.
  const subtitle = (props.paused ? 'Paused' : 'Focus') + (props.stepsTotal ? ' · ' + props.stepsDone + ' of ' + props.stepsTotal + ' done' : ' session')
  const heading = (size: number, clockSize: number) => <HStack spacing={12}>
    {logo(size)}
    <VStack alignment="leading" spacing={1}>
      <Text modifiers={[font({ size: 16, weight: 'semibold' }), foregroundStyle(ink), lineLimit(1)]}>{props.title}</Text>
      <Text modifiers={[font({ size: 13 }), foregroundStyle(variant), lineLimit(1)]}>{subtitle}</Text>
    </VStack>
    <Spacer minLength={8} />
    {odometer(clockSize)}
  </HStack>

  // The cat runs along the bar to the mouse, like a delivery rider on a map. The app can't move it while iOS keeps the app
  // suspended, so countdowns do: in the DaymarkCat fonts a countdown shows nothing but a running cat, and only in its last
  // `step` seconds. One countdown per step of the bar, each ending one step later, hands the cat along.
  const catSteps = [10, 30, 60, 120, 180, 300, 600, 900, 1200]
  const step = catSteps.find((length) => seconds / length <= 15) ?? 0
  const stops = props.paused || !step ? 1 : Math.max(1, Math.ceil(seconds / step))
  const wide = 100000
  const runner = (i: number) => <Text key={'cat' + i} timerInterval={{ lower: range.lower, upper: new Date(props.endsAt - (stops - 1 - i) * step * 1000) }}
    countsDown modifiers={[font({ family: 'DaymarkCat' + step, size: 20 }), foregroundStyle('#000000'), lineLimit(1), multilineTextAlignment('center'),
      frame({ width: 40, height: 20 }), frame({ width: 0 }),
      // A small shift keeps the whole cat over the bar at both ends.
      offset({ x: 14 - 28 * (i + 0.5) / stops, y: -1 }), frame({ maxWidth: wide })]} />
  const still = (share: number) => <HStack spacing={0}>
    {Array.from({ length: Math.round(share * 20) }, (_, i) => <Spacer key={'a' + i} minLength={0} />)}
    <HStack modifiers={[frame({ width: 0, height: 20 }), offset({ x: 18 - 36 * share, y: -1 })]}>{mascot('cat-run.png', 32, 17)}</HStack>
    {Array.from({ length: 20 - Math.round(share * 20) }, (_, i) => <Spacer key={'b' + i} minLength={0} />)}
  </HStack>
  const barPiece = (color: string, share: number) => Array.from({ length: Math.round(share * 20) }, (_, i) =>
    <Rectangle key={color + i} modifiers={[foregroundStyle(color), frame({ maxWidth: wide })]} />)
  const chase = <ZStack modifiers={[frame({ height: 20 })]}>
    {props.paused
      ? <HStack spacing={0} modifiers={[frame({ height: 4 }), clipShape('capsule'), offset({ y: 7 })]}>{barPiece(variant, props.elapsedShare)}{barPiece(track, 1 - props.elapsedShare)}</HStack>
      : <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(primary), labelsHidden(), offset({ y: 7 })]} />}
    {!res ? null : environment.isStale ? still(1) : props.paused || !step ? still(props.elapsedShare)
      : <HStack spacing={0}>{Array.from({ length: stops }, (_, i) => runner(i))}</HStack>}
  </ZStack>
  const progress = <HStack spacing={7} modifiers={[frame({ height: 20 })]}>
    {timer(false, 12, variant, 'leading')}
    {chase}
    {mascot('mouse-run.png', 26, 13)}
    <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(variant), lineLimit(1)]}>{props.endsLabel || 'Paused'}</Text>
  </HStack>

  // The buttons give way first if iOS leaves less room than expected, so nothing gets cut off.
  const pill = (target: 'pause' | 'done', label: string, symbol: string, dark: boolean, height: number) =>
    <Button target={target} modifiers={[buttonStyle('plain')]}>
      <HStack spacing={6} modifiers={[frame({ minHeight: 26, idealHeight: height, maxHeight: height, maxWidth: 100000 }),
        background(dark ? '#23262F' : { type: 'linearGradient', colors: ['#6860D6', '#4E46B8'], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } },
          shapes.capsule())]}>
        <Image systemName={symbol as 'pause'} color="#FFFFFF" size={13} />
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle('#FFFFFF'), lineLimit(1)]}>{label}</Text>
      </HStack>
    </Button>
  const controls = (height: number) => <HStack spacing={10}>
    {pill('pause', props.paused ? 'Resume' : 'Pause', props.paused ? 'play.fill' : 'pause.fill', true, height)}
    {pill('done', 'Mark done', 'checkmark', false, height)}
  </HStack>

  return {
    banner: <VStack spacing={12} modifiers={[padding({ horizontal: 16, vertical: 14 })]}>
      {heading(44, 24)}
      {dimmed ? null : progress}
      {dimmed ? null : controls(40)}
    </VStack>,
    compactLeading: logo(22),
    compactTrailing: timer(true, 14, props.paused ? variant : primary, 'trailing'),
    minimal: logo(20),
    // Everything sits below the camera, across the full width; the corners beside it stay empty.
    expandedBottom: <VStack spacing={5} modifiers={[padding({ horizontal: 6 })]}>
      {heading(38, 22)}
      {progress}
      {controls(32)}
    </VStack>,
  }
}

export default createLiveActivity('FocusActivity', FocusActivity)
