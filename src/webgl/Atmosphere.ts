import * as THREE from 'three';
import { waveFragment, waveVertex } from './shaders/acousticWave';
import { bokehFragment, bokehVertex } from './shaders/bokeh';
import { RIPPLE_SLOTS } from './shaders/underglow';
import type { Ripple } from './KeyboardModel';
import type { Quality } from './quality';

const WAVE_Y = -7.5;
const WAVE_SIZE: [number, number] = [66, 38];
/** Board-space keystroke ripples are scaled up onto the wave. */
const RIPPLE_SCALE = 2.1;

/** Chapter 4's acoustic resonance field (GPU-displaced points). */
export class AcousticWave {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly ripples: THREE.Vector4[];
  private readonly pointer = new THREE.Vector3();

  constructor(quality: Quality, pixelRatio: { value: number }, fogDensity: { value: number }) {
    const [cols, rows] = quality.waveGrid;
    const count = cols * rows;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Slight jitter breaks the grid's moiré at grazing angles.
        const jx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const jz = (Math.sin(i * 78.233) * 12345.678) % 1;
        pos[i * 3] = (c / (cols - 1) - 0.5) * WAVE_SIZE[0] + jx * 0.08;
        pos[i * 3 + 1] = 0;
        pos[i * 3 + 2] = (r / (rows - 1) - 0.5) * WAVE_SIZE[1] + jz * 0.08;
        seed[i] = Math.abs((Math.sin(i * 3.31) * 9182.17) % 1);
        i++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 42);

    this.ripples = Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, -100, 0));
    this.material = new THREE.ShaderMaterial({
      vertexShader: waveVertex,
      fragmentShader: waveFragment,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0 },
        uPixelRatio: pixelRatio,
        // About half the grid spacing, so crests read as a continuous sheet.
        uSize: { value: (WAVE_SIZE[0] / (cols - 1)) * (quality.isMobile ? 0.62 : 0.55) },
        uViewportH: { value: 900 },
        uOpacity: { value: 0 },
        uFogDensity: fogDensity,
        uHalf: { value: new THREE.Vector2(WAVE_SIZE[0] / 2, WAVE_SIZE[1] / 2) },
        uPointer: { value: this.pointer },
        uRipples: { value: this.ripples },
        uColorA: { value: new THREE.Color('#3F3F46') },
        uColorB: { value: new THREE.Color('#38BDF8') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.name = 'acousticWave';
    this.points.position.y = WAVE_Y;
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  get planeY(): number {
    return WAVE_Y;
  }

  update(
    time: number,
    opacity: number,
    energy: number,
    accent: THREE.Color,
    ripples: readonly Ripple[],
    pointerXZ: THREE.Vector2,
    pointerStrength: number,
    viewportHeight: number,
  ): void {
    const u = this.material.uniforms;
    // Small dead zone: the chapter blend leaves a ~1 % tail next door, and an
    // additive field seen edge-on piles that tail up into a visible band.
    const o = Math.max(0, (opacity - 0.04) / 0.96);
    u.uOpacity.value = o;
    this.points.visible = o > 0.002;
    if (!this.points.visible) return;
    u.uViewportH.value = viewportHeight;
    u.uTime.value = time;
    u.uEnergy.value = energy;
    (u.uColorB.value as THREE.Color).lerp(accent, 0.08);
    for (let i = 0; i < RIPPLE_SLOTS; i++) {
      const r = ripples[i];
      this.ripples[i].set(r.x * RIPPLE_SCALE, r.z * RIPPLE_SCALE, r.t0, r.strength);
    }
    this.pointer.set(pointerXZ.x, pointerXZ.y, pointerStrength);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/** Soft circular dust bokeh floating through the studio. */
export class BokehDust {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;

  constructor(quality: Quality, pixelRatio: { value: number }, fogDensity: { value: number }) {
    // Few and faint: practicals in the far background, not floating dust.
    const count = Math.round(quality.bokeh * 0.4);
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    let s = 1234567;
    const rand = (): number => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    // A squashed shell around the set: every disc sits well behind the focal
    // plane whichever way the camera looks, never between lens and product.
    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const ring = Math.sqrt(1 - u * u);
      const r = 30 + Math.pow(rand(), 0.7) * 34;
      pos[i * 3] = Math.cos(a) * ring * r;
      pos[i * 3 + 1] = u * r * 0.45 + 2;
      pos[i * 3 + 2] = Math.sin(a) * ring * r - 6;
      size[i] = 0.5 + Math.pow(rand(), 1.8) * 2.2;
      seed[i] = rand();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: bokehVertex,
      fragmentShader: bokehFragment,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: pixelRatio,
        uOpacity: { value: 1 },
        uFogDensity: fogDensity,
        uMotion: { value: 1 },
        uViewportH: { value: 900 },
        uColor: { value: new THREE.Color('#FFE6C4') },
        uTint: { value: new THREE.Color('#38BDF8') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.name = 'studioBokeh';
    this.points.frustumCulled = false;
  }

  update(time: number, opacity: number, motion: number, tint: THREE.Color, viewportHeight: number): void {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uViewportH.value = viewportHeight;
    u.uOpacity.value = opacity * 0.12;
    u.uMotion.value = motion;
    (u.uTint.value as THREE.Color).copy(tint);
    this.points.visible = opacity > 0.01;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
