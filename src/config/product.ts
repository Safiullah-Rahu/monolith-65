/**
 * MONOLITH // 65 — every brand, product, pricing and choreography value lives here.
 * Copy, prices, specs and review quotes are placeholder content for a concept
 * storefront and must be replaced before any public launch.
 */

export const BRAND = {
  name: 'MONOLITH',
  model: '65',
  full: 'MONOLITH // 65',
  descriptor: '65% CNC Gasket-Mount Mechanical Keyboard',
  tagline: 'Precision Machined. Acutely Tuned.',
  batch: 'BATCH 04',
  edition: 'BATCH 04 · CNC 6063 ALUMINUM',
  basePrice: 340,
  currency: 'USD',
  batchSize: 300,
  batchReserved: 212,
} as const;

export const PALETTE = {
  obsidian: '#09090D',
  slate: '#11131A',
  graphite: '#171923',
  ivory: '#FAFAFA',
  zinc: '#A1A1AA',
} as const;

export const MOBILE_BREAKPOINT = 768;
export const FREE_SHIPPING_THRESHOLD = 500;
export const INSURED_SHIPPING_FEE = 24;

/* ------------------------------------------------------------------ */
/* Configurator options                                                */
/* ------------------------------------------------------------------ */

export type FinishId = 'obsidian' | 'ceramic' | 'titanium' | 'navy';
export type SwitchId = 'linear' | 'tactile' | 'silent';
export type PlateId = 'pc' | 'fr4' | 'brass';
export type GlowId = 'amber' | 'cyan' | 'reactive' | 'off';

export interface Finish {
  id: FinishId;
  name: string;
  short: string;
  code: string;
  blurb: string;
  case: {
    color: string;
    metalness: number;
    roughness: number;
    clearcoat: number;
    clearcoatRoughness: number;
    /** Which procedural normal map the case uses. */
    normal: 'brushed' | 'grain';
    normalStrength: number;
    /** Diamond-cut chamfer: 0 = coated like the faces, 1 = polished raw edge. */
    chamfer: number;
    chamferColor: string;
  };
  weight: { name: string; color: string; metalness: number; roughness: number };
  rim: string;
  /** Cap colours; `legend` prints on alphas, `modLegend` on modifiers. */
  caps: { alpha: string; mod: string; accent: string; legend: string; modLegend: string; accentLegend: string; accentMetal: number };
  /** Swatch gradient for the UI chip. */
  swatch: [string, string];
}

