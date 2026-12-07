import * as THREE from 'three';
import { BOARD_DEPTH_U, BOARD_WIDTH_U, KEYS, type KeyDef } from './keyLayout';

/**
 * Every texture in the scene is drawn here on offscreen canvases: no image
 * downloads. Normal maps are derived from procedural height fields.
 */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

/** Deterministic PRNG so textures look identical on every load. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Height field (0–1) → tangent-space normal map. Wraps at the edges so it tiles. */
function heightToNormal(height: Float32Array, size: number, strength: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(size, size);
  const img = ctx.createImageData(size, size);
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (-dy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Horizontal brushing streaks for anodized aluminum. */
export function makeBrushedNormal(size = 512): THREE.CanvasTexture {
  const rand = rng(11);
  const h = new Float32Array(size * size);
  const rows = new Float32Array(size);
  for (let y = 0; y < size; y++) rows[y] = rand();
  for (let y = 0; y < size; y++) {
    // Streaks: per-row value plus long, faint variation along x.
    const phase = rand() * Math.PI * 2;
    const freq = 1 + Math.floor(rand() * 4);
    for (let x = 0; x < size; x++) {
      const along = Math.sin((x / size) * Math.PI * 2 * freq + phase) * 0.15;
      h[y * size + x] = rows[y] * 0.85 + along + rand() * 0.05;
    }
  }
  return heightToNormal(h, size, 1.6);
}

/** Isotropic micro-grain for ceramic coat and bead-blasted titanium. */
export function makeGrainNormal(size = 512): THREE.CanvasTexture {
  const rand = rng(29);
  const raw = new Float32Array(size * size);
  for (let i = 0; i < raw.length; i++) raw[i] = rand();
  // One 3×3 box blur so the grain reads as pitting rather than pixel noise.
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) sum += raw[((y + oy + size) % size) * size + ((x + ox + size) % size)];
      }
      h[y * size + x] = sum / 9;
    }
  }
  return heightToNormal(h, size, 3.2);
}

/**
 * The PCB top face: matte dark solder mask, gold pads under every switch,
 * copper traces routed in rows and columns, silkscreen marks.
 */
export function makePcbTexture(): THREE.CanvasTexture {
  const pxPerU = 128;
  const w = BOARD_WIDTH_U * pxPerU;
  const h = BOARD_DEPTH_U * pxPerU;
  const [c, ctx] = canvas(w, h);
  const rand = rng(7);

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0d1512');
  g.addColorStop(1, '#0a100e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const toPx = (key: KeyDef): [number, number] => [(key.cx + BOARD_WIDTH_U / 2) * pxPerU, (key.cz + BOARD_DEPTH_U / 2) * pxPerU];

  // Row and column traces (copper under mask: low-contrast amber).
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? 'rgba(201, 135, 60, 0.20)' : 'rgba(230, 170, 90, 0.42)';
    ctx.lineWidth = pass === 0 ? 7 : 2.4;
    for (let r = 0; r < BOARD_DEPTH_U; r++) {
      const y = (r + 0.5) * pxPerU + 40;
      ctx.beginPath();
      ctx.moveTo(16, y);
      for (let x = 16; x < w - 16; x += pxPerU / 2) {
        const jog = rand() > 0.82 ? 10 : 0;
        ctx.lineTo(x + pxPerU / 4, y + jog);
        ctx.lineTo(x + pxPerU / 2, y);
      }
      ctx.stroke();
    }
    for (const key of KEYS) {
      const [x, y] = toPx(key);
      ctx.beginPath();
      ctx.moveTo(x + 26, y - 30);
      ctx.lineTo(x + 26, y + 12);
      ctx.lineTo(x + 40, y + 26);
      ctx.lineTo(x + 40, y + 40);
      ctx.stroke();
    }
  }

  // Fine signal traces running to the MCU area at the back.
  ctx.strokeStyle = 'rgba(214, 160, 84, 0.33)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 26; i++) {
    const x0 = w * 0.42 + i * 9;
    ctx.beginPath();
    ctx.moveTo(x0, 6);
    ctx.lineTo(x0, 26 + i * 2);
    ctx.lineTo(x0 + (i - 13) * 18, 64 + i * 3);
    ctx.lineTo(x0 + (i - 13) * 18, 110);
    ctx.stroke();
  }

  // Gold hot-swap pads, LED windows and switch outlines.
  for (const key of KEYS) {
    const [x, y] = toPx(key);
    ctx.strokeStyle = 'rgba(250, 250, 250, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - 47, y - 47, 94, 94);
    ctx.fillStyle = '#c9a54e';
    ctx.beginPath();
    ctx.arc(x - 24, y - 16, 9, 0, Math.PI * 2);
    ctx.arc(x + 14, y - 26, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8c766';
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 245, 225, 0.85)';
    ctx.fillRect(x - 9, y + 26, 18, 10);
  }

  // Silkscreen.
  ctx.fillStyle = 'rgba(240, 240, 235, 0.55)';
  ctx.font = '600 22px "JetBrains Mono Variable", ui-monospace, monospace';
  ctx.fillText('MONOLITH 65 · REV 4.1 · HOT-SWAP', 28, h - 22);
  ctx.fillText('1.2MM FLEX-CUT', w - 260, h - 22);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Brass weight face: brushed streaks plus an engraved maker's mark. Grayscale,
 * used as a colour map multiplier and a roughness map.
 */
