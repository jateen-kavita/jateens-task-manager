import { useEffect, useRef, useState } from 'react'
import { Image, Modal, Pressable, ScrollView, useWindowDimensions, View, type GestureResponderEvent, type ScrollViewInstance } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { StatusBar } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCovered } from './cover'
import { T } from './kit'

const closest = 6, doubleTap = 2.5

/** One photo that can be pinched, dragged and double-tapped, with the zooming iOS itself does. */
function Zoomable({ uri, width, height }: { uri: string; width: number; height: number }) {
  const scroll = useRef<ScrollViewInstance>(null)
  const scale = useRef(1)
  const lastTap = useRef(0)
  const tap = (event: GestureResponderEvent) => {
    const { locationX, locationY, timestamp } = event.nativeEvent
    const twice = timestamp - lastTap.current < 300
    lastTap.current = twice ? 0 : timestamp
    if (!twice) return
    const w = width / doubleTap, h = height / doubleTap
    scroll.current?.scrollResponderZoomTo(scale.current > 1.05 ? { x: 0, y: 0, width, height, animated: true } : { x: locationX - w / 2, y: locationY - h / 2, width: w, height: h, animated: true })
  }
  return <ScrollView ref={scroll} style={{ width, height }} contentContainerStyle={{ width, height }} minimumZoomScale={1} maximumZoomScale={closest}
    bouncesZoom centerContent pinchGestureEnabled showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
    contentInsetAdjustmentBehavior="never" scrollEventThrottle={32} onScroll={(event) => { scale.current = event.nativeEvent.zoomScale ?? 1 }}>
    <Pressable onPress={tap} accessibilityRole="image" accessibilityLabel="Photo" accessibilityHint="Pinch or double tap to zoom">
      <Image source={{ uri }} resizeMode="contain" style={{ width, height }} />
    </Pressable>
  </ScrollView>
}

/** Photos over the whole screen: pinch in and out to zoom, swipe for the next one. `start` is the one to open, null when closed. */
export function PhotoViewer({ photos, start, onClose }: { photos: string[]; start: number | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const covered = useCovered()
  const [page, setPage] = useState(start ?? 0)
  useEffect(() => { if (start !== null) setPage(start) }, [start])
  return <Modal visible={start !== null && !covered} transparent animationType="fade" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {start !== null && <StatusBar style="light" />}
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: (start ?? 0) * width, y: 0 }} contentInsetAdjustmentBehavior="never"
        onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}>
        {photos.map((uri, i) => <Zoomable key={uri + i} uri={uri} width={width} height={height} />)}
      </ScrollView>
      {photos.length > 1 && <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 16, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ backgroundColor: 'rgba(60,60,64,0.8)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 }}>
          <T v="label" color="#FFFFFF">{Math.min(page, photos.length - 1) + 1} of {photos.length}</T>
        </View>
      </View>}
      <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} hitSlop={10}
        style={{ position: 'absolute', top: insets.top + 10, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(60,60,64,0.8)', alignItems: 'center', justifyContent: 'center' }}>
        <MaterialIcons name="close" size={22} color="#FFFFFF" />
      </Pressable>
    </View>
  </Modal>
}