export const FINISHES: readonly Finish[] = [
  {
    id: 'obsidian',
    name: 'Obsidian Anodized + Brass',
    short: 'Obsidian',
    code: 'OBS',
    blurb: 'Satin black anodized aluminum over a chamfered solid-brass weight.',
    case: { color: '#1C1D22', metalness: 0.55, roughness: 0.46, clearcoat: 0.06, clearcoatRoughness: 0.45, normal: 'brushed', normalStrength: 0.3, chamfer: 1, chamferColor: '#C8CCD3' },
    weight: { name: 'Chamfered brass', color: '#D6B872', metalness: 1, roughness: 0.28 },
    rim: '#38BDF8',
    caps: { alpha: '#D9D5CB', mod: '#3A3B40', accent: '#D3B46C', legend: '#2C2D31', modLegend: '#D9D5CB', accentLegend: '#18181B', accentMetal: 0.9 },
    swatch: ['#26272D', '#CBAE6B'],
  },
  {
    id: 'ceramic',
    name: 'E-White Ceramic + Copper',
    short: 'E-White',
    code: 'EWC',
    blurb: 'Glossy ceramic coat with a brushed copper weight underneath.',
    case: { color: '#ECECE8', metalness: 0.0, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, normal: 'grain', normalStrength: 0.08, chamfer: 0, chamferColor: '#ECECE8' },
    weight: { name: 'Brushed copper', color: '#B87333', metalness: 1, roughness: 0.34 },
    rim: '#F59E0B',
    caps: { alpha: '#F1F0EA', mod: '#D6D3CA', accent: '#B87333', legend: '#3A3A40', modLegend: '#3A3A40', accentLegend: '#FAFAF7', accentMetal: 0.85 },
    swatch: ['#F4F4F0', '#B87333'],
  },
  {
    id: 'titanium',
    name: 'Raw Bead-Blasted Titanium',
    short: 'Titanium',
    code: 'RBT',
    blurb: 'Micro-textured bead-blast finish with a PVD steel weight.',
    case: { color: '#9A9DA3', metalness: 1, roughness: 0.46, clearcoat: 0, clearcoatRoughness: 0.5, normal: 'grain', normalStrength: 0.03, chamfer: 0.7, chamferColor: '#D9DCE1' },
    weight: { name: 'PVD steel', color: '#9CA3AF', metalness: 1, roughness: 0.3 },
    rim: '#93C5FD',
    caps: { alpha: '#3A3E46', mod: '#272A30', accent: '#93C5FD', legend: '#E4E7EC', modLegend: '#E4E7EC', accentLegend: '#111827', accentMetal: 0 },
    swatch: ['#7B818D', '#C9CED6'],
  },
  {
    id: 'navy',
    name: 'Abyssal Navy + Slate',
    short: 'Navy',
    code: 'ANS',
    blurb: 'Deep anodized navy, slate weight, sky-blue Esc and Enter.',
    case: { color: '#16294A', metalness: 0.55, roughness: 0.44, clearcoat: 0.06, clearcoatRoughness: 0.45, normal: 'brushed', normalStrength: 0.28, chamfer: 1, chamferColor: '#BCC6D5' },
    weight: { name: 'Slate steel', color: '#64748B', metalness: 1, roughness: 0.32 },
    rim: '#818CF8',
    caps: { alpha: '#203049', mod: '#162238', accent: '#38BDF8', legend: '#CBD5E1', modLegend: '#CBD5E1', accentLegend: '#0B1220', accentMetal: 0 },
    swatch: ['#1B2F4D', '#38BDF8'],
  },
];

export interface SwitchOption {
  id: SwitchId;
  name: string;
  feel: string;
  code: string;
  force: string;
  delta: number;
  stem: string;
  note: string;
  sound: {
    /** Centre of the band-passed click transient (Hz). */
    click: number;
    /** Transient level, 0–1. */
    clickGain: number;
    /** Multiplies the plate's body pitch. */
    pitch: number;
    /** Extra pre-click for tactile bumps. */
    bump: boolean;
    /** Low-passes the whole voice. */
    damped: boolean;
  };
}

export const SWITCHES: readonly SwitchOption[] = [
  {
    id: 'linear',
    name: 'Crimson Linear',
    feel: 'Linear 45g Thock',
    code: 'LIN',
    force: '45g',
    delta: 0,
    stem: '#DC2626',
    note: 'Smooth, deep, factory-lubed long-pole stem.',
    sound: { click: 2100, clickGain: 0.55, pitch: 1, bump: false, damped: false },
  },
  {
    id: 'tactile',
    name: 'Indigo Tactile',
    feel: 'Tactile 62g Crisp',
    code: 'TAC',
    force: '62g',
    delta: 15,
    stem: '#6366F1',
    note: 'Rounded bump at the top of travel, crisp return.',
    sound: { click: 3200, clickGain: 0.75, pitch: 1.12, bump: true, damped: false },
  },
  {
    id: 'silent',
    name: 'Mint Silent',
    feel: 'Silent Linear 40g',
    code: 'SIL',
    force: '40g',
    delta: 20,
    stem: '#34D399',
    note: 'Dampened top and bottom out for shared rooms.',
    sound: { click: 1400, clickGain: 0.18, pitch: 0.86, bump: false, damped: true },
  },
];

export interface PlateOption {
  id: PlateId;
  name: string;
  code: string;
  delta: number;
  note: string;
  material: { color: string; metalness: number; roughness: number; opacity: number; clearcoat: number };
  sound: { body: number; decay: number; ring: number };
}