export function makeWeightTextures(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const w = 1024;
  const h = 384;
  const [c, ctx] = canvas(w, h);
  const [rc, rctx] = canvas(w, h);
  const rand = rng(3);
  for (let y = 0; y < h; y++) {
    const v = 214 + rand() * 30;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, w, 1);
    const r = 70 + rand() * 50;
    rctx.fillStyle = `rgb(${r},${r},${r})`;
    rctx.fillRect(0, y, w, 1);
  }
  const engrave = (context: CanvasRenderingContext2D, fill: string): void => {
    context.fillStyle = fill;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '600 76px "Space Grotesk Variable", "Inter Variable", sans-serif';
    context.fillText('MONOLITH', w / 2, h / 2 - 28);
    context.font = '500 26px "JetBrains Mono Variable", ui-monospace, monospace';
    context.fillText('65 · BATCH 04 · 820 G C360 BRASS', w / 2, h / 2 + 40);
    context.strokeStyle = fill;
    context.lineWidth = 3;
    context.strokeRect(36, 36, w - 72, h - 72);
  };
  engrave(ctx, 'rgb(120,120,120)');
  engrave(rctx, 'rgb(205,205,205)');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const roughness = new THREE.CanvasTexture(rc);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.anisotropy = 8;
  return { map, roughness };
}

/** Soft radial falloff (white = opaque) used as the contact shadow's alpha map. */
export function makeShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 256, 256);
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0, 'rgb(215,215,215)');
  g.addColorStop(0.45, 'rgb(105,105,105)');
  g.addColorStop(1, 'rgb(0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export interface LegendAtlas {
  texture: THREE.CanvasTexture;
  /** Per key: atlas cell offset (u, v) of its legend. */
  cells: Float32Array;
  /** Cell size in uv units. */
  cellSize: number;
}

/**
 * All keycap legends in one atlas (white glyphs on transparent). Legends are
 * sampled inside the keycap shader, so they share its lighting and travel.
 */
