import { useState } from 'react'
import { ActivityIndicator, Modal, Pressable, Share, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { useCovered } from './cover'
import { T } from './kit'
import { neu, useColors } from './theme'

/** A PDF over the whole screen, drawn by iOS: scroll through the pages, pinch or double tap to zoom. `uri` is null when closed. */
export function PdfViewer({ uri, folder, name, onClose }: { uri: string | null; folder: string; name: string; onClose: () => void }) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const covered = useCovered()
  const [failed, setFailed] = useState<string | null>(null)
  const button = (icon: 'close' | 'ios-share', label: string, onPress: () => void) => <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress}
    style={[neu(colors).raised, { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }]}>
    <MaterialIcons name={icon} size={20} color={colors.primary} />
  </Pressable>
  return <Modal visible={uri !== null && !covered} animationType="slide" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        {button('close', 'Close PDF', onClose)}
        <T v="title" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{name}</T>
        {button('ios-share', 'Share PDF', () => { if (uri) void Share.share({ url: uri }).catch(() => undefined) })}
      </View>
      {uri !== null && (failed === uri ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T v="body" color={colors.muted} style={{ textAlign: 'center' }}>This PDF can't be shown here. Share it to open it in another app.</T>
      </View> : <WebView source={{ uri }} style={{ flex: 1, backgroundColor: colors.canvas }} originWhitelist={['file://*']} allowingReadAccessToURL={folder}
        javaScriptEnabled={false} startInLoadingState renderLoading={() => <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>}
        onError={() => setFailed(uri)} />)}
    </View>
  </Modal>
}