export const PLATES: readonly PlateOption[] = [
  {
    id: 'pc',
    name: 'Polycarbonate',
    code: 'PC',
    delta: 0,
    note: 'Soft flex, deep and muted.',
    material: { color: '#DCE4EA', metalness: 0, roughness: 0.42, opacity: 0.72, clearcoat: 0.25 },
    sound: { body: 150, decay: 0.11, ring: 0.06 },
  },
  {
    id: 'fr4',
    name: 'FR4',
    code: 'FR4',
    delta: 10,
    note: 'Balanced flex with a poppy bottom-out.',
    material: { color: '#2A2C2F', metalness: 0.05, roughness: 0.62, opacity: 1, clearcoat: 0.1 },
    sound: { body: 205, decay: 0.085, ring: 0.14 },
  },
  {
    id: 'brass',
    name: 'Sandblasted Brass',
    code: 'BRS',
    delta: 35,
    note: 'Stiff, bright and resonant.',
    material: { color: '#C9A24A', metalness: 1, roughness: 0.46, opacity: 1, clearcoat: 0 },
    sound: { body: 280, decay: 0.16, ring: 0.36 },
  },
];

export interface GlowOption {
  id: GlowId;
  name: string;
  code: string;
  /** null = follows the case finish's rim colour. */
  color: string | null;
  note: string;
}

export const GLOWS: readonly GlowOption[] = [
  { id: 'amber', name: 'Warm Amber', code: 'AMB', color: '#F59E0B', note: 'Low, steady, warm.' },
  { id: 'cyan', name: 'Cyan Pulse', code: 'CYP', color: '#38BDF8', note: 'A slow wave across the board.' },
  { id: 'reactive', name: 'Reactive Typing', code: 'RCT', color: null, note: 'Lights only where you type.' },
  { id: 'off', name: 'Stealth Off', code: 'OFF', color: '#000000', note: 'No light at all.' },
];

export interface BuildConfig {
  finish: FinishId;
  switch: SwitchId;
  plate: PlateId;
  glow: GlowId;
}

export const DEFAULT_BUILD: BuildConfig = { finish: 'obsidian', switch: 'linear', plate: 'pc', glow: 'amber' };

export const getFinish = (id: FinishId): Finish => FINISHES.find((f) => f.id === id) ?? FINISHES[0];
export const getSwitch = (id: SwitchId): SwitchOption => SWITCHES.find((s) => s.id === id) ?? SWITCHES[0];
export const getPlate = (id: PlateId): PlateOption => PLATES.find((p) => p.id === id) ?? PLATES[0];
export const getGlow = (id: GlowId): GlowOption => GLOWS.find((g) => g.id === id) ?? GLOWS[0];

export function priceOf(build: BuildConfig): number {
  return BRAND.basePrice + getSwitch(build.switch).delta + getPlate(build.plate).delta;
}

export function skuOf(build: BuildConfig): string {
  return ['M65', 'B04', getFinish(build.finish).code, getSwitch(build.switch).code, getPlate(build.plate).code, getGlow(build.glow).code].join('-');
}

/* ------------------------------------------------------------------ */
/* Chapters and the 3D state each one resolves to                      */
/* ------------------------------------------------------------------ */

/**
 * Every numeric value the scroll choreography drives. Angles in degrees,
 * colours as hex. The choreographer flattens these into one Float32Array and
 * blends between chapters, so any key added here is animated automatically.
 */
export interface SceneState {
  /** Camera orbit around the target. az 0 = in front of the keyboard. */
  camAz: number;
  camEl: number;
  /** Fraction of viewport width the assembled board should span. */
  fit: number;
  /** Fraction of viewport height the (possibly exploded) stack may span. */
  fitV: number;
  fov: number;
  target: [number, number, number];
  /** Off-centre framing in NDC units (+x moves the subject right). */
  lens: [number, number];
  explode: number;
  posePos: [number, number, number];
  /** Keyboard orientation in degrees. */
  poseRot: [number, number, number];
  fog: string;
  fogDensity: number;
  exposure: number;
  env: number;
  bloom: number;
  wave: number;
  bokeh: number;
  rim: number;
  /** Rim light colour: 1 = the finish's accent tint, 0 = white. */
  rimTint: number;
  keyLight: number;
  underLight: number;
  glowBoost: number;
  labels: number;
  levitate: number;
  /** Black acrylic floor under the board (0–1). */
  floor: number;
  /** Giant wordmark on the back wall (0–1). */
  title: number;
  /**
   * Frame inside the space left of a side panel (0–1). At 1, `fit` and
   * `lens.x` are measured against that space instead of the full viewport,
   * so the board never slides under the configurator at any width.
   */
  panel: number;
}

