import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
import { Button, HStack, Image, ProgressView, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui'
import {
  Animation, animation, background, buttonStyle, clipShape, contentTransition, font, foregroundStyle, frame, labelsHidden, lineLimit,
  minimumScaleFactor, monospacedDigit, multilineTextAlignment, padding, resizable, shapes, tint,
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
  /** A break is running. */
  resting: boolean
  /** The round after this one, shown when this one runs out while Daymark is asleep; `nextEndsAt` is 0 when there is none. */
  nextTitle: string
  nextResting: boolean
  nextEndsAt: number
  nextEndsLabel: string
  /** Checklist steps done and in total. */
  stepsDone: number
  stepsTotal: number
}

/**
 * Dynamic Island and Lock Screen layout for a running focus session laid out like the iOS music player.
 * The countdown uses SwiftUI's own timer, so it keeps ticking while Daymark is in the background. The
 * logo ships inside the widget extension (environment.resourcesURL), not the app group.
 * iOS cuts off anything taller than 160 points, in both the Lock Screen card and the expanded island.
 */
const FocusActivity = (props: FocusActivityProps, environment: LiveActivityEnvironment) => {
  'widget'
  const primary = '#8982F9'
  const ink = '#F4F3EE'
  const variant = '#A8ACB8'
  const track = '#161922'
  const res = (environment as { resourcesURL?: string }).resourcesURL ?? ''
  // iOS can't wake Daymark when a round ends, so the activity goes on to the next round by itself.
  const onNext = !!environment.isStale && !props.paused && props.nextEndsAt > 0
  const startsAt = onNext ? props.endsAt : props.startedAt, endsAt = onNext ? props.nextEndsAt : props.endsAt
  const title = onNext ? props.nextTitle : props.title, resting = onNext ? props.nextResting : props.resting
  const endsLabel = onNext ? props.nextEndsLabel : props.endsLabel
  const range = { lower: new Date(startsAt), upper: new Date(endsAt) }
  const dimmed = environment.isLuminanceReduced

  // iOS gives a ticking timer all the width it can find, so each one is sized to the digits it shows: 9:59, 59:59 or 1:59:59.
  const seconds = (endsAt - startsAt) / 1000
  const digits = props.paused ? props.remainingLabel.length : seconds > 36000 ? 8 : seconds > 3600 ? 7 : seconds >= 600 ? 5 : 4
  // Odometer-style: iOS is asked to roll each digit as it changes. The countdown uses the plain timer style, the one iOS is known
  // to roll; it would count up again after the end, so it rests at 0:00 once the activity is out of date.
  const timer = (countsDown: boolean, size: number, color: string, alignment: 'center' | 'leading' | 'trailing') => {
    const mods = [font({ size, weight: countsDown ? 'bold' : 'medium', design: 'monospaced' }), monospacedDigit(), foregroundStyle(color),
      multilineTextAlignment(alignment), lineLimit(1), minimumScaleFactor(0.6),
      contentTransition('numericText', { countsDown }), animation(Animation.smooth({ duration: 0.4 }), props.endsAt),
      frame({ width: Math.ceil(digits * size * 0.63) + 2, alignment })]
    return props.paused ? <Text modifiers={mods}>{countsDown ? props.remainingLabel : props.elapsedLabel}</Text>
      : countsDown ? onNext ? <Text timerInterval={range} countsDown modifiers={mods} /> : environment.isStale ? <Text modifiers={mods}>0:00</Text> : <Text date={range.upper} dateStyle="timer" modifiers={mods} />
      : <Text timerInterval={range} countsDown={false} modifiers={mods} />
  }
  // The window is shaded like a drum: dark at the top and bottom edges, lighter across the middle.
  const odometer = (size: number) => <HStack modifiers={[padding({ horizontal: 8, vertical: 2 }),
    background({ type: 'linearGradient', colors: ['#0C0E14', '#2A2F40', '#0C0E14'], startPoint: { x: 0.5, y: 0 }, endPoint: { x: 0.5, y: 1 } },
      shapes.roundedRectangle({ cornerRadius: 9 }))]}>{timer(true, size, props.paused ? variant : ink, 'center')}</HStack>

  const logo = (size: number) => res
    ? <Image uiImage={res + 'daymark-logo.png'} modifiers={[resizable(), frame({ width: size, height: size }), clipShape('roundedRectangle', size * 0.25)]} />
    : <Image systemName="timer" color={primary} size={size * 0.7} />

  // Logo, title and what's going on, with the time left on the right.
  const subtitle = (props.paused ? 'Paused' : resting ? 'On a break' : 'Focus') + (resting ? '' : props.stepsTotal ? ' · ' + props.stepsDone + ' of ' + props.stepsTotal + ' done' : ' session')
  const heading = (size: number, clockSize: number) => <HStack spacing={12}>
    {logo(size)}
    <VStack alignment="leading" spacing={1}>
      <Text modifiers={[font({ size: 16, weight: 'semibold' }), foregroundStyle(ink), lineLimit(1)]}>{title}</Text>
      <Text modifiers={[font({ size: 13 }), foregroundStyle(variant), lineLimit(1)]}>{subtitle}</Text>
    </VStack>
    <Spacer minLength={8} />
    {odometer(clockSize)}
  </HStack>

  // Time done, the bar iOS moves by itself, and when the session ends.
  const barPiece = (color: string, share: number) => Array.from({ length: Math.round(share * 20) }, (_, i) =>
    <Rectangle key={color + i} modifiers={[foregroundStyle(color), frame({ maxWidth: 100000 })]} />)
  const progress = <HStack spacing={10} modifiers={[frame({ height: 20 })]}>
    {timer(false, 12, variant, 'leading')}
    {props.paused
      ? <HStack spacing={0} modifiers={[frame({ height: 4 }), clipShape('capsule')]}>{barPiece(variant, props.elapsedShare)}{barPiece(track, 1 - props.elapsedShare)}</HStack>
      : <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(primary), labelsHidden()]} />}
    <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(variant), lineLimit(1)]}>{endsLabel || 'Paused'}</Text>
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
