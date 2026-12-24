import { useEffect, useMemo, useState } from 'react'
import { Alert, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { MaterialIcons } from '@expo/vector-icons'
import { randomUUID } from 'expo-crypto'
import { alignRepeat, minutesBetween, dayOf, dayStart, dueTooEarly, isSkipped, lastStep, isSkippedOnce, isSleep, minutesUntilLabel, reminderLimit, reminderOffsets, reminderTimes, remainingMinutes, taskColor, taskColors, withReminders, type Repeat, type Task } from '../domain/planner'
import { DateTimeSheet } from '../ui/DateTimeSheet'
import { clock, minutesLabel, progress, endLabel, relativeDateTime, dayInText } from '../ui/format'
import { useDiscardGuard, Card, Check, Chip, Field, IconTile, Inset, NavHeader, Press, Row, Screen, SecondaryButton, Segmented, SlideAction, T, Toggle } from '../ui/kit'
import { neu, radius, taskTints, type } from '../ui/theme'
import { looksLikeStudy, parseSmartCapture } from './capture'
import { useStore } from './store'
import { TaskTile } from './TaskBits'
import { TaskNotes } from './TaskNotes'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const durations = [5, 10, 15, 25, 30, 45, 60, 90, 120, 180, 240]
// Pick any number of these (up to 6); each one is its own alert before the task starts.
const reminderChoices = [0, 5, 10, 15, 30, 60, 120, 1440]

// New tasks with a time start with these reminders: 10 minutes before and at the start.
const defaultReminders = [10, 0]
// Area and priority are no longer shown. 'Study' means: ask about revision when it's done (see asksRevision).
const blank = (workAt: number | null): Task => withReminders({ id: randomUUID(), title: '', area: 'Personal', minutes: 25, priority: 1,
  workAt, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [] }, workAt === null ? [] : defaultReminders)

export function TaskForm({ original, initialWorkAt = null, day = null, onOwnDay }: { original: Task | null; initialWorkAt?: number | null; day?: number | null; onOwnDay?: (day: Task) => void }) {
  const { colors, now, saveTask, changeDay, deleteTask, skipTask, bringBack, setDone, startFocus, toggleStep, toggleStepOn, toast, plan } = useStore()
  const isNew = !original
  const [baseline, setBaseline] = useState<Task | null>(original)
  // A repeating task is shown and edited as it is on the day it was opened for.
  const viewed = original?.repeat && original.workAt !== null ? day ?? original.workAt : null
  const view = (task: Task) => viewed === null ? task : dayOf(task, viewed)
  const [draft, setDraft] = useState<Task>(() => original ? view(original) : blank(initialWorkAt))
  const [capture, setCapture] = useState('')
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [picker, setPicker] = useState<'work' | 'end' | 'due' | null>(null)
  const [step, setStep] = useState('')
  const [saving, setSaving] = useState(false)
  const update = (patch: Partial<Task>, field?: string) => {
    setDraft((current) => ({ ...current, ...patch }))
    if (field) setTouched((current) => ({ ...current, [field]: true }))
  }
  const setReminders = (offsets: number[]) => {
    setDraft((current) => withReminders(current, offsets))
    setTouched((current) => ({ ...current, reminder: true }))
  }
  const toggleReminder = (offset: number) => {
    const current = reminderOffsets(draft)
    if (current.includes(offset)) return setReminders(current.filter((item) => item !== offset))
    if (current.length >= reminderLimit) return toast('Up to ' + reminderLimit + ' reminders per task')
    setReminders([...current, offset])
  }
  const mode: 'once' | 'daily' | 'custom' = !draft.repeat ? 'once' : draft.repeat.every === 'day' ? 'daily' : 'custom'
  const setMode = (next: 'once' | 'daily' | 'custom') => {
    const day = new Date(draft.workAt ?? Date.now()).getDay()
    const repeat: Repeat | undefined = next === 'once' ? undefined : next === 'daily' ? { every: 'day' }
      : { every: 'week', days: draft.repeat?.every === 'week' ? draft.repeat.days : [day] }
    setDraft((current) => { const { repeat: _old, ...rest } = current; return repeat ? { ...rest, repeat } : rest })
    setTouched((current) => ({ ...current, repeat: true }))
  }
  const dirty = isNew ? Boolean(capture.trim() || draft.title.trim()) : JSON.stringify(draft) !== JSON.stringify(baseline && view(baseline))

  const guard = useDiscardGuard(dirty, 'Your edits to this task will be lost.')

  // Smart parse: fill fields from the summary unless the person has set them by hand.
  const parsed = useMemo(() => capture.trim() ? parseSmartCapture(capture, Date.now()) : null, [capture])
  useEffect(() => {
    if (!isNew || !parsed) return
    setDraft((current) => {
      const next = { ...current, title: parsed.title.slice(0, 160),
        minutes: !touched.minutes && parsed.minutes ? parsed.minutes : current.minutes,
        workAt: !touched.work && parsed.workAt ? parsed.workAt : current.workAt,
        dueAt: !touched.due && parsed.dueAt ? parsed.dueAt : current.dueAt,
        ...(!touched.revise ? { area: !parsed.repeat && looksLikeStudy(parsed.title) ? 'Study' as const : 'Personal' as const } : {}),
        ...(!touched.repeat && parsed.repeat ? { repeat: parsed.repeat } : {}) }
      return !touched.reminder && parsed.reminder !== null ? withReminders(next, [parsed.reminder]) : next
    })
  }, [parsed, isNew, touched])

  // Keep the screen in step if the task changes elsewhere (sync, focus session) while nothing is edited here.
  const stored = original ? plan.tasks.find((task) => task.id === original.id) ?? null : null
  useEffect(() => {
    if (!stored || !baseline || JSON.stringify(stored) === JSON.stringify(baseline)) return
    if (JSON.stringify(draft) === JSON.stringify(view(baseline))) { setDraft(view(stored)); setBaseline(stored) }
  }, [stored, baseline, draft])

  async function commit(after?: (task: Task) => void) {
    if (saving) return
    const title = draft.title.trim()
    if (!title) return toast('Give the task a title')
    if (reminderOffsets(draft).length && draft.workAt === null) return toast('Set a start time for the reminders')
    if (draft.repeat && draft.workAt === null) return toast('Set a start time for a repeating task')
    if (draft.busy && draft.workAt === null) return toast('Pick when you\'re busy')
    const scope = await askScope()
    if (!scope) return
    setSaving(true)
    const { description, ...rest } = draft
    const same = JSON.stringify(draft.repeat) === JSON.stringify(baseline?.repeat)
    const written: Task = description?.trim() ? { ...rest, title, description: description.trim() } : { ...rest, title }
    // A date that isn't one of the chosen weekdays moves to the first one that is.
    const task = isNew || !baseline?.repeat || (same && scope === 'all' && draft.workAt !== viewed) ? alignRepeat(written) : written
    const saved = scope === 'one' ? await changeDay(baseline!, viewed!, task) : await saveTask(task, baseline, viewed) ? task : null
    setSaving(false)
    if (!saved) return
    if (after) after(saved)
    else { toast(isNew ? 'Task added' : scope === 'one' ? 'Only this day changed' : 'Saved'); guard.leave() }
  }

  /** Which days of a repeating task a change is for; null when the person cancels. Other tasks have only one answer. */
  function askScope(): Promise<'one' | 'all' | null> {
    if (!baseline?.repeat || viewed === null || draft.workAt === null) return Promise.resolve('all')
    const moved = dayStart(draft.workAt) !== dayStart(viewed)
    const ask = (title: string, message: string, options: { text: string; scope: 'one' | 'all' }[]) => new Promise<'one' | 'all' | null>((resolve) =>
      Alert.alert(title, message, [...options.map(({ text, scope }) => ({ text, onPress: () => resolve(scope) })), { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(null) }]))
    if (!draft.repeat) return ask('Stop repeating?', 'It stays once, ' + relativeDateTime(draft.workAt, now) + '. Days you did, skipped or missed stay on your plan. Later days are removed.',
      [{ text: 'Stop repeating', scope: 'all' }])
    // New weekdays are about every day.
    if (JSON.stringify(draft.repeat) !== JSON.stringify(baseline.repeat)) return Promise.resolve('all')
    return ask('Change which days?', moved ? 'If you choose all days, the days before ' + dayInText(draft.workAt, now) + ' stay on your plan as skipped.' : 'This task repeats.', [
      { text: 'Only ' + dayInText(viewed, now), scope: 'one' }, { text: moved ? 'All days from ' + dayInText(draft.workAt, now) : 'All days', scope: 'all' }])
  }

  const close = () => router.back()

  // Ticking the last step ticks the task too. It waits for the step to be saved, then goes the way of the tick at the top.
  const [finished, setFinished] = useState(false)
  useEffect(() => { if (finished) { setFinished(false); toggleDone() } }, [finished])

  function toggle(stepId: string) {
    const last = !isNew && !skipped && !skippedOnce && lastStep(draft, stepId, plan.session)
    const steps = draft.steps.map((item) => item.id === stepId ? { ...item, done: !item.done } : item)
    const elsewhere = viewed !== null && !!baseline?.repeat && baseline.workAt !== null && dayStart(viewed) !== dayStart(baseline.workAt)
    if (elsewhere) {
      // With other edits still open, the tick waits for Save like they do.
      if (dirty || !baseline!.steps.some((item) => item.id === stepId)) return setDraft({ ...draft, steps })
      if (saving) return
      setSaving(true)
      void toggleStepOn(draft.id, viewed!, stepId).then((own) => {
        setSaving(false)
        if (!own) return
        setBaseline(own)
        setDraft(own)
        onOwnDay?.(own)
        if (last) setFinished(true)
      })
      return
    }
    if (!isNew && baseline && baseline.steps.some((item) => item.id === stepId)) {
      // Checklist ticks on a saved task apply immediately, like a real checklist.
      void toggleStep(draft.id, stepId).then((ok) => { if (ok && last) setFinished(true) })
      setBaseline({ ...baseline, steps: baseline.steps.map((item) => item.id === stepId ? { ...item, done: !item.done } : item) })
    } else if (last) setFinished(true)
    setDraft({ ...draft, steps })
  }

  function addStep() {
    const title = step.trim()
    if (!title) return
    if (draft.steps.length >= 160) return toast('A task can have up to 160 steps')
    update({ steps: [...draft.steps, { id: randomUUID(), title: title.slice(0, 160), done: false }] })
    setStep('')
  }

  const tints = taskTints[colors.scheme]
  const p = progress(draft)
  const offsets = reminderOffsets(draft)
  const alertTimes = reminderTimes(draft)
  const blockLabel = draft.workAt === null ? 'Not scheduled'
    : relativeDateTime(draft.workAt, now)

  const toggleDone = () => {
    if (stored && isSkippedOnce(stored) && !dirty) return void bringBack(stored, null).then((ok) => { if (ok) guard.leave() })
    if (dirty) return void commit((task) => { void setDone(task, !draft.doneAt); guard.leave() })
    void setDone(draft, !draft.doneAt).then((ok) => { if (ok) guard.leave() })
  }
  // The day of a repeating task this screen was opened for; it can be left out without touching the other days.
  const skipAt = original?.repeat && !original.doneAt && original.workAt !== null ? day ?? original.workAt : null
  const canSkip = skipAt !== null && !!stored && !isSkipped(stored, skipAt)
  const skipped = skipAt !== null && !!stored && isSkipped(stored, skipAt)
  // A task that happens once is skipped as a whole.
  const canSkipOnce = !!stored && !stored.repeat && !draft.repeat && stored.doneAt === null
  const skippedOnce = !!stored && isSkippedOnce(stored)
  const leave = (ok: boolean) => { if (ok) guard.leave() }
  const skip = () => { if (skipAt !== null) void skipTask(original!, skipAt).then(leave) }
  const skipWhole = () => {
    if (dirty) return void commit((task) => { void skipTask(task, null); guard.leave() })
    void skipTask(original!, null).then(leave)
  }
  const remove = () => Alert.alert(draft.repeat ? 'Delete this repeating task?' : 'Delete this task?', draft.title, [
    { text: 'Cancel', style: 'cancel' },
    ...(canSkip ? [{ text: 'Skip only ' + dayInText(skipAt!, now), onPress: skip }] : []),
    { text: draft.repeat ? 'Delete every day' : 'Delete', style: 'destructive', onPress: () => void deleteTask(original!).then((ok) => { if (ok) guard.leave() }) },
  ])

  const footer = isNew ? <SlideAction label={saving ? 'Adding…' : draft.busy ? 'Add Busy Time →' : 'Add Task to Schedule →'} onPress={() => void commit()} />
    : draft.doneAt || draft.busy ? undefined : <SlideAction label={'Start ' + minutesLabel(remainingMinutes(draft)) + ' →'}
      onPress={() => dirty ? void commit((task) => { guard.leave(); void startFocus(task) }) : (guard.leave(), void startFocus(draft))} />

  return <Screen footer={footer} header={<NavHeader title={isNew ? 'Add Task' : 'Details'} back={isNew ? 'Cancel' : 'Back'} onBack={close} rightWidth={132}
    right={!isNew ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Press label="Delete task" onPress={remove} style={[neu(colors).raised, styles.icon]}>
        <MaterialIcons name="delete-outline" size={19} color={colors.danger} />
      </Press>
      <Press label={draft.doneAt ? 'Reopen task' : draft.repeat ? 'Done for now' : 'Mark done'} onPress={toggleDone}
        style={[draft.doneAt ? neu(colors).primary : neu(colors).raised, styles.icon]}>
        <MaterialIcons name={draft.doneAt ? 'undo' : 'check'} size={19} color={draft.doneAt ? colors.onPrimary : colors.success} />
      </Press>
      <Press label="Save" disabled={!dirty || saving} onPress={() => void commit()}
        style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' }]}>
        <T v="label" color={colors.primary}>Save</T></Press>
    </View> : undefined} />}>

    {isNew ? <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <IconTile size={38} />
        <T v="overline" color={colors.primary} style={{ flex: 1 }}>Task summary</T>
        <View style={[neu(colors).inset, { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 }]}>
          <T v="labelSm" color={colors.primary}>{parsed && (parsed.minutes || parsed.workAt || parsed.reminder !== null) ? 'Smart Parse ✓' : 'Smart Parse'}</T>
        </View>
      </View>
      <Inset style={{ borderRadius: radius.lg, padding: 14 }}>
        <TextInput autoFocus multiline value={capture} onChangeText={setCapture} maxLength={400}
          accessibilityLabel="Task summary" placeholderTextColor={colors.faint}
          placeholder="e.g. 30-minute CSAT practice tomorrow at 10 PM with a 10-minute prior reminder"
          style={[type.title, { color: colors.ink, minHeight: 56 }]} />
      </Inset>
      {!!parsed?.note && <T v="bodySm" color={colors.warning}>{parsed.note}</T>}
      {!!parsed && <View style={{ gap: 6 }}>
        <T v="labelSm" color={colors.muted}>Title</T>
        <TextInput value={draft.title} onChangeText={(title) => update({ title })} maxLength={160} accessibilityLabel="Task title"
          style={[type.titleSm, { color: colors.ink }]} placeholder="Task title" placeholderTextColor={colors.faint} />
        <TextInput value={draft.description ?? ''} onChangeText={(description) => update({ description })} multiline maxLength={2000}
          accessibilityLabel="Task description" placeholder="Add details (optional)" placeholderTextColor={colors.faint}
          style={[type.bodySm, { color: colors.muted }]} />
      </View>}
    </Card> : <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <TaskTile task={draft} size={48} />
        <TextInput value={draft.title} onChangeText={(title) => update({ title })} multiline maxLength={160} accessibilityLabel="Task title"
          style={[type.headline, { color: draft.doneAt ? colors.faint : colors.ink, flex: 1, paddingTop: 0 }]} />
      </View>
      <TextInput value={draft.description ?? ''} onChangeText={(description) => update({ description })} multiline maxLength={2000}
        accessibilityLabel="Task description" placeholder="Add details…" placeholderTextColor={colors.faint}
        style={[type.body, { color: colors.muted, paddingVertical: 2 }]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {draft.doneAt && skippedOnce ? <Chip icon="event-busy" label={'Skipped ' + relativeDateTime(draft.doneAt, now)} tone="warning" />
          : draft.doneAt && <Chip icon="check" label={'Done ' + relativeDateTime(draft.doneAt, now)} tone="success" />}
        {draft.focusedSeconds > 0 && <Chip icon="timer" label={Math.round(draft.focusedSeconds / 60) + ' min focused'} tone="primary" />}
        {draft.dueAt !== null && !draft.doneAt && draft.dueAt < now && <Chip label="Overdue" tone="danger" />}
      </View>
    </Card>}

    <Card style={{ gap: 4, paddingVertical: 6 }}>
      <Row icon="event" label="Starts on" value={blockLabel} onPress={() => setPicker('work')} />
      {/* The end follows the start and the duration; choosing an end sets the duration. */}
      <Row icon="stop-circle" label="Ends on" value={draft.workAt === null ? 'Set the start first' : endLabel(draft.workAt, draft.workAt + draft.minutes * 60_000, now)}
        onPress={() => setPicker(draft.workAt === null ? 'work' : 'end')} />
      {!draft.busy && <Row icon="flag" iconColor={colors.warning} label="Due" value={draft.dueAt === null ? 'No deadline' : relativeDateTime(draft.dueAt, now)} onPress={() => setPicker('due')} />}
      {!draft.busy && dueTooEarly(draft) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8 }}>
        <MaterialIcons name="warning-amber" size={18} color={colors.danger} />
        <T v="bodySm" color={colors.danger} style={{ flex: 1 }}>The deadline is before the start. Move one of them.</T>
      </View>}
      <View style={{ paddingVertical: 10, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T v="titleSm">Duration</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Press label="Shorter" onPress={() => update({ minutes: Math.min(draft.minutes, Math.max(5, Math.ceil(draft.minutes / 5) * 5 - 5)) }, 'minutes')} style={[neu(colors).raised, { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }]}>
              <MaterialIcons name="remove" size={18} color={colors.ink} /></Press>
            <Inset style={{ borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6, minWidth: 74, alignItems: 'center' }}>
              <T v="mono" style={{ fontSize: 14 }}>{minutesLabel(draft.minutes)}</T></Inset>
            <Press label="Longer" onPress={() => update({ minutes: Math.min(1440, Math.floor(draft.minutes / 5) * 5 + 5) }, 'minutes')} style={[neu(colors).raised, { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }]}>
              <MaterialIcons name="add" size={18} color={colors.ink} /></Press>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {durations.map((value) => <Chip key={value} label={minutesLabel(value)} tone="raised" selected={draft.minutes === value}
            onPress={() => update({ minutes: value }, 'minutes')} />)}
        </View>
      </View>
    </Card>

    <Card style={{ gap: 10 }}>
      <T v="titleSm">Schedule</T>
      <Segmented value={mode} onChange={setMode}
        options={[{ value: 'once', label: 'Once' }, { value: 'daily', label: 'Daily' }, { value: 'custom', label: 'Custom' }]} />
      {mode === 'custom' && draft.repeat?.every === 'week' && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[1, 2, 3, 4, 5, 6, 0].map((day) => {
          const on = draft.repeat?.every === 'week' && draft.repeat.days.includes(day)
          return <Press key={day} label={weekdays[day]} role="checkbox" selected={on} haptic="select" onPress={() => {
            if (draft.repeat?.every !== 'week') return
            const days = on ? draft.repeat.days.filter((d) => d !== day) : [...draft.repeat.days, day].sort()
            if (days.length) update({ repeat: { every: 'week', days } })
          }} style={[on ? neu(colors).pressed : neu(colors).raised, { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' }]}>
            <T v="labelSm" color={on ? colors.onPrimary : colors.muted}>{weekdays[day]}</T>
          </Press>
        })}
      </View>}
      {draft.repeat && <T v="bodySm" color={colors.muted}>{draft.workAt === null ? 'Pick a start above to start the repeat.'
        : 'Marking it done moves it to the next ' + (draft.repeat.every === 'day' ? 'day' : 'selected day') + ' with a fresh checklist.'}</T>}
      {canSkip && <SecondaryButton icon="event-busy" label={'Skip ' + dayInText(skipAt!, now)} onPress={skip} />}
      {canSkipOnce && <SecondaryButton icon="event-busy" label="Skip this task" onPress={skipWhole} />}
      {skippedOnce && <SecondaryButton icon="undo" tone="primary" label="Skipped. Bring it back" onPress={() => void bringBack(original!, null).then(leave)} />}
      {skipped && <SecondaryButton icon="undo" tone="primary" label={'Skipped. Bring back ' + dayInText(skipAt!, now)}
        onPress={() => void bringBack(original!, skipAt!).then((ok) => { if (ok) guard.leave() })} />}
    </Card>

    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialIcons name="notifications-active" size={18} color={colors.primary} />
          <T v="titleSm">Reminders</T>
        </View>
        {offsets.length > 0 && <T v="labelSm" color={colors.primary}>{offsets.length} set</T>}
      </View>
      {draft.workAt === null ? <T v="bodySm" color={colors.muted}>Set a start time to get reminders before it starts.</T>
        : <>
          <T v="bodySm" color={colors.muted}>Tap as many as you like. Each one alerts you before the task starts.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Chip label="None" tone="raised" selected={offsets.length === 0} onPress={() => setReminders([])} />
            {reminderChoices.map((offset) => <Chip key={offset} label={offset ? minutesUntilLabel(offset) : 'At start'}
              tone="raised" selected={offsets.includes(offset)} onPress={() => toggleReminder(offset)} />)}
          </View>
          {alertTimes.length > 0 && <T v="mono" color={colors.primary}>Alerts at {alertTimes.map((at) => clock(at)).join(' · ')}</T>}
        </>}
    </Card>

    {!draft.busy && <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="titleSm">Checklist</T>
        {p.total > 0 && <Chip label={p.summary!} tone="primary" />}
      </View>
      {draft.steps.map((item) => <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1 }}><Check checked={item.done} label={item.title} onPress={() => toggle(item.id)} /></View>
        <Press label={'Remove ' + item.title} haptic="select" style={{ padding: 6 }}
          onPress={() => update({ steps: draft.steps.filter((entry) => entry.id !== item.id) })}>
          <MaterialIcons name="close" size={18} color={colors.faint} />
        </Press>
      </View>)}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Field value={step} onChangeText={setStep} placeholder="Add checklist step…" onSubmitEditing={addStep}
          returnKeyType="done" submitBehavior="submit" maxLength={160} accessibilityLabel="New checklist step" /></View>
        <Press label="Add step" onPress={addStep} style={[neu(colors).raised, { borderRadius: radius.full, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' }]}>
          <T v="label" color={colors.primary}>+ Add</T>
        </Press>
      </View>
    </Card>}

    {original && <TaskNotes task={original} />}

    {!draft.busy && !isSleep(draft) && <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialIcons name="auto-stories" size={18} color={draft.area === 'Study' ? colors.primary : colors.muted} />
        <T v="titleSm" style={{ flex: 1 }}>Ask me to revise</T>
        <Toggle label="Ask me to revise" value={draft.area === 'Study'} onChange={(on) => update({ area: on ? 'Study' : 'Personal' }, 'revise')} />
      </View>
      <T v="bodySm" color={colors.muted} style={{ marginTop: -2 }}>{draft.area === 'Study'
        ? 'When you finish it, Daymark asks on which days you want to revise it.' : 'Turn on for study topics to plan a revision when you finish them.'}</T>
    </Card>}

    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialIcons name="lock-outline" size={18} color={draft.busy ? colors.primary : colors.muted} />
        <T v="titleSm" style={{ flex: 1 }}>Busy time</T>
        <Toggle label="Busy time" value={!!draft.busy} onChange={(on) => setDraft((current) => {
          const { busy: _old, ...rest } = current
          return on ? { ...rest, busy: true, dueAt: null } : rest
        })} />
      </View>
      <T v="bodySm" color={colors.muted} style={{ marginTop: -2 }}>{draft.busy
        ? 'Holds this time on your calendar (a meeting, class, socialising). Now won\'t suggest tasks during it.'
        : 'Turn on for a meeting, class or anything that holds a slot instead of being work to do.'}</T>
    </Card>

    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialIcons name="palette" size={18} color={tints[taskColor(draft)].solid} />
        <T v="titleSm" style={{ flex: 1 }}>Colour</T>
        <Chip label="Auto" tone="raised" selected={!draft.color} onPress={() => setDraft(({ color: _old, ...rest }) => rest)} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }}>
        {taskColors.map((color) => {
          const on = taskColor(draft) === color
          return <View key={color} style={{ width: '20%', alignItems: 'center' }}>
            <Press label={color + ' colour'} haptic="select" selected={on} onPress={() => update({ color })}
              style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: on ? tints[color].solid : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: tints[color].tile, borderWidth: 2, borderColor: tints[color].solid, alignItems: 'center', justifyContent: 'center' }}>
                {on && <MaterialIcons name="check" size={18} color={colors.scheme === 'dark' ? tints[color].sign : tints[color].on} />}
              </View>
            </Press>
          </View>
        })}
      </View>
    </Card>

    <DateTimeSheet visible={picker === 'work'} title="Starts on" value={draft.workAt} onClose={() => setPicker(null)}
      onChange={(workAt) => {
        setDraft((current) => workAt === null ? withReminders({ ...current, workAt }, [])
          // First time a task gets a time: switch on the default reminders unless they were set by hand.
          : current.workAt === null && !touched.reminder && !reminderOffsets(current).length ? withReminders({ ...current, workAt }, defaultReminders)
          : { ...current, workAt })
        setTouched((current) => ({ ...current, work: true }))
      }} />
    <DateTimeSheet visible={picker === 'end'} title="Ends on" value={draft.workAt === null ? null : draft.workAt + draft.minutes * 60_000}
      allowClear={false} from={draft.workAt ?? undefined} minimum={draft.workAt === null ? undefined : draft.workAt + 60_000}
      maximum={draft.workAt === null ? undefined : draft.workAt + 1440 * 60_000} onClose={() => setPicker(null)}
      onChange={(end) => { if (end && draft.workAt !== null) update({ minutes: minutesBetween(draft.workAt, end) }, 'minutes') }} />
    <DateTimeSheet visible={picker === 'due'} title="Due" value={draft.dueAt} onClose={() => setPicker(null)}
      onChange={(dueAt) => update({ dueAt }, 'due')} />
  </Screen>
}


const styles = { icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center' as const, justifyContent: 'center' as const } }
