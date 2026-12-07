import * as THREE from 'three';
import { CHAPTERS, TRANSITION_HALF_WIDTH, type SceneState, type StatePatch } from '../config/product';
import type { AcousticWave, BokehDust } from './Atmosphere';
import type { KeyboardModel } from './KeyboardModel';
import type { SceneManager } from './SceneManager';

/* -------------------------------------------------------------------------- */
/* State packing                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Flat layout of SceneState: every chapter is packed into one Float32Array so
 * blending and damping are plain loops. Colours become three linear floats.
 */
const LAYOUT = [
  ['camAz', 1],
  ['camEl', 1],
  ['fit', 1],
  ['fitV', 1],
  ['fov', 1],
  ['target', 3],
  ['lens', 2],
  ['explode', 1],
  ['posePos', 3],
  ['poseRot', 3],
  ['fog', 3],
  ['fogDensity', 1],
  ['exposure', 1],
  ['env', 1],
  ['bloom', 1],
  ['wave', 1],
  ['bokeh', 1],
  ['rim', 1],
  ['rimTint', 1],
  ['keyLight', 1],
  ['underLight', 1],
  ['glowBoost', 1],
  ['labels', 1],
  ['levitate', 1],
  ['floor', 1],
  ['title', 1],
  ['panel', 1],
] as const satisfies readonly (readonly [keyof SceneState, number])[];

type Key = (typeof LAYOUT)[number][0];
const OFFSET = {} as Record<Key, number>;
let STRIDE = 0;
for (const [key, size] of LAYOUT) {
  OFFSET[key] = STRIDE;
  STRIDE += size;
}

const tmpColor = new THREE.Color();

function pack(state: SceneState, out = new Float32Array(STRIDE)): Float32Array {
  for (const [key, size] of LAYOUT) {
    const o = OFFSET[key];
    const v = state[key];
    if (key === 'fog') {
      tmpColor.set(v as string);
      out[o] = tmpColor.r;
      out[o + 1] = tmpColor.g;
      out[o + 2] = tmpColor.b;
    } else if (size === 1) {
      out[o] = v as number;
    } else {
      const arr = v as number[];
      for (let k = 0; k < size; k++) out[o + k] = arr[k];
    }
  }
  return out;
}

/** Drift patches are additive; colours never drift. */
function packDrift(patch: StatePatch | undefined): Float32Array {
  const out = new Float32Array(STRIDE);
  if (!patch) return out;
  for (const [key, size] of LAYOUT) {
    const v = patch[key];
    if (v === undefined || key === 'fog') continue;
    const o = OFFSET[key];
    if (size === 1) out[o] = v as number;
    else (v as number[]).forEach((n, k) => (out[o + k] = n));
  }
  return out;
}

/** Camera elevation the studio lightbox is laid out for (the hero framing). */
const LIGHTBOX_EL = THREE.MathUtils.degToRad(25);

