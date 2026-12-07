import * as THREE from 'three';

/**
 * A product-photography lightbox for image-based lighting: a near-black room
 * with an overhead softbox, two tall strip lights, a thin back rim strip and
 * a warm low kicker. Rendered once into a PMREM, it gives satin metal long
 * strip highlights, diamond-cut chamfers crisp glints and keycaps a soft top
 * sheen, the way a real studio product shot does.
 *
 * Emitters are MeshBasicMaterials with colours above 1.0: PMREM renders into
 * half-float targets, so they stay HDR.
 *
 * `lightTable: false` builds the set for the hero, where the board stands on
 * a black floor: nothing under it can light the downward faces, and those are
 * exactly what the floor reflection shows.
 */
export function buildStudioEnvironment({ lightTable = true } = {}): THREE.Scene {
  const scene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];

  // Room: dark graphite walls, slightly lifted ceiling, near-black floor.
  const roomGeo = new THREE.SphereGeometry(60, 48, 24);
  const roomColors = new Float32Array(roomGeo.attributes.position.count * 3);
  const pos = roomGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 60; // -1 floor … 1 ceiling
    const v = h > 0 ? 0.006 + h * 0.012 : 0.0025 + (1 + h) * 0.004;
    roomColors[i * 3] = v;
    roomColors[i * 3 + 1] = v;
    roomColors[i * 3 + 2] = v * 1.18;
  }
  roomGeo.setAttribute('color', new THREE.BufferAttribute(roomColors, 3));
  const roomMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  scene.add(new THREE.Mesh(roomGeo, roomMat));
  disposables.push(roomGeo, roomMat);

  /**
   * Emissive panel. `falloff` darkens it toward its ends ([along width, along
   * height], 0 = flat, 1 = black at the edge), as real diffused softboxes do:
   * a straight chamfer reflecting a flat panel turns into a uniform neon tube,
   * one reflecting a graded panel gives the fading streak of a studio photo.
   */
  const panel = (
    w: number,
    h: number,
    color: string,
    intensity: number,
    position: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0],
    falloff: [number, number] = [0, 0],
  ): void => {
    const geo = new THREE.PlaneGeometry(w, h, falloff[0] > 0 ? 16 : 1, falloff[1] > 0 ? 8 : 1);
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) / w) * 2;
      const v = (p.getY(i) / h) * 2;
      const k = (1 - falloff[0] * u * u) * (1 - falloff[1] * v * v);
      colors[i * 3] = c.r * k;
      colors[i * 3 + 1] = c.g * k;
      colors[i * 3 + 2] = c.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...position);
    mesh.lookAt(...lookAt);
    scene.add(mesh);
    disposables.push(geo, mat);
  };

  // Overhead softbox, slightly forward so caps catch it as a top sheen.
  panel(26, 11, '#FFFFFF', 2.6, [0, 22, 5], [0, 0, 0], [0.9, 0.5]);
  // Tall strips: warm key strip camera-left, cool strip camera-right.
  panel(2.6, 30, '#FFF1E2', 9, [-24, 8, 10]);
  panel(2.2, 30, '#E3EEFF', 6.5, [24, 8, -6]);
  // Thin back rim strip high behind the board: edge glints on the chamfer.
  panel(18, 1.4, '#F4F7FF', 7, [0, 14, -26], [0, 0, 0], [0.95, 0]);
  // Bounce card low in front: vertical faces seen from above reflect the
  // floor ahead of the board, so this paints the case front with the soft
  // graded band every studio product shot has.
  panel(44, 10, '#FFE7CC', 2.6, [0, -12, 27], [0, 0, 0], [0.85, 0.6]);
  // Low warm kicker in front, very soft.
  panel(30, 4, '#FFD9B0', 0.9, [0, 1.5, 28]);
  // Small hard card above-right: a pinpoint glint on round metal (knob, accents).
  panel(3, 3, '#FFFFFF', 18, [14, 20, 14]);
  // Light table under the set: only downward faces see it, so it gives the
  // underside shot (base, brass weight, feet) a reflection. It falls off
  // from one end to the other, so polished metal shows a sweep, not a flat fill.
  if (!lightTable) {
    scene.userData.dispose = () => disposables.forEach((d) => d.dispose());
    return scene;
  }
  const tableGeo = new THREE.PlaneGeometry(36, 26, 1, 12);
  const tableColors = new Float32Array(tableGeo.attributes.position.count * 3);
  const base = new THREE.Color('#DCE3EE');
  for (let i = 0; i < tableGeo.attributes.position.count; i++) {
    const t = tableGeo.attributes.position.getY(i) / 26 + 0.5; // 0 … 1 along the table
    const k = 0.4 + 2.4 * (1 - t);
    tableColors[i * 3] = base.r * k;
    tableColors[i * 3 + 1] = base.g * k;
    tableColors[i * 3 + 2] = base.b * k;
  }
  tableGeo.setAttribute('color', new THREE.BufferAttribute(tableColors, 3));
  const tableMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.position.set(0, -24, -2);
  table.lookAt(0, 0, 0);
  scene.add(table);
  disposables.push(tableGeo, tableMat);

  scene.userData.dispose = () => disposables.forEach((d) => d.dispose());
  return scene;
}
