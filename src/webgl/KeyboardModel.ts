import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getFinish,
  getGlow,
  getPlate,
  getSwitch,
  LAYERS,
  type BuildConfig,
  type GlowId,
  type HighlightKey,
  type LayerKey,
} from '../config/product';
import { BOARD_DEPTH_U, ENCODER_SLOT, KEY_COUNT, KEYS, keyAt } from './keyLayout';
import { KNOB, makeKnobSideGeometry, makeKnobTopGeometry, makeSpunAnisotropy } from './knob';
import { patchKeycapMaterial, type KeycapUniforms } from './shaders/keycap';
import { glowPoolFragment, glowPoolVertex, RIPPLE_SLOTS, rippleFragment, rippleVertex } from './shaders/underglow';
import {
  makeBrushedNormal,
  makeGrainNormal,
  makeLegendAtlas,
  makePcbTexture,
  makeShadowTexture,
  makeWeightTextures,
  KEY_AO_SIZE,
  makeKeyOcclusion,
} from './textures';

/** Vertical stack in units (1u = 19.05 mm), measured from the bottom of the case. */
const Y = {
  bottomTop: 0.42,
  frameHeight: 0.62,
  foam: 0.5,
  pcbBottom: 0.58,
  pcbTop: 0.64,
  gasket: 0.74,
  plateBottom: 0.78,
  plateTop: 0.86,
  capBase: 1.02,
  capHeight: 0.42,
} as const;

const CASE = { w: 17.12, d: 6.12, r: 0.36 } as const;
const TRAVEL = 0.12;
/** Assembled stack centre, so the board pivots about its middle. */
export const ASSEMBLY_CENTER_Y = 0.72;
/** Rubber feet reach 0.07 below the case; the hero floor sits right there (pose y = 0). */
export const FLOOR_Y = -(ASSEMBLY_CENTER_Y + 0.07);

/** Lift of each layer at full explode, and the scroll delay before it starts moving. */
const EXPLODE: Record<LayerKey, { lift: number; delay: number }> = {
  keycaps: { lift: 5.5, delay: 0 },
  switches: { lift: 4.05, delay: 0.06 },
  plate: { lift: 2.8, delay: 0.12 },
  gaskets: { lift: 1.6, delay: 0.18 },
  frame: { lift: 0.55, delay: 0.22 },
  bottom: { lift: -0.62, delay: 0.22 },
};

/** Cherry-style sculpt: each row tilts toward the typist and sits at its own height. */
const ROW_PROFILE = [
  { tilt: 9, lift: 0.06 },
  { tilt: 5, lift: 0.025 },
  { tilt: 0, lift: 0 },
  { tilt: -4, lift: 0.005 },
  { tilt: -7, lift: 0.02 },
] as const;

export interface Ripple {
  x: number;
  z: number;
  t0: number;
  strength: number;
}

const smootherstep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);

/* -------------------------------------------------------------------------- */
/* Geometry helpers                                                            */
/* -------------------------------------------------------------------------- */

function roundedRect<T extends THREE.Path>(target: T, w: number, d: number, r: number): T {
  const x = -w / 2;
  const y = -d / 2;
  const rr = Math.min(r, w / 2, d / 2);
  target.moveTo(x + rr, y);
  target.lineTo(x + w - rr, y);
  target.quadraticCurveTo(x + w, y, x + w, y + rr);
  target.lineTo(x + w, y + d - rr);
  target.quadraticCurveTo(x + w, y + d, x + w - rr, y + d);
  target.lineTo(x + rr, y + d);
  target.quadraticCurveTo(x, y + d, x, y + d - rr);
  target.lineTo(x, y + rr);
  target.quadraticCurveTo(x, y, x + rr, y);
  return target;
}

function rectHole(cx: number, cy: number, w: number, d: number): THREE.Path {
  const p = new THREE.Path();
  p.moveTo(cx - w / 2, cy - d / 2);
  p.lineTo(cx - w / 2, cy + d / 2);
  p.lineTo(cx + w / 2, cy + d / 2);
  p.lineTo(cx + w / 2, cy - d / 2);
  p.closePath();
  return p;
}

/**
 * Extrudes a shape upward (+y) to `height`, with a single-step chamfer of
 * `bevel` on both caps. Shapes are drawn in (x, −z) so they land in board space.
 */
function slab(shape: THREE.Shape, height: number, bevel: number, curveSegments = 10, crease = 0.6): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, height - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  const creased = toCreasedNormals(geo, crease);
  if (creased !== geo) geo.dispose();
  return creased;
}

/** Sculpted 1u keycap: tapered walls, rounded edges, a shallow cylindrical dish. Base at y = 0. */
function keycapGeometry(): THREE.BufferGeometry {
  const src = new RoundedBoxGeometry(0.94, Y.capHeight, 0.94, 3, 0.075);
  src.translate(0, Y.capHeight / 2, 0);
  src.deleteAttribute('normal');
  src.deleteAttribute('uv');
  const pos = src.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / Y.capHeight;
    const x = pos.getX(i) * THREE.MathUtils.lerp(1, 0.74, t);
    const z = pos.getZ(i) * THREE.MathUtils.lerp(1, 0.8, t);
    const dishZ = 1 - Math.min(1, (z / 0.37) ** 2);
    const y = pos.getY(i) - 0.024 * dishZ * smootherstep((t - 0.82) / 0.18);
    pos.setXYZ(i, x, y, z);
  }
  const merged = mergeVertices(src, 1e-4);
  src.dispose();
  merged.computeVertexNormals();
  return merged;
}

function colorize(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const c = new THREE.Color(hex);
  const colors = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = c.r;
    colors[i + 1] = c.g;
    colors[i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** MX-style housing: nylon bottom under the plate, smoked tapered top above it. */
function switchHousingGeometry(): THREE.BufferGeometry {
  const bottom = new THREE.BoxGeometry(0.735, Y.plateTop - Y.pcbTop, 0.735);
  bottom.translate(0, Y.pcbTop + (Y.plateTop - Y.pcbTop) / 2, 0);
  const flange = new THREE.BoxGeometry(0.82, 0.03, 0.82);
  flange.translate(0, Y.plateTop + 0.015, 0);
  const top = new THREE.CylinderGeometry(0.6 / Math.SQRT2, 0.8 / Math.SQRT2, 0.17, 4, 1);
  top.rotateY(Math.PI / 4);
  top.translate(0, Y.plateTop + 0.03 + 0.085, 0);
  const parts = [colorize(bottom, '#1B1C1F'), colorize(flange, '#2F3238'), colorize(top, '#3E434B')];
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('switch housing merge failed');
  return merged;
}

function stemGeometry(): THREE.BufferGeometry {
  const y = Y.plateTop + 0.2 + 0.055;
  const a = new THREE.BoxGeometry(0.26, 0.11, 0.07);
  const b = new THREE.BoxGeometry(0.07, 0.11, 0.26);
  const base = new THREE.BoxGeometry(0.34, 0.04, 0.34);
  a.translate(0, y, 0);
  b.translate(0, y, 0);
  base.translate(0, y - 0.07, 0);
  const merged = mergeGeometries([a.toNonIndexed(), b.toNonIndexed(), base.toNonIndexed()]);
  [a, b, base].forEach((g) => g.dispose());
  if (!merged) throw new Error('stem merge failed');
  merged.computeVertexNormals();
  return merged;
}

/** Moves instanced vertices down by aPress · uTravel (stems follow their caps). */
function patchTravel(material: THREE.Material, uTravel: { value: number }, key: string): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTravel = uTravel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPress;\nuniform float uTravel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= aPress * uTravel;');
  };
  material.customProgramCacheKey = () => key;
}

