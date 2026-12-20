import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native'
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons'
import { setHaptics, tapFeedback } from './feedback'
import { play } from '../platform/sounds'
export { setHaptics, tapFeedback }
export { SlideAction } from './SlideAction'
import { router, usePreventRemove } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { dayStart } from '../domain/planner'
import { dayName } from './format'
import { areaIcon, areaTint, fonts, neu, radius, space, type, useColors } from './theme'
import type { Area } from '../domain/planner'
import { Mascots, type MascotMood } from './Mascot'
import { taskIcon } from './taskIcon'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

export type IconName = ComponentProps<typeof MaterialIcons>['name']
export type CommunityIconName = ComponentProps<typeof MaterialCommunityIcons>['name']

type Variant = keyof typeof type
export function T({ v = 'body', color, style, ...props }: TextProps & { v?: Variant; color?: string }) {
  const colors = useColors()
  return <Text {...props} style={[type[v], { color: color ?? colors.ink }, style]} />
}

export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const colors = useColors()
  return <View style={[neu(colors).card, padded && { padding: space.lg }, style]}>{children}</View>
}

export function Inset({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors()
  return <View style={[neu(colors).inset, style]}>{children}</View>
}

export function Press({ onPress, children, style, disabled, label, haptic = 'light', role = 'button', selected }: {
  onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; disabled?: boolean; label?: string
  haptic?: 'light' | 'select' | 'success' | false; role?: 'button' | 'tab' | 'checkbox' | 'link'; selected?: boolean
}) {
  return <Pressable accessibilityRole={role} accessibilityLabel={label} disabled={disabled}
    accessibilityState={role === 'checkbox' ? { checked: selected } : selected !== undefined ? { selected } : undefined}
    onPress={() => { if (haptic) tapFeedback(haptic); onPress?.() }}
    style={({ pressed }) => [style, { opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
    {children}
  </Pressable>
}

export function PrimaryButton({ label, onPress, icon, style, disabled, compact }: {
  label: string; onPress: () => void; icon?: IconName; style?: StyleProp<ViewStyle>; disabled?: boolean; compact?: boolean
}) {
  const colors = useColors()
  return <Press onPress={onPress} disabled={disabled} label={label}
    style={[neu(colors).primary, styles.button, compact && styles.compact, style]}>
    <T v="label" color={colors.onPrimary} style={compact ? { fontSize: 13 } : { fontSize: 15 }}>{label}</T>
    {icon && <MaterialIcons name={icon} size={18} color={colors.onPrimary} />}
  </Press>
}

export function SecondaryButton({ label, onPress, icon, style, tone = 'ink', disabled, compact }: {
  label: string; onPress: () => void; icon?: IconName; style?: StyleProp<ViewStyle>; tone?: 'ink' | 'primary' | 'danger'
  disabled?: boolean; compact?: boolean
}) {
  const colors = useColors()
  const color = tone === 'primary' ? colors.primary : tone === 'danger' ? colors.danger : colors.ink
  return <Press onPress={onPress} disabled={disabled} label={label}
    style={[neu(colors).raised, styles.button, { borderRadius: radius.md }, compact && styles.compact, style]}>
    {icon && <MaterialIcons name={icon} size={18} color={color} />}
    <T v="label" color={color} style={compact ? { fontSize: 13 } : undefined}>{label}</T>
  </Press>
}

export function Chip({ label, icon, tone = 'inset', mono, onPress, selected }: {
  label: string; icon?: IconName; tone?: 'inset' | 'raised' | 'primary' | 'warning' | 'danger' | 'success' | 'solid'
  mono?: boolean; onPress?: () => void; selected?: boolean
}) {
  const colors = useColors()
  const look = neu(colors)
  const tones: Record<string, [ViewStyle, string]> = {
    inset: [look.inset, colors.muted], raised: [look.raised, colors.ink],
    primary: [{ ...look.inset, backgroundColor: colors.primarySoft }, colors.onPrimarySoft],
    warning: [{ backgroundColor: colors.warningSoft, borderRadius: radius.sm }, colors.onWarningSoft],
    danger: [{ backgroundColor: colors.dangerSoft, borderRadius: radius.sm }, colors.onDangerSoft],
    success: [{ backgroundColor: colors.successSoft, borderRadius: radius.sm }, colors.onSuccessSoft],
    solid: [{ ...look.primary, borderRadius: radius.md }, colors.onPrimary],
  }
  const [box, color] = tones[selected ? 'solid' : tone]
  const body = <View style={[box, styles.chip]}>
    {icon && <MaterialIcons name={icon} size={14} color={color} />}
    <T v={mono ? 'mono' : 'labelSm'} color={color}>{label}</T>
  </View>
  return onPress ? <Press onPress={onPress} haptic="select" selected={selected} label={label}>{body}</Press> : body
}

/** Mixes a #rrggbb colour toward white (amount > 0) or black (amount < 0). */
function shade(hex: string, amount: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const target = amount > 0 ? 255 : 0
  const mix = (c: number) => Math.round(c + (target - c) * Math.abs(amount))
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('')
}

/**
 * A glossy 3D icon tile: a gradient body sitting on a darker rim (its depth), a soft highlight
 * across the top and a white embossed glyph. Pass `title` to pick the icon and colour from a task's name.
 */
export function IconTile({ area, icon, size = 44, tint, title }: { area?: Area; icon?: CommunityIconName; size?: number; tint?: string; title?: string }) {
  const colors = useColors()
  const pick = icon ? null : taskIcon(title)
  const color = tint ?? pick?.tint ?? (area ? areaTint[area] : colors.primary)
  const name = icon ?? pick?.icon ?? (area ? areaIcon[area] : 'checkbox-marked-circle-outline')
  const id = 'g' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const r = size * 0.3
  const depth = Math.max(2, size * 0.07)
  return <View style={[neu(colors).raised, { width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center' }]}>
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id + 'b'} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0" stopColor={shade(color, 0.38)} />
          <Stop offset="1" stopColor={shade(color, -0.12)} />
        </LinearGradient>
        <LinearGradient id={id + 'h'} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.6" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={depth} width={size} height={size - depth} rx={r} fill={shade(color, -0.38)} />
      <Rect x={0} y={0} width={size} height={size - depth} rx={r} fill={`url(#${id}b)`} />
      <Rect x={size * 0.12} y={size * 0.05} width={size * 0.76} height={size * 0.38} rx={r * 0.75} fill={`url(#${id}h)`} />
    </Svg>
    <MaterialCommunityIcons name={name} size={size * 0.5} color="#FFFFFF" style={{ marginTop: -depth,
      textShadowColor: 'rgba(0,0,0,0.28)', textShadowOffset: { width: 0, height: Math.max(1, size * 0.03) }, textShadowRadius: size * 0.05 }} />
  </View>
}

export function Check({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {
  const colors = useColors()
  // Checklist ticks are the one selection that plays a sound.
  return <Press onPress={() => { play('tick'); onPress() }} role="checkbox" selected={checked} label={label} haptic="select">
    <Inset style={styles.checkRow}>
      <View style={[styles.checkDot, checked ? { backgroundColor: colors.primary, borderColor: colors.primary }
        : { borderColor: colors.faint, backgroundColor: colors.raised }]}>
        {checked && <MaterialIcons name="check" size={15} color={colors.onPrimary} />}
      </View>
      <T v="body" color={checked ? colors.faint : colors.ink}
        style={[{ flex: 1 }, checked && { textDecorationLine: 'line-through' }]}>{label}</T>
    </Inset>
  </Press>
}

export function NavHeader({ back, title, right, onBack }: { back?: string; title: string; right?: ReactNode; onBack?: () => void }) {
  const colors = useColors()
  return <View style={[styles.navHeader, { borderBottomColor: colors.line }]}>
    <View style={{ flex: 1, alignItems: 'flex-start' }}>
      {back && <Press onPress={onBack ?? (() => router.back())} label={back} style={[neu(colors).raised, styles.backPill]}>
        <MaterialIcons name="arrow-back-ios-new" size={15} color={colors.primary} />
        <T v="label" color={colors.primary}>{back}</T>
      </Press>}
    </View>
    <T v="title" style={{ textAlign: 'center' }} accessibilityRole="header">{title}</T>
    <View style={{ flex: 1, alignItems: 'flex-end' }}>{right}</View>
  </View>
}

export function Screen({ children, scroll = true, tabbar = false, header }: {
  children: ReactNode; scroll?: boolean; tabbar?: boolean; header?: ReactNode
}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const pad = { paddingHorizontal: space.page, paddingTop: header ? space.lg : insets.top + 8,
    paddingBottom: (tabbar ? space.tabbar : 32) + insets.bottom, gap: space.lg }
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: header ? insets.top : 0 }}>
    {header}
    {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={pad} showsVerticalScrollIndicator={false}>{children}</ScrollView>
      : <View style={[{ flex: 1 }, pad]}>{children}</View>}
  </KeyboardAvoidingView>
}

export function SectionLabel({ children, right }: { children: string; right?: ReactNode }) {
  const colors = useColors()
  return <View style={styles.sectionRow}>
    <T v="label" color={colors.muted} accessibilityRole="header">{children}</T>{right}
  </View>
}

export function Segmented<V extends string>({ options, value, onChange }: {
  options: { value: V; label: string }[]; value: V; onChange: (value: V) => void
}) {
  const colors = useColors()
  return <Inset style={{ flexDirection: 'row', padding: 4, borderRadius: radius.lg, gap: 4 }}>
    {options.map((option) => {
      const active = option.value === value
      return <Press key={option.value} onPress={() => onChange(option.value)} haptic="select" selected={active} role="tab"
        label={option.label} style={[{ flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
          active && neu(colors).raised]}>
        <T v="label" color={active ? colors.primary : colors.muted}>{option.label}</T>
      </Press>
    })}
  </Inset>
}

export function Field({ label, style, multiline, ...props }: ComponentProps<typeof TextInput> & { label?: string }) {
  const colors = useColors()
  return <Inset style={{ paddingHorizontal: 14, paddingVertical: label ? 10 : 4, borderRadius: radius.lg }}>
    {label && <T v="labelSm" color={colors.muted}>{label}</T>}
    <TextInput placeholderTextColor={colors.faint} multiline={multiline} {...props}
      style={[type.body as TextStyle, { color: colors.ink, minHeight: multiline ? 72 : 36, paddingVertical: 6,
        textAlignVertical: multiline ? 'top' : 'center' }, style]} />
  </Inset>
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (value: boolean) => void; label: string }) {
  const colors = useColors()
  return <Switch accessibilityLabel={label} value={value} onValueChange={(next) => { tapFeedback('select'); onChange(next) }}
    trackColor={{ true: colors.primary, false: colors.high }} thumbColor="#FFFFFF" ios_backgroundColor={colors.high} />
}

/** A tappable settings/details row: icon, label, value on the right. */
export function Row({ icon, iconColor, label, value, onPress, right, mono = true, last }: {
  icon?: IconName; iconColor?: string; label: string; value?: string; onPress?: () => void; right?: ReactNode; mono?: boolean; last?: boolean
}) {
  const colors = useColors()
  const body = <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }]}>
    {icon && <View style={[neu(colors).raised, styles.rowIcon]}><MaterialIcons name={icon} size={18} color={iconColor ?? colors.primary} /></View>}
    <T v="titleSm" style={{ flex: 1 }}>{label}</T>
    {value !== undefined && <T v={mono ? 'mono' : 'bodySm'} color={onPress ? colors.primary : colors.muted}
      style={mono ? { fontSize: 13 } : undefined} numberOfLines={1}>{value}</T>}
    {right}
    {onPress && !right && <MaterialIcons name="chevron-right" size={20} color={colors.faint} />}
  </View>
  return onPress ? <Press onPress={onPress} label={label} haptic="select">{body}</Press> : body
}

export function DayStrip({ days, selected, onSelect, today }: { days: number[]; selected: number; onSelect: (day: number) => void; today: number }) {
  const colors = useColors()
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page, flexGrow: 0 }}
    contentContainerStyle={{ paddingHorizontal: space.page, paddingVertical: 8, gap: 8 }}>
    {days.map((day) => {
      const active = day === dayStart(selected)
      const isToday = day === dayStart(today)
      return <Press key={day} onPress={() => onSelect(day)} haptic="select" selected={active} role="tab"
        label={new Date(day).toDateString()}
        style={[active ? neu(colors).primary : neu(colors).raised, styles.day, active && { borderRadius: radius.md }]}>
        <T v="labelSm" color={active ? colors.onPrimary : colors.muted}>{dayName(day)}</T>
        <T v="title" color={active ? colors.onPrimary : isToday ? colors.primary : colors.ink}>{new Date(day).getDate()}</T>
      </Press>
    })}
  </ScrollView>
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const colors = useColors()
  return <Inset style={{ height: 10, borderRadius: 5, overflow: 'hidden' }}>
    <View style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', borderRadius: 5, backgroundColor: color ?? colors.primary }} />
  </Inset>
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: colors.scrim }} />
      <View style={[styles.sheet, { backgroundColor: colors.canvas, paddingBottom: insets.bottom + 20, boxShadow: colors.shadow.card }]}>
        <Inset style={styles.handle} />
        <View style={styles.sectionRow}>
          <T v="headline" accessibilityRole="header">{title}</T>
          <Press onPress={onClose} label="Close" style={[neu(colors).raised, styles.close]}>
            <MaterialIcons name="close" size={18} color={colors.muted} />
          </Press>
        </View>
        {children}
      </View>
    </KeyboardAvoidingView>
  </Modal>
}

