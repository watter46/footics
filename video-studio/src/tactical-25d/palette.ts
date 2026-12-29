/**
 * Blue-Charcoal v2 color palette constants for 2.5D tactical video rendering.
 * Pure TypeScript module with zero React/DOM dependencies.
 */

export interface Tactical25DPalette {
  readonly bg: string;
  readonly vignette: string;
  readonly pitchBase: string;
  readonly stripeA: string;
  readonly stripeB: string;
  readonly pitchLine: string;
  readonly homePlayer: string;
  readonly homePlayerStroke: string;
  readonly homePlayerGlow: string;
  readonly shadowOpacityHome: number;
  readonly away: string;
  readonly awayOpacity: number;
  readonly shadowOpacityAway: number;
  readonly neutralPlayer: string;
  readonly neutralOpacity: number;
  readonly nonFocusDimOpacity: number;
  readonly awayDimMinOpacity: number;
  readonly structurePrimary: string;
  readonly structureGlow: string;
  readonly structureFill: string;
  readonly blockBoxStrokeOpacity: number;
  readonly blockCornerOpacity: number;
  readonly lineGroupOpacity: number;
  readonly cardBg: string;
  readonly cardTextStructure: string;
  readonly cardAccentStructure: string;
  readonly cardAccentTrigger: string;
  readonly triggerPrimary: string;
  readonly triggerGlow: string;
  readonly arrowPass: string;
  readonly arrowMove: string;
  readonly arrowDribble: string;
  readonly heatInner: string;
  readonly heatMid: string;
  readonly heatOuter: string;
  readonly exploitedInner: string;
  readonly exploitedMid: string;
  readonly exploitedOuter: string;
  readonly manMarkStroke: string;
  readonly manMarkFill: string;
  readonly manMarkGlow: string;
  readonly brandPrefix: string;
  readonly brandRest: string;
  readonly focusBadgeAwayStroke: string;
  readonly focusBadgeAwayText: string;
  readonly showSilhouette: false;
}

export const BLUE_CHARCOAL_V2_PALETTE: Tactical25DPalette = {
  bg: '#090A0E',
  vignette: 'rgba(37,99,235,0.10)',
  pitchBase: '#111318',
  stripeA: '#171A21',
  stripeB: '#111318',
  pitchLine: 'rgba(226,232,240,0.24)',
  homePlayer: '#1D4ED8',
  homePlayerStroke: '#60A5FA',
  homePlayerGlow: 'rgba(96,165,250,0.65)',
  shadowOpacityHome: 0.32,
  away: '#94A3B8',
  awayOpacity: 0.45,
  shadowOpacityAway: 0.12,
  neutralPlayer: '#CBD5E1',
  neutralOpacity: 0.55,
  nonFocusDimOpacity: 0.38,
  awayDimMinOpacity: 0.28,
  structurePrimary: '#CBD5E1',
  structureGlow: 'rgba(226,232,240,0.18)',
  structureFill: 'rgba(226,232,240,0.05)',
  blockBoxStrokeOpacity: 0.42,
  blockCornerOpacity: 0.72,
  lineGroupOpacity: 0.58,
  cardBg: 'rgba(9,10,14,0.94)',
  cardTextStructure: '#F8FAFC',
  cardAccentStructure: '#38BDF8',
  cardAccentTrigger: '#FBFF00',
  triggerPrimary: '#FBFF00',
  triggerGlow: 'rgba(251,255,0,0.50)',
  arrowPass: '#F8FAFC',
  arrowMove: '#FDE047',
  arrowDribble: '#38BDF8',
  heatInner: '#EF4444',
  heatMid: '#F97316',
  heatOuter: '#FDBA74',
  exploitedInner: '#22C55E',
  exploitedMid: '#4ADE80',
  exploitedOuter: '#86EFAC',
  manMarkStroke: '#F59E0B',
  manMarkFill: 'rgba(245,158,11,0.12)',
  manMarkGlow: 'rgba(245,158,11,0.36)',
  brandPrefix: '#60A5FA',
  brandRest: '#F8FAFC',
  focusBadgeAwayStroke: '#CBD5E1',
  focusBadgeAwayText: '#E2E8F0',
  showSilhouette: false,
} as const;

export function getTactical25DPalette(
  _theme: 'blue_charcoal_v2',
): Tactical25DPalette {
  return BLUE_CHARCOAL_V2_PALETTE;
}