interface KeyAOUniforms {
  uKeyAO: { value: THREE.Texture | null };
  uKeyAOSize: { value: THREE.Vector2 };
  uKeyAOStrength: { value: number };
}

/**
 * Applies the baked key-field occlusion to parts that sit under the caps.
 * Board xz comes from the instance matrix when instanced. Strength fades out
 * as the stack explodes and the caps lift away. Chains any earlier patch.
 */
function patchKeyOcclusion(material: THREE.MeshStandardMaterial, uniforms: KeyAOUniforms, key: string): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBoardXZ;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
#ifdef USE_INSTANCING
  vBoardXZ = ( instanceMatrix * vec4( transformed, 1.0 ) ).xz;
#else
  vBoardXZ = transformed.xz;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uKeyAO;\nuniform vec2 uKeyAOSize;\nuniform float uKeyAOStrength;\nvarying vec2 vBoardXZ;')
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
{
  vec2 kuv = vBoardXZ / uKeyAOSize + 0.5;
  float kao = mix( 1.0, texture2D( uKeyAO, kuv ).r, uKeyAOStrength );
  reflectedLight.indirectDiffuse *= kao;
  reflectedLight.indirectSpecular *= kao;
  reflectedLight.directDiffuse *= kao;
  reflectedLight.directSpecular *= kao;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= kao;
    clearcoatSpecularDirect *= kao;
  #endif
}`,
      );
  };
  const previousKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previousKey()}|${key}`;
}

/**
 * Shadow depth for instanced parts whose shape changes in the vertex shader:
 * without it the shadow map would see unstretched 1u caps that never travel.
 */
function travelDepthMaterial(uTravel: { value: number }, stretch: boolean, key: string): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTravel = uTravel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aPress;\n${stretch ? 'attribute float aWidth;\n' : ''}uniform float uTravel;`)
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );\n${stretch ? 'transformed.x += sign( transformed.x ) * ( aWidth - 1.0 ) * 0.5;\n' : ''}transformed.y -= aPress * uTravel;`,
      );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/**
 * Diamond-cut chamfers: bevel faces (object-space normal ~45°) become polished
 * raw metal while the faces keep the anodized/coated finish, which is what
 * makes a CNC case read as machined instead of moulded.
 */
function patchCaseMaterial(material: THREE.MeshPhysicalMaterial, uniforms: { uChamfer: { value: number }; uChamferColor: { value: THREE.Color } }): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjNormal;\nvarying vec3 vObjPos;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjNormal = objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uChamfer;\nuniform vec3 uChamferColor;\nvarying vec3 vObjNormal;\nvarying vec3 vObjPos;\nfloat chamferMask;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float ny = abs( normalize( vObjNormal ).y );
  // Outer edges only: the opening's inner bevel faces the board centre and
  // stays anodized (polished, it reads as an LED strip around the keys).
  vec2 radial = vObjPos.xz / max( length( vObjPos.xz ), 1e-3 );
  float outer = smoothstep( -0.05, 0.1, dot( normalize( vObjNormal.xz + 1e-5 ), radial ) );
  chamferMask = smoothstep( 0.28, 0.42, ny ) * ( 1.0 - smoothstep( 0.86, 0.95, ny ) ) * outer * uChamfer;
  diffuseColor.rgb = mix( diffuseColor.rgb, uChamferColor, chamferMask );
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.18, chamferMask );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 1.0, chamferMask );')
      // A punctual light hits a straight polished edge at the same half-angle
      // along its whole length: a uniform neon line. Let the chamfer streak
      // come from the graded softboxes in the environment instead.
      // The environment's strip lights still push the cut far past white at
      // some angles, which the bloom pass turns into a flare. A soft knee
      // keeps it a bright silver line: unchanged up to 0.5, easing to 1.0.
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
reflectedLight.directSpecular *= mix( 1.0, 0.25, chamferMask );
{
  vec3 s = reflectedLight.indirectSpecular;
  float m = max( max( s.r, s.g ), s.b );
  float knee = m > 0.5 ? ( 0.5 + ( m - 0.5 ) / ( 1.0 + 2.0 * ( m - 0.5 ) ) ) / m : 1.0;
  reflectedLight.indirectSpecular = mix( s, s * knee, chamferMask );
}`,
      )
      // The diamond cut is a fresh machined face, not brushed: isotropic.
      // Brushed anisotropy runs along the edge there and smears any light
      // into a full-length neon line (the exploded view made it obvious).
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_ANISOTROPY
material.anisotropy *= 1.0 - chamferMask;
material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
#endif`,
      );
  };
  material.customProgramCacheKey = () => 'monolith-case-v6';
}

/* -------------------------------------------------------------------------- */
/* Model                                                                       */
/* -------------------------------------------------------------------------- */

interface FinishTargets {
  caseColor: THREE.Color;
  caseMetal: number;
  caseRough: number;
  caseCoat: number;
  caseCoatRough: number;
  caseNormal: 'brushed' | 'grain';
  caseNormalStrength: number;
  chamfer: number;
  chamferColor: THREE.Color;
  weightColor: THREE.Color;
  weightMetal: number;
  weightRough: number;
  rim: THREE.Color;
  capAlpha: THREE.Color;
  capMod: THREE.Color;
  capAccent: THREE.Color;
  legend: THREE.Color;
  modLegend: THREE.Color;
  accentLegend: THREE.Color;
  accentMetal: number;
  stem: THREE.Color;
  plateColor: THREE.Color;
  plateMetal: number;
  plateRough: number;
  plateOpacity: number;
  plateCoat: number;
  glowColor: THREE.Color;
  glowLevel: number;
}

/**
 * Fully procedural 65% gasket-mount keyboard, built as six named layers that
 * separate along the board's local Y. Owns key physics (spring travel),
 * underglow, material transitions between finishes and layer highlights.
 */
export class KeyboardModel {
  /** Added to the scene: holds the posed board and its contact shadow. */
  readonly object = new THREE.Group();
  /** Choreographed transform (position + orientation). */
  readonly pose = new THREE.Group();
  /** Fixed typing angle. */
  private readonly tilt = new THREE.Group();
  readonly layers = {} as Record<LayerKey, THREE.Group>;

