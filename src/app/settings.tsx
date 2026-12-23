import { useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import Constants from 'expo-constants'
import DateTimePicker from '@react-native-community/datetimepicker'
import { readPermission, requestPermission } from '../platform/reminders'
import { useStore } from '../features/store'
import { CloudSettings } from '../features/CloudSettings'
import { BreaksSheet } from '../features/BreaksSheet'
import { RestoreBackup } from '../features/RestoreBackup'
import { exportData } from '../features/exportData'
import { LockSettings } from '../features/LockGate'
import type { ThemeMode } from '../domain/planner'
import { Card, Field, NavHeader, PrimaryButton, Row, Screen, SecondaryButton, Segmented, Sheet, T, Toggle } from '../ui/kit'
import { clock } from '../ui/format'

export default function Settings() {
  const { plan, colors, run, cloud, displayName, toast } = useStore()
  const [name, setName] = useState(plan.name ?? '')
  const [editing, setEditing] = useState<'morningAt' | 'eveningAt' | null>(null)
  const [draftTime, setDraftTime] = useState(0)
  const timeOf = (minutes: number) => clock(new Date().setHours(Math.floor(minutes / 60), minutes % 60, 0, 0))
  const setAgenda = async (key: 'morningAt' | 'eveningAt', value: number | null) => {
    if (value !== null && !await readPermission() && !await requestPermission()) toast('Allow notifications in iOS Settings to get this alert')
    void run((latest) => ({ ...latest, [key]: value }))
  }
  const agendaRow = (key: 'morningAt' | 'eveningAt', label: string, icon: 'wb-sunny' | 'nightlight', fallback: number, last = false) => {
    const value = plan[key]
    return <Row icon={icon} label={label} last={last} value={value != null ? timeOf(value) : undefined}
      onPress={value != null ? () => { setDraftTime(value); setEditing(key) } : undefined}
      right={<Toggle label={label} value={value != null} onChange={(on) => void setAgenda(key, on ? fallback : null)} />} />
  }
  const [breaks, setBreaksOpen] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [exporting, setExporting] = useState(false)
  const save = async (kind: 'pdf' | 'csv') => {
    if (exporting) return
    setExporting(true)
    try {
      const { shared, left } = await exportData(plan, kind)
      if (shared) toast(left ? 'Exported, without ' + left + (left === 1 ? ' photo' : ' photos') : 'Exported')
    } catch { toast('Could not make the file. Please try again.') }
    finally { setExporting(false) }
  }
  const section = (title: string) => <T v="label" color={colors.muted} style={{ marginTop: 6 }}>{title}</T>

  return <Screen header={<NavHeader title="Settings" back="Back" />}>
    {section('Profile')}
    <Field label="Your name" value={name} onChangeText={setName} placeholder={displayName || 'Jateen'} maxLength={40}
      onEndEditing={() => void run((latest) => ({ ...latest, name: name.trim() || undefined }))} returnKeyType="done" />

    {section('Appearance')}
    <Segmented<ThemeMode> value={plan.theme} onChange={(theme) => void run((latest) => ({ ...latest, theme }))}
      options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]} />

    {section('Focus')}
    <Card style={{ paddingVertical: 4 }}>
      <Row icon="timelapse" label="Pomodoro breaks" value={plan.pomodoro?.on ? plan.pomodoro.focus + ' / ' + plan.pomodoro.rest + ' min' : 'Off'} last onPress={() => setBreaksOpen(true)} />
    </Card>
    <BreaksSheet visible={breaks} onClose={() => setBreaksOpen(false)} />
    <RestoreBackup visible={restoring} onClose={() => setRestoring(false)} />

    {section('Reminders')}
    <Card style={{ paddingVertical: 4 }}>
      <Row icon="notifications-none" label="Notifications & Snooze" onPress={() => router.push('/notifications')} />
      {agendaRow('morningAt', 'Morning Agenda', 'wb-sunny', 8 * 60)}
      {agendaRow('eveningAt', 'Evening Review', 'nightlight', 21 * 60 + 30)}
      <Row icon="vibration" label="Haptics" right={<Toggle label="Haptics" value={plan.haptics !== false}
        onChange={(haptics) => void run((latest) => ({ ...latest, haptics }))} />} />
      <Row icon="volume-up" label="Sounds" right={<Toggle label="Sounds" value={plan.sounds !== false}
        onChange={(sounds) => void run((latest) => ({ ...latest, sounds }))} />} />
      <Row icon="visibility-off" label="Hide task titles in alerts" last right={<Toggle label="Hide task titles in alerts"
        value={plan.hideTitles !== false} onChange={(hide) => void run((latest) => ({ ...latest, hideTitles: hide }))} />} />
    </Card>

    {section('Cloud sync')}
    <Card style={{ gap: 10 }}><CloudSettings cloud={cloud} /></Card>

    <Card style={{ paddingVertical: 4 }}>
      <Row icon="restore-from-trash" label="Recently deleted" value={plan.trash?.length ? String(plan.trash.length) : 'Empty'} onPress={() => router.push('/deleted')} />
      <Row icon="history" label="Restore from backup" last onPress={() => setRestoring(true)} />
    </Card>

    {section('Export my data')}
    <Card style={{ paddingVertical: 4 }}>
      <Row icon="picture-as-pdf" label="Tasks and notes" value={exporting ? 'Preparing…' : 'PDF'} onPress={() => void save('pdf')} />
      <Row icon="table-chart" label="Tasks for Excel" value={exporting ? 'Preparing…' : 'CSV'} onPress={() => void save('csv')} />
      <T v="bodySm" color={colors.muted} style={{ paddingVertical: 12 }}>The file isn't locked, so keep it somewhere safe.</T>
    </Card>

    {section('Privacy & Security')}
    <Card style={{ gap: 10 }}><LockSettings close={() => router.back()} /></Card>

    <View style={{ gap: 10, marginTop: 6 }}>
      <SecondaryButton label="Show Welcome screen" icon="waving-hand" onPress={() => { if (router.canDismiss()) router.dismissAll(); router.replace('/') }} />
      <T v="mono" color={colors.faint} style={{ textAlign: 'center' }}>Daymark {Constants.expoConfig?.version ?? ''}</T>
    </View>
    <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={editing === 'morningAt' ? 'Morning Agenda' : 'Evening Review'}>
      <DateTimePicker mode="time" display="spinner" minuteInterval={5} themeVariant={colors.scheme} textColor={colors.ink}
        value={new Date(new Date().setHours(Math.floor(draftTime / 60), draftTime % 60, 0, 0))}
        onChange={(_, date) => { if (date) setDraftTime(date.getHours() * 60 + date.getMinutes()) }} />
      <PrimaryButton label="Set time" onPress={() => { if (editing) void setAgenda(editing, draftTime); setEditing(null) }} />
    </Sheet>
  </Screen>
}
