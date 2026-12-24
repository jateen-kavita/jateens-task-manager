import { createContext, useContext } from 'react'
import type { TextStyle, ViewStyle } from 'react-native'
import type { Area, TaskColor } from '../domain/planner'

export const light = {
  scheme: 'light' as 'light' | 'dark',
  canvas: '#EFECE6', raised: '#EFECE6', inset: '#EAE6DE', low: '#F4F1EB', high: '#DDD8CC',
  ink: '#17181C', muted: '#545560', faint: '#737480', line: '#DCD7CC',
  primary: '#5B53C7', onPrimary: '#FFFFFF', primarySoft: '#E8E6FA', onPrimarySoft: '#241E78',
  danger: '#C82829', dangerSoft: '#FDECEC', onDangerSoft: '#8B1516',
  warning: '#B25E00', warningSoft: '#FEF3E2', onWarningSoft: '#7A3E00',
  success: '#1F7A4C', successSoft: '#E6F6ED', onSuccessSoft: '#115130',
  star: '#B88000', scrim: 'rgba(23,24,28,0.38)', tabbar: 'rgba(239,236,230,0.92)', obsidian: '#07080C',
  shadow: {
    card: '-6px -6px 14px rgba(255,255,255,0.85), 6px 6px 16px rgba(170,162,146,0.45)',
    raised: '-3px -3px 8px rgba(255,255,255,0.9), 3px 3px 8px rgba(170,162,146,0.45)',
    inset: 'inset 3px 3px 7px rgba(190,184,172,0.72), inset -3px -3px 7px rgba(255,255,255,0.9)',
    primary: '4px 6px 14px rgba(91,83,199,0.38), inset 1px 1px 2px rgba(255,255,255,0.35)',
    edge: 'rgba(255,255,255,0.55)',
  },
}
export type Palette = typeof light
export const dark: Palette = {
  scheme: 'dark',
  canvas: '#1B1E28', raised: '#1F2330', inset: '#161922', low: '#1B1E28', high: '#2A2F40',
  ink: '#F4F3EE', muted: '#B4B8C4', faint: '#979BAB', line: '#343A4D',
  primary: '#8982F9', onPrimary: '#13103D', primarySoft: '#262352', onPrimarySoft: '#E5E2FF',
  danger: '#FF8980', dangerSoft: '#3B181C', onDangerSoft: '#FFD6D3',
  warning: '#F5B452', warningSoft: '#362712', onWarningSoft: '#FFE1B5',
  success: '#5EE099', successSoft: '#133022', onSuccessSoft: '#C8F7DC',
  star: '#F5C451', scrim: 'rgba(7,8,12,0.6)', tabbar: 'rgba(31,35,48,0.92)', obsidian: '#07080C',
  shadow: {
    card: '-5px -5px 12px rgba(255,255,255,0.035), 6px 6px 16px rgba(0,0,0,0.55)',
    raised: '-2px -2px 6px rgba(255,255,255,0.04), 3px 3px 8px rgba(0,0,0,0.5)',
    inset: 'inset 3px 3px 7px rgba(0,0,0,0.55), inset -2px -2px 6px rgba(255,255,255,0.04)',
    primary: '3px 5px 14px rgba(0,0,0,0.5), inset 1px 1px 2px rgba(255,255,255,0.3)',
    edge: 'rgba(255,255,255,0.05)',
  },
}

export const ThemeContext = createContext<Palette>(light)
export const useColors = () => useContext(ThemeContext)

export const fonts = {
  regular: 'Inter_400Regular', medium: 'Inter_500Medium', semibold: 'Inter_600SemiBold', bold: 'Inter_700Bold',
  mono: 'JetBrainsMono_500Medium',
}

export const type: Record<string, TextStyle> = {
  display: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -0.6 },
  headline: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  title: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  titleSm: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  bodySm: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18 },
  labelSm: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
  overline: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase' },
  mono: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
}

