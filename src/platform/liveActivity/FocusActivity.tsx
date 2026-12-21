import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
import { Button, HStack, Image, ProgressView, Rectangle, Spacer, Text, VStack } from '@expo/ui/swift-ui'
import {
  Animation, accessibilityLabel, animation, background, buttonStyle, clipShape, contentShape, contentTransition, font, foregroundStyle, frame, labelsHidden, lineLimit,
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
  // Odometer-style: iOS is asked to roll each digit as it changes.
  const timer = (countsDown: boolean, size: number, color: string, alignment: 'center' | 'leading' | 'trailing') => {
    const mods = [font({ size, weight: countsDown ? 'bold' : 'medium', design: 'monospaced' }), monospacedDigit(), foregroundStyle(color),
      multilineTextAlignment(alignment), lineLimit(1), minimumScaleFactor(0.6),
      contentTransition('numericText', { countsDown }), animation(Animation.smooth({ duration: 0.4 }), props.endsAt),
      frame({ width: Math.ceil(digits * size * 0.63) + 2, alignment })]
    return props.paused ? <Text modifiers={mods}>{countsDown ? props.remainingLabel : props.elapsedLabel}</Text>
      : <Text timerInterval={range} countsDown={countsDown} modifiers={mods} />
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

  // Time done, the cat chasing the mouse along the bar, and when the session ends. iOS moves the bar by itself.
  const barPiece = (color: string, share: number) => Array.from({ length: Math.round(share * 20) }, (_, i) =>
    <Rectangle key={color + i} modifiers={[foregroundStyle(color), frame({ maxWidth: 100000 })]} />)
  const progress = <HStack spacing={7} modifiers={[frame({ height: 18 })]}>
    {timer(false, 12, variant, 'leading')}
    {mascot('cat-run.png', 32, 17)}
    {props.paused
      ? <HStack spacing={0} modifiers={[frame({ height: 4 }), clipShape('capsule')]}>{barPiece(variant, props.elapsedShare)}{barPiece(track, 1 - props.elapsedShare)}</HStack>
      : <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(primary), labelsHidden()]} />}
    {mascot('mouse-run.png', 24, 12)}
    <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(variant), lineLimit(1)]}>{props.endsLabel || 'Paused'}</Text>
  </HStack>

  // Pause in the middle and done on the right, like a player. Each fills a third of the row, so it is easy to hit.
  const control = (target: 'pause' | 'done', label: string, symbol: string, color: string, size: number, height: number) =>
    <Button target={target} modifiers={[buttonStyle('plain'), accessibilityLabel(label)]}>
      <HStack modifiers={[frame({ height }), frame({ maxWidth: 100000 }), contentShape(shapes.rectangle())]}>
        <Image systemName={symbol as 'pause'} color={color} size={size} />
      </HStack>
    </Button>
  const controls = (height: number) => <HStack spacing={0}>
    <HStack modifiers={[frame({ height }), frame({ maxWidth: 100000 })]}><Spacer /></HStack>
    {control('pause', props.paused ? 'Resume' : 'Pause', props.paused ? 'play.fill' : 'pause.fill', '#FFFFFF', height - 4, height)}
    {control('done', 'Mark done', 'checkmark.circle.fill', primary, height - 6, height)}
  </HStack>

  return {
    banner: <VStack spacing={10} modifiers={[padding({ horizontal: 16, vertical: 14 })]}>
      {heading(44, 24)}
      {dimmed ? null : progress}
      {dimmed ? null : controls(34)}
    </VStack>,
    compactLeading: logo(22),
    compactTrailing: timer(true, 14, props.paused ? variant : primary, 'trailing'),
    minimal: logo(20),
    // Everything sits below the camera, across the full width; the corners beside it stay empty.
    expandedBottom: <VStack spacing={6} modifiers={[padding({ horizontal: 6 })]}>
      {heading(38, 22)}
      {progress}
      {controls(28)}
    </VStack>,
  }
}

export default createLiveActivity('FocusActivity', FocusActivity)
