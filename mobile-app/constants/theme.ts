/**
 * CODED FIT — design tokens.
 *
 * Reference direction: quiet neutral greys, near-black ink, wide grotesk
 * display type (Krona One), square edges and photography on grey panels.
 * The legacy keys (gold, accent, sky…) are kept as aliases so older studio
 * screens adopt the same palette without being rewritten.
 */

const ink = '#040415';
/** Storefront red: active states, badges and the logo's full stop. */
const red = '#D80027';

export const PALETTE = {
  ink,
  inkSoft: '#3A3A38',
  paper: '#FFFFFF',
  canvas: '#F2F2EF',
  panel: '#E4E4E0',
  panelDeep: '#D6D7D2',
  rule: '#D8D8D3',
  muted: '#6B6B67',
  faint: '#9A9A95',
  sage: '#DCE6DD',
  positive: '#2F6B45',
  caution: '#8A5A12',
  negative: '#B3261E',
  red,
};

export const COLORS = {
  // Backgrounds
  bg: PALETTE.paper,
  bgSecondary: PALETTE.canvas,
  bgWarm: PALETTE.canvas,
  panel: PALETTE.panel,
  panelDeep: PALETTE.panelDeep,

  // Surfaces
  card: PALETTE.paper,
  cardElevated: PALETTE.paper,
  cardSecondary: PALETTE.canvas,
  surface: PALETTE.paper,
  surfaceActive: PALETTE.panel,

  // Rules
  border: PALETTE.rule,
  borderLight: '#E8E8E4',
  borderDark: '#BDBDB7',
  borderAccent: ink,
  borderMuted: '#ECECE8',
  borderGold: PALETTE.rule,
  borderGoldSolid: ink,

  // Type
  textPrimary: ink,
  textSecondary: PALETTE.inkSoft,
  textMuted: PALETTE.muted,
  textLight: PALETTE.faint,
  textDim: '#C4C4BF',

  // Legacy accent aliases → ink
  gold: ink,
  goldLight: PALETTE.panel,
  goldDark: '#000000',
  goldMuted: 'rgba(4,4,21,0.06)',
  goldGlow: 'rgba(4,4,21,0.10)',
  accent: ink,
  sky: PALETTE.sage,
  skySoft: PALETTE.sage,
  accentDark: ink,
  accentMuted: PALETTE.muted,
  accentSoft: 'rgba(4,4,21,0.05)',
  accentGlow: 'rgba(4,4,21,0.10)',

  // Status
  success: PALETTE.positive,
  successLight: 'rgba(47,107,69,0.10)',
  successGlow: 'rgba(47,107,69,0.18)',
  warning: PALETTE.caution,
  warningLight: 'rgba(138,90,18,0.10)',
  error: PALETTE.negative,
  errorLight: 'rgba(179,38,30,0.08)',

  red,
  white: '#FFFFFF',
  black: ink,
  overlay: 'rgba(20,20,20,0.45)',
  glassDark: 'rgba(255,255,255,0.96)',
};

/** Font family names registered in app/_layout.tsx via useFonts. */
export const TYPE = {
  display: 'KronaOne_400Regular',
  body: 'Archivo_400Regular',
  bodyMedium: 'Archivo_500Medium',
  bodySemi: 'Archivo_600SemiBold',
};

export const FONTS = {
  display: TYPE.display,
  body: TYPE.body,
  regular: '400',
  medium: '500',
  semiBold: '600',
  bold: '700',
  extraBold: '800',
};

export const SPACING = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

/** The reference uses square edges; small radii exist only for pills/badges. */
export const RADIUS = { sm: 2, md: 2, lg: 4, xl: 4, xxl: 6, full: 9999 };

export const SHADOWS = {
  soft: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3, elevation: 1 },
  card: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 1 },
  elevated: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 20, elevation: 8 },
  glow: { shadowColor: '#000', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
};

export const MOTION = { fast: 160, base: 240, slow: 420 };

export default { COLORS, FONTS, SPACING, RADIUS, SHADOWS, TYPE, PALETTE, MOTION };
