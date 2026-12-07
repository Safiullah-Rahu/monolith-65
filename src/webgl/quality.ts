import { MOBILE_BREAKPOINT } from '../config/product';

export type Tier = 'high' | 'medium' | 'low';

export interface Quality {
  tier: Tier;
  isMobile: boolean;
  /** Upper bound for the renderer pixel ratio (never above 2). */
  maxDpr: number;
  /** EffectComposer + UnrealBloom; off on low-power phones. */
  bloom: boolean;
  /** MSAA samples on the composer target. */
  msaa: number;
  /** Acoustic wave point grid. */
  waveGrid: [number, number];
  bokeh: number;
  /** Key-light shadow map size in px; 0 disables real-time shadows. */
  shadowMap: number;
  /** Frame-time governor. Off when a tier is forced with ?quality=. */
  adaptive: boolean;
}

const PRESETS: Record<Tier, Pick<Quality, 'maxDpr' | 'msaa' | 'waveGrid' | 'bokeh' | 'shadowMap'>> = {
  high: { maxDpr: 2, msaa: 4, waveGrid: [230, 132], bokeh: 260, shadowMap: 2048 },
  medium: { maxDpr: 1.75, msaa: 2, waveGrid: [180, 104], bokeh: 180, shadowMap: 1024 },
  low: { maxDpr: 1.5, msaa: 0, waveGrid: [120, 70], bokeh: 110, shadowMap: 0 },
};

/**
 * Picks a render tier from cheap device hints. `?quality=high|medium|low`
 * forces one for testing; the governor in SceneManager can still step down.
 */
export function detectQuality(): Quality {
  const forced = new URLSearchParams(location.search).get('quality');
  const narrow = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const isMobile = narrow || (coarse && Math.min(screen.width, screen.height) < 820);
  const cores = navigator.hardwareConcurrency || 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const dpr = window.devicePixelRatio || 1;

  let tier: Tier = 'high';
  if (isMobile || cores <= 4 || memory <= 4) tier = 'medium';
  if (isMobile && (cores <= 4 || memory <= 3 || dpr < 2)) tier = 'low';
  if (forced === 'high' || forced === 'medium' || forced === 'low') tier = forced;

  // Bloom is auto-disabled on low-power mobile.
  const lowPowerMobile = isMobile && (tier === 'low' || cores <= 4);
  const bloom = forced ? tier !== 'low' : !lowPowerMobile && cores > 2;
  return { tier, isMobile, bloom, adaptive: !forced, ...PRESETS[tier], maxDpr: Math.min(2, PRESETS[tier].maxDpr) };
}
