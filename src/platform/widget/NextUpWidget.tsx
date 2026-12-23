import { createWidget, type WidgetEnvironment } from 'expo-widgets'
import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui'
import { font, foregroundStyle, lineLimit, padding } from '@expo/ui/swift-ui/modifiers'

export type NextUpProps = {
  /** "NOW", "FOCUSING", "UP NEXT", "BUSY" or "ALL CLEAR" */
  heading: string
  title: string
  /** "3:00 – 3:30 PM" or "Nothing else today" */
  detail: string
  /** "+2 more today" or "" */
  more: string
  /** SF Symbol for the heading */
  symbol: 'sun.max.fill' | 'timer' | 'play.circle.fill' | 'calendar' | 'clock.fill'
}

/** Home and Lock Screen widget: what's happening now, or what's next. Its timeline is written by the app. */
const NextUpWidget = (props: NextUpProps, environment: WidgetEnvironment) => {
  'widget'
  const indigo = '#7C74F0'
  const muted = '#8E92A0'
  const family = environment.widgetFamily

  if (family === 'accessoryRectangular') {
    return <VStack alignment="leading" spacing={1}>
      <Text modifiers={[font({ size: 12, weight: 'semibold' })]}>{props.heading}</Text>
      <Text modifiers={[font({ size: 14, weight: 'semibold' }), lineLimit(1)]}>{props.title}</Text>
      <Text modifiers={[font({ size: 12 }), lineLimit(1)]}>{props.detail}</Text>
    </VStack>
  }
  if (family === 'accessoryInline') {
    return <Text>{props.heading === 'ALL CLEAR' ? 'Daymark: all clear' : props.title + ' · ' + props.detail}</Text>
  }

  const medium = family === 'systemMedium'
  return <VStack alignment="leading" spacing={medium ? 6 : 4} modifiers={[padding({ all: 2 })]}>
    <HStack spacing={6}>
      <Image systemName={props.symbol} color={indigo} size={medium ? 16 : 14} />
      <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(indigo)]}>{props.heading}</Text>
      <Spacer />
      {medium ? <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(muted)]}>Daymark</Text> : null}
    </HStack>
    <Spacer />
    <Text modifiers={[font({ size: medium ? 20 : 17, weight: 'bold' }), lineLimit(medium ? 2 : 3)]}>{props.title}</Text>
    <Text modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle(muted), lineLimit(1)]}>{props.detail}</Text>
    {props.more ? <Text modifiers={[font({ size: 12 }), foregroundStyle(indigo), lineLimit(1)]}>{props.more}</Text> : null}
  </VStack>
}

export default createWidget<NextUpProps>('NextUp', NextUpWidget, {
  heading: 'ALL CLEAR', title: 'Nothing planned', detail: 'Open Daymark to plan', more: '', symbol: 'sun.max.fill',
})
