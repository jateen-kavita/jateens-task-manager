import { useEffect, useRef, useState } from 'react'
import { Animated, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Press, T } from './kit'
import type { Palette } from './theme'

/** A short message at the top of the screen, with an Undo button when there is something to take back. */
export function Toast({ text, undo, colors }: { text: string | null; undo: (() => void) | null; colors: Palette }) {
  const insets = useSafeAreaInsets()
  const opacity = useRef(new Animated.Value(0)).current
  const [shown, setShown] = useState(text)
  useEffect(() => {
    if (text) setShown(text)
    Animated.timing(opacity, { toValue: text ? 1 : 0, duration: text ? 180 : 260, useNativeDriver: true }).start()
  }, [text, opacity])
  return <Animated.View pointerEvents={text && undo ? 'box-none' : 'none'} style={[styles.toast, { top: insets.top + 8, opacity,
    backgroundColor: colors.scheme === 'light' ? '#17181C' : '#F4F3EE' }]}>
    <T v="label" accessibilityLiveRegion="polite" color={colors.scheme === 'light' ? '#F4F3EE' : '#17181C'} style={{ flexShrink: 1 }}>{shown}</T>
    {!!undo && <Press label="Undo" haptic="light" onPress={undo} style={{ paddingVertical: 8, paddingHorizontal: 12, marginVertical: -8, marginRight: -12 }}>
      <T v="label" color={colors.scheme === 'light' ? '#A9A3FF' : '#4E46B8'}>Undo</T>
    </Press>}
  </Animated.View>
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, maxWidth: '88%' },
})
