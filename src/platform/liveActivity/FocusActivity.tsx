import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
import { Button, HStack, Image, ProgressView, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui'
import {
  background, buttonStyle, clipShape, contentTransition, font, foregroundStyle, frame, labelsHidden, lineLimit, monospacedDigit,
  offset, padding, resizable, shapes, tint,
} from '@expo/ui/swift-ui/modifiers'

export type FocusActivityProps = {
  title: string
  /** Epoch ms when the session started (for the time bar when there is no checklist). */
  startedAt: number
  /** Epoch ms when the countdown reaches zero; ignored while paused. */
  endsAt: number
  paused: boolean
  /** "12:30" shown while paused, when the system timer is frozen. */
  remainingLabel: string
  /** "ends 2:51 PM", or "paused". It never goes stale, unlike a percentage. */
  endsLabel: string
  /** Checklist steps done and in total; the cat runs along the checklist bar. */
  stepsDone: number
  stepsTotal: number
}

/**
 * Dynamic Island and Lock Screen layout for a running focus session (the Stitch "Focus Running" card).
 * The countdown uses SwiftUI's own timer, so it keeps ticking while Daymark is in the background. The
 * logo and mascots ship inside the widget extension (environment.resourcesURL), not the app group.
 */
const FocusActivity = (props: FocusActivityProps, environment: LiveActivityEnvironment) => {
  'widget'
  const primary = '#8982F9'
  const ink = '#F4F3EE'
  const variant = '#A8ACB8'
  const track = '#161922'
  const btnDark = '#1B1E28'
  const res = (environment as { resourcesURL?: string }).resourcesURL ?? ''
  const range = { lower: new Date(props.startedAt), upper: new Date(props.endsAt) }
  const dimmed = environment.isLuminanceReduced
  const total = props.stepsTotal
  const pct = total ? Math.round(props.stepsDone / total * 100) : 0

  // Odometer-style countdown: digits roll as they change.
  const timer = (size: number, color: string) => {
    const mods = [font({ size, weight: 'bold', design: 'monospaced' }), foregroundStyle(props.paused ? variant : color), monospacedDigit(),
      contentTransition('numericText', { countsDown: true })]
    return props.paused ? <Text modifiers={mods}>{props.remainingLabel}</Text> : <Text timerInterval={range} countsDown modifiers={mods} />
  }
  const timerWindow = (size: number) => <HStack modifiers={[padding({ horizontal: 6, vertical: 2 }),
    background(track, shapes.roundedRectangle({ cornerRadius: 8 }))]}>{timer(size, ink)}</HStack>

  const logo = (size: number) => res
    ? <Image uiImage={res + 'daymark-logo.png'} modifiers={[resizable(), frame({ width: size, height: size }), clipShape('roundedRectangle', size * 0.25)]} />
    : <Image systemName="timer" color={primary} size={size * 0.7} />
  // A picture drawn centred on a zero-width slot, so it sits exactly on a point of the bar.
  const marker = (name: string, width: number, height: number, dx: number) => res
    ? <HStack modifiers={[frame({ width: 0, height: 30 }), offset({ x: dx, y: -3 })]}>
      <Image uiImage={res + name} modifiers={[resizable(), frame({ width, height })]} />
    </HStack>
    : null

  // The chase: the checklist bar fills in twentieths; the cat runs at the edge, the rat just ahead.
  // Equal-width pieces stand in for a measured width, which a Live Activity cannot read.
  const pieces = 20
  const filled = Math.round(props.stepsDone / Math.max(1, total) * pieces)
  const piece = (fill: string, key: string) => <Rectangle key={key} modifiers={[foregroundStyle(fill), frame({ maxWidth: 100000 })]} />
  const gap = (key: string) => <Spacer key={key} minLength={0} />
  const chase = total
    ? <ZStack modifiers={[frame({ height: 30 })]}>
      <HStack spacing={0} modifiers={[frame({ height: 10 }), clipShape('capsule'), background(track, shapes.capsule())]}>
        {Array.from({ length: pieces }, (_, i) => piece(i < filled ? primary : track, 'p' + i))}
      </HStack>
      <HStack spacing={0}>
        {Array.from({ length: filled }, (_, i) => gap('a' + i))}
        {marker('cat-run.png', 46, 26, 0)}
        {filled < pieces ? marker('mouse-run.png', 32, 18, 52) : null}
        {Array.from({ length: pieces - filled }, (_, i) => gap('b' + i))}
      </HStack>
    </ZStack>
    : <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(primary), labelsHidden()]} />

  const pill = (target: 'pause' | 'done', label: string, symbol: string, dark: boolean, height: number) =>
    <Button target={target} modifiers={[buttonStyle('plain')]}>
      <HStack spacing={6} modifiers={[frame({ maxWidth: 100000, minHeight: height }),
        background(dark ? btnDark : { type: 'linearGradient', colors: ['#6860D6', '#4E46B8'], startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } },
          shapes.capsule())]}>
        <Image systemName={symbol as 'pause'} color={dark ? ink : '#FFFFFF'} size={14} />
        <Text modifiers={[font({ size: 16, weight: 'semibold' }), foregroundStyle(dark ? ink : '#FFFFFF')]}>{label}</Text>
      </HStack>
    </Button>
  const controls = (height: number) => <HStack spacing={12}>
    {pill('pause', props.paused ? 'Resume' : 'Pause', props.paused ? 'play.fill' : 'pause', true, height)}
    {pill('done', 'Mark done', 'checkmark', false, height)}
  </HStack>

  const heading = <HStack spacing={6}>
    <Image systemName="circle.fill" color={props.paused ? variant : primary} size={7} />
    <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(props.paused ? variant : primary)]}>{props.paused ? 'FOCUS PAUSED' : 'FOCUS RUNNING'}</Text>
  </HStack>
  const titleText = (size: number) => <Text modifiers={[font({ size, weight: 'semibold' }), foregroundStyle(ink), lineLimit(1)]}>{props.title}</Text>
  const ends = <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(primary)]}>{props.endsLabel}</Text>

  return {
    banner: <VStack spacing={12} modifiers={[padding({ all: 18 })]}>
      <HStack spacing={12}>
        {logo(44)}
        <VStack alignment="leading" spacing={3}>{heading}{titleText(16)}</VStack>
        <Spacer minLength={6} />
        <VStack alignment="trailing" spacing={2}>{timerWindow(26)}{ends}</VStack>
      </HStack>
      {dimmed ? null : <HStack>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(variant)]}>{total ? 'Cat closing in · ' + props.stepsDone + '/' + total + ' checklist' : 'Cat closing in'}</Text>
        <Spacer />
        {total ? <Text modifiers={[font({ size: 12, weight: 'bold', design: 'monospaced' }), foregroundStyle(ink)]}>{pct + '%'}</Text> : null}
      </HStack>}
      {dimmed ? null : chase}
      {dimmed ? null : controls(44)}
    </VStack>,
    compactLeading: logo(22),
    compactTrailing: <HStack modifiers={[frame({ width: 56 })]}>{timer(14, primary)}</HStack>,
    minimal: timer(10, primary),
    expandedLeading: <HStack modifiers={[padding({ leading: 6, top: 4 })]}>{logo(44)}</HStack>,
    expandedCenter: <VStack alignment="leading" spacing={3} modifiers={[padding({ top: 4 })]}>{heading}{titleText(15)}</VStack>,
    expandedTrailing: <VStack alignment="trailing" spacing={2} modifiers={[padding({ trailing: 6, top: 4 })]}>{timerWindow(22)}{ends}</VStack>,
    expandedBottom: <VStack spacing={8} modifiers={[padding({ horizontal: 6, bottom: 4 })]}>
      <HStack spacing={8}>
        {chase}
        {total ? <Text modifiers={[font({ size: 12, weight: 'bold', design: 'monospaced' }), foregroundStyle(variant)]}>{props.stepsDone + '/' + total}</Text> : null}
      </HStack>
      {controls(38)}
    </VStack>,
  }
}

export default createLiveActivity('FocusActivity', FocusActivity)
