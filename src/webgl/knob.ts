import * as THREE from 'three';

/** Encoder knob proportions in units (1u = 19.05 mm), centred on y = 0. */
export const KNOB = { radius: 0.42, height: 0.5, topRadius: 0.356 };

const RIDGES = 40;
const PER_RIDGE = 8;
const DEPTH = 0.014;

interface Band {
  y0: number;
  r0: number;
  w0: number;
  y1: number;
  r1: number;
  w1: number;
  /** 0 = knurled band, 1 = polished chamfer. */
  mat: 0 | 1;
}

/**
 * Side of the machined encoder knob: a straight-knurled band that runs out
 * just short of a small foot chamfer and a polished 45° top chamfer. The
 * flutes are real geometry with analytic normals, so three's geometric
 * specular anti-aliasing (roughness raised where normals change faster than
 * a pixel) softens them at a distance, where a bump map sparkles and moirés.
 * Group 0 is the knurl, group 1 the polished chamfers. No UVs: neither
 * material samples a texture.
 */
export function makeKnobSideGeometry(): THREE.BufferGeometry {
  const { radius: R, height: H, topRadius: RT } = KNOB;
  const h = H / 2;
  const bands: Band[] = [
    { y0: -h, r0: R - 0.024, w0: 0, y1: -h + 0.014, r1: R, w1: 0, mat: 1 },
    { y0: -h + 0.014, r0: R, w0: 0, y1: -h + 0.032, r1: R, w1: 1, mat: 0 },
    { y0: -h + 0.032, r0: R, w0: 1, y1: h - 0.094, r1: R, w1: 1, mat: 0 },
    { y0: h - 0.094, r0: R, w0: 1, y1: h - 0.074, r1: R, w1: 0, mat: 0 },
    { y0: h - 0.074, r0: R, w0: 0, y1: h - 0.064, r1: R, w1: 0, mat: 1 },
    { y0: h - 0.064, r0: R, w0: 0, y1: h, r1: RT, w1: 0, mat: 1 },
  ];
  const seg = RIDGES * PER_RIDGE;
  const positions: number[] = [];
  const normals: number[] = [];
  const index: [number[], number[]] = [[], []];
  const pθ = new THREE.Vector3();
  const py = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const b of bands) {
    const base = positions.length / 3;
    for (let j = 0; j <= 1; j++) {
      const y = j === 0 ? b.y0 : b.y1;
      const rb = j === 0 ? b.r0 : b.r1;
      const w = j === 0 ? b.w0 : b.w1;
      for (let i = 0; i <= seg; i++) {
        const θ = (i / seg) * Math.PI * 2;
        const c = Math.cos(θ);
        const s = Math.sin(θ);
        // Flute profile: 0 on the ridge crest, 1 at the bottom of the groove.
        const g = 0.5 - 0.5 * Math.cos(RIDGES * θ);
        const dg = 0.5 * RIDGES * Math.sin(RIDGES * θ);
        const r = rb - DEPTH * w * g;
        const drθ = -DEPTH * w * dg;
        const dry = (b.r1 - b.r0 - DEPTH * (b.w1 - b.w0) * g) / (b.y1 - b.y0);
        positions.push(r * c, y, r * s);
        pθ.set(drθ * c - r * s, 0, drθ * s + r * c);
        py.set(dry * c, 1, dry * s);
        n.crossVectors(py, pθ).normalize();
        normals.push(n.x, n.y, n.z);
      }
    }
    const row = seg + 1;
    for (let i = 0; i < seg; i++) {
      const a = base + i;
      const bb = base + i + 1;
      const c = base + row + i + 1;
      const d = base + row + i;
      index[b.mat].push(a, d, c, a, c, bb);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex([...index[0], ...index[1]]);
  geo.addGroup(0, index[0].length, 0);
  geo.addGroup(index[0].length, index[1].length, 1);
  geo.computeBoundingSphere();
  return geo;
}

/** The knob's flat top, facing +y at the top of the side geometry. */
export function makeKnobTopGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(KNOB.topRadius, 160);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, KNOB.height / 2, 0);
  return geo;
}

/**
 * Anisotropy map for a lathe-spun face: direction radial in UV space (the
 * surface is rough across the circular tool marks), strength fading to zero
 * at the centre where the direction is undefined. RG = direction, B = strength.
 */
export function makeSpunAnisotropy(size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = 1 - (y + 0.5) / size - 0.5; // canvas rows run top-down, v runs up
      const r = Math.hypot(u, v);
      const i = (y * size + x) * 4;
      img.data[i] = (u / r) * 127.5 + 127.5;
      img.data[i + 1] = (v / r) * 127.5 + 127.5;
      img.data[i + 2] = THREE.MathUtils.smoothstep(r, 0.02, 0.12) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}
