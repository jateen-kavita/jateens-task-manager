import { useEffect, useRef, useState } from 'react'
import { TextInput, View } from 'react-native'
import { Inset, T } from './kit'
import { radius, type, useColors } from './theme'

const longest = 1440
const digits = (text: string) => text.replace(/\D/g, '')

/** How long something takes, typed in hours and minutes. */
export function LengthInput({ value, onChange, label }: { value: number; onChange: (minutes: number) => void; label: string }) {
  const colors = useColors()
  const parts = (minutes: number) => ({ hours: String(Math.floor(minutes / 60)), rest: String(minutes % 60) })
  const [text, setText] = useState(() => parts(value))
  const total = (from: typeof text) => Number(from.hours) * 60 + Number(from.rest)
  // Follow a value set elsewhere, but leave alone what is being typed ("90" minutes stays until the field is left).
  useEffect(() => { setText((current) => total(current) === value ? current : parts(value)) }, [value])
  const edit = (next: typeof text) => {
    setText(next)
    const minutes = total(next)
    if (minutes >= 1 && minutes <= longest) onChange(minutes)
  }
  // Going from hours to minutes is still typing: "0" hours must not turn back into the old length before the minutes are in.
  const inside = useRef(false)
  const latest = useRef(value)
  latest.current = value
  const left = () => { inside.current = false; setTimeout(() => { if (!inside.current) setText(parts(latest.current)) }, 150) }
  const field = (name: 'hours' | 'rest', unit: string, spoken: string) => <>
    <TextInput value={text[name]} onChangeText={(next) => edit({ ...text, [name]: digits(next) })} onFocus={() => { inside.current = true }} onBlur={left}
      keyboardType="number-pad" selectTextOnFocus maxLength={name === 'hours' ? 2 : 3} accessibilityLabel={label + ', ' + spoken}
      style={[type.titleSm, { color: colors.ink, width: name === 'hours' ? 26 : 32, textAlign: 'center', paddingVertical: 0, minHeight: 34 }]} />
    <T v="bodySm" color={colors.muted}>{unit}</T>
  </>
  return <Inset style={{ borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 14 }}>
    {field('hours', 'hr', 'hours')}<View style={{ width: 4 }} />{field('rest', 'min', 'minutes')}
  </Inset>
}
