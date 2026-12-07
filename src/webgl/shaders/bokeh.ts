import { FOG_FADE } from './noise';

/**
 * Background bokeh: out-of-focus practicals far behind the product, the way a
 * long lens renders a dark studio. World-sized discs (perspective-correct, so
 * they scale with the frame), low alpha, slightly hard edges with a faint
 * optical rim, a gentle drift instead of a particle "rain", faded out near
 * the camera so nothing ever sits in front of the board.
 */
export const bokehVertex = /* glsl */ `
attribute float aSize;
attribute float aSeed;
uniform float uTime;
uniform float uPixelRatio;
uniform float uViewportH;
uniform float uOpacity;
uniform float uFogDensity;
uniform float uMotion;
uniform vec3 uColor;
uniform vec3 uTint;
varying float vAlpha;
varying vec3 vColor;
varying float vSoft;
${FOG_FADE}
void main() {
  vec3 p = position;
  float t = uTime * uMotion;
  p.x += sin( t * 0.07 + aSeed * 6.2831 ) * 1.6;
  p.y += sin( t * 0.05 + aSeed * 17.0 ) * 1.1;
  p.z += cos( t * 0.06 + aSeed * 11.0 ) * 1.4;
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  float depth = -mv.z;
  gl_Position = projectionMatrix * mv;
  float pxPerUnit = uViewportH * uPixelRatio * 0.5 * projectionMatrix[1][1];
  gl_PointSize = clamp( aSize * pxPerUnit / max( depth, 1.0 ), 2.0, 180.0 * uPixelRatio );
  float nearFade = smoothstep( 16.0, 30.0, depth );
  float twinkle = 0.8 + 0.2 * sin( t * 0.6 + aSeed * 40.0 );
  vAlpha = uOpacity * nearFade * twinkle * fogFade( depth, uFogDensity ) * ( 0.3 + 0.7 * fract( aSeed * 7.13 ) );
  // A real defocus disc spreads the same light over a larger area: the big
  // ones read as dim haze, not as flat grey spots on the lens.
  vAlpha *= mix( 1.0, 0.4, smoothstep( 0.9, 2.7, aSize ) );
  vColor = mix( uColor, uTint, step( 0.6, fract( aSeed * 3.7 ) ) * 0.85 );
  vSoft = fract( aSeed * 5.31 );
}
`;

export const bokehFragment = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
varying float vSoft;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length( c );
  float edge = mix( 0.82, 0.5, vSoft );
  float disc = 1.0 - smoothstep( edge, 1.0, r );
  float rim = smoothstep( edge - 0.15, 0.97, r ) * disc * 0.18;
  float body = disc * ( 0.42 + 0.3 * ( 1.0 - r * r ) ) + rim;
  if ( body * vAlpha < 0.001 ) discard;
  gl_FragColor = vec4( vColor * body * vAlpha, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