  // Named sub-assemblies
  readonly bottomChassis: THREE.Mesh;
  readonly brassWeight: THREE.Mesh;
  readonly topFrame: THREE.Mesh;
  readonly poronGaskets: THREE.InstancedMesh;
  readonly dampenerFoam: THREE.Mesh;
  readonly pcbAssembly = new THREE.Group();
  readonly switchPlate: THREE.Mesh;
  readonly switchesInstanced = new THREE.Group();
  readonly keycapsInstanced: THREE.InstancedMesh;
  readonly rotaryEncoder = new THREE.Group();

  readonly rimColor = new THREE.Color();
  readonly glowColor = new THREE.Color();
  readonly ripples: Ripple[] = [];
  /** Typing cadence, 0–1+, decays over ~1.5 s. Feeds the acoustic wave. */
  energy = 0;
  time = 0;

  private readonly shadow: THREE.Mesh;
  private readonly caseMat: THREE.MeshPhysicalMaterial;
  private readonly weightMat: THREE.MeshPhysicalMaterial;
  private readonly knobSideMat: THREE.MeshPhysicalMaterial;
  private readonly knobTopMat: THREE.MeshPhysicalMaterial;
  private readonly knobRingMat: THREE.MeshPhysicalMaterial;
  private readonly plateMat: THREE.MeshPhysicalMaterial;
  private readonly keycapMat: THREE.MeshPhysicalMaterial;
  private readonly chamferUniforms = { uChamfer: { value: 0 }, uChamferColor: { value: new THREE.Color() } };
  private readonly keyAO: KeyAOUniforms = {
    uKeyAO: { value: null },
    uKeyAOSize: { value: new THREE.Vector2(...KEY_AO_SIZE) },
    uKeyAOStrength: { value: 1 },
  };
  private readonly stemMat: THREE.MeshStandardMaterial;
  private readonly gasketMat: THREE.MeshStandardMaterial;
  private readonly foamMat: THREE.MeshStandardMaterial;
  private readonly pcbMat: THREE.MeshStandardMaterial;
  private readonly poolMats: THREE.ShaderMaterial[] = [];
  private readonly rippleMat: THREE.ShaderMaterial;
  private readonly knob: THREE.Mesh;

  private readonly textures: THREE.Texture[] = [];
  private readonly normals: { brushed: THREE.Texture; grain: THREE.Texture };
  private readonly keycapUniforms: KeycapUniforms;
  private readonly travel = { value: TRAVEL };
  private readonly fogDensity: { value: number };

  // Per-key state
  private readonly press = new Float32Array(KEY_COUNT);
  private readonly velocity = new Float32Array(KEY_COUNT);
  private readonly glow = new Float32Array(KEY_COUNT);
  private readonly keyEnergy = new Float32Array(KEY_COUNT);
  private readonly held = new Uint8Array(KEY_COUNT);
  private readonly holdUntil = new Float32Array(KEY_COUNT);
  private hoverKey = -1;
  private readonly pressAttr: THREE.InstancedBufferAttribute;
  private readonly glowAttr: THREE.InstancedBufferAttribute;
  private readonly legendAttr: THREE.InstancedBufferAttribute;
  private rippleCursor = 0;
  private readonly rippleUniform: THREE.Vector4[];

