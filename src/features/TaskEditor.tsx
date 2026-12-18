import { useState } from 'react'
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { localDate, localTime, parseCapture, readLocalDateTime, type Area, type Task } from '../domain/planner'
import { Button, type Palette } from './controls'

export function TaskEditor({ original, suggestedDate, colors, close, save, remove }: {
  original: Task | null
  suggestedDate?: string
  colors: Palette
  close: () => void
  save: (task: Task) => Promise<void>
  remove: (task: Task) => Promise<void>
}) {
  const format = (value: number | null | undefined) => value ? localDate(value) + ' ' + localTime(value) : ''
  const [title, setTitle] = useState(original?.title ?? '')
  const [minutes, setMinutes] = useState(String(original?.minutes ?? 25))
  const [area, setArea] = useState<Area>(original?.area ?? 'Personal')
  const [work, setWork] = useState(format(original?.workAt) || suggestedDate || '')
  const [due, setDue] = useState(format(original?.dueAt))
  const [reminder, setReminder] = useState(original?.remindBefore?.toString() ?? '')
  const [priority, setPriority] = useState(original?.priority ?? 0)
  const [checklist, setChecklist] = useState(original?.steps.map((step) => step.title).join('\n') ?? '')
  const [capture, setCapture] = useState('')
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const fieldStyle = [styles.field, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surface }]
  const dirty = title !== (original?.title ?? '') || minutes !== String(original?.minutes ?? 25)
    || area !== (original?.area ?? 'Personal') || work !== (format(original?.workAt) || suggestedDate || '')
    || due !== format(original?.dueAt) || priority !== (original?.priority ?? 0)
    || reminder !== (original?.remindBefore?.toString() ?? '')
    || checklist !== (original?.steps.map((step) => step.title).join('\n') ?? '') || Boolean(capture)
  function confirmClose() {
    if (!dirty) return close()
    Alert.alert('Discard edits?', 'Your changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: close },
    ])
  }
  function parse() {
    const result = parseCapture(capture, Date.now())
    setTitle(capture.split(/,?\s+with a \d+[- ]minute/i)[0].trim().slice(0,160))
    if (result.minutes) setMinutes(String(result.minutes))
    if (result.workAt) setWork(format(result.workAt))
    if (result.reminder !== null) setReminder(String(result.reminder))
    setPreview([result.minutes && result.minutes + ' min', result.workAt && format(result.workAt),
      result.reminder && 'Reminder requested ' + result.reminder + ' min before'].filter(Boolean).join(' · ') || 'Review the title and fill in the details below.')
  }
  async function submit() {
    if (saving) return
    const estimate = Number(minutes)
    const workAt = readLocalDateTime(work.trim())
    const dueAt = readLocalDateTime(due.trim())
    if (!title.trim() || !Number.isInteger(estimate) || estimate < 1 || estimate > 1440) {
      return setError('Enter a title and an estimate from 1 to 1,440 minutes.')
    }
    if ((work.trim() && workAt === null) || (due.trim() && dueAt === null)) {
      return setError('Use YYYY-MM-DD HH:mm for dates and times.')
    }
    const remindBefore = reminder.trim() ? Number(reminder) : null
    if (remindBefore !== null && (!Number.isInteger(remindBefore) || remindBefore < 0 || remindBefore > 10080 || workAt === null)) {
      return setError('A reminder needs a work block and an offset from 0 to 10,080 minutes.')
    }
    const previousSteps = new Map<string, Task['steps']>()
    for (const step of original?.steps ?? []) previousSteps.set(step.title, [...(previousSteps.get(step.title) ?? []), step])
    const names=checklist.split('\n').map((name)=>name.trim()).filter(Boolean)
    if (names.length>160 || names.some((name)=>name.length>160)) return setError('Use at most 160 checklist items and 160 characters per item.')
    const steps = names.map((name) =>
      previousSteps.get(name)?.shift() ?? { id:randomUUID(), title:name, done:false })
    setSaving(true)
    try {
      await save({ id:original?.id ?? randomUUID(), title:title.trim(), minutes:estimate, area, priority,
        workAt, dueAt, remindBefore, steps, doneAt:original?.doneAt ?? null, focusedSeconds:original?.focusedSeconds ?? 0 })
      close()
    } catch (error) {
      setError(error instanceof Error && error.message.startsWith('This task changed')
        ? error.message : 'Could not save the task. Your edits are still here.')
    } finally {
      setSaving(false)
    }
  }
  return <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={confirmClose}>
    <ScrollView keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.canvas }} contentContainerStyle={styles.content}>
      <View style={styles.row}><Button colors={colors} label="Cancel" onPress={confirmClose}/><Text style={[styles.heading,{color:colors.ink}]}>{original ? 'Task details' : 'Quick add'}</Text></View>
      {!original && <>
        <Text style={{ color: colors.muted }}>Smart capture</Text>
        <TextInput accessibilityLabel="Smart capture" value={capture} onChangeText={setCapture} style={fieldStyle} placeholder="30-minute practice tomorrow at 10 PM" placeholderTextColor={colors.muted}/>
        <Button colors={colors} label="Preview fields" onPress={parse}/>
        {!!preview && <Text style={{color:colors.ink}}>{preview}</Text>}
      </>}
      <TextInput accessibilityLabel="Task title" value={title} onChangeText={setTitle} maxLength={160} style={fieldStyle} placeholder="Task title" placeholderTextColor={colors.muted}/>
      <View style={styles.row}>{(['Work','Study','Personal'] as const).map((item) =>
        <Button key={item} colors={colors} label={item} active={area===item} onPress={() => setArea(item)}/>)}</View>
      <Text style={{color:colors.muted}}>Estimated minutes</Text>
      <TextInput accessibilityLabel="Estimated minutes" value={minutes} onChangeText={setMinutes} inputMode="numeric" maxLength={4} style={fieldStyle}/>
      <Text style={{color:colors.muted}}>Work on</Text>
      <TextInput accessibilityLabel="Work on date and time" value={work} onChangeText={setWork} style={fieldStyle} placeholder="YYYY-MM-DD HH:mm" placeholderTextColor={colors.muted}/>
      <Text style={{color:colors.muted}}>Due</Text>
      <TextInput accessibilityLabel="Due date and time" value={due} onChangeText={setDue} style={fieldStyle} placeholder="YYYY-MM-DD HH:mm" placeholderTextColor={colors.muted}/>
      <Text style={{color:colors.muted}}>Remind me · minutes before work</Text>
      <TextInput accessibilityLabel="Reminder minutes before work" value={reminder} onChangeText={setReminder} style={fieldStyle} inputMode="numeric" placeholder="Optional · 0 for at start" placeholderTextColor={colors.muted}/>
      <Text style={{color:colors.muted}}>Priority</Text>
      <View style={styles.row}>{['Normal','Low','High','Urgent'].map((label,index) =>
        <Button key={label} colors={colors} label={label} active={priority===index} onPress={() => setPriority(index)}/>)}</View>
      <TextInput accessibilityLabel="Checklist, one item per line" value={checklist} onChangeText={setChecklist} multiline maxLength={2400} style={fieldStyle} placeholder="Checklist · one item per line" placeholderTextColor={colors.muted}/>
      {!!error && <Text accessibilityLiveRegion="polite" style={{color:colors.danger}}>{error}</Text>}
      <Button colors={colors} label={saving ? 'Saving…' : original ? 'Save task' : 'Add task'} active onPress={() => void submit()} />
      {!!original && !original.doneAt && <Button colors={colors} label="Mark done" onPress={() => {
        Alert.alert('Complete this task?', 'Checklist progress will be kept.', [
          { text:'Cancel', style:'cancel' },
          { text:'Complete', onPress:() => void save({...original,doneAt:Date.now()}).then(close).catch(() => setError('Could not update this task.')) },
        ])
      }}/>}
      {!!original?.doneAt && <Button colors={colors} label="Reopen task" onPress={() => {
        void save({...original,doneAt:null}).then(close).catch(() => setError('Could not update this task.'))
      }}/>}
      {!!original && <Button colors={colors} label="Delete task" onPress={() => {
        Alert.alert('Delete this task?', original.title, [
          { text:'Cancel',style:'cancel' },
          { text:'Delete',style:'destructive',onPress:() => void remove(original).then(close).catch(() => setError('Could not delete this task.')) },
        ])
      }}/>}
    </ScrollView>
  </Modal>
}
const styles = StyleSheet.create({
  content:{padding:16,paddingTop:22,paddingBottom:48,gap:14},
  row:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8},
  heading:{fontSize:24,fontWeight:'700'},
  field:{borderWidth:1,borderRadius:14,padding:14,minHeight:48,fontSize:16},
})
