import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets'
import { Button, HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui'
import { aspectRatio, buttonBorderShape, buttonStyle, controlSize, font, foregroundStyle, frame, lineLimit, monospacedDigit, padding, resizable, tint } from '@expo/ui/swift-ui/modifiers'

export type FocusActivityProps = {
  title: string
  /** Epoch ms when the session started (for the progress track). */
  startedAt: number
  /** Epoch ms when the countdown reaches zero; ignored while paused. */
  endsAt: number
  paused: boolean
  /** "12:30" shown while paused, when the system timer is frozen. */
  remainingLabel: string
  /** "1/3 steps" or "" */
  steps: string
  /** 0…1 progress used while paused. */
  progress: number
  /** file:// URIs of the mascot art in the shared app-group folder, or '' before they're copied. */
  catImage: string
  mouseImage: string
}

/**
 * Dynamic Island and Lock Screen layout for a running focus session. The countdown and progress
 * use SwiftUI's own timers, so they keep ticking while Daymark is in the background.
 */
const FocusActivity = (props: FocusActivityProps, environment: LiveActivityEnvironment) => {
  'widget'
  const indigo = '#8982F9'
  const ink = '#F4F3EE'
  const muted = '#A8ACB8'
  const range = { lower: new Date(props.startedAt), upper: new Date(props.endsAt) }
  const dimmed = environment.isLuminanceReduced

  const timer = (size: number) => props.paused
    ? <Text modifiers={[font({ size, weight: 'semibold', design: 'monospaced' }), foregroundStyle(muted), monospacedDigit()]}>{props.remainingLabel}</Text>
    : <Text timerInterval={range} countsDown
      modifiers={[font({ size, weight: 'semibold', design: 'monospaced' }), foregroundStyle(ink), monospacedDigit()]} />

  const bar = props.paused
    ? <ProgressView value={props.progress} modifiers={[tint(muted)]} />
    : <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(indigo)]} />
  // The cat chases the mouse along the progress bar, as in the design.
  const art = (uri: string, height: number, ratio: number) => uri
    ? <Image uiImage={uri} modifiers={[resizable(), aspectRatio({ ratio, contentMode: 'fit' }), frame({ width: height * ratio, height })]} />
    : null
  const track = <HStack spacing={6}>
    {art(props.catImage, 22, 360 / 196)}
    {bar}
    {art(props.mouseImage, 16, 300 / 149)}
  </HStack>
  // Pause / Mark done, as in the design. A tap runs in the app (LiveActivityIntent) and arrives as a
  // user-interaction event with this target; the store handles it.
  const controls = <HStack spacing={10}>
    <Button target="pause" label={props.paused ? 'Resume' : 'Pause'} systemImage={props.paused ? 'play.fill' : 'pause.fill'}
      modifiers={[buttonStyle('bordered'), buttonBorderShape('capsule'), controlSize('large'), tint(ink)]} />
    <Button target="done" label="Mark done" systemImage="checkmark"
      modifiers={[buttonStyle('borderedProminent'), buttonBorderShape('capsule'), controlSize('large'), tint(indigo)]} />
  </HStack>
  const face = (size: number) => props.catImage
    ? <Image uiImage={props.catImage} modifiers={[resizable(), aspectRatio({ ratio: 360 / 196, contentMode: 'fit' }), frame({ width: size * 1.6, height: size })]} />
    : <Image systemName={props.paused ? 'pause.fill' : 'timer'} color={indigo} size={size} />

  return {
    banner: <VStack spacing={10} modifiers={[padding({ all: 16 })]}>
      <HStack spacing={12}>
        <Image systemName={props.paused ? 'pause.circle.fill' : 'timer'} color={indigo} size={28} />
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(indigo)]}>{props.paused ? 'FOCUS PAUSED' : 'FOCUS'}</Text>
          <Text modifiers={[font({ size: 16, weight: 'semibold' }), foregroundStyle(ink), lineLimit(1)]}>{props.title}</Text>
          {props.steps ? <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>{props.steps}</Text> : null}
        </VStack>
        <Spacer />
        {timer(30)}
      </HStack>
      {dimmed ? null : track}
      {dimmed ? null : controls}
    </VStack>,
    compactLeading: face(16),
    compactTrailing: <HStack modifiers={[frame({ width: 52 })]}>{timer(14)}</HStack>,
    minimal: face(14),
    expandedLeading: <HStack spacing={6} modifiers={[padding({ leading: 4 })]}>
      <Image systemName={props.paused ? 'pause.circle.fill' : 'timer'} color={indigo} size={22} />
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(indigo)]}>{props.paused ? 'Paused' : 'Focus'}</Text>
    </HStack>,
    expandedTrailing: <HStack modifiers={[padding({ trailing: 4 })]}>{timer(24)}</HStack>,
    expandedBottom: <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 8, bottom: 6 })]}>
      <HStack>
        <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(ink), lineLimit(1)]}>{props.title}</Text>
        <Spacer />
        {props.steps ? <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>{props.steps}</Text> : null}
      </HStack>
      {track}
      {controls}
    </VStack>,
  }
}

export default createLiveActivity('FocusActivity', FocusActivity)
