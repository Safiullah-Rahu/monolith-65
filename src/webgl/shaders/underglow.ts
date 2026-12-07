import { FOG_FADE } from './noise';

/**
 * PCB underglow. Two draws share these programs:
 *  - per-key light pools (instanced quads whose brightness is the shared
 *    aGlow attribute, written each frame from mode + keystroke energy);
 *  - a ripple field on the PCB where every keystroke sends out a ring.
 * Both are additive and fade toward black in fog.
 */
export const RIPPLE_SLOTS = 8;

export const glowPoolVertex = /* glsl */ `
attribute float aGlow;
uniform float uIntensity;
varying vec2 vUv;
varying float vI;
varying float vDepth;
void main() {
  vUv = uv;
  vI = aGlow * uIntensity;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const glowPoolFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uFogDensity;
varying vec2 vUv;
varying float vI;
varying float vDepth;
${FOG_FADE}
void main() {
  // A round pool per LED with a brighter core, dark between keys: a lit
  // PCB reads as points of light on solder mask, not as one amber sheet.
  float r = length( ( vUv - 0.5 ) * 2.0 );
  float f = 1.0 - smoothstep( 0.0, 0.92, r );
  f *= f * ( 0.7 + 0.6 * ( 1.0 - smoothstep( 0.0, 0.3, r ) ) );
  // Soft-knee compression: the pool saturates toward uColor instead of
  // stacking past 1.0, so ACES keeps amber amber rather than clipping white.
  vec3 col = uColor * ( 1.0 - exp( -f * vI * 1.7 ) ) * 1.2 * fogFade( vDepth, uFogDensity );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const rippleVertex = /* glsl */ `
varying vec2 vPos;
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  vPos = position.xy;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const rippleFragment = /* glsl */ `
uniform vec4 uRipples[${RIPPLE_SLOTS}];
uniform float uTime;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uFogDensity;
uniform float uBase;
varying vec2 vPos;
varying vec2 vUv;
varying float vDepth;
${FOG_FADE}
void main() {
  // Board space: plane x = board x, plane y = −board z (plane is rotated flat).
  vec2 p = vec2( vPos.x, -vPos.y );
  float r = 0.0;
  for ( int i = 0; i < ${RIPPLE_SLOTS}; i++ ) {
    vec4 rp = uRipples[ i ];
    float age = uTime - rp.z;
    if ( age < 0.0 || age > 2.6 ) continue;
    float d = length( p - rp.xy );
    float front = age * 7.5;
    float ring = exp( -pow( ( d - front ) / 0.6, 2.0 ) );
    r += ring * exp( -age * 1.7 ) * rp.w;
  }
  // Faint scanline across the traces so the PCB reads as live.
  float scan = exp( -pow( ( vUv.x - fract( uTime * 0.08 ) ) * 14.0, 2.0 ) ) * 0.25;
  vec2 e = abs( vUv - 0.5 ) * 2.0;
  float edge = ( 1.0 - smoothstep( 0.86, 1.0, e.x ) ) * ( 1.0 - smoothstep( 0.8, 1.0, e.y ) );
  vec3 col = uColor * ( r + ( uBase + scan ) * 0.35 ) * uIntensity * edge * fogFade( vDepth, uFogDensity );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
