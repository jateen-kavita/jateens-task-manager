import { Pressable, TextInput, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { neu, radius, type } from './theme'
import { useColors } from './theme'

/** A rounded inset search box with a clear button. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (text: string) => void; placeholder: string }) {
  const colors = useColors()
  return <View style={[neu(colors).inset, { borderRadius: radius.full, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 44 }]}>
    <MaterialIcons name="search" size={20} color={colors.muted} />
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.faint}
      accessibilityLabel={placeholder} returnKeyType="search" autoCorrect={false} clearButtonMode="never"
      style={[type.body, { flex: 1, color: colors.ink, paddingVertical: 10 }]} />
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChange('')}>
      <MaterialIcons name="cancel" size={18} color={colors.faint} />
    </Pressable>}
  </View>
}