/** Task colours: `solid` for icons and edges, `soft` for fills, `on` for text over the fill. */
type Tint = { solid: string; soft: string; on: string }
const tint = (solid: string, soft: string, on: string): Tint => ({ solid, soft, on })
export const taskTints: Record<Palette['scheme'], Record<TaskColor, Tint>> = {
  light: {
    violet: tint('#5B53C7', '#DAD6FA', '#241E78'), blue: tint('#2563EB', '#CFE0FD', '#123A7A'), teal: tint('#0B7F75', '#BFEBE4', '#0B4A45'),
    green: tint('#2B7F47', '#CDEBC6', '#14502A'), yellow: tint('#947000', '#F8E7A0', '#5A4300'), orange: tint('#B8590A', '#FCD9B6', '#6E3406'),
    red: tint('#C93434', '#FBCFCB', '#7E1717'), pink: tint('#C2327F', '#F9CDE4', '#7A1650'), brown: tint('#7D5034', '#E3CDBB', '#4F2F1B'),
    slate: tint('#555E6C', '#D0D6DF', '#2A323D'),
  },
  dark: {
    violet: tint('#8982F9', '#342F70', '#E5E2FF'), blue: tint('#6FA3FF', '#1E3A6B', '#D6E5FF'), teal: tint('#3CC9BA', '#144A46', '#C9F7F0'),
    green: tint('#5EE099', '#1B4A30', '#C8F7DC'), yellow: tint('#F0CB4B', '#4D3F0E', '#FFF0B8'), orange: tint('#F9A45C', '#57320F', '#FFE0C2'),
    red: tint('#FF8980', '#5A2226', '#FFD6D3'), pink: tint('#F58AC2', '#56203F', '#FFD6EB'), brown: tint('#D0A183', '#46301F', '#F3DECF'),
    slate: tint('#A8B3C2', '#343D4B', '#E3E9F1'),
  },
}
/** Sleep: the cat's own beige. */
export const sleepTint: Record<Palette['scheme'], Tint> = { light: tint('#8A7655', '#E6DCC8', '#4A3E29'), dark: tint('#D3C3A3', '#3B362B', '#F1E9D8') }

export const radius = { xs: 6, sm: 8, md: 12, lg: 16, xl: 24, full: 999 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, page: 16, tabbar: 116, footer: 88 }

export const areaTint: Record<Area, string> = { Work: '#4F46E5', Study: '#0D9488', Personal: '#D97706' }
export const areaIcon: Record<Area, 'briefcase-outline' | 'book-open-page-variant-outline' | 'home-heart'> = {
  Work: 'briefcase-outline', Study: 'book-open-page-variant-outline', Personal: 'home-heart',
}

export const neu = (colors: Palette) => ({
  card: { backgroundColor: colors.raised, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.shadow.edge,
    boxShadow: colors.shadow.card } satisfies ViewStyle,
  raised: { backgroundColor: colors.raised, borderRadius: radius.md, borderWidth: 1, borderColor: colors.shadow.edge,
    boxShadow: colors.shadow.raised } satisfies ViewStyle,
  inset: { backgroundColor: colors.inset, borderRadius: radius.md, boxShadow: colors.shadow.inset } satisfies ViewStyle,
  /** A selected round chip: purple and pressed into the surface. */
  pressed: { backgroundColor: colors.primary, borderRadius: radius.full, boxShadow: colors.scheme === 'light'
    ? 'inset 3px 3px 6px rgba(36,30,120,0.65), inset -2px -2px 5px rgba(170,163,255,0.55), 1px 1px 1px rgba(255,255,255,0.9)'
    : 'inset 3px 3px 6px rgba(30,24,110,0.7), inset -2px -2px 5px rgba(214,210,255,0.5), 1px 1px 1px rgba(255,255,255,0.06)' } satisfies ViewStyle,
  primary: { backgroundColor: colors.primary, borderRadius: radius.full, boxShadow: colors.shadow.primary,
    experimental_backgroundImage: colors.scheme === 'light'
      ? 'linear-gradient(145deg, #6860D6, #4E46B8)' : 'linear-gradient(145deg, #9A94FF, #7A72EE)' } as ViewStyle,
})
