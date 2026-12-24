import { createContext, useContext } from 'react'
import type { TextStyle, ViewStyle } from 'react-native'
import type { Area, TaskColor } from '../domain/planner'

export const light = {
  scheme: 'light' as 'light' | 'dark',
  canvas: '#EFECE6', /** Pop-ups. */ sheet: '#EFECE6', /** Cards. */ raised: '#EFECE6', /** Buttons and tiles on a card. */ button: '#EFECE6', inset: '#EAE6DE', low: '#F4F1EB', high: '#DDD8CC',
  ink: '#17181C', muted: '#545560', faint: '#737480', line: '#DCD7CC',
  /** `primary` is for text, icons and lines; `fill` for purple areas, with `onPrimary` on top. */
  primary: '#5B53C7', fill: '#5B53C7', onPrimary: '#FFFFFF', primarySoft: '#E8E6FA', onPrimarySoft: '#241E78',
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
/**
 * Dark is built on its own, not turned around from light. Shadows barely show on black, so depth comes from surfaces that get
 * lighter as they come closer: canvas, inset, sheet, card, button. The greys lean to violet, the text is the cream of the light theme.
 */
export const dark: Palette = {
  scheme: 'dark',
  canvas: '#16151D', sheet: '#1E1D27', raised: '#252430', button: '#343243', inset: '#1D1C27', low: '#1E1D27', high: '#403D51',
  ink: '#F5F2EC', muted: '#B8B4C2', faint: '#A09CAC', line: '#393747',
  primary: '#ABA4FF', fill: '#6C63DF', onPrimary: '#FFFFFF', primarySoft: '#35315C', onPrimarySoft: '#E4E1FF',
  danger: '#FF9E97', dangerSoft: '#44282D', onDangerSoft: '#FFE0DD',
  warning: '#F7C274', warningSoft: '#40321F', onWarningSoft: '#FFE9C9',
  success: '#84DBA6', successSoft: '#21392D', onSuccessSoft: '#D8F7E3',
  star: '#FFD166', scrim: 'rgba(6,5,10,0.62)', tabbar: 'rgba(44,42,56,0.95)', obsidian: '#07080C',
  shadow: {
    card: '0px 10px 24px rgba(0,0,0,0.28), inset 0px 1px 0px rgba(255,255,255,0.05)',
    raised: '0px 3px 8px rgba(0,0,0,0.26), inset 0px 1px 0px rgba(255,255,255,0.08)',
    inset: 'inset 0px 2px 5px rgba(0,0,0,0.26), inset 0px 0px 0px 1px rgba(255,255,255,0.1)',
    primary: '0px 6px 18px rgba(111,102,226,0.36), inset 0px 1px 1px rgba(255,255,255,0.3)',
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

/**
 * Task colours: `solid` for icons and edges, `soft` for fills, `on` for text over the fill, and `tile` with `sign` for the small
 * icon squares. In the dark a tile is a clear pastel with a dark sign, so it stays as fresh as in the light.
 */
type Tint = { solid: string; soft: string; on: string; tile: string; sign: string }
const tint = (solid: string, soft: string, on: string): Tint => ({ solid, soft, on, tile: soft, sign: solid })
const darkTint = (solid: string, soft: string, on: string): Tint => ({ solid, soft, on, tile: solid, sign: dark.canvas })
export const taskTints: Record<Palette['scheme'], Record<TaskColor, Tint>> = {
  light: {
    violet: tint('#5B53C7', '#DAD6FA', '#241E78'), blue: tint('#2563EB', '#CFE0FD', '#123A7A'), teal: tint('#0B7F75', '#BFEBE4', '#0B4A45'),
    green: tint('#2B7F47', '#CDEBC6', '#14502A'), yellow: tint('#947000', '#F8E7A0', '#5A4300'), orange: tint('#B8590A', '#FCD9B6', '#6E3406'),
    red: tint('#C93434', '#FBCFCB', '#7E1717'), pink: tint('#C2327F', '#F9CDE4', '#7A1650'), brown: tint('#7D5034', '#E3CDBB', '#4F2F1B'),
    slate: tint('#555E6C', '#D0D6DF', '#2A323D'),
  },
  // Clear, evenly bright fills: darker ones turn brown and maroon on a dark card.
  dark: {
    violet: darkTint('#ABA4FF', '#453F86', '#EAE7FF'),
    blue: darkTint('#8BB6FF', '#2C4B86', '#DFEBFF'),
    teal: darkTint('#6BD6C9', '#20605A', '#D3F7F2'),
    green: darkTint('#84DBA6', '#2A6345', '#D8F7E3'),
    yellow: darkTint('#EED07A', '#665420', '#FFF2CC'),
    orange: darkTint('#FFB783', '#754A26', '#FFE7D3'),
    red: darkTint('#FF9E97', '#75383E', '#FFE0DD'),
    pink: darkTint('#F7A6CE', '#703458', '#FFE0EF'),
    brown: darkTint('#DDB79C', '#4C423F', '#F6E6DA'),
    slate: darkTint('#B7C0CD', '#474F60', '#E8ECF2'),
  },
}
/** Sleep: the cat's own beige. */
export const sleepTint: Record<Palette['scheme'], Tint> = { light: tint('#8A7655', '#E6DCC8', '#4A3E29'), dark: darkTint('#DECFB2', '#49443D', '#F4ECDC') }

export const radius = { xs: 6, sm: 8, md: 12, lg: 16, xl: 24, full: 999 }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, page: 16, tabbar: 116, footer: 88 }

export const areaTint: Record<Area, string> = { Work: '#4F46E5', Study: '#0D9488', Personal: '#D97706' }
export const areaIcon: Record<Area, 'briefcase-outline' | 'book-open-page-variant-outline' | 'home-heart'> = {
  Work: 'briefcase-outline', Study: 'book-open-page-variant-outline', Personal: 'home-heart',
}

export const neu = (colors: Palette) => ({
  card: { backgroundColor: colors.raised, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.shadow.edge,
    boxShadow: colors.shadow.card } satisfies ViewStyle,
  raised: { backgroundColor: colors.button, borderRadius: radius.md, borderWidth: 1, borderColor: colors.shadow.edge,
    boxShadow: colors.shadow.raised } satisfies ViewStyle,
  inset: { backgroundColor: colors.inset, borderRadius: radius.md, boxShadow: colors.shadow.inset } satisfies ViewStyle,
  /** A selected round chip: purple and pressed into the surface. */
  pressed: { backgroundColor: colors.fill, borderRadius: radius.full, boxShadow: colors.scheme === 'light'
    ? 'inset 3px 3px 6px rgba(36,30,120,0.65), inset -2px -2px 5px rgba(170,163,255,0.55), 1px 1px 1px rgba(255,255,255,0.9)'
    : 'inset 0px 3px 6px rgba(34,27,120,0.6), inset 0px -1px 2px rgba(200,195,255,0.35)' } satisfies ViewStyle,
  primary: { backgroundColor: colors.fill, borderRadius: radius.full, boxShadow: colors.shadow.primary,
    experimental_backgroundImage: colors.scheme === 'light'
      ? 'linear-gradient(145deg, #6860D6, #4E46B8)' : 'linear-gradient(145deg, #6F66E0, #574EC6)' } as ViewStyle,
})
