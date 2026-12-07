import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { Quality } from './quality';

/** Board-local half extents of the case footprint (x, z) and its corner radius. */
const FOOTPRINT: [number, number, number] = [8.56, 3.06, 0.36];
const FLOOR_SIZE = 160;

const floorVertex = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vReflUv;
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vWorld = world.xyz;
  vReflUv = textureMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Black acrylic sweep: near-black diffuse with a soft pool of light around the
 * product, Fresnel-weighted planar reflection (slightly diffused away from the
 * contact), and an analytic contact shadow from the case footprint that
 * spreads and fades as the board lifts. Alpha falls off radially so the floor
 * melts into the backdrop with no horizon edge.
 */
const floorFragment = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec3 color;
uniform float uReflect;
uniform float uOpacity;
uniform vec3 uPoolColor;
uniform mat4 uBoardInv;
uniform vec3 uFootprint;
uniform float uLift;
uniform vec2 uCenter;
uniform vec2 uTexel;
varying vec4 vReflUv;
varying vec3 vWorld;

float sdRoundRect( vec2 p, vec2 b, float r ) {
  vec2 q = abs( p ) - b + r;
  return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - r;
}

void main() {
  vec3 local = ( uBoardInv * vec4( vWorld, 1.0 ) ).xyz;
  float sd = sdRoundRect( local.xz, uFootprint.xy, uFootprint.z );
  float out_ = max( sd, 0.0 );
  float lift = max( uLift, 0.0 );

  // Contact occlusion: a tight dark line where the case meets the floor and a
  // broad soft falloff; both widen and fade as the board rises.
  float tight = 0.95 * exp( -out_ / ( 0.08 + lift * 0.9 ) ) * exp( -lift * 2.6 );
  float wide = 0.6 * exp( -out_ / ( 1.2 + lift * 1.6 ) ) * exp( -lift * 0.5 );
  float occ = clamp( max( tight, wide ) + step( sd, 0.0 ) * 0.4, 0.0, 0.97 );

  float dist = length( vWorld.xz - uCenter );
  float fade = 1.0 - smoothstep( 8.0, 34.0, dist );
  float pool = exp( -dist * dist / 70.0 );
  vec3 diffuse = ( color + uPoolColor * pool ) * ( 1.0 - occ );

  vec3 refl = vec3( 0.0 );
  if ( uReflect > 0.0 ) {
    vec2 uv = vReflUv.xy / vReflUv.w;
    // Acrylic is not a perfect mirror: crisp at the contact line, softening
    // and dimming with distance from it. The mip level carries the blur; a
    // small golden-angle disk of taps hides the mip blocks (a sparse cross of
    // taps reads as a doubled ghost image instead of a blur).
    float rough = smoothstep( 0.0, 5.0, out_ );
    float lod = rough * 3.6;
    vec2 rad = uTexel * ( 0.8 + exp2( lod ) * 0.9 );
    for ( int i = 0; i < 8; i ++ ) {
      float fi = float( i );
      float th = fi * 2.39996;
      refl += textureLod( tDiffuse, uv + vec2( cos( th ), sin( th ) ) * sqrt( ( fi + 0.5 ) / 8.0 ) * rad, lod ).rgb;
    }
    refl *= 0.125 * mix( 1.0, 0.6, rough );
  }
  vec3 V = normalize( cameraPosition - vWorld );
  float fres = 0.045 + 0.955 * pow( 1.0 - clamp( V.y, 0.0, 1.0 ), 5.0 );
  vec3 col = diffuse + refl * fres * uReflect * ( 0.55 + 0.45 * fade );

  gl_FragColor = vec4( col, uOpacity * fade );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FLOOR_SHADER = {
  name: 'StudioFloor',
  uniforms: {
    color: { value: new THREE.Color() },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: new THREE.Matrix4() },
    uReflect: { value: 0 },
    uOpacity: { value: 0 },
    uPoolColor: { value: new THREE.Color() },
    uBoardInv: { value: new THREE.Matrix4() },
    uFootprint: { value: new THREE.Vector3(...FOOTPRINT) },
    uLift: { value: 0 },
    uCenter: { value: new THREE.Vector2() },
    uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
  },
  vertexShader: floorVertex,
  fragmentShader: floorFragment,
};

/**
 * The hero's surface. On the high tier it is a three.js Reflector (a second,
 * half-resolution render of the scene from below the floor); elsewhere the
 * same shader runs without the reflection.
 */
