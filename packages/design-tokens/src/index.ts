/**
 * PHILPZO Commerce Official Design Tokens
 * Palette:
 * - Burgundy (#55263A): primary actions & navigation anchors
 * - Antique Gold (#D6A84B): selective premium accents (never low-contrast small text)
 * - Warm Ivory (#F3EBDD): warm editorial/card surfaces
 * - Charcoal (#34302D): primary body typography
 * - White (#FFFFFF): clean surface contrast
 */
export const PHILPZO_COLORS = {
  burgundy: '#55263A',
  burgundyDark: '#3F1B2B',
  burgundySoft: '#6D354D',
  antiqueGold: '#D6A84B',
  antiqueGoldAccessible: '#8C6718',
  warmIvory: '#F3EBDD',
  ivoryLight: '#FAF7F1',
  charcoal: '#34302D',
  charcoalMuted: '#5D5651',
  white: '#FFFFFF',
  borderWarm: '#E2D6C3',
  success: '#1D6B4A',
  warning: '#9A5B13',
  danger: '#A62B2B',
} as const;

export const PHILPZO_TYPOGRAPHY = {
  sans: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  display: '"Cormorant Garamond", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
} as const;

export const PHILPZO_BRAND = {
  company: 'PHILPZO',
  productName: 'PHILPZO Commerce',
  tagline: 'THINK BEYOND. CREATE BEYOND.',
  currency: 'INR',
  currencySymbol: '₹',
} as const;

export const PHILPZO_TAILWIND_THEME = {
  colors: {
    burgundy: {
      DEFAULT: PHILPZO_COLORS.burgundy,
      dark: PHILPZO_COLORS.burgundyDark,
      soft: PHILPZO_COLORS.burgundySoft,
    },
    gold: {
      DEFAULT: PHILPZO_COLORS.antiqueGold,
      accessible: PHILPZO_COLORS.antiqueGoldAccessible,
    },
    ivory: {
      DEFAULT: PHILPZO_COLORS.warmIvory,
      light: PHILPZO_COLORS.ivoryLight,
    },
    charcoal: {
      DEFAULT: PHILPZO_COLORS.charcoal,
      muted: PHILPZO_COLORS.charcoalMuted,
    },
    borderWarm: PHILPZO_COLORS.borderWarm,
  },
  fontFamily: {
    sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
    display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
    mono: ['"JetBrains Mono"', 'monospace'],
  },
} as const;