  // Transitions
  private readonly target: FinishTargets;
  private settle = 10;
  private glowMode: GlowId = 'amber';
  private explodeValue = 0;
  private highlightKey: HighlightKey | null = null;
  private readonly highlight: Record<HighlightKey, number> = { gaskets: 0, pcb: 0, weight: 0 };
  private encoderAngle = 0;
  private encoderNudge = 0;
  private readonly tmpRay = new THREE.Ray();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpVec = new THREE.Vector3();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(Y.capBase + Y.capHeight));

  constructor(fogDensity: { value: number }, build: BuildConfig) {
    this.fogDensity = fogDensity;
    this.object.name = 'monolith65';
    this.object.add(this.pose);
    this.pose.add(this.tilt);
    this.tilt.rotation.x = THREE.MathUtils.degToRad(6.5);
    this.tilt.position.y = -ASSEMBLY_CENTER_Y;
    for (const layer of LAYERS) {
      const g = new THREE.Group();
      g.name = `layer:${layer.key}`;
      this.layers[layer.key] = g;
      this.tilt.add(g);
    }

    /* ---------------- textures ---------------- */
    this.normals = { brushed: makeBrushedNormal(), grain: makeGrainNormal() };
    // Rows are packed below a pixel at product distance, so the mip chain
    // averages them into a clean anisotropic sheen; they resolve only up close.
    this.normals.brushed.repeat.set(0.22, 1.9);
    this.normals.grain.repeat.set(0.3, 0.3);
    const spun = makeSpunAnisotropy();
    const pcbTex = makePcbTexture();
    const weightTex = makeWeightTextures();
    for (const t of [weightTex.map, weightTex.roughness]) {
      // Bottom cap UVs are shape coordinates (x, −z); map the 9.2 × 3.0 weight
      // onto 0–1. Seen from behind and below, screen-right is −x and
      // screen-up is −z, so only u is flipped for the engraving to read.
      t.repeat.set(-1 / 9.2, 1 / 3.0);
      t.offset.set(0.5, 0.5);
    }
    const atlas = makeLegendAtlas();
    const keyAOTex = makeKeyOcclusion();
    this.keyAO.uKeyAO.value = keyAOTex;
    this.textures.push(keyAOTex);
    const shadowTex = makeShadowTexture();
    this.textures.push(this.normals.brushed, this.normals.grain, spun, pcbTex, weightTex.map, weightTex.roughness, atlas.texture, shadowTex);

    /* ---------------- materials ---------------- */
    const finish = getFinish(build.finish);
    this.caseMat = new THREE.MeshPhysicalMaterial({
      color: finish.case.color,
      metalness: finish.case.metalness,
      roughness: finish.case.roughness,
      clearcoat: finish.case.clearcoat,
      clearcoatRoughness: finish.case.clearcoatRoughness,
      normalMap: this.normals[finish.case.normal],
      normalScale: new THREE.Vector2(finish.case.normalStrength, finish.case.normalStrength),
      // Brushed aluminium stretches highlights along the grain (tangent = the
      // extrusion's UV u: along the perimeter on walls, along x on top).
      anisotropy: finish.case.normal === 'brushed' ? 0.55 : 0.02,
      envMapIntensity: 1,
    });
    this.chamferUniforms.uChamfer.value = finish.case.chamfer;
    this.chamferUniforms.uChamferColor.value.set(finish.case.chamferColor);
    patchCaseMaterial(this.caseMat, this.chamferUniforms);
    this.weightMat = new THREE.MeshPhysicalMaterial({
      color: finish.weight.color,
      metalness: finish.weight.metalness,
      roughness: finish.weight.roughness,
      map: weightTex.map,
      roughnessMap: weightTex.roughness,
      clearcoat: 0.2,
      clearcoatRoughness: 0.3,
    });
    // Encoder knob in solid brass: knurled flank, polished chamfers, and a
    // lathe-spun top whose highlight fans out radially as the knob turns.
    this.knobSideMat = new THREE.MeshPhysicalMaterial({ color: finish.weight.color, metalness: 1, roughness: 0.3 });
    this.knobRingMat = new THREE.MeshPhysicalMaterial({ color: finish.weight.color, metalness: 1, roughness: 0.26 });
    this.knobTopMat = new THREE.MeshPhysicalMaterial({
      color: finish.weight.color,
      metalness: 1,
      roughness: 0.26,
      anisotropy: 0.6,
      anisotropyMap: spun,
    });
    const plate = getPlate(build.plate).material;
    this.plateMat = new THREE.MeshPhysicalMaterial({
      color: plate.color,
      metalness: plate.metalness,
      roughness: plate.roughness,
      clearcoat: plate.clearcoat,
      transparent: true,
      opacity: plate.opacity,
      depthWrite: true,
      side: THREE.DoubleSide,
      normalMap: this.normals.grain,
      normalScale: new THREE.Vector2(0.18, 0.18),
    });
    this.gasketMat = new THREE.MeshStandardMaterial({ color: '#CFC8BE', roughness: 0.88, metalness: 0 });
    this.foamMat = new THREE.MeshStandardMaterial({
      color: '#2E3036',
      roughness: 0.95,
      normalMap: this.normals.grain,
      normalScale: new THREE.Vector2(0.9, 0.9),
    });
    this.pcbMat = new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.62, metalness: 0.25 });
    patchKeyOcclusion(this.plateMat, this.keyAO, 'keyao-plate');
    patchKeyOcclusion(this.gasketMat, this.keyAO, 'keyao-gasket');
    patchKeyOcclusion(this.foamMat, this.keyAO, 'keyao-foam');
    patchKeyOcclusion(this.pcbMat, this.keyAO, 'keyao-pcb');
    const pcbEdge = new THREE.MeshStandardMaterial({ color: '#0B0F0D', roughness: 0.8 });
    this.stemMat = new THREE.MeshStandardMaterial({
      color: getSwitch(build.switch).stem,
      roughness: 0.4,
      emissive: getSwitch(build.switch).stem,
      emissiveIntensity: 0.12,
    });
    patchTravel(this.stemMat, this.travel, 'monolith-stem-v1');
    const housingMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
    patchKeyOcclusion(housingMat, this.keyAO, 'keyao-housing');
    patchKeyOcclusion(this.stemMat, this.keyAO, 'keyao-stem');
    // PBT: satin, slightly velvety at grazing angles (sheen), never glossy.
    this.keycapMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.6,
      metalness: 0,
      sheen: 0.22,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#B8BCC6'),
      specularIntensity: 0.6,
    });
    this.keycapUniforms = {
      uTravel: this.travel,
      uLegendAtlas: { value: atlas.texture },
      uCellSize: { value: atlas.cellSize },
      uLegendSize: { value: 0.62 },
      uGlowColor: { value: this.glowColor },
      uAccentMetal: { value: finish.caps.accentMetal },
      uSweepX: { value: -40 },
      uSweepStrength: { value: 0 },
      uSweepColor: { value: new THREE.Color(finish.rim) },
      uHighlight: { value: 0 },
      uHighlightColor: { value: this.rimColor },
    };
    patchKeycapMaterial(this.keycapMat, this.keycapUniforms);

    this.rimColor.set(finish.rim);
    const glowOpt = getGlow(build.glow);
    this.glowMode = build.glow;
    this.glowColor.set(glowOpt.color ?? finish.rim);

    this.target = {
      caseColor: new THREE.Color(finish.case.color),
      caseMetal: finish.case.metalness,
      caseRough: finish.case.roughness,
      caseCoat: finish.case.clearcoat,
      caseCoatRough: finish.case.clearcoatRoughness,
      caseNormal: finish.case.normal,
      caseNormalStrength: finish.case.normalStrength,
      chamfer: finish.case.chamfer,
      chamferColor: new THREE.Color(finish.case.chamferColor),
      weightColor: new THREE.Color(finish.weight.color),
      weightMetal: finish.weight.metalness,
      weightRough: finish.weight.roughness,
      rim: new THREE.Color(finish.rim),
      capAlpha: new THREE.Color(finish.caps.alpha),
      capMod: new THREE.Color(finish.caps.mod),
      capAccent: new THREE.Color(finish.caps.accent),
      legend: new THREE.Color(finish.caps.legend),
      modLegend: new THREE.Color(finish.caps.modLegend),
      accentLegend: new THREE.Color(finish.caps.accentLegend),
      accentMetal: finish.caps.accentMetal,
      stem: new THREE.Color(getSwitch(build.switch).stem),
      plateColor: new THREE.Color(plate.color),
      plateMetal: plate.metalness,
      plateRough: plate.roughness,
      plateOpacity: plate.opacity,
      plateCoat: plate.clearcoat,
      glowColor: new THREE.Color(glowOpt.color ?? finish.rim),
      glowLevel: build.glow === 'off' ? 0 : 1,
    };
    this.capColors = {
      alpha: this.target.capAlpha.clone(),
      mod: this.target.capMod.clone(),
      accent: this.target.capAccent.clone(),
      legend: this.target.legend.clone(),
      modLegend: this.target.modLegend.clone(),
      accentLegend: this.target.accentLegend.clone(),
    };
    this.glowLevel = this.target.glowLevel;

    /* ---------------- layer 1: bottom chassis + weight ---------------- */
    const bottomShape = roundedRect(new THREE.Shape(), CASE.w - 0.14, CASE.d - 0.14, CASE.r - 0.07);
    this.bottomChassis = new THREE.Mesh(slab(bottomShape, Y.bottomTop, 0.07, 12), this.caseMat);
    this.bottomChassis.name = 'bottomChassis';
    const weightShape = roundedRect(new THREE.Shape(), 9.2 - 0.09, 3.0 - 0.09, 0.3);
    this.brassWeight = new THREE.Mesh(slab(weightShape, 0.15, 0.045, 10), this.weightMat);
    this.brassWeight.name = 'brassWeight';
    this.brassWeight.position.y = -0.09;
    const badge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.13, 0.04), this.weightMat);
    badge.position.set(0, 0.22, -CASE.d / 2 - 0.01);
    const rubber = new THREE.MeshStandardMaterial({ color: '#0E0E10', roughness: 0.95 });
    const footGeo = new THREE.CylinderGeometry(0.32, 0.34, 0.08, 28);
    const feet = new THREE.InstancedMesh(footGeo, rubber, 4);
    [
      [-7.3, -2.3],
      [7.3, -2.3],
      [-7.3, 2.3],
      [7.3, 2.3],
    ].forEach(([x, z], i) => feet.setMatrixAt(i, this.tmpMat.makeTranslation(x, -0.03, z)));
    this.layers.bottom.add(this.bottomChassis, this.brassWeight, badge, feet);

    /* ---------------- layer 2: top frame ---------------- */
    // Bevel grows the outline outward (and the opening inward) by its size,
    // so the drawn shape is inset by the 0.1 chamfer on every edge.
    const frameShape = roundedRect(new THREE.Shape(), CASE.w - 0.2, CASE.d - 0.2, CASE.r - 0.1);
    frameShape.holes.push(roundedRect(new THREE.Path(), 16.14 + 0.2, BOARD_DEPTH_U + 0.14 + 0.2, 0.2));
    this.topFrame = new THREE.Mesh(slab(frameShape, Y.frameHeight, 0.1, 12), this.caseMat);
    this.topFrame.name = 'topFrame';
    this.topFrame.position.y = Y.bottomTop;
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.17, 0.05), new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.6 }));
    port.position.set(-5.4, Y.bottomTop + 0.3, -CASE.d / 2 + 0.01);
    this.layers.frame.add(this.topFrame, port);

    /* ---------------- layer 3: gaskets, foam, PCB, underglow ---------------- */
    this.dampenerFoam = new THREE.Mesh(new THREE.BoxGeometry(15.9, 0.06, 4.9), this.foamMat);
    this.dampenerFoam.name = 'dampenerFoam';
    this.dampenerFoam.position.y = Y.foam;

    const pcb = new THREE.Mesh(new THREE.BoxGeometry(16.02, Y.pcbTop - Y.pcbBottom, 5.02), [
      pcbEdge,
      pcbEdge,
      this.pcbMat,
      pcbEdge,
      pcbEdge,
      pcbEdge,
    ]);
    pcb.position.y = (Y.pcbTop + Y.pcbBottom) / 2;
    pcb.name = 'pcb';
    this.pcbAssembly.name = 'pcbAssembly';
    this.pcbAssembly.add(pcb);

    const gasketGeo = new RoundedBoxGeometry(0.8, 0.09, 0.34, 2, 0.03);
    this.poronGaskets = new THREE.InstancedMesh(gasketGeo, this.gasketMat, 22);
    this.poronGaskets.name = 'poronGaskets';
    let gi = 0;
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 8; i++) {
      const x = -7 + i * 2;
      for (const z of [-2.44, 2.44]) {
        this.poronGaskets.setMatrixAt(gi++, this.tmpMat.compose(this.tmpVec.set(x, Y.gasket, z), q.identity(), one));
      }
    }
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    for (const x of [-7.93, 7.93]) {
      for (const z of [-1.5, 0, 1.5]) {
        this.poronGaskets.setMatrixAt(gi++, this.tmpMat.compose(this.tmpVec.set(x, Y.gasket, z), q, one));
      }
    }

    // Shared per-key buffers.
    this.pressAttr = new THREE.InstancedBufferAttribute(this.press, 1);
    this.pressAttr.setUsage(THREE.DynamicDrawUsage);
    this.glowAttr = new THREE.InstancedBufferAttribute(new Float32Array(KEY_COUNT), 1);
    this.glowAttr.setUsage(THREE.DynamicDrawUsage);

    const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    poolGeo.setAttribute('aGlow', this.glowAttr);
    const makePoolMat = (intensity: number): THREE.ShaderMaterial => {
      const m = new THREE.ShaderMaterial({
        vertexShader: glowPoolVertex,
        fragmentShader: glowPoolFragment,
        uniforms: {
          uColor: { value: this.glowColor },
          uIntensity: { value: intensity },
          uFogDensity: this.fogDensity,
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.poolMats.push(m);
      return m;
    };
    const pcbPools = new THREE.InstancedMesh(poolGeo, makePoolMat(1.5), KEY_COUNT);
    pcbPools.name = 'pcbUnderglow';
    pcbPools.position.y = Y.pcbTop + 0.012;
    pcbPools.renderOrder = 2;
    KEYS.forEach((key, i) => {
      pcbPools.setMatrixAt(i, this.tmpMat.compose(this.tmpVec.set(key.cx, 0, key.cz), q.identity(), new THREE.Vector3(key.width * 1.2, 1, 1.25)));
    });
    this.rippleUniform = Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, -100, 0));
    for (let i = 0; i < RIPPLE_SLOTS; i++) this.ripples.push({ x: 0, z: 0, t0: -100, strength: 0 });
    this.rippleMat = new THREE.ShaderMaterial({
      vertexShader: rippleVertex,
      fragmentShader: rippleFragment,
      uniforms: {
        uRipples: { value: this.rippleUniform },
        uTime: { value: 0 },
        uColor: { value: this.glowColor },
        uIntensity: { value: 1 },
        uFogDensity: this.fogDensity,
        uBase: { value: 0.25 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ripplePlane = new THREE.Mesh(new THREE.PlaneGeometry(16.4, 5.4), this.rippleMat);
    ripplePlane.rotation.x = -Math.PI / 2;
    ripplePlane.position.y = Y.pcbTop + 0.006;
    ripplePlane.renderOrder = 1;
    ripplePlane.name = 'pcbRipples';
    this.pcbAssembly.add(pcbPools, ripplePlane);
    this.layers.gaskets.add(this.dampenerFoam, this.pcbAssembly, this.poronGaskets);

    /* ---------------- layer 4: plate ---------------- */
    const plateShape = roundedRect(new THREE.Shape(), 16.02, 5.02, 0.12);
    const SW = 0.735;
    for (const key of KEYS) {
      plateShape.holes.push(rectHole(key.cx, -key.cz, SW, SW));
      if (key.width >= 2) {
        const off = key.width >= 6 ? 2.625 : 0.625;
        for (const s of [-1, 1]) plateShape.holes.push(rectHole(key.cx + s * off, -key.cz + 0.04, 0.3, 0.62));
      }
    }
    const encHole = new THREE.Path();
    encHole.absarc(ENCODER_SLOT.cx, -ENCODER_SLOT.cz, 0.36, 0, Math.PI * 2, true);
    plateShape.holes.push(encHole);
    // Flex cuts between rows.
    for (const [x0, x1, row] of [
      [-6.8, -2.6, 2],
      [1.4, 5.8, 2],
      [-4.6, -0.6, 3],
      [2.6, 6.6, 3],
    ] as const) {
      plateShape.holes.push(rectHole((x0 + x1) / 2, -(row - BOARD_DEPTH_U / 2), x1 - x0, 0.1));
    }
    const plateGeo = new THREE.ExtrudeGeometry(plateShape, { depth: Y.plateTop - Y.plateBottom, bevelEnabled: false, curveSegments: 6 });
    plateGeo.rotateX(-Math.PI / 2);
    this.switchPlate = new THREE.Mesh(plateGeo, this.plateMat);
    this.switchPlate.name = 'switchPlate';
    this.switchPlate.position.y = Y.plateBottom;
    this.switchPlate.renderOrder = 3;
    this.layers.plate.add(this.switchPlate);

    /* ---------------- layer 5: switches ---------------- */
    const housingGeo = switchHousingGeometry();
    const housings = new THREE.InstancedMesh(housingGeo, housingMat, KEY_COUNT);
    housings.name = 'switchHousings';
    const stemGeo = stemGeometry();
    stemGeo.setAttribute('aPress', this.pressAttr);
    const stems = new THREE.InstancedMesh(stemGeo, this.stemMat, KEY_COUNT);
    stems.name = 'switchStems';
    stems.customDepthMaterial = travelDepthMaterial(this.travel, false, 'monolith-stem-depth-v1');
    KEYS.forEach((key, i) => {
      this.tmpMat.makeTranslation(key.cx, 0, key.cz);
      housings.setMatrixAt(i, this.tmpMat);
      stems.setMatrixAt(i, this.tmpMat);
    });
    const spill = new THREE.InstancedMesh(poolGeo, makePoolMat(1.05), KEY_COUNT);
    spill.name = 'switchGlow';
    spill.position.y = Y.plateTop + 0.02;
    spill.renderOrder = 2;
    KEYS.forEach((key, i) => {
      spill.setMatrixAt(i, this.tmpMat.compose(this.tmpVec.set(key.cx, 0, key.cz), q.identity(), new THREE.Vector3(key.width * 1.08, 1, 1.1)));
    });
    const encoderBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.62), new THREE.MeshStandardMaterial({ color: '#3A3D44', metalness: 0.7, roughness: 0.4 }));
    encoderBody.position.set(ENCODER_SLOT.cx, Y.pcbTop + 0.15, ENCODER_SLOT.cz);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 16), this.knobRingMat);
    shaft.position.set(ENCODER_SLOT.cx, Y.pcbTop + 0.45, ENCODER_SLOT.cz);
    this.switchesInstanced.name = 'switchesInstanced';
    this.switchesInstanced.add(housings, stems, spill, encoderBody, shaft);
    this.layers.switches.add(this.switchesInstanced);

    /* ---------------- layer 6: keycaps + encoder knob ---------------- */
    const capGeo = keycapGeometry();
    const widths = new Float32Array(KEY_COUNT);
    const accent = new Float32Array(KEY_COUNT);
    this.legendAttr = new THREE.InstancedBufferAttribute(new Float32Array(KEY_COUNT * 3), 3);
    this.legendAttr.setUsage(THREE.DynamicDrawUsage);
    KEYS.forEach((key, i) => {
      widths[i] = key.width;
      accent[i] = key.kind === 'accent' ? 1 : 0;
    });
    capGeo.setAttribute('aWidth', new THREE.InstancedBufferAttribute(widths, 1));
    capGeo.setAttribute('aAccent', new THREE.InstancedBufferAttribute(accent, 1));
    capGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(atlas.cells, 2));
    capGeo.setAttribute('aLegend', this.legendAttr);
    capGeo.setAttribute('aPress', this.pressAttr);
    capGeo.setAttribute('aGlow', this.glowAttr);
    this.keycapsInstanced = new THREE.InstancedMesh(capGeo, this.keycapMat, KEY_COUNT);
    this.keycapsInstanced.name = 'keycapsInstanced';
    this.keycapsInstanced.customDepthMaterial = travelDepthMaterial(this.travel, true, 'monolith-cap-depth-v1');
    const rot = new THREE.Euler();
    KEYS.forEach((key, i) => {
      const profile = ROW_PROFILE[key.row];
      q.setFromEuler(rot.set(THREE.MathUtils.degToRad(profile.tilt), 0, 0));
      this.keycapsInstanced.setMatrixAt(i, this.tmpMat.compose(this.tmpVec.set(key.cx, Y.capBase + profile.lift, key.cz), q, one));
      this.keycapsInstanced.setColorAt(i, this.target.capAlpha);
    });
    // Instances stretch in the shader, so the CPU-side bounds must be widened by hand.
    capGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 1);
    this.keycapsInstanced.computeBoundingSphere();
    this.keycapsInstanced.boundingSphere?.set(new THREE.Vector3(0, Y.capBase, 0), 9.2);

    this.knob = new THREE.Mesh(makeKnobSideGeometry(), [this.knobSideMat, this.knobRingMat]);
    this.knob.position.y = KNOB.height / 2;
    const knobTop = new THREE.Mesh(makeKnobTopGeometry(), this.knobTopMat);
    // Engraved position line, filled black like a machined index mark.
    const mark = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.008, 0.024),
      new THREE.MeshStandardMaterial({ color: '#0B0B0D', roughness: 0.55 }),
    );
    mark.position.set(0.22, KNOB.height / 2 + 0.002, 0);
    this.knob.add(knobTop, mark);
    this.rotaryEncoder.name = 'rotaryEncoder';
    this.rotaryEncoder.add(this.knob);
    this.rotaryEncoder.position.set(ENCODER_SLOT.cx, Y.capBase + 0.06, ENCODER_SLOT.cz);
    this.layers.keycaps.add(this.keycapsInstanced, this.rotaryEncoder);

    /* ---------------- contact shadow ---------------- */
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: shadowTex, transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    this.shadow.position.y = -2.6;
    this.shadow.renderOrder = -1;
    this.object.add(this.shadow);

    // Real shadows: every solid part casts and receives (caps onto the plate
    // and each other, the stack onto lower layers when exploded). Additive
    // glow quads and the contact shadow stay out of the shadow pass.
    this.layers.keycaps.parent?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.some((m) => (m as THREE.ShaderMaterial).isShaderMaterial)) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });

    this.writeCapColors();
    this.applyBuild(build, true);
  }

  private readonly capColors: { alpha: THREE.Color; mod: THREE.Color; accent: THREE.Color; legend: THREE.Color; modLegend: THREE.Color; accentLegend: THREE.Color };
  private glowLevel: number;

  /* ---------------- configuration ---------------- */

  /** Sets the targets every material eases toward. `instant` snaps (first frame). */
  applyBuild(build: BuildConfig, instant = false): void {
    const f = getFinish(build.finish);
    const s = getSwitch(build.switch);
    const p = getPlate(build.plate);
    const g = getGlow(build.glow);
    const t = this.target;
    t.caseColor.set(f.case.color);
    t.caseMetal = f.case.metalness;
    t.caseRough = f.case.roughness;
    t.caseCoat = f.case.clearcoat;
    t.caseCoatRough = f.case.clearcoatRoughness;
    t.caseNormal = f.case.normal;
    t.caseNormalStrength = f.case.normalStrength;
    t.chamfer = f.case.chamfer;
    t.chamferColor.set(f.case.chamferColor);
    t.weightColor.set(f.weight.color);
    t.weightMetal = f.weight.metalness;
    t.weightRough = f.weight.roughness;
    t.rim.set(f.rim);
    t.capAlpha.set(f.caps.alpha);
    t.capMod.set(f.caps.mod);
    t.capAccent.set(f.caps.accent);
    t.legend.set(f.caps.legend);
    t.modLegend.set(f.caps.modLegend);
    t.accentLegend.set(f.caps.accentLegend);
    t.accentMetal = f.caps.accentMetal;
    t.stem.set(s.stem);
    t.plateColor.set(p.material.color);
    t.plateMetal = p.material.metalness;
    t.plateRough = p.material.roughness;
    t.plateOpacity = p.material.opacity;
    t.plateCoat = p.material.clearcoat;
    t.glowColor.set(g.color ?? f.rim);
    t.glowLevel = build.glow === 'off' ? 0 : 1;
    this.glowMode = build.glow;
    this.settle = 0;
    if (instant) this.stepMaterials(1, true);
  }

  private stepMaterials(dt: number, instant = false): void {
    if (this.settle > 3.5 && !instant) return;
    this.settle += dt;
    const k = instant ? 1 : damp(5.5, dt);
    const t = this.target;
    const lerp = (a: number, b: number): number => a + (b - a) * k;

    const c = this.caseMat;
    c.color.lerp(t.caseColor, k);
    c.metalness = lerp(c.metalness, t.caseMetal);
    c.roughness = lerp(c.roughness, t.caseRough);
    c.clearcoat = lerp(c.clearcoat, t.caseCoat);
    c.clearcoatRoughness = lerp(c.clearcoatRoughness, t.caseCoatRough);
    c.anisotropy = lerp(c.anisotropy, t.caseNormal === 'brushed' ? 0.55 : 0.02);
    this.chamferUniforms.uChamfer.value = lerp(this.chamferUniforms.uChamfer.value, t.chamfer);
    this.chamferUniforms.uChamferColor.value.lerp(t.chamferColor, k);
    // Normal maps cannot cross-fade: fade the strength out, swap, fade back in.
    const wanted = this.normals[t.caseNormal];
    if (c.normalMap !== wanted) {
      const s = instant ? 0 : lerp(c.normalScale.x, 0);
      c.normalScale.setScalar(s);
      if (s < 0.02) {
        c.normalMap = wanted;
        c.needsUpdate = true;
      }
    } else {
      c.normalScale.setScalar(lerp(c.normalScale.x, t.caseNormalStrength));
    }

    for (const m of [this.weightMat, this.knobSideMat, this.knobTopMat, this.knobRingMat]) m.color.lerp(t.weightColor, k);
    this.weightMat.metalness = lerp(this.weightMat.metalness, t.weightMetal);
    this.weightMat.roughness = lerp(this.weightMat.roughness, t.weightRough);
    this.rimColor.lerp(t.rim, k);
    this.keycapUniforms.uSweepColor.value.lerp(t.rim, k);
    this.keycapUniforms.uAccentMetal.value = lerp(this.keycapUniforms.uAccentMetal.value, t.accentMetal);

    this.stemMat.color.lerp(t.stem, k);
    this.stemMat.emissive.lerp(t.stem, k);

    const pm = this.plateMat;
    pm.color.lerp(t.plateColor, k);
    pm.metalness = lerp(pm.metalness, t.plateMetal);
    pm.roughness = lerp(pm.roughness, t.plateRough);
    pm.opacity = lerp(pm.opacity, t.plateOpacity);
    pm.clearcoat = lerp(pm.clearcoat, t.plateCoat);

    this.glowColor.lerp(t.glowColor, k);
    this.glowLevel = lerp(this.glowLevel, t.glowLevel);

    const cc = this.capColors;
    cc.alpha.lerp(t.capAlpha, k);
    cc.mod.lerp(t.capMod, k);
    cc.accent.lerp(t.capAccent, k);
    cc.legend.lerp(t.legend, k);
    cc.modLegend.lerp(t.modLegend, k);
    cc.accentLegend.lerp(t.accentLegend, k);
    this.writeCapColors();
  }

  private writeCapColors(): void {
    const cc = this.capColors;
    const legend = this.legendAttr.array as Float32Array;
    KEYS.forEach((key, i) => {
      this.keycapsInstanced.setColorAt(i, key.kind === 'accent' ? cc.accent : key.kind === 'mod' ? cc.mod : cc.alpha);
      const l = key.kind === 'accent' ? cc.accentLegend : key.kind === 'mod' ? cc.modLegend : cc.legend;
      legend[i * 3] = l.r;
      legend[i * 3 + 1] = l.g;
      legend[i * 3 + 2] = l.b;
    });
    if (this.keycapsInstanced.instanceColor) this.keycapsInstanced.instanceColor.needsUpdate = true;
    this.legendAttr.needsUpdate = true;
  }

  /* ---------------- explode + highlight ---------------- */

  setExplode(value: number): void {
    this.explodeValue = value;
  }

  get explode(): number {
    return this.explodeValue;
  }

  setHighlight(key: HighlightKey | null): void {
    this.highlightKey = key;
  }

  /** World-space anchor at the left end of a layer, for HTML labels. */
  layerAnchor(key: LayerKey, out: THREE.Vector3): THREE.Vector3 {
    const y: Record<LayerKey, number> = {
      keycaps: Y.capBase + 0.25,
      switches: Y.plateTop + 0.1,
      plate: Y.plateBottom + 0.04,
      gaskets: Y.pcbTop,
      frame: Y.bottomTop + 0.3,
      bottom: 0.2,
    };
    out.set(-CASE.w / 2 - 0.2, y[key], 0);
    return this.layers[key].localToWorld(out);
  }

  /* ---------------- keys ---------------- */

  /** Presses a key. Returns true when it was not already down (a new strike). */
  pressKey(index: number, strength = 1, minHold = 0.085): boolean {
    if (index < 0 || index >= KEY_COUNT) return false;
    const wasDown = this.isDown(index);
    this.held[index] = 1;
    this.holdUntil[index] = Math.max(this.holdUntil[index], this.time + minHold);
    if (!wasDown) this.strikeEffects(index, strength);
    return !wasDown;
  }

  releaseKey(index: number): void {
    if (index >= 0 && index < KEY_COUNT) this.held[index] = 0;
  }

  /** Taps a key for `duration` seconds (typing cascades). */
  tapKey(index: number, duration = 0.11, strength = 1): void {
    if (index < 0 || index >= KEY_COUNT) return;
    this.strikeEffects(index, strength);
    this.holdUntil[index] = Math.max(this.holdUntil[index], this.time + duration);
  }

  /** Hover-press from the pointer. Returns the new key index when it changed. */
  setHover(index: number): boolean {
    if (index === this.hoverKey) return false;
    this.hoverKey = index;
    if (index >= 0) this.strikeEffects(index, 0.6);
    return index >= 0;
  }

  releaseAll(): void {
    this.held.fill(0);
    this.hoverKey = -1;
  }

  /** Nudges the encoder knob (volume keys, wheel over the knob). */
  nudgeEncoder(direction: number): void {
    this.encoderNudge += direction * 0.6;
  }

  private isDown(i: number): boolean {
    return this.held[i] === 1 || this.hoverKey === i || this.holdUntil[i] > this.time;
  }

  private strikeEffects(index: number, strength: number): void {
    const key = KEYS[index];
    this.keyEnergy[index] = Math.min(1.6, this.keyEnergy[index] + strength);
    this.energy = Math.min(1.6, this.energy + 0.22 * strength);
    const r = this.ripples[this.rippleCursor];
    r.x = key.cx;
    r.z = key.cz;
    r.t0 = this.time;
    r.strength = strength;
    this.rippleCursor = (this.rippleCursor + 1) % RIPPLE_SLOTS;
  }

  /** Key under a world-space ray (pointer), or −1. */
  pickKey(ray: THREE.Ray): number {
    const layer = this.layers.keycaps;
    this.tmpMat.copy(layer.matrixWorld).invert();
    this.tmpRay.copy(ray).applyMatrix4(this.tmpMat);
    const hit = this.tmpRay.intersectPlane(this.plane, this.tmpVec);
    if (!hit) return -1;
    return keyAt(hit.x, hit.z);
  }

  /* ---------------- per frame ---------------- */

  update(dt: number, time: number, opts: { glowBoost: number; motion: number }): void {
    this.time = time;
    this.stepMaterials(dt);
    // Caps lift first when the stack explodes; the gaps they shaded open up.
    this.keyAO.uKeyAOStrength.value = 1 - smootherstep(this.explodeValue / 0.22);

    // Layer separation, staggered from the top of the stack down.
    for (const layer of LAYERS) {
      const cfg = EXPLODE[layer.key];
      const e = smootherstep((this.explodeValue - cfg.delay) / (1 - cfg.delay));
      let lift = cfg.lift * e;
      if (layer.key === 'gaskets') lift += 0.28 * Math.max(this.highlight.gaskets, this.highlight.pcb) * e;
      if (layer.key === 'bottom') lift -= 0.32 * this.highlight.weight * e;
      this.layers[layer.key].position.y = lift;
    }

    // Highlights: eased amount + a slow pulse on the emissive.
    const pulse = 0.55 + 0.45 * Math.sin(time * 4.2);
    (Object.keys(this.highlight) as HighlightKey[]).forEach((k) => {
      this.highlight[k] = THREE.MathUtils.damp(this.highlight[k], this.highlightKey === k ? 1 : 0, 6, dt);
    });
    const hg = this.highlight.gaskets * pulse;
    this.gasketMat.emissive.copy(this.rimColor).multiplyScalar(hg * 0.55);
    this.foamMat.emissive.copy(this.rimColor).multiplyScalar(hg * 0.25);
    this.pcbMat.emissive.copy(this.rimColor).multiplyScalar(this.highlight.pcb * pulse * 0.3);
    this.weightMat.emissive.copy(this.rimColor).multiplyScalar(this.highlight.weight * pulse * 0.22);

    // Key springs: firm on the way down, a small overshoot on the way back.
    const steps = 2;
    const h = Math.min(dt, 1 / 30) / steps;
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < KEY_COUNT; i++) {
        const down = this.isDown(i);
        const target = down ? 1 : 0;
        const k = down ? 1100 : 520;
        const c = down ? 48 : 21;
        const a = k * (target - this.press[i]) - c * this.velocity[i];
        this.velocity[i] += a * h;
        this.press[i] = Math.min(1.04, Math.max(-0.16, this.press[i] + this.velocity[i] * h));
      }
    }
    this.pressAttr.needsUpdate = true;

    // Underglow: mode pattern + keystroke energy + travelling ripples.
    const ripples = this.ripples;
    const decay = Math.exp(-dt * 3.2);
    const gk = damp(12, dt);
    const glowOut = this.glowAttr.array as Float32Array;
    const level = this.glowLevel;
    for (let i = 0; i < KEY_COUNT; i++) {
      const key = KEYS[i];
      this.keyEnergy[i] *= decay;
      let base = 0;
      switch (this.glowMode) {
        case 'amber':
          base = 0.36 + 0.07 * Math.sin(time * 0.9 * opts.motion + key.cx * 0.25);
          break;
        case 'cyan': {
          const w = 0.5 + 0.5 * Math.sin(time * 2 * Math.max(opts.motion, 0.25) - key.cx * 0.42 + key.cz * 0.3);
          base = 0.08 + 0.72 * w * w * w;
          break;
        }
        case 'reactive':
          base = 0.03;
          break;
        default:
          base = 0;
      }
      let ring = 0;
      for (let r = 0; r < RIPPLE_SLOTS; r++) {
        const rp = ripples[r];
        const age = time - rp.t0;
        if (age < 0 || age > 2.2) continue;
        const d = Math.hypot(key.cx - rp.x, key.cz - rp.z);
        const x = (d - age * 7.5) / 0.95;
        ring += Math.exp(-x * x) * Math.exp(-age * 1.8) * rp.strength;
      }
      const target = (base + this.keyEnergy[i] * 1.15 + ring * 0.7) * level;
      this.glow[i] += (target - this.glow[i]) * gk;
      glowOut[i] = this.glow[i] * opts.glowBoost;
    }
    this.glowAttr.needsUpdate = true;
    this.energy *= Math.exp(-dt * 0.7);

    this.rippleMat.uniforms.uTime.value = time;
    this.rippleMat.uniforms.uIntensity.value = level * opts.glowBoost;
    this.rippleMat.uniforms.uBase.value = this.glowMode === 'reactive' ? 0.05 : 0.25;
    for (let r = 0; r < RIPPLE_SLOTS; r++) {
      const rp = ripples[r];
      this.rippleUniform[r].set(rp.x, rp.z, rp.t0, rp.strength);
    }

    // Encoder: slow idle spin plus nudges.
    this.encoderNudge *= Math.exp(-dt * 3);
    this.encoderAngle += dt * (0.22 * opts.motion + this.encoderNudge * 3);
    this.knob.rotation.y = this.encoderAngle;
  }

  /** Preloader rim-light sweep across the caps (x in world units, strength 0–1). */
  setSweep(x: number, strength: number): void {
    this.keycapUniforms.uSweepX.value = x;
    this.keycapUniforms.uSweepStrength.value = strength;
  }

  /** Contact shadow follows the board and fades when the camera drops below it. */
  updateShadow(poseY: number, camElevationDeg: number, explode: number, floor = 0): void {
    this.shadow.position.y = poseY - 2.6 - explode * 1.1;
    const vis = THREE.MathUtils.smoothstep(camElevationDeg, 4, 16);
    const mat = this.shadow.material as THREE.MeshBasicMaterial;
    // The studio floor draws its own contact shadow while it is up.
    mat.opacity = 0.55 * vis * (1 - explode * 0.4) * (1 - floor);
    this.shadow.visible = mat.opacity > 0.01;
  }

  dispose(): void {
    this.object.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(m) ? m : m ? [m] : []).forEach((mat) => mat.dispose());
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    this.textures.forEach((t) => t.dispose());
    this.object.removeFromParent();
    this.object.clear();
  }
}