export type StatePatch = Partial<SceneState>;

export interface Chapter {
  id: string;
  index: string;
  label: string;
  title: string;
  range: [number, number];
  state: SceneState;
  /** Overrides for viewports below MOBILE_BREAKPOINT. */
  mobile?: StatePatch;
  /** Values added across the chapter (−0.5 → +0.5 of local progress, or 0 → 1 for the first and last chapter). */
  drift?: StatePatch;
}

const base: SceneState = {
  camAz: 30,
  camEl: 24,
  fit: 0.46,
  fitV: 0.62,
  fov: 30,
  target: [0, 0.4, 0],
  lens: [0, 0],
  explode: 0,
  posePos: [0, 0, 0],
  poseRot: [0, 0, 0],
  fog: PALETTE.obsidian,
  fogDensity: 0.0085,
  exposure: 1,
  env: 0.9,
  bloom: 0.25,
  wave: 0,
  bokeh: 1,
  rim: 1,
  rimTint: 1,
  keyLight: 1,
  underLight: 0,
  glowBoost: 1,
  labels: 0,
  levitate: 1,
  floor: 0,
  title: 0,
  panel: 0,
};

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'hero',
    index: '01',
    label: 'Sculpted',
    title: 'Sculpted Precision',
    range: [0, 0.2],
    // Product shot: the board rests on black acrylic, centre stage, low
    // three-quarter angle, in front of the wordmark. Scrolling lifts it off
    // the floor into the exploded stack.
    state: {
      ...base,
      camAz: 26,
      camEl: 15,
      fit: 0.6,
      fitV: 0.4,
      fov: 26,
      target: [0, 0.1, 0],
      lens: [0, 0.06],
      poseRot: [0, -9, 0],
      levitate: 0,
      floor: 1,
      title: 1,
      bokeh: 0,
      exposure: 1.04,
      glowBoost: 0.1,
      // A white rim at about the luminance the cyan one had: cyan carries
      // less than half of white's luminance at the same intensity.
      rim: 0.2,
      rimTint: 0.12,
      env: 1,
    },
    mobile: { fit: 0.88, fitV: 0.3, lens: [0, 0.2], camAz: 22, camEl: 19, fov: 30 },
    drift: { camAz: -8, camEl: 7, posePos: [0, 0.6, 0] },
  },
  {
    id: 'layers',
    index: '02',
    label: 'Layers',
    title: 'Six Layers of Acoustic Engineering',
    range: [0.2, 0.42],
    state: {
      ...base,
      camAz: -20,
      camEl: 17,
      fit: 0.42,
      fitV: 0.84,
      target: [0, 3.1, 0],
      lens: [-0.33, -0.02],
      explode: 1,
      poseRot: [0, 8, 0],
      fog: PALETTE.slate,
      fogDensity: 0.0075,
      env: 0.95,
      levitate: 0.35,
      labels: 1,
      glowBoost: 1.35,
    },
    mobile: { fit: 0.8, fitV: 0.5, lens: [0, 0.36], camAz: -16, labels: 0 },
    drift: { camAz: -10, camEl: 4 },
  },
  {
    id: 'configure',
    index: '03',
    label: 'Configure',
    title: 'Tune Your Build',
    range: [0.42, 0.66],
    state: {
      ...base,
      camAz: 30,
      camEl: 40,
      // fit and lens.x are relative to the space left of the panel (panel: 1).
      fit: 0.86,
      fitV: 0.7,
      fov: 28,
      target: [0, 0.7, 0.2],
      lens: [0.04, 0.06],
      panel: 1,
      poseRot: [0, -4, 0],
      fog: PALETTE.slate,
      fogDensity: 0.008,
      env: 1,
      levitate: 0.2,
    },
    mobile: { fit: 0.9, fitV: 0.4, lens: [0, 0.5], camAz: 24, camEl: 44, fov: 32, panel: 0 },
    drift: { camAz: 6 },
  },
  {
    id: 'specs',
    index: '04',
    label: 'Measured',
    title: 'Measured Feel',
    range: [0.66, 0.85],
    state: {
      ...base,
      camAz: 6,
      camEl: 52,
      fit: 0.32,
      fitV: 0.4,
      fov: 34,
      // Board sits below the headline (negative lens y), the wave fills the
      // lower viewport; the bento scrolls up over it afterwards.
      target: [0, 1.2, 0],
      lens: [0, -0.22],
      posePos: [0, 1.4, 0],
      poseRot: [0, -14, 0],
      fog: PALETTE.graphite,
      fogDensity: 0.0068,
      exposure: 0.95,
      env: 0.75,
      wave: 1,
      bokeh: 0.55,
      levitate: 0.6,
      glowBoost: 1.2,
    },
    mobile: { fit: 0.62, fitV: 0.34, lens: [0, 0.42], camEl: 56, fov: 38 },
    drift: { camEl: 6, camAz: -8 },
  },
  {
    id: 'reserve',
    index: '05',
    label: 'Reserve',
    title: 'Reserve Batch 04',
    range: [0.85, 1],
    state: {
      ...base,
      camAz: 196,
      camEl: -12,
      fit: 0.42,
      fitV: 0.6,
      fov: 30,
      target: [0, 0.3, 0],
      lens: [0.27, 0.05],
      poseRot: [22, 0, 0],
      fog: PALETTE.obsidian,
      fogDensity: 0.0095,
      exposure: 1,
      // The underside is black satin: it needs the light table's sweep to
      // read as metal rather than as a flat silhouette.
      env: 1.7,
      bloom: 0.18,
      rim: 1.45,
      keyLight: 0.45,
      underLight: 1.4,
      bokeh: 0.5,
      levitate: 0.4,
      glowBoost: 0.6,
    },
    mobile: { fit: 0.86, fitV: 0.4, lens: [0, 0.4], camEl: -8 },
    drift: { fogDensity: 0.03, posePos: [0, -1.2, 0], camAz: 8 },
  },
];

