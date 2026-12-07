import { SIMPLEX_3D } from './noise';

/**
 * Studio backdrop drawn as a full-screen triangle behind everything (no depth
 * test, first in the opaque queue). It replaces the flat clear colour with the
 * look of a seamless photo sweep: a soft pool of light behind the board, a
 * rim-tinted backlight haze above it, slow drifting smoke, a cool top-to-floor
 * falloff and a vignette. Output is linear and goes through the same tone
 * mapping as the scene, so it matches on both render paths.
 */
export const backdropVertex = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4( position.xy, 1.0, 1.0 );
}
`;

export const backdropFragment = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uPool;
uniform vec2 uPoolCenter;
uniform float uPoolStrength;
uniform vec3 uRim;
uniform float uRimStrength;
uniform float uAspect;
uniform float uTime;
uniform sampler2D uTitleTex;
uniform float uTitle;
uniform vec4 uTitleRect;
varying vec2 vNdc;
${SIMPLEX_3D}
float hash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
void main() {
  vec2 p = vNdc;
  vec2 a = vec2( uAspect, 1.0 );

  // Seamless sweep: lifted upper wall, darker floor.
  float vert = smoothstep( -1.1, 1.0, p.y );
  vec3 col = uBase * ( 0.55 + 0.75 * vert );

  // Light pool behind the subject: wide soft ellipse plus a tighter core.
  vec2 d = ( p - uPoolCenter ) * a * vec2( 0.55, 1.0 );
  float r2 = dot( d, d );
  col += uPool * ( exp( -r2 * 1.35 ) * 0.62 + exp( -r2 * 5.5 ) * 0.38 ) * uPoolStrength;

  // Backlight haze above and behind the board, tinted by the finish rim.
  vec2 h = ( p - uPoolCenter - vec2( 0.0, 0.32 ) ) * a * vec2( 0.42, 1.0 );
  col += uRim * exp( -dot( h, h ) * 2.4 ) * uRimStrength;

  // Giant wordmark on the back wall: a matte, lit-from-above letterform the
  // product stands in front of (the board and floor occlude it naturally).
  if ( uTitle > 0.001 ) {
    vec2 tuv = ( p - uTitleRect.xy ) / uTitleRect.zw * 0.5 + 0.5;
    if ( all( greaterThan( tuv, vec2( 0.0 ) ) ) && all( lessThan( tuv, vec2( 1.0 ) ) ) ) {
      float glyph = texture2D( uTitleTex, tuv ).r;
      float lit = mix( 0.006, 0.04, smoothstep( 0.0, 1.0, tuv.y ) );
      vec3 titleCol = vec3( 1.0, 0.985, 0.96 ) * lit + uPool * exp( -r2 * 1.1 ) * 0.3 * uPoolStrength;
      // Top-facing stroke edges catch the overhead softbox, like the lip of
      // a machined letter: a thin highlight fading toward the floor.
      float above = texture2D( uTitleTex, tuv + vec2( 0.0, 0.011 ) ).r;
      titleCol += vec3( 1.0, 0.975, 0.94 ) * clamp( glyph - above, 0.0, 1.0 ) * 0.06 * smoothstep( 0.25, 1.0, tuv.y );
      col = mix( col, titleCol, glyph * uTitle );
    }
  }

  // Slow smoke so the darkness has depth instead of a flat fill.
  vec2 sp = p * a;
  float n = snoise( vec3( sp * 0.9, uTime * 0.025 ) ) * 0.6 + snoise( vec3( sp * 2.3 + 7.1, uTime * 0.04 ) ) * 0.4;
  col *= 0.86 + 0.28 * ( n * 0.5 + 0.5 );

  // Vignette.
  float vig = smoothstep( 1.75, 0.3, length( p * vec2( 0.8, 1.0 ) ) );
  col *= mix( 0.38, 1.0, vig );

  gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Break up 8-bit banding in the long gradients.
  gl_FragColor.rgb += ( hash12( gl_FragCoord.xy + fract( uTime ) * 97.0 ) - 0.5 ) / 255.0;
}
`;

/**
 * Final display-space grade after OutputPass: lateral chromatic aberration
 * toward the frame edge, an optical vignette and fine animated film grain
 * weighted to the mid-tones (it also dithers the gradients).
 */
export const gradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: [1, 1] as [number, number] },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.032 },
    uAberration: { value: 0.0008 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uTime;
uniform float uVignette;
uniform float uGrain;
uniform float uAberration;
varying vec2 vUv;
float hash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
void main() {
  vec2 c = vUv - 0.5;
  vec2 ca = c * vec2( uResolution.x / uResolution.y, 1.0 );
  float d = length( ca );
  // Quadratic in the radius: clean through the product, a lens fringe only
  // toward the corners (linear smeared fine detail such as the knurl).
  vec2 off = c * uAberration * d * d * 3.0;
  vec3 col = vec3(
    texture2D( tDiffuse, vUv + off ).r,
    texture2D( tDiffuse, vUv ).g,
    texture2D( tDiffuse, vUv - off ).b
  );
  col *= mix( 1.0 - uVignette, 1.0, smoothstep( 1.05, 0.3, d ) );
  float g = hash12( vUv * uResolution + fract( uTime * 7.31 ) * vec2( 113.0, 271.0 ) ) - 0.5;
  float lum = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  col += g * uGrain * ( 0.3 + 0.7 * ( 1.0 - abs( lum * 2.0 - 1.0 ) ) );
  gl_FragColor = vec4( col, 1.0 );
}
`,
};