export function Empty({ icon, title, body, action, mascot }: { icon: CommunityIconName; title: string; body: string; action?: ReactNode; mascot?: MascotMood }) {
  const colors = useColors()
  return <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
    {mascot ? <Mascots mood={mascot} size={96} /> : <IconTile icon={icon} size={64} />}
    <T v="title" style={{ textAlign: 'center' }}>{title}</T>
    <T v="bodySm" color={colors.muted} style={{ textAlign: 'center', maxWidth: 260 }}>{body}</T>
    {action}
  </Card>
}

export function useToggle(initial = false) {
  const [value, setValue] = useState(initial)
  return [value, () => setValue((current) => !current), setValue] as const
}

export const monoStyle: TextStyle = { fontFamily: fonts.mono, fontVariant: ['tabular-nums'] }

const styles = StyleSheet.create({
  button: { minHeight: 50, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  compact: { minHeight: 36, paddingHorizontal: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, alignSelf: 'flex-start' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 46, borderRadius: radius.lg },
  checkDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  navHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  backPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, minHeight: 38, borderRadius: radius.full },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  day: { width: 50, height: 58, alignItems: 'center', justifyContent: 'center', gap: 2 },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.page, paddingTop: 10, gap: 14 },
  handle: { width: 44, height: 6, borderRadius: 3, alignSelf: 'center', marginBottom: 4 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
})

/**
 * Guards a form against losing edits: back buttons and the swipe-back gesture ask before discarding.
 * Call `leave()` after a successful save or delete to go back without asking.
 */
export function useDiscardGuard(dirty: boolean, message = 'Your changes will be lost.') {
  const [allowed, setAllowed] = useState(false)
  const disable = usePreventRemove(dirty && !allowed, ({ repeat }) => {
    Alert.alert('Discard changes?', message, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { setAllowed(true); repeat() } },
    ])
  })
  return { leave: () => { disable(); setAllowed(true); router.back() } }
}