/** Half-width (in normalised progress) of the blend window around each chapter boundary. */
export const TRANSITION_HALF_WIDTH = 0.05;

/* ------------------------------------------------------------------ */
/* Editorial content                                                    */
/* ------------------------------------------------------------------ */

export const LAYERS = [
  { key: 'keycaps', index: '06', name: 'Keycaps', detail: 'Double-shot PBT, sculpted profile' },
  { key: 'switches', index: '05', name: 'Switches', detail: 'Hot-swap, factory lubed' },
  { key: 'plate', index: '04', name: 'Plate', detail: 'Flex-cut, three materials' },
  { key: 'gaskets', index: '03', name: 'Gaskets & PCB', detail: 'Poron tabs, 1.2 mm flex PCB' },
  { key: 'frame', index: '02', name: 'Top Frame', detail: 'CNC 6063 aluminum' },
  { key: 'bottom', index: '01', name: 'Bottom Weight', detail: '820 g solid brass' },
] as const;

export type LayerKey = (typeof LAYERS)[number]['key'];

export type HighlightKey = 'gaskets' | 'pcb' | 'weight';

export const ENGINEERING_CARDS: readonly { index: string; title: string; body: string; layer: LayerKey; highlight: HighlightKey; stat: string }[] = [
  {
    index: '01',
    title: 'Dual-Silicone Gasket Mount',
    body: 'Twenty-two Poron and silicone tabs float the plate between both case halves. Nothing metal touches the plate, so each keystroke lands soft and even.',
    layer: 'gaskets',
    highlight: 'gaskets',
    stat: '22 tabs · 0.8 mm compression',
  },
  {
    index: '02',
    title: 'Flex-Cut Hot-Swap PCB',
    body: 'A 1.2 mm PCB with relief cuts between rows. Kailh sockets take any 3- or 5-pin MX switch, so you can change the feel without a soldering iron.',
    layer: 'gaskets',
    highlight: 'pcb',
    stat: '1.2 mm · south-facing sockets',
  },
  {
    index: '03',
    title: '820 g Solid Brass Acoustic Weight',
    body: 'A chamfered brass bar is set into the bottom case. It lowers the board’s resonant pitch and keeps it planted on the desk.',
    layer: 'bottom',
    highlight: 'weight',
    stat: '820 g · mirror-chamfered',
  },
];

