export const banlisTheme = {
  colors: {
    brand: {
      primary: '#E03E00',       // AA 4.65:1 with #FFFFFF
      primaryBright: '#FF5714', // Highlights & map pulse
      primaryDark: '#B83200',   // Pressed & text links (5.92:1 on white)
      primarySoft: '#FFF2EC',   // Warm tint chip/banner bg
      secondary: '#0B5D4B',     // Saudi Emerald trust (7.84:1 with white)
      secondarySoft: '#E6F4F0',
      gold: '#F59E0B',
      goldSoft: '#FEF3C7',
    },
    surface: {
      canvas: '#F8FAFC',
      card: '#FFFFFF',
      subtle: '#F1F5F9',
      darkCanvas: '#0B0F17',
      darkCard: '#131924',
      darkElevated: '#1C2434',
    },
    ink: {
      primary: '#0F172A',
      secondary: '#475569',
      muted: '#64748B',
      darkPrimary: '#F8FAFC',
      darkSecondary: '#94A3B8',
    },
    border: {
      default: '#E2E8F0',
      strong: '#CBD5E1',
      dark: '#273244',
    },
    status: {
      successBg: '#DCFCE7',
      successText: '#166534',
      warningBg: '#FEF3C7',
      warningText: '#92400E',
      dangerBg: '#FEE2E2',
      dangerText: '#991B1B',
      infoBg: '#DBEAFE',
      infoText: '#1E40AF',
    },
  },
  fontFamily: {
    arabic: ['IBM Plex Sans Arabic', 'Cairo', 'sans-serif'],
    sans: ['Plus Jakarta Sans', 'IBM Plex Sans', 'sans-serif'],
  },
  borderRadius: {
    xs: '6px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '24px',
    pill: '9999px',
  },
} as const

export const darkColors = {
  primary: '#FF6A2B',
  canvas: banlisTheme.colors.surface.darkCanvas,
  card: banlisTheme.colors.surface.darkCard,
  elevated: banlisTheme.colors.surface.darkElevated,
  border: banlisTheme.colors.border.dark,
  ink: banlisTheme.colors.ink.darkPrimary,
  secondaryInk: banlisTheme.colors.ink.darkSecondary,
  status: {
    successBg: '#052E16', successText: '#4ADE80',
    warningBg: '#451A03', warningText: '#FBBF24',
    dangerBg: '#450A0A', dangerText: '#F87171',
    infoBg: '#172554', infoText: '#60A5FA',
  },
} as const

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const
export const targets = { ios: 44, android: 48, mobileCta: 52, cartHeight: 64, cartMargin: 12 } as const
export const typography = {
  display: { size: 28, weight: 700, ar: 38, en: 34 },
  h1: { size: 22, weight: 700, ar: 32, en: 28 },
  h2: { size: 18, weight: 700, ar: 26, en: 24 },
  title: { size: 16, weight: 600, ar: 24, en: 22 },
  body: { size: 14, weight: 400, ar: 22, en: 20 },
  label: { size: 13, weight: 500, ar: 18, en: 18 },
  caption: { size: 12, weight: 500, ar: 18, en: 16 },
  micro: { size: 11, weight: 600, ar: 14, en: 14 },
} as const
export const numeralStyle = { direction: 'ltr', fontVariant: ['tabular-nums'], numberingSystem: 'latn' } as const
