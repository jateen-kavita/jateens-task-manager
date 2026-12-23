import { useEffect, useState } from 'react'
import { TextInput, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { breakLimits, changeBreaks, planRounds, sessionEnds, tidyBreaks } from '../domain/rounds'
import { clock, minutesLabel } from '../ui/format'
import { Chip, Inset, Press, PrimaryButton, Sheet, T, Toggle } from '../ui/kit'
import { forgetKept, useKept } from '../ui/useKept'
import { neu, radius, type } from '../ui/theme'
import { useStore } from './store'

const presets: [number, number][] = [[25, 5], [50, 10], [90, 15]]

/** Minutes to type or step through. */
function Minutes({ label, value, step, limits, onChange }: { label: string; value: number; step: number; limits: readonly [number, number]; onChange: (value: number) => void }) {
  const { colors } = useStore()
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(String(value)) }, [value])
  const set = (next: number) => onChange(Math.min(limits[1], Math.max(limits[0], next)))
  const button = (icon: 'remove' | 'add', name: string, next: number) => <Press label={name} haptic="select" onPress={() => set(next)}
    style={[neu(colors).raised, { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }]}>
    <MaterialIcons name={icon} size={22} color={colors.primary} />
  </Press>
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <T v="titleSm" style={{ flex: 1 }}>{label}</T>
    {button('remove', 'Shorter ' + label.toLowerCase(), value % step ? Math.floor(value / step) * step : value - step)}
    <Inset style={{ borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, minHeight: 44 }}>
      <TextInput value={text} onChangeText={(next) => { const digits = next.replace(/\D/g, ''); setText(digits); if (Number(digits) >= limits[0] && Number(digits) <= limits[1]) onChange(Number(digits)) }}
        onBlur={() => { set(Number(text) || limits[0]); setText(String(Math.min(limits[1], Math.max(limits[0], Number(text) || limits[0])))) }}
        keyboardType="number-pad" selectTextOnFocus maxLength={3} accessibilityLabel={label + ' in minutes'}
        style={[type.title, { color: colors.ink, width: 42, textAlign: 'center', paddingVertical: 0 }]} />
      <T v="bodySm" color={colors.muted}>min</T>
    </Inset>
    {button('add', 'Longer ' + label.toLowerCase(), (Math.floor(value / step) + 1) * step)}
  </View>
}

/** Sets the focus and break lengths, for the running session and the ones after it. */
export function BreaksSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  useEffect(() => { if (!visible) forgetKept('breaks:') }, [visible])
  return <Sheet visible={visible} onClose={onClose} title="Pomodoro breaks">{visible && <Editor onClose={onClose} />}</Sheet>
}

function Editor({ onClose }: { onClose: () => void }) {
  const { plan, colors, setBreaks } = useStore()
  const saved = plan.pomodoro
  const [on, setOn] = useKept('breaks:on', () => saved?.on || !saved)
  const [focus, setFocus] = useKept('breaks:focus', () => saved?.focus ?? 50)
  const [rest, setRest] = useKept('breaks:rest', () => saved?.rest ?? 10)
  const [now] = useState(Date.now)
  const breaks = tidyBreaks({ focus, rest })
  const session = plan.session
  const next = session && changeBreaks(session, on ? breaks : null, now)
  const rounds = next?.rounds ?? (on ? planRounds(120 * 60, breaks) : [])
  const count = rounds.filter((round) => round.kind === 'break').length
  const preview = rounds.length > 9 ? [...rounds.slice(0, 8)] : rounds
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T v="titleSm" style={{ flex: 1 }}>Take breaks during focus</T>
      <Toggle label="Take breaks during focus" value={on} onChange={setOn} />
    </View>
    {on && <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {presets.map(([a, b]) => <Chip key={a} tone="raised" label={a + ' / ' + b} selected={focus === a && rest === b} onPress={() => { setFocus(a); setRest(b) }} />)}
      </View>
      <Minutes label="Focus" value={focus} step={5} limits={breakLimits.focus} onChange={setFocus} />
      <Minutes label="Break" value={rest} step={rest < 10 ? 1 : 5} limits={breakLimits.rest} onChange={setRest} />
      <Inset style={{ borderRadius: radius.lg, padding: 14, gap: 4 }}>
        <T v="label" color={colors.primary}>{preview.map((round) => Math.round(round.seconds / 60)).join(' · ')}{preview.length < rounds.length ? ' …' : ''}</T>
        <T v="bodySm" color={colors.muted}>{!next ? 'For a 2 hour task: ' + count + (count === 1 ? ' break' : ' breaks')
          : count ? count + (count === 1 ? ' break' : ' breaks') + ' · ends ' + clock(sessionEnds(next, now)) : 'No break fits in the time that is left. Try a shorter focus.'}</T>
      </Inset>
    </>}
    <T v="bodySm" color={colors.muted}>{session ? 'The time you already focused is kept. New sessions use this too.' : 'Used every time you start a focus session. Breaks count inside the task\'s time.'}</T>
    <PrimaryButton label={on ? 'Use ' + minutesLabel(breaks.focus) + ' / ' + minutesLabel(breaks.rest) : 'Focus without breaks'} onPress={() => void setBreaks({ ...breaks, on }).then((ok) => { if (ok) onClose() })} />
  </>
}