const smootherstep = (x: number): number => {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Live, unpacked view of the damped state. */
export interface LiveState {
  explode: number;
  labels: number;
  wave: number;
  camEl: number;
}

export interface ChoreoOptions {
  reducedMotion: boolean;
  mobile: boolean;
}

/** Nominal size of the assembled board (units) used to derive camera distance. */
const SUBJECT_W = 17.6;
const SUBJECT_H = 6.4;
const EXPLODED_EXTRA_H = 7.4;

/**
 * Stateless scroll → scene mapping.
 *
 * Every 3D property is a pure function of normalised progress t (0 → 1):
 *  1. scroll pixels are remapped piecewise so each section boundary lands
 *     exactly on its chapter boundary, whatever the section heights are;
 *  2. the two chapters around t are blended with a quintic ease inside
 *     boundary ± TRANSITION_HALF_WIDTH, each with its own drift applied;
 *  3. camera distance is derived from the viewport so the board fills the
 *     requested fraction of the screen (and never clips on phones).
 * Only then is the result damped toward per frame, so jumping from chapter 5
 * back to chapter 2 always converges on exactly chapter 2's framing.
 */
export class ScrollChoreographer {
  progress = 0;
  /** 1 at load; tweened to 0 as the preloader lifts (camera dolly-in). */
  intro = 1;
  readonly live: LiveState = { explode: 0, labels: 0, wave: 0, camEl: 0 };

  private chapters: Float32Array[] = [];
  private drifts: Float32Array[] = [];
  private readonly target = new Float32Array(STRIDE);
  private readonly current = new Float32Array(STRIDE);
  private readonly bufA = new Float32Array(STRIDE);
  private readonly bufB = new Float32Array(STRIDE);
  private scrollAnchors: number[] = [0, 1, 2, 3, 4, 5];
  private readonly progressAnchors: number[];
  private primed = false;

  private readonly pointer = new THREE.Vector2();
  private readonly pointerSmooth = new THREE.Vector2();
  private pointerPresence = 0;
  private lastPointerMove = -10;
  private readonly raycaster = new THREE.Raycaster();
  private readonly wavePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly waveHit = new THREE.Vector3();
  private readonly wavePointer = new THREE.Vector2();
  private wavePointerStrength = 0;

  private readonly camTarget = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly boardNdc = new THREE.Vector3();
  private readonly keyDir = new THREE.Vector3();
  private readonly rimTint = new THREE.Color();
  /** Left edge of the configurator panel in NDC (1 = no panel). */
  private panelEdge = 1;

  constructor(
    private readonly sm: SceneManager,
    private readonly model: KeyboardModel,
    private readonly wave: AcousticWave,
    private readonly bokeh: BokehDust,
    private options: ChoreoOptions,
  ) {
    this.progressAnchors = [0, ...CHAPTERS.slice(1).map((c) => c.range[0]), 1];
    this.setLayout(options.mobile);
    this.wavePlane.constant = -wave.planeY;
  }

  setLayout(mobile: boolean): void {
    this.options = { ...this.options, mobile };
    this.chapters = CHAPTERS.map((c) => pack({ ...c.state, ...(mobile ? c.mobile : undefined) }));
    this.drifts = CHAPTERS.map((c) => packDrift(c.drift));
  }

  /** NDC x of the side panel's left edge; framing with `panel` stays left of it. */
  setPanelEdge(ndcX: number): void {
    this.panelEdge = THREE.MathUtils.clamp(ndcX, -0.2, 1);
  }

  setReducedMotion(reduced: boolean): void {
    this.options = { ...this.options, reducedMotion: reduced };
  }

  /** Measures section boundaries in scroll space. Call after any layout change. */
  measure(sections: HTMLElement[], maxScroll: number, viewport: number, scrollY: number): void {
    const anchors = [0];
    for (let i = 1; i < sections.length; i++) {
      const top = sections[i].getBoundingClientRect().top + scrollY;
      anchors.push(top - viewport * 0.5);
    }
    anchors.push(maxScroll);
    for (let i = 1; i < anchors.length; i++) {
      anchors[i] = THREE.MathUtils.clamp(anchors[i], anchors[i - 1] + 1, Math.max(maxScroll, anchors[i - 1] + 1));
    }
    this.scrollAnchors = anchors;
  }

  /** Piecewise-linear map from scroll pixels to normalised progress. */
  scrollToProgress(y: number): number {
    const s = this.scrollAnchors;
    const p = this.progressAnchors;
    if (y <= s[0]) return 0;
    for (let i = 0; i < s.length - 1; i++) {
      if (y <= s[i + 1]) return p[i] + ((y - s[i]) / (s[i + 1] - s[i])) * (p[i + 1] - p[i]);
    }
    return 1;
  }

  progressToScroll(progress: number): number {
    const s = this.scrollAnchors;
    const p = this.progressAnchors;
    for (let i = 0; i < p.length - 1; i++) {
      if (progress <= p[i + 1]) return s[i] + ((progress - p[i]) / (p[i + 1] - p[i])) * (s[i + 1] - s[i]);
    }
    return s[s.length - 1];
  }

  chapterAt(progress: number): number {
    for (let i = CHAPTERS.length - 1; i >= 0; i--) if (progress >= CHAPTERS[i].range[0] - 1e-4) return i;
    return 0;
  }

  setPointer(ndcX: number, ndcY: number, time: number): void {
    this.pointer.set(ndcX, ndcY);
    this.lastPointerMove = time;
  }

  /** Normalised pointer for hover picking. */
  get pointerNdc(): THREE.Vector2 {
    return this.pointer;
  }

  private evalChapter(index: number, progress: number, out: Float32Array, driftScale: number): void {
    out.set(this.chapters[index]);
    const [r0, r1] = CHAPTERS[index].range;
    const local = THREE.MathUtils.clamp((progress - r0) / (r1 - r0), 0, 1);
    const centre = index === 0 ? 0 : index === CHAPTERS.length - 1 ? 0 : 0.5;
    const f = (local - centre) * driftScale;
    const d = this.drifts[index];
    for (let k = 0; k < STRIDE; k++) out[k] += d[k] * f;
  }

  /** Pure function of progress: the exact state the scene converges to. */
  computeTarget(progress: number, out = this.target): Float32Array {
    const driftScale = this.options.reducedMotion ? 0.3 : 1;
    const n = CHAPTERS.length;
    const T = TRANSITION_HALF_WIDTH;
    const i = this.chapterAt(progress);
    let a = i;
    let b = i;
    let w = 0;
    if (i < n - 1 && progress > CHAPTERS[i].range[1] - T) {
      b = i + 1;
      w = (progress - (CHAPTERS[i].range[1] - T)) / (2 * T);
    } else if (i > 0 && progress < CHAPTERS[i].range[0] + T) {
      a = i - 1;
      w = (progress - (CHAPTERS[i].range[0] - T)) / (2 * T);
    }
    w = smootherstep(w);
    this.evalChapter(a, progress, this.bufA, driftScale);
    if (a === b) {
      out.set(this.bufA);
      return out;
    }
    this.evalChapter(b, progress, this.bufB, driftScale);
    for (let k = 0; k < STRIDE; k++) out[k] = this.bufA[k] + (this.bufB[k] - this.bufA[k]) * w;
    return out;
  }

  /** Read-only snapshot of the damped state, for QA. */
  snapshot(): Record<string, number | number[]> {
    const out: Record<string, number | number[]> = {};
    for (const [key, size] of LAYOUT) {
      const o = OFFSET[key];
      out[key] = size === 1 ? +this.current[o].toFixed(4) : Array.from(this.current.slice(o, o + size), (v) => +v.toFixed(4));
    }
    return out;
  }

  /** Snapshot of the undamped target, for QA. */
  targetSnapshot(progress: number): Record<string, number | number[]> {
    const t = this.computeTarget(progress, new Float32Array(STRIDE));
    const out: Record<string, number | number[]> = {};
    for (const [key, size] of LAYOUT) {
      const o = OFFSET[key];
      out[key] = size === 1 ? +t[o].toFixed(4) : Array.from(t.slice(o, o + size), (v) => +v.toFixed(4));
    }
    return out;
  }

  update(dt: number, time: number, wallTime: number, scrollY: number): void {
    const reduced = this.options.reducedMotion;
    const motion = reduced ? 0 : 1;
    this.progress = this.scrollToProgress(scrollY);
    this.computeTarget(this.progress);

    if (!this.primed) {
      this.current.set(this.target);
      this.primed = true;
    } else {
      const k = 1 - Math.exp(-(reduced ? 6 : 4.2) * dt);
      for (let i = 0; i < STRIDE; i++) this.current[i] += (this.target[i] - this.current[i]) * k;
    }
    const S = this.current;
    const at = (key: Key, k = 0): number => S[OFFSET[key] + k];

    this.pointerSmooth.lerp(this.pointer, 1 - Math.exp(-3.4 * dt));
    const active = wallTime - this.lastPointerMove < 2.2 ? 1 : 0;
    this.pointerPresence = THREE.MathUtils.damp(this.pointerPresence, active, 2.5, dt);

    /* ---- camera: orbit + viewport-fitted distance + lens shift ---- */
    const cam = this.sm.camera;
    const fov = at('fov') + this.intro * 3;
    const explode = at('explode');
    const aspect = this.sm.aspect;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    // With a side panel the usable width shrinks to [-1, edge] in NDC: fit
    // and lens.x are scaled into that span so one value suits every width.
    const span = (THREE.MathUtils.lerp(1, this.panelEdge, at('panel')) + 1) / 2;
    const distW = SUBJECT_W / (Math.max(0.12, at('fit') * span) * 2 * tanHalf * aspect);
    const distH = (SUBJECT_H + EXPLODED_EXTRA_H * explode) / (Math.max(0.12, at('fitV')) * 2 * tanHalf);
    const dist = Math.max(distW, distH) * (1 + this.intro * 0.18);

    const az = THREE.MathUtils.degToRad(at('camAz') + this.pointerSmooth.x * 2.2 * motion * (this.options.mobile ? 0.3 : 1));
    const el = THREE.MathUtils.degToRad(at('camEl') + this.pointerSmooth.y * 1.4 * motion * (this.options.mobile ? 0.3 : 1) + this.intro * 6);
    this.camTarget.set(at('target', 0), at('target', 1), at('target', 2));
    this.camPos.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(this.camTarget);
    cam.position.copy(this.camPos);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.camTarget);
    cam.fov = fov;
    cam.far = Math.max(400, dist * 4);
    this.sm.setLensShift(-1 + (at('lens', 0) + 1) * span, at('lens', 1));
    this.sm.applyCamera();
    cam.updateMatrixWorld();

    /* ---- keyboard pose ---- */
    const lev = at('levitate') * motion;
    const pose = this.model.pose;
    pose.position.set(
      at('posePos', 0),
      at('posePos', 1) + Math.sin(time * 0.8) * 0.16 * lev,
      at('posePos', 2),
    );
    pose.rotation.set(
      THREE.MathUtils.degToRad(at('poseRot', 0) + Math.sin(time * 0.53) * 0.8 * lev),
      THREE.MathUtils.degToRad(at('poseRot', 1) + Math.sin(time * 0.37) * 1.4 * lev),
      THREE.MathUtils.degToRad(at('poseRot', 2) + Math.sin(time * 0.61) * 0.5 * lev),
    );
    this.model.setExplode(explode);
    // The floor gives way as soon as the stack starts to separate.
    const floor = at('floor') * (1 - THREE.MathUtils.smoothstep(explode, 0, 0.18));
    this.model.updateShadow(pose.position.y, at('camEl'), explode, floor);
    this.model.object.updateMatrixWorld(true);
    // Resting pose is y = 0, so the pose height is the lift off the floor.
    this.sm.floor.update(floor, pose, pose.position.y);
    this.sm.setFloorEnvironment(floor > 0.5);
    // The wordmark rises in behind the board as the intro camera settles.
    const title = at('title') * (1 - THREE.MathUtils.smoothstep(this.intro, 0.08, 0.55));
    this.sm.setTitle(title, (this.options.mobile ? 0.53 : 0.3) + (1 - title) * 0.12, this.options.mobile ? 0.94 : 0.9);

    /* ---- atmosphere, exposure, bloom ---- */
    // Fog density is authored for a ~45-unit camera; scale it so phones (far camera) keep the same haze.
    const density = at('fogDensity') * (45 / Math.max(20, dist));
    const fogColor = tmpColor.setRGB(at('fog', 0), at('fog', 1), at('fog', 2));
    this.sm.fog.color.copy(fogColor);
    this.sm.fog.density = density;
    this.sm.fogDensity.value = density;
    // Backdrop: the light pool sits behind the board's projected centre.
    const bd = this.sm.backdrop;
    bd.uBase.value.copy(fogColor);
    this.boardNdc.setFromMatrixPosition(this.model.pose.matrixWorld).project(cam);
    bd.uPoolCenter.value.set(this.boardNdc.x, this.boardNdc.y - 0.06);
    bd.uPoolStrength.value = 0.55 + 0.55 * at('keyLight');
    bd.uRim.value.copy(this.model.rimColor);
    bd.uRimStrength.value = 0.022 * at('rim');
    this.sm.scene.environmentIntensity = at('env');
    // The lightbox travels with the camera (azimuth and elevation), as a real
    // product set does: the same strip and bounce reflections hold in every
    // framing, including the underside shot, where a fixed rig leaves the
    // brass and anodizing reflecting nothing but the dark floor.
    this.sm.scene.environmentRotation.set(-(el - LIGHTBOX_EL), az, 0, 'YXZ');
    // Intro: the studio lights come up as the camera pulls in.
    this.sm.setExposure(at('exposure') * (1 - 0.55 * this.intro));
    this.sm.setBloomStrength(at('bloom'));

    /* ---- camera-relative light rig ---- */
    this.forward.subVectors(this.camTarget, this.camPos).normalize();
    this.right.crossVectors(this.forward, THREE.Object3D.DEFAULT_UP).normalize();
    this.up.crossVectors(this.right, this.forward).normalize();
    const key = this.sm.keyLight;
    // Upper-left of camera, at a fixed distance so the shadow frustum
    // (near 20 / far 90 around 55) always brackets the board.
    this.keyDir.copy(this.camPos).addScaledVector(this.right, -dist * 0.45).addScaledVector(this.up, dist * 0.55).sub(this.camTarget).normalize();
    key.position.copy(this.camTarget).addScaledVector(this.keyDir, 55);
    key.target.position.copy(this.camTarget);
    key.intensity = 2.5 * at('keyLight');
    const rim = this.sm.rimLight;
    rim.position.copy(this.camTarget).addScaledVector(this.forward, 30).addScaledVector(this.up, 14).addScaledVector(this.right, -10);
    rim.target.position.copy(this.camTarget);
    this.rimTint.setRGB(1, 1, 1).lerp(this.model.rimColor, at('rimTint'));
    rim.color.copy(this.rimTint);
    rim.intensity = 3.4 * at('rim');
    const under = this.sm.underLight;
    under.position.copy(this.camTarget).add(this.offset.set(0, -16, 0)).addScaledVector(this.forward, -12);
    under.target.position.copy(this.camTarget);
    under.intensity = 2.6 * at('underLight');
    this.sm.fillLight.intensity = 0.1 + 0.1 * at('underLight');

    /* ---- wave pointer: where the ray meets the wave plane ---- */
    let strength = 0;
    if (at('wave') > 0.05) {
      this.raycaster.setFromCamera(this.pointer, cam);
      if (this.raycaster.ray.intersectPlane(this.wavePlane, this.waveHit)) {
        this.wavePointer.set(this.waveHit.x, this.waveHit.z);
        strength = this.pointerPresence * motion;
      }
    }
    this.wavePointerStrength = THREE.MathUtils.damp(this.wavePointerStrength, strength, 4, dt);

    const shaderMotion = reduced ? 0.15 : 1;
    this.model.update(dt, time, { glowBoost: at('glowBoost'), motion: shaderMotion });
    this.wave.update(time, at('wave'), Math.min(1.4, this.model.energy), this.model.rimColor, this.model.ripples, this.wavePointer, this.wavePointerStrength, this.sm.viewportHeight);
    this.bokeh.update(time, at('bokeh'), shaderMotion, this.model.rimColor, this.sm.viewportHeight);

    this.live.explode = explode;
    this.live.labels = at('labels');
    this.live.wave = at('wave');
    this.live.camEl = at('camEl');
  }

  /** World ray under the pointer (for key hover picking). */
  pointerRay(): THREE.Ray {
    this.raycaster.setFromCamera(this.pointer, this.sm.camera);
    return this.raycaster.ray;
  }
}
