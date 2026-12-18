import { Pressable, StyleSheet, Text } from 'react-native'

export const light = {
  canvas:'#EFECE6', surface:'#F9F6F0', ink:'#252337', muted:'#656271', line:'#DBD6CC',
  accent:'#5B53C7', onAccent:'#FFFFFF', tint:'#E8E4FB', danger:'#A33743', focus:'#07080C',
}
export type Palette = typeof light
export const dark: Palette = {
  canvas:'#1B1E28', surface:'#252835', ink:'#F5F2FE', muted:'#A9A8B8', line:'#363A4A',
  accent:'#A09BFF', onAccent:'#17152A', tint:'#353353', danger:'#FFABB0', focus:'#07080C',
}
export const areaColors = { Work:'#4F46E5', Study:'#0D9488', Personal:'#D97706' }

export function Button({ label, colors, active, onPress }: {
  label:string; colors:Palette; active?:boolean; onPress:()=>void
}) {
  return <Pressable accessibilityRole="button" accessibilityState={active ? {selected:true} : undefined}
    onPress={onPress} style={({pressed}) => [styles.button,{
      backgroundColor:active ? colors.accent : colors.surface, borderColor:active ? colors.accent : colors.line,
      opacity:pressed ? .73 : 1,
    }]}>
    <Text style={{color:active ? colors.onAccent : colors.ink,fontSize:14,fontWeight:'700'}}>{label}</Text>
  </Pressable>
}
const styles = StyleSheet.create({
  button:{borderWidth:1,borderRadius:14,minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center',paddingHorizontal:13,paddingVertical:9},
})
