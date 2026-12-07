import type * as THREE from 'three';

/**
 * Keycap material patch (MeshStandardMaterial.onBeforeCompile).
 *
 * One InstancedMesh draws all 67 caps from a single 1u geometry:
 *  - aWidth stretches the cap along x without distorting its rounded corners
 *    (every vertex moves by sign(x) · (width − 1) / 2);
 *  - aPress drives key travel on the GPU, so physics only writes 67 floats;
 *  - legends are sampled from an atlas in the same pass, so they share the
 *    cap's lighting and travel and never z-fight;
 *  - aGlow lights the cap skirt from the underglow below;
 *  - a world-space band (uSweepX) is the preloader's rim-light sweep;
 *  - per-instance tone/roughness variation (no two moulded caps are identical)
 *    and skirt occlusion: the lower walls sit in the gap between caps, so
 *    they receive far less studio light than the dish.
 */
export interface KeycapUniforms {
  uTravel: { value: number };
  uLegendAtlas: { value: THREE.Texture | null };
  uCellSize: { value: number };
  uLegendSize: { value: number };
  uGlowColor: { value: THREE.Color };
  uAccentMetal: { value: number };
  uSweepX: { value: number };
  uSweepStrength: { value: number };
  uSweepColor: { value: THREE.Color };
  uHighlight: { value: number };
  uHighlightColor: { value: THREE.Color };
}

export function patchKeycapMaterial(material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial, uniforms: KeycapUniforms): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
attribute float aWidth;
attribute float aPress;
attribute float aGlow;
attribute float aAccent;
attribute vec2 aCell;
attribute vec3 aLegend;
uniform float uTravel;
varying vec3 vKeyLocal;
varying float vTopMask;
varying float vSkirt;
varying float vGlow;
varying float vAccent;
varying vec2 vCell;
varying vec3 vLegendColor;
varying float vWorldX;
varying float vSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `vec3 transformed = vec3( position );
transformed.x += sign( transformed.x ) * ( aWidth - 1.0 ) * 0.5;
vKeyLocal = transformed;
vTopMask = smoothstep( 0.86, 0.985, normal.y );
vSkirt = 1.0 - smoothstep( 0.0, 0.13, position.y );
vGlow = aGlow;
vAccent = aAccent;
vCell = aCell;
vLegendColor = aLegend;
#ifdef USE_INSTANCING
  vSeed = fract( sin( float( gl_InstanceID ) * 12.9898 + 4.1 ) * 43758.5453 );
#else
  vSeed = 0.5;
#endif
transformed.y -= aPress * uTravel;`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
#ifdef USE_INSTANCING
  vWorldX = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).x;
#else
  vWorldX = ( modelMatrix * vec4( transformed, 1.0 ) ).x;
#endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uLegendAtlas;
uniform float uCellSize;
uniform float uLegendSize;
uniform vec3 uGlowColor;
uniform float uAccentMetal;
uniform float uSweepX;
uniform float uSweepStrength;
uniform vec3 uSweepColor;
uniform float uHighlight;
uniform vec3 uHighlightColor;
varying vec3 vKeyLocal;
varying float vTopMask;
varying float vSkirt;
varying float vGlow;
varying float vAccent;
varying vec2 vCell;
varying vec3 vLegendColor;
varying float vWorldX;
varying float vSeed;
float pbtHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float pbtNoise( vec3 x ) {
  vec3 i = floor( x );
  vec3 f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( pbtHash( i ), pbtHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( pbtHash( i + vec3( 0, 1, 0 ) ), pbtHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( pbtHash( i + vec3( 0, 0, 1 ) ), pbtHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( pbtHash( i + vec3( 0, 1, 1 ) ), pbtHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
    f.z );
}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  vec2 luv = vec2( 0.5 + vKeyLocal.x / uLegendSize, 0.5 - vKeyLocal.z / uLegendSize );
  float inside = step( 0.0, luv.x ) * step( luv.x, 1.0 ) * step( 0.0, luv.y ) * step( luv.y, 1.0 );
  float glyph = texture( uLegendAtlas, vCell + clamp( luv, 0.002, 0.998 ) * uCellSize ).a;
  diffuseColor.rgb *= 0.965 + 0.07 * vSeed;
  diffuseColor.rgb = mix( diffuseColor.rgb, vLegendColor, glyph * inside * vTopMask );
}`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `#include <metalnessmap_fragment>
metalnessFactor = mix( metalnessFactor, uAccentMetal, vAccent );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor += ( vSeed - 0.5 ) * 0.07;
// PBT's sand-blasted grain (~0.2 mm): a real bump in close-ups; once it is
// smaller than a pixel it only survives as extra micro-roughness.
vec3 pbtP = vKeyLocal * 90.0 + vSeed * 31.0;
float pbtAmt = ( 1.0 - smoothstep( 0.6, 1.6, length( fwidth( pbtP ) ) ) ) * ( 1.0 - vAccent * uAccentMetal );
roughnessFactor += 0.05 * ( 1.0 - pbtAmt ) * ( 1.0 - vAccent * uAccentMetal );
roughnessFactor = mix( roughnessFactor, 0.24, vAccent * uAccentMetal );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
if ( pbtAmt > 0.001 ) {
  vec3 pbtN = vec3( pbtNoise( pbtP ), pbtNoise( pbtP + 17.31 ), pbtNoise( pbtP + 41.7 ) ) - 0.5;
  normal = normalize( normal + pbtN * 0.2 * pbtAmt );
}`,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `#include <aomap_fragment>
{
  float capH = clamp( vKeyLocal.y / 0.42, 0.0, 1.0 );
  float capAO = mix( mix( 0.22, 1.0, smoothstep( 0.0, 0.7, capH ) ), 1.0, vTopMask );
  reflectedLight.indirectDiffuse *= capAO;
  reflectedLight.indirectSpecular *= mix( 1.0, capAO, 0.85 );
  reflectedLight.directDiffuse *= mix( 1.0, capAO, 0.5 );
  #ifdef USE_SHEEN
    sheenSpecularIndirect *= capAO;
  #endif
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
totalEmissiveRadiance += uGlowColor * vGlow * vSkirt * vSkirt * 0.6;
float sweepBand = exp( -pow( ( vWorldX - uSweepX ) / 1.7, 2.0 ) );
totalEmissiveRadiance += uSweepColor * sweepBand * uSweepStrength * ( 0.3 + 0.7 * vTopMask );
totalEmissiveRadiance += uHighlightColor * uHighlight * 0.35;`,
      );
  };
  material.customProgramCacheKey = () => 'monolith-keycap-v3';
}
