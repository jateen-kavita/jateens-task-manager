import { useEffect, useReducer, useRef, useState } from 'react'
import { Image, Modal, Pressable, ScrollView, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus,
  useAudioRecorder, useAudioRecorderState } from 'expo-audio'
import type { Attachment } from '../domain/planner'
import { mmss } from '../ui/format'
import { Press, T } from '../ui/kit'
import { useCovered } from '../ui/cover'
import { neu, radius } from '../ui/theme'
import { useStore } from './store'
import { fileFor, importFile, watchAttachments } from './attachments'
import { play } from '../platform/sounds'

const maxRecordingSeconds = 7 * 60
const voicePreset = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000, sampleRate: 44_100 }

function useDownloads() {
  const [, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => watchAttachments(bump), [])
}

function Photo({ item, onOpen, onRemove }: { item: Attachment; onOpen: (uri: string) => void; onRemove?: () => void }) {
  const { colors } = useStore()
  const file = fileFor(item)
  return <View style={{ width: 76, height: 76 }}>
    <Press label="Open photo" onPress={() => file.exists && onOpen(file.uri)}
      style={[neu(colors).raised, { width: 76, height: 76, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }]}>
      {file.exists ? <Image source={{ uri: file.uri }} style={{ width: 76, height: 76 }} />
        : <MaterialIcons name="cloud-download" size={22} color={colors.faint} />}
    </Press>
    {onRemove && <Remove onPress={onRemove} />}
  </View>
}

function Voice({ item, onRemove }: { item: Attachment; onRemove?: () => void }) {
  const { colors } = useStore()
  const file = fileFor(item)
  const player = useAudioPlayer(file.exists ? file.uri : null)
  const status = useAudioPlayerStatus(player)
  useEffect(() => { if (status.didJustFinish) void player.seekTo(0) }, [status.didJustFinish, player])
  const toggle = () => {
    if (!file.exists) return
    if (status.playing) player.pause()
    else {
      void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false })
      player.play()
    }
  }
  const total = item.seconds ?? Math.round(status.duration || 0)
  const shown = status.playing || status.currentTime > 0 ? Math.floor(status.currentTime) : total
  return <View style={{ height: 76, justifyContent: 'center' }}>
    <Press label={status.playing ? 'Pause voice note' : 'Play voice note'} onPress={toggle}
      style={[neu(colors).raised, { height: 76, minWidth: 128, borderRadius: radius.md, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
      <View style={[neu(colors).primary, { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }]}>
        <MaterialIcons name={!file.exists ? 'cloud-download' : status.playing ? 'pause' : 'play-arrow'} size={22} color={colors.onPrimary} />
      </View>
      <View>
        <T v="labelSm" color={colors.primary}>Voice</T>
        <T v="mono" color={colors.muted}>{mmss(shown)}</T>
      </View>
    </Press>
    {onRemove && <Remove onPress={onRemove} />}
  </View>
}

function Remove({ onPress }: { onPress: () => void }) {
  const { colors } = useStore()
  return <Pressable accessibilityRole="button" accessibilityLabel="Remove attachment" onPress={onPress} hitSlop={8}
    style={{ position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink,
      alignItems: 'center', justifyContent: 'center' }}>
    <MaterialIcons name="close" size={15} color={colors.canvas} />
  </Pressable>
}

/** A row of photo thumbnails and voice notes. */
export function AttachmentStrip({ items, onRemove }: { items: Attachment[]; onRemove?: (id: string) => void }) {
  useDownloads()
  const covered = useCovered()
  const [viewing, setViewing] = useState<string | null>(null)
  if (!items.length) return null
  return <>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 8, paddingHorizontal: 4 }}>
      {items.map((item) => item.kind === 'image'
        ? <Photo key={item.id} item={item} onOpen={setViewing} onRemove={onRemove && (() => onRemove(item.id))} />
        : <Voice key={item.id} item={item} onRemove={onRemove && (() => onRemove(item.id))} />)}
    </ScrollView>
    <Modal visible={!!viewing && !covered} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
      <Pressable accessibilityLabel="Close photo" onPress={() => setViewing(null)}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' }}>
        {viewing && <Image source={{ uri: viewing }} resizeMode="contain" style={{ width: '100%', height: '80%' }} />}
      </Pressable>
    </Modal>
  </>
}

/** Mic recording for notes: tap once to start, again to stop and attach. */
export function useVoiceRecorder(onRecorded: (item: Attachment) => void, onError: (message: string) => void) {
  const recorder = useAudioRecorder(voicePreset)
  const state = useAudioRecorderState(recorder, 250)
  const busy = useRef(false)
  const seconds = Math.floor(state.durationMillis / 1000)

  const stop = async () => {
    await recorder.stop()
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false, interruptionMode: 'mixWithOthers' })
    play('stop')
    const uri = recorder.uri
    if (!uri) throw new Error('The recording could not be saved.')
    onRecorded(await importFile(uri, 'audio', 'audio/mp4', state.durationMillis / 1000))
  }

  const toggle = async () => {
    if (busy.current) return
    busy.current = true
    try {
      if (state.isRecording) await stop()
      else {
        const permission = await requestRecordingPermissionsAsync()
        if (!permission.granted) throw new Error('Allow microphone access in Settings to record a voice note.')
        play('record')
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
        await recorder.prepareToRecordAsync()
        // Let the start beep finish so it isn't in the recording.
        await new Promise((resolve) => setTimeout(resolve, 220))
        recorder.record()
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Recording failed.')
    } finally {
      busy.current = false
    }
  }

  useEffect(() => {
    if (state.isRecording && seconds >= maxRecordingSeconds) void toggle()
  })

  // Leaving the screen stops the microphone; other sounds go back to following the silent switch.
  const running = useRef(false)
  running.current = state.isRecording
  useEffect(() => () => { if (running.current) void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => undefined) }, [])

  return { recording: state.isRecording, seconds, toggle }
}
