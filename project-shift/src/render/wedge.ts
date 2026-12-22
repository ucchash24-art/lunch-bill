import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Arch centres along z, wheel radius and height. The nose points to -z. */
export const AXLES = { front: -1.4, rear: 1.32, r: 0.36 };
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
/** Width of the body at z, relative to its widest. */
const plan = (z: number) => (z < -1.2 ? lerp(0.86, 0.965, (z + 2.3) / 1.1) : z < 0.4 ? lerp(0.965, 0.955, (z + 1.2) / 1.6) : z < 1.3 ? lerp(0.955, 1.03, (z - 0.4) / 0.9) : lerp(1.03, 1.0, (z - 1.3) / 1));

/** An original eighties-style wedge: slab sides, strakes, buttresses, louvres, a full-width slatted tail. */
export function buildWedge(): Record<string, THREE.BufferGeometry> {
  const parts: Record<string, THREE.BufferGeometry[]> = {};
  const add = (m: string, g: THREE.BufferGeometry, crease = 0) => { let q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); if (crease) q = toCreasedNormals(q, crease); else if (!q.attributes.normal) q.computeVertexNormals(); (parts[m] ??= []).push(q); };
  const box = (m: string, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); add(m, g.translate(x, y, z)); };
  const pair = (f: (s: number) => void) => { f(-1); f(1); };
  // A side profile pulled across the car, then pinched in plan and leaned in towards the top.
  const slab = (m: string, pts: [number, number][], half: number, bevel: number, lean: (y: number, z: number) => number, arches = false, steps = 6, crease = 0.45) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    if (arches) { const R = 0.445; for (const a of [AXLES.rear, AXLES.front]) { sh.lineTo(a + R, 0.2); sh.absarc(a, 0.37, R, -0.38, Math.PI + 0.38, false); } }
    sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: half * 2 - bevel * 2, steps, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 18 }); g.translate(0, 0, -half + bevel);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i), x = p.getZ(i); p.setXYZ(i, x * plan(z) * lean(y, z), y, z); } g.deleteAttribute('normal'); g.index && g.setIndex(null);
    const v = g.attributes.position.array as Float32Array; for (let i = 0; i < v.length; i += 9) for (let k = 0; k < 3; k++) { const t = v[i + 3 + k]; v[i + 3 + k] = v[i + 6 + k]; v[i + 6 + k] = t; } // the axis swap mirrored every face
    add(m, g, crease);
  };
  const tumble = (y: number) => (y > 0.62 ? 1 - (y - 0.62) * 0.24 : y < 0.4 ? 1 - (0.4 - y) * 0.22 : 1);
  slab('paint', [[-2.2, 0.2], [-2.3, 0.3], [-2.28, 0.42], [-2.0, 0.52], [-1.35, 0.70], [-0.78, 0.80], [0.3, 0.83], [0.95, 0.90], [1.55, 0.945], [2.18, 0.93], [2.24, 0.88], [2.14, 0.40], [2.0, 0.27], [1.8, 0.2]], 1.0, 0.045, tumble, true);
  box('dark', 1.62, 0.5, 2.95, 0, 0.42, 0.56); box('dark', 1.62, 0.26, 1.2, 0, 0.32, -1.4); box('trim', 1.9, 0.08, 4.3, 0, 0.2, 0);
  // Greenhouse: glass wedge, paint roof and buttresses running back to the tail.
  slab('glass', [[-1.0, 0.76], [-0.2, 1.11], [0.62, 1.12], [1.05, 0.98], [1.05, 0.8]], 0.80, 0.03, y => 1 - Math.max(0, y - 0.8) * 0.62, false, 4);
  slab('paint', [[-0.27, 1.085], [-0.18, 1.135], [0.6, 1.145], [0.7, 1.10]], 0.655, 0.02, () => 1, false, 3);
  pair(s => { const m = (a: [number, number, number], b: [number, number, number], w: number, h: number, k = 'paint') => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.BoxGeometry(w, h, A.distanceTo(B)); g.applyMatrix4(new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0))); add(k, g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2)); };
    m([s * 0.755, 0.80, -1.0], [s * 0.615, 1.125, -0.2], 0.055, 0.05); m([s * 0.625, 1.115, 0.6], [s * 0.80, 0.93, 1.95], 0.12, 0.09); m([s * 0.70, 0.95, 0.62], [s * 0.66, 1.09, 0.56], 0.10, 0.10); m([s * 0.77, 0.83, 0.16], [s * 0.635, 1.1, 0.12], 0.04, 0.05, 'trim'); m([s * 0.725, 1.01, 0.7], [s * 0.80, 0.90, 1.5], 0.05, 0.16); });
  // Louvres over the engine.
  for (let i = 0; i < 7; i++) box('trim', 1.24 + i * 0.03, 0.022, 0.17, 0, 1.075 - i * 0.026, 0.74 + i * 0.155, 0.36); box('dark', 1.35, 0.02, 1.15, 0, 0.93, 1.25, 0.03);
  // Side strakes feeding the radiators, sill, door cut and handle.
  pair(s => { for (let i = 0; i < 5; i++) box('dark', 0.03, 0.028, 1.05 - i * 0.05, s * (0.972 - Math.max(0, 0.42 + i * 0.075 - 0.62) * 0.2), 0.42 + i * 0.075, 0.30 + i * 0.015, 0, s * 0.045); box('trim', 0.05, 0.1, 1.75, s * 0.945, 0.235, -0.05); box('dark', 0.012, 0.52, 0.012, s * 0.968, 0.56, -0.72); box('dark', 0.012, 0.32, 0.012, s * 0.958, 0.66, 0.28); });
  // Mirrors.
  pair(s => { box('paint', 0.22, 0.12, 0.16, s * 1.0, 0.98, -0.52, 0, s * -0.15); box('trim', 0.16, 0.03, 0.05, s * 0.86, 0.93, -0.50); box('chrome', 0.17, 0.085, 0.01, s * 1.0, 0.98, -0.435, 0, s * -0.15); });
  // Nose: slim light blades, splitter, lids.
  pair(s => { box('head', 0.44, 0.035, 0.03, s * 0.60, 0.405, -2.295, 0, s * -0.10); box('head', 0.03, 0.10, 0.03, s * 0.82, 0.375, -2.275); box('signal', 0.2, 0.03, 0.03, s * 0.73, 0.345, -2.285); box('dark', 0.5, 0.012, 0.34, s * 0.56, 0.625, -1.66, 0.27); }); box('dark', 1.15, 0.11, 0.05, 0, 0.29, -2.29); box('trim', 1.86, 0.035, 0.34, 0, 0.165, -2.2); for (let i = 0; i < 4; i++) box('dark', 0.9, 0.012, 0.05, 0, 0.745 + i * 0.012, -1.16 + i * 0.075, 0.2);
  // Tail: a black panel the full width of the car, sliced by four lines of light each side and one that runs across.
  box('dark', 1.92, 0.42, 0.06, 0, 0.665, 2.205, -0.17); box('trim', 1.98, 0.035, 0.14, 0, 0.90, 2.22, -0.1); box('trim', 1.95, 0.03, 0.12, 0, 0.455, 2.165);
  const tz = (y: number) => 2.248 - (0.88 - y) * 0.205; pair(s => { for (let i = 0; i < 4; i++) { const y = 0.815 - i * 0.062; box('brake', 0.56 - i * 0.02, 0.026, 0.03, s * (0.665 - i * 0.005), y, tz(y) + 0.02); } box('signal', 0.05, 0.215, 0.03, s * 0.965, 0.722, tz(0.72) + 0.012); }); box('brake', 0.80, 0.012, 0.03, 0, 0.753, tz(0.753) + 0.02); box('chrome', 0.34, 0.03, 0.012, 0, 0.845, tz(0.845) + 0.03);
  for (let i = 0; i < 3; i++) box('trim', 0.74, 0.018, 0.03, 0, 0.72 - i * 0.045, tz(0.7 - i * 0.045) + 0.018);
  // Twin pipes in one hexagonal housing, over a finned diffuser.
  const hex = new THREE.CylinderGeometry(0.27, 0.27, 0.16, 6).rotateX(Math.PI / 2).scale(1.35, 0.62, 1); add('trim', hex.translate(0, 0.43, 2.19)); const hex2 = new THREE.CylinderGeometry(0.235, 0.235, 0.17, 6).rotateX(Math.PI / 2).scale(1.35, 0.60, 1); add('dark', hex2.translate(0, 0.43, 2.196));
  pair(s => { add('chrome', new THREE.CylinderGeometry(0.098, 0.092, 0.26, 24, 1, true).rotateX(Math.PI / 2).translate(s * 0.135, 0.43, 2.21)); add('chrome', new THREE.TorusGeometry(0.096, 0.012, 8, 24).translate(s * 0.135, 0.43, 2.34)); add('dark', new THREE.CircleGeometry(0.09, 20).translate(s * 0.135, 0.43, 2.2)); });
  box('trim', 1.74, 0.03, 0.5, 0, 0.215, 1.99, -0.32); for (let i = -3; i <= 3; i++) if (i) box('trim', 0.022, 0.15, 0.46, i * 0.235, 0.235, 2.02, -0.15); pair(s => box('paint', 0.42, 0.17, 0.10, s * 0.74, 0.355, 2.13, -0.3));
  // Tyres, five-spoke dished rims, discs. One wheel, reused.
  const R = AXLES.r, tyre = new THREE.LatheGeometry([[0.235, -0.15], [0.33, -0.158], [0.352, -0.14], [0.36, -0.10], [0.36, 0.10], [0.352, 0.14], [0.33, 0.158], [0.235, 0.15]].map(q => new THREE.Vector2(q[0], q[1])), 36).rotateZ(Math.PI / 2); add('wheel:tire', tyre);
  add('wheel:rim', new THREE.LatheGeometry([[0.24, 0.155], [0.243, 0.14], [0.215, 0.12], [0.205, 0.02], [0.215, -0.13]].map(q => new THREE.Vector2(q[0], q[1])), 36).rotateZ(-Math.PI / 2)); add('wheel:chrome', new THREE.TorusGeometry(0.238, 0.008, 6, 36).rotateY(Math.PI / 2).translate(0.153, 0, 0));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, g = new THREE.BoxGeometry(0.045, 0.225, 0.092), p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) > 0) p.setX(k, p.getX(k) + 0.035); g.computeVertexNormals(); add('wheel:rim', g.translate(0.085, 0.13, 0).rotateX(a)); } add('wheel:rim', new THREE.CylinderGeometry(0.05, 0.062, 0.08, 14).rotateZ(-Math.PI / 2).translate(0.105, 0, 0)); add('wheel:disc', new THREE.CylinderGeometry(0.165, 0.165, 0.02, 28).rotateZ(Math.PI / 2)); void R;
  return Object.fromEntries(Object.entries(parts).map(([k, g]) => [k, mergeGeometries(g)!]));
}
/** The tall blade that sits over the tail, by size. */
export function buildWing(kind: 1 | 2): Record<string, THREE.BufferGeometry> {
  const w = kind === 2 ? 2.0 : 1.94, y = kind === 2 ? 1.30 : 1.17, g: THREE.BufferGeometry[] = [], P = new THREE.Shape(); P.moveTo(-0.2, 0); P.quadraticCurveTo(-0.1, 0.045, 0.2, 0.05); P.lineTo(0.2, 0.035); P.quadraticCurveTo(0, 0.0, -0.2, 0);
  const blade: THREE.BufferGeometry = new THREE.ExtrudeGeometry(P, { depth: w, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(w / 2, y, 1.98); g.push(blade);
  for (const s of [-1, 1]) g.push(new THREE.BoxGeometry(0.03, 0.2, 0.46).translate(s * w / 2, y - 0.03, 1.98).toNonIndexed(), new THREE.BoxGeometry(0.035, y - 0.9, 0.2).rotateX(0.18).translate(s * 0.62, (y + 0.92) / 2, 1.9).toNonIndexed());
  for (const q of g) { q.deleteAttribute('uv'); q.computeVertexNormals(); } return { trim: mergeGeometries(g)! };
}
