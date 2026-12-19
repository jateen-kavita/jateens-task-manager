import { useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import Constants from 'expo-constants'
import { useStore } from '../features/store'
import { CloudSettings } from '../features/CloudSettings'
import { LockSettings } from '../features/LockGate'
import type { ThemeMode } from '../domain/planner'
import { Card, Field, NavHeader, Row, Screen, SecondaryButton, Segmented, T, Toggle } from '../ui/kit'

export default function Settings() {
  const { plan, colors, run, cloud, displayName } = useStore()
  const [name, setName] = useState(plan.name ?? '')
  const section = (title: string) => <T v="label" color={colors.muted} style={{ marginTop: 6 }}>{title}</T>

  return <Screen header={<NavHeader title="Settings" back="Back" />}>
    {section('Profile')}
    <Field label="Your name" value={name} onChangeText={setName} placeholder={displayName || 'Jateen'} maxLength={40}
      onEndEditing={() => void run((latest) => ({ ...latest, name: name.trim() || undefined }))} returnKeyType="done" />

    {section('Appearance')}
    <Segmented<ThemeMode> value={plan.theme} onChange={(theme) => void run((latest) => ({ ...latest, theme }))}
      options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]} />

    {section('Reminders')}
    <Card style={{ paddingVertical: 4 }}>
      <Row icon="notifications-none" label="Notifications & Snooze" onPress={() => router.push('/notifications')} />
      <Row icon="vibration" label="Haptics" right={<Toggle label="Haptics" value={plan.haptics !== false}
        onChange={(haptics) => void run((latest) => ({ ...latest, haptics }))} />} />
      <Row icon="visibility-off" label="Hide task titles in alerts" last right={<Toggle label="Hide task titles in alerts"
        value={plan.hideTitles !== false} onChange={(hide) => void run((latest) => ({ ...latest, hideTitles: hide }))} />} />
    </Card>

    {section('Cloud sync')}
    <Card style={{ gap: 10 }}><CloudSettings cloud={cloud} /></Card>

    {section('Privacy & Security')}
    <Card style={{ gap: 10 }}><LockSettings close={() => router.back()} /></Card>

    <View style={{ gap: 10, marginTop: 6 }}>
      <SecondaryButton label="Show Welcome screen" icon="waving-hand" onPress={() => { if (router.canDismiss()) router.dismissAll(); router.replace('/') }} />
      <T v="mono" color={colors.faint} style={{ textAlign: 'center' }}>Daymark {Constants.expoConfig?.version ?? ''}</T>
    </View>
  </Screen>
}