export function makeLegendAtlas(): LegendAtlas {
  const cols = 9;
  const cell = 256;
  const labels = Array.from(new Set(KEYS.map((k) => (k.label === '' ? 'MONOLITH' : k.label))));
  // Square atlas: cols × cols cells (63 unique legends fit in 81).
  const size = cols * cell;
  const [c, ctx] = canvas(size, size);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const index = new Map<string, number>();
  labels.forEach((label, i) => {
    index.set(label, i);
    const x = (i % cols) * cell + cell / 2;
    const y = Math.floor(i / cols) * cell + cell / 2;
    let px = 108;
    let family = '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif';
    let weight = 500;
    if (label === 'MONOLITH') {
      px = 36;
      family = '"JetBrains Mono Variable", ui-monospace, monospace';
      weight = 600;
    } else if (label.length > 1 && !/^[←→↑↓]$/.test(label)) {
      px = label.length > 4 ? 44 : 50;
      family = '"JetBrains Mono Variable", ui-monospace, monospace';
    }
    ctx.font = `${weight} ${px}px ${family}`;
    // Spacebar brand mark: tracked-out caps, legible from the hero distance.
    ctx.letterSpacing = label === 'MONOLITH' ? '9px' : '0px';
    ctx.fillText(label, x, y + (label.length === 1 ? 4 : 0));
  });
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const cells = new Float32Array(KEYS.length * 2);
  const inv = 1 / cols;
  KEYS.forEach((key, i) => {
    const id = index.get(key.label === '' ? 'MONOLITH' : key.label) ?? 0;
    cells[i * 2] = (id % cols) * inv;
    // Canvas y runs down, texture v runs up (flipY): flip the row.
    cells[i * 2 + 1] = 1 - (Math.floor(id / cols) + 1) * inv;
  });
  return { texture, cells, cellSize: inv };
}

/** Board-space extent covered by the key-field occlusion map (units). */
export const KEY_AO_SIZE: [number, number] = [BOARD_WIDTH_U + 1, BOARD_DEPTH_U + 1.4];

function boxBlur(src: Float32Array, w: number, h: number, r: number, passes: number): Float32Array {
  let a: Float32Array = src;
  let b: Float32Array = new Float32Array(src.length);
  const n = r * 2 + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[y * w + x] = acc / n;
        acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    [a, b] = [b, a];
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += a[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        b[y * w + x] = acc / n;
        acc += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x];
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

/**
 * Ambient occlusion for everything below the caps (plate, PCB, housings),
 * baked once from the layout: a tight term for the narrow gaps between caps
 * and a wide term for sitting deep inside the key field. Without it the
 * plate between caps catches the whole studio and reads as a lit white grid,
 * the single biggest "CG" tell on a keyboard. v = 0.5 + z / depth.
 */
export function makeKeyOcclusion(): THREE.DataTexture {
  const ppu = 48;
  const [sw, sd] = KEY_AO_SIZE;
  const w = Math.round(sw * ppu);
  const h = Math.round(sd * ppu);
  const occ = new Float32Array(w * h);
  for (const key of KEYS) {
    const cw = 0.94 + (key.width - 1);
    const x0 = Math.round((key.cx - cw / 2 + sw / 2) * ppu);
    const x1 = Math.round((key.cx + cw / 2 + sw / 2) * ppu);
    const y0 = Math.round((key.cz - 0.47 + sd / 2) * ppu);
    const y1 = Math.round((key.cz + 0.47 + sd / 2) * ppu);
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) occ.fill(1, y * w + Math.max(0, x0), y * w + Math.min(w, x1));
  }
  // The case walls around the opening: the slot between the outer keys and
  // the frame is as deep as the caps are tall, so it sits in shadow too.
  const ox = Math.round((sw / 2 - (BOARD_WIDTH_U + 0.24) / 2) * ppu);
  const oy = Math.round((sd / 2 - (BOARD_DEPTH_U + 0.24) / 2) * ppu);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < ox || x >= w - ox || y < oy || y >= h - oy) occ[y * w + x] = 1;
    }
  }
  const tight = boxBlur(occ.slice(), w, h, 2, 2);
  const wide = boxBlur(occ.slice(), w, h, 12, 3);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) {
    const v = 1 - 0.8 * tight[i] - 0.3 * wide[i];
    data[i] = Math.round(Math.min(1, Math.max(0.07, v)) * 255);
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