export const STATS = [
  { value: 1.85, decimals: 2, unit: 'kg', label: 'Total mass, built', size: 'wide' },
  { value: 6.5, decimals: 1, unit: '°', label: 'Typing angle', size: 'tall' },
  { value: 8000, decimals: 0, unit: 'Hz', label: 'Wired polling rate', size: 'normal' },
  { value: 0.4, decimals: 1, unit: 'ms', label: 'Input latency, measured', size: 'normal' },
  { value: 18.2, decimals: 1, unit: 'mm', label: 'Front height', size: 'normal' },
] as const;

/** Placeholder testimonials for the concept page. Replace with real, attributable reviews before launch. */
export const REVIEWS = {
  rating: 4.9,
  count: 1284,
  quotes: [
    { quote: 'The polycarbonate build has the deepest, most even sound I have heard from a 65%. No ping, no rattle on the spacebar.', name: 'Builder review', meta: 'Obsidian · Linear · PC' },
    { quote: 'Machining on the chamfer is clean all the way round. The brass weight alone is worth a look.', name: 'Builder review', meta: 'E-White · Tactile · FR4' },
    { quote: 'Swapped switches twice in the first week. Sockets still feel tight.', name: 'Builder review', meta: 'Titanium · Silent · Brass' },
  ],
} as const;

export const TRUST = ['5-Year CNC Warranty', 'Hot-Swap Ready', 'Ships in 48h'] as const;

export const PRELOADER_LINES = [
  'CNC TOLERANCE ±0.02 MM',
  'GASKET COMPRESSION 0.8 MM',
  'SWITCH CHECK 67 / 67',
  'SHADER CACHE WARM',
] as const;

export const SPEC_SHEET: readonly [string, string][] = [
  ['Layout', '65% ANSI, 67 keys + rotary encoder'],
  ['Case', 'CNC 6063 aluminum, two-piece, chamfered'],
  ['Mount', 'Dual-silicone gasket, 22 tabs'],
  ['Weight', '820 g solid brass (finish dependent)'],
  ['Total mass', '1.85 kg built'],
  ['Typing angle', '6.5°'],
  ['Front height', '18.2 mm'],
  ['PCB', '1.2 mm flex-cut, hot-swap, south-facing'],
  ['Plate', 'Polycarbonate, FR4 or sandblasted brass'],
  ['Polling', '8,000 Hz wired, USB-C'],
  ['Firmware', 'QMK / VIA'],
  ['Dimensions', '326 × 116 × 18.2 mm'],
];

export const FAQ: readonly [string, string][] = [
  ['When does Batch 04 ship?', 'Builds in stock leave the workshop within 48 hours of payment. Reservations beyond stock ship in order of purchase.'],
  ['Can I change switches later?', 'Yes. The PCB is hot-swap, so any 3- or 5-pin MX-style switch fits without soldering.'],
  ['Does it work on macOS?', 'Yes. Keycaps ship with Windows and macOS modifiers, and VIA remaps any key in the browser.'],
  ['Is the brass weight removable?', 'It is held by four M3 screws and can be swapped for a copper or steel weight later.'],
  ['What comes in the box?', 'The built board, a braided USB-C cable, a switch and keycap puller, spare gaskets and a hard carry case.'],
];

export const WARRANTY_COPY = [
  'Every MONOLITH case is covered for five years against machining defects, anodizing failure and PCB faults.',
  'Switches and keycaps are covered for one year. Wear from normal use is not a defect.',
  'Claims start with a short video of the issue. Approved repairs ship back insured, at our cost.',
] as const;

export const SHIPPING_COPY = [
  `Orders over $${FREE_SHIPPING_THRESHOLD} ship insured at no cost. Below that, insured shipping is a flat $${INSURED_SHIPPING_FEE}.`,
  'Builds in stock leave the workshop within 48 hours. Tracking is sent the same day.',
  'Returns are accepted within 30 days in original condition.',
] as const;