export class StudioFloor {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly reflector: Reflector | null;
  /** Objects hidden while the reflection renders (backdrop, particles). */
  private readonly hideInReflection: THREE.Object3D[] = [];
  /** Direct lights scaled down while the reflection renders (see dimInReflection). */
  private readonly dimmed: { light: THREE.Light; factor: number; was: number }[] = [];
  private reflectionAllowed: boolean;

  constructor(quality: Quality, readonly y: number) {
    const geo = new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE);
    this.reflectionAllowed = quality.tier === 'high';
    if (this.reflectionAllowed) {
      this.reflector = new Reflector(geo, {
        shader: FLOOR_SHADER,
        textureWidth: 512,
        textureHeight: 512,
        clipBias: 0.002,
        // MSAA on the half-res pass: crisp edges near the contact line, where
        // the reflection is sharp, would otherwise stair-step.
        multisample: 4,
        color: '#000000',
      });
      this.mesh = this.reflector;
      this.material = this.reflector.material as THREE.ShaderMaterial;
      // Mipmapped so the shader can blur by level instead of by tap count.
      const tex = this.reflector.getRenderTarget().texture;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      const render = this.reflector.onBeforeRender;
      this.reflector.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
        if (this.material.uniforms.uReflect.value <= 0.001) return;
        const was = this.hideInReflection.map((o) => o.visible);
        this.hideInReflection.forEach((o) => (o.visible = false));
        for (const d of this.dimmed) {
          d.was = d.light.intensity;
          d.light.intensity *= d.factor;
        }
        render.call(this.reflector, renderer, scene, camera, geometry, material, group);
        for (const d of this.dimmed) d.light.intensity = d.was;
        this.hideInReflection.forEach((o, i) => (o.visible = was[i]));
      };
    } else {
      this.reflector = null;
      this.material = new THREE.ShaderMaterial({
        name: FLOOR_SHADER.name,
        uniforms: THREE.UniformsUtils.clone(FLOOR_SHADER.uniforms),
        vertexShader: floorVertex,
        fragmentShader: floorFragment,
      });
      this.mesh = new THREE.Mesh(geo, this.material);
    }
    const m = this.material;
    m.transparent = true;
    m.depthWrite = false;
    (m.uniforms.color.value as THREE.Color).set('#050506').convertSRGBToLinear();
    (m.uniforms.uPoolColor.value as THREE.Color).setRGB(0.024, 0.0225, 0.021);
    this.mesh.name = 'studioFloor';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = y;
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Objects that should not appear in the floor's reflection. */
  excludeFromReflection(...objects: THREE.Object3D[]): void {
    this.hideInReflection.push(...objects);
  }

  /**
   * Directional lights are points at infinity, so their glints on polished
   * chamfers are far hotter than a studio softbox's. Seen directly they mostly
   * miss the camera; bounced off the floor (light, wall, floor, eye) they land
   * as white bars. Real acrylic also diffuses them, so they are scaled down
   * in the reflection pass only.
   */
  dimInReflection(light: THREE.Light, factor: number): void {
    this.dimmed.push({ light, factor, was: light.intensity });
  }

  /** Reflection buffer at half the drawing-buffer size. */
  setSize(width: number, height: number, dpr: number): void {
    const w = Math.max(2, Math.round(width * dpr * 0.5));
    const h = Math.max(2, Math.round(height * dpr * 0.5));
    this.reflector?.getRenderTarget().setSize(w, h);
    (this.material.uniforms.uTexel.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  /** The frame-time governor drops the reflection pass first. */
  setReflectionAllowed(allowed: boolean): void {
    this.reflectionAllowed = allowed && this.reflector !== null;
  }

  update(opacity: number, board: THREE.Object3D, lift: number): void {
    const u = this.material.uniforms;
    u.uOpacity.value = opacity;
    this.mesh.visible = opacity > 0.002;
    if (!this.mesh.visible) return;
    u.uReflect.value = this.reflectionAllowed ? 1 : 0;
    (u.uBoardInv.value as THREE.Matrix4).copy(board.matrixWorld).invert();
    (u.uCenter.value as THREE.Vector2).set(board.matrixWorld.elements[12], board.matrixWorld.elements[14]);
    u.uLift.value = lift;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.reflector?.dispose();
  }
}
