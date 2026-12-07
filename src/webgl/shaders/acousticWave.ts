import { FOG_FADE, SIMPLEX_3D } from './noise';
import { RIPPLE_SLOTS } from './underglow';

/**
 * Chapter 4 acoustic resonance field: a grid of points displaced by layered
 * harmonics + simplex noise, pushed by typing ripples and the cursor, coloured
 * from zinc to the finish's rim colour at the crests with a Fresnel edge glow.
 */
export const waveVertex = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uPixelRatio;
/** Point diameter in world units; projected with true perspective. */
uniform float uSize;
/** Viewport height in CSS px. */
uniform float uViewportH;
uniform float uOpacity;
uniform float uFogDensity;
uniform vec2 uHalf;
uniform vec3 uPointer;
uniform vec4 uRipples[${RIPPLE_SLOTS}];
uniform vec3 uColorA;
uniform vec3 uColorB;
attribute float aSeed;
varying vec3 vColor;
varying float vAlpha;
${SIMPLEX_3D}
${FOG_FADE}

float heightAt( vec2 p ) {
  float h = 0.0;
  h += sin( p.x * 0.21 + uTime * 0.85 ) * 0.5;
  h += sin( p.y * 0.33 - uTime * 0.62 + p.x * 0.07 ) * 0.38;
  h += snoise( vec3( p * 0.085, uTime * 0.11 ) ) * 1.05;
  h += sin( length( p ) * 0.42 - uTime * 1.5 ) * 0.32 * ( 0.35 + uEnergy );
  for ( int i = 0; i < ${RIPPLE_SLOTS}; i++ ) {
    vec4 r = uRipples[ i ];
    float age = uTime - r.z;
    if ( age < 0.0 || age > 5.0 ) continue;
    float d = length( p - r.xy );
    float front = age * 7.0;
    h += sin( ( d - front ) * 1.25 ) * exp( -abs( d - front ) * 0.32 ) * exp( -age * 0.85 ) * r.w * 1.35;
  }
  vec2 pd = p - uPointer.xy;
  h += exp( -dot( pd, pd ) * 0.018 ) * uPointer.z * 2.0;
  return h * ( 0.8 + uEnergy * 0.55 );
}

void main() {
  vec3 pos = position;
  float h = heightAt( pos.xz );
  pos.y += h;
  float e = 0.4;
  float hx = heightAt( pos.xz + vec2( e, 0.0 ) ) - h;
  float hz = heightAt( pos.xz + vec2( 0.0, e ) ) - h;
  vec3 n = normalize( vec3( -hx, e, -hz ) );

  vec4 world = modelMatrix * vec4( pos, 1.0 );
  vec3 viewDir = normalize( cameraPosition - world.xyz );
  float fres = pow( 1.0 - abs( dot( n, viewDir ) ), 3.0 );
  float crest = smoothstep( -0.4, 1.9, h );

  vec4 mv = viewMatrix * world;
  gl_Position = projectionMatrix * mv;
  float depth = -mv.z;

  vec2 edge = abs( position.xz ) / uHalf;
  float ef = ( 1.0 - smoothstep( 0.62, 1.0, edge.x ) ) * ( 1.0 - smoothstep( 0.55, 1.0, edge.y ) );
  float twinkle = 0.75 + 0.25 * sin( uTime * 1.7 + aSeed * 40.0 );

  vColor = mix( uColorA, uColorB, crest * crest ) + uColorB * fres * 0.9;
  vAlpha = uOpacity * ef * fogFade( depth, uFogDensity * 0.8 ) * ( 0.07 + crest * crest * 0.95 + fres * 0.45 ) * twinkle;
  // Pixels per world unit at depth 1: same point size on screen wherever the
  // chapter camera sits, for any fov or viewport.
  float pxPerUnit = uViewportH * uPixelRatio * 0.5 * projectionMatrix[1][1];
  gl_PointSize = clamp( uSize * pxPerUnit * ( 0.55 + crest * 0.9 + fres * 0.8 ) / max( depth, 1.0 ), 1.0, 48.0 );
}
`;

export const waveFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length( c );
  float a = 1.0 - smoothstep( 0.3, 0.5, d );
  if ( a * vAlpha < 0.002 ) discard;
  gl_FragColor = vec4( vColor * a * vAlpha, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
