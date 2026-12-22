import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Spouts } from './spout';
import type { World } from '../core/world';

export type Kind = 'rock' | 'spire' | 'debris' | 'mine' | 'log' | 'arch' | 'wreck' | 'fin' | 'pearl';
interface Spec { hx: number; hz: number; top: number; bot: number; lethal: boolean; cap: number; foam: number; sink: number; breakable: boolean }
export const SPECS: Record<Kind, Spec> = {
  rock: { hx: 2.3, hz: 2, top: 4.6, bot: -9, lethal: true, cap: 24, foam: 6, sink: 1, breakable: true },
  spire: { hx: 3.4, hz: 3, top: 22, bot: -9, lethal: true, cap: 14, foam: 9, sink: 1.5, breakable: true },
  debris: { hx: 1.25, hz: 1, top: 1.6, bot: -0.6, lethal: false, cap: 30, foam: 3, sink: 0.3, breakable: true },
  mine: { hx: 1.25, hz: 1.2, top: 2.1, bot: -2, lethal: true, cap: 20, foam: 3, sink: 0, breakable: true },
  log: { hx: 7.5, hz: 0.6, top: 1.15, bot: -0.7, lethal: false, cap: 8, foam: 0, sink: 0.1, breakable: true },
  arch: { hx: 7.4, hz: 0.7, top: 4.4, bot: 0.15, lethal: false, cap: 8, foam: 0, sink: 0, breakable: true },
  wreck: { hx: 4.6, hz: 12, top: 9, bot: -9, lethal: true, cap: 4, foam: 15, sink: 1, breakable: true },
  fin: { hx: 1, hz: 1.7, top: 1.7, bot: -0.3, lethal: false, cap: 10, foam: 2.5, sink: 0, breakable: true },
  pearl: { hx: 1.1, hz: 1, top: 1.6, bot: -1.6, lethal: false, cap: 90, foam: 0, sink: -1.1, breakable: false },
};
export interface Item { kind: Kind; x: number; z: number; y: number; lift: number; vx: number; yaw: number; s: number; age: number; passed: boolean; dead: boolean; seed: number }

const C = (c: string) => new THREE.Color(c);
function paint(g: THREE.BufferGeometry, col: string, vary = 0.12): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv');
  const c = C(col), a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 9) { const k = 1 + (Math.random() * 2 - 1) * vary; for (let j = 0; j < 9; j += 3) { a[i + j] = c.r * k; a[i + j + 1] = c.g * k; a[i + j + 2] = c.b * k; } }
  n.setAttribute('color', new THREE.BufferAttribute(a, 3)); return n;
}
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n = 8) => new THREE.CylinderGeometry(a, b, h, n);

function stone(rx: number, h: number, rz: number, seed: number, taper: number) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 4.1 + seed) * Math.cos(z * 3.7 + seed * 2) * 0.16 + Math.sin(y * 7 + x * 5 + seed) * 0.09 + Math.sin(z * 11 + y * 3) * 0.05;
    const t = 1 - Math.max(0, y) * taper, k = 1 + n;
    p.setXYZ(i, x * rx * k * t + Math.max(0, y) * Math.sin(seed) * rx * 0.3, (y > 0 ? y * h : y * 3) * (1 + n * 0.6), z * rz * k * t);
  }
  g.computeVertexNormals(); return g;
}
const merge = (l: THREE.BufferGeometry[]) => { const g = mergeGeometries(l); g.computeVertexNormals(); return g; };

function hull() {
  // plank-by-plank hull broken amidships, listing to one side
  const parts: THREE.BufferGeometry[] = [], L = 25;
  for (let r = 0; r < 9; r++) for (const s of [-1, 1]) for (let j = 0; j < 9; j++) {
    if ((r > 4 && j > 5 + ((r * 7) % 3) && s > 0) || (r > 6 && j % 4 === 1)) continue;
    const a = r / 8, z0 = -L / 2 + (j * L) / 9, z = z0 + L / 18, t = (z + L / 2) / L, w = 4.6 * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.16 + t * 0.62)), 0.7);
    const x = s * w * Math.pow(Math.sin((a * Math.PI) / 2 + 0.12), 0.7), slope = s * 4.6 * 0.7 * Math.cos(Math.PI * (0.16 + t * 0.62)) * 0.09;
    parts.push(paint(at(box(0.32, 1.02, L / 9 + 0.25), x, -1.5 + a * 7.4 + Math.pow(1 - t, 3) * 2.4, z, 0, slope, -s * (0.5 - a * 0.42)), r === 8 ? '#6b3f22' : r % 3 ? '#4a3222' : '#38271d', 0.25));
  }
  parts.push(paint(at(box(7.4, 0.3, 14), 0, 4.7, -2), '#5b4230', 0.2));
  parts.push(paint(at(cyl(0.3, 0.42, 15), 0.4, 11, -3, 0.16, 0, 0.14), '#55402e'), paint(at(cyl(0.16, 0.2, 9), 0, 14, -3.5, 0, 0, Math.PI / 2 + 0.14), '#55402e'));
  parts.push(paint(at(cyl(0.34, 0.45, 5), -0.4, 6.8, 5, -0.2, 0, -0.3), '#55402e'), paint(at(cyl(0.12, 0.3, 8), 0, 6.8, -L / 2 - 3, -1.2), '#55402e'));
  const sail = new THREE.PlaneGeometry(7, 6, 6, 6), p = sail.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos(p.getX(i) * 0.4) * 1.3 - 0.8);
  parts.push(paint(at(sail, -0.6, 10.6, -3.6, 0.1, 0, 0.14), '#b9ae98', 0.1));
  return at(merge(parts), 0, 0, 0, 0.1, 0, 0.16);
}
function geometries(): Record<Kind, THREE.BufferGeometry> {
  const mine = [paint(new THREE.IcosahedronGeometry(1.05, 2), '#2a2f36', 0.1)];
  for (let i = 0; i < 14; i++) { const y = 1 - (2 * (i + 0.5)) / 14, a = i * 2.4, r = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); const g = cyl(0.07, 0.14, 0.5, 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); g.translate(d.x * 1.2, d.y * 1.2, d.z * 1.2); mine.push(paint(g, '#ff3a20', 0)); }
  const net: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) net.push(paint(at(box(0.07, 1.8, 0.07), -6.6 + i * 0.63, 2.1, 0, 0, 0, i % 2 ? 0.35 : -0.35), '#8d7f62'));
  const finShape = new THREE.Shape(); finShape.moveTo(-1.5, -0.5); finShape.quadraticCurveTo(-0.6, 1.2, 0.9, 1.9); finShape.quadraticCurveTo(0.45, 0.6, 0.9, -0.5);
  const fin = at(new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 }), -0.08, 0, 0, 0, -Math.PI / 2);
  return {
    rock: paint(stone(2.6, 5, 2.4, 1.3, 0.5), '#4d4a4c', 0.16), spire: paint(stone(3.8, 23, 3.6, 4.1, 0.72), '#454348', 0.18), wreck: hull(),
    debris: merge([paint(at(box(1.5, 1.4, 1.5), -0.35, 0.35, 0, 0.2, 0.4, 0.15), '#7a5231', 0.2), paint(at(box(1.62, 0.18, 1.62), -0.35, 0.75, 0, 0.2, 0.4, 0.15), '#54361f'), paint(at(cyl(0.5, 0.5, 1.3, 12), 0.85, 0.25, 0.3, 1.4, 0.4), '#8c3f26'), paint(at(box(2.6, 0.12, 0.4), 0.1, 0.05, -0.9, 0, 0.5, 0.1), '#6b4a2f')]),
    mine: merge(mine),
    log: merge([paint(at(cyl(0.62, 0.72, 15.4, 12), 0, 0.3, 0, 0, 0, Math.PI / 2), '#6a4a30', 0.18), paint(at(cyl(0.7, 0.7, 0.35, 12), -4, 0.3, 0, 0, 0, Math.PI / 2), '#c9a24a'), paint(at(cyl(0.7, 0.7, 0.35, 12), 4, 0.3, 0, 0, 0, Math.PI / 2), '#c9a24a'), paint(at(cyl(0.12, 0.2, 2, 6), 3, 1, 0, 0, 0, 0.5), '#5a3e28')]),
    arch: merge([paint(at(cyl(0.45, 0.5, 15.6, 10), 0, 3.2, 0, 0, 0, Math.PI / 2 + 0.03), '#7a5534', 0.18), paint(at(cyl(0.42, 0.6, 9, 10), -7.2, 0.6, 0, 0, 0, 0.1), '#4e3a2a', 0.18), paint(at(cyl(0.42, 0.6, 9, 10), 7.2, 0.6, 0, 0, 0, -0.1), '#4e3a2a', 0.18), paint(at(cyl(0.12, 0.12, 14, 6), 0, 1.3, 0, 0, 0, Math.PI / 2), '#ff5a36', 0), ...net]),
    fin: paint(fin, '#3c4a56', 0.08), pearl: paint(new THREE.IcosahedronGeometry(0.44, 2), '#ffffff', 0),
  };
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

/** Pooled, instanced obstacles and pick-ups that scroll towards the player. */
export class Items {
  readonly list: Item[] = []; private free: Item[] = [];
  private mesh = {} as Record<Kind, THREE.InstancedMesh>;
  private shards: THREE.InstancedMesh; private bits = Array.from({ length: 140 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: Math.random() * 9, s: 0, t: 0 })); private bit = 0;
  whirls: { x: number; z: number; r: number; hit: boolean }[] = [];
  private spouts: Spouts;
  constructor(private w: World) {
    this.spouts = new Spouts(w.env, 4); w.scene.add(this.spouts.group);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.62 });
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide });
    const hot = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.35, metalness: 0.5, emissive: '#ff2a10', emissiveIntensity: 0.55 });
    const pearl = new THREE.MeshStandardMaterial({ color: '#fff3c8', emissive: '#ffc04a', emissiveIntensity: 1.7, roughness: 0.2 });
    const g = geometries();
    for (const k of Object.keys(SPECS) as Kind[]) {
      const m = new THREE.InstancedMesh(g[k], k === 'pearl' ? pearl : k === 'mine' ? hot : k === 'wreck' || k === 'arch' ? wood : mat, SPECS[k].cap);
      m.frustumCulled = false; m.count = 0; this.mesh[k] = m; w.scene.add(m);
    }
    this.shards = new THREE.InstancedMesh(paint(new THREE.TetrahedronGeometry(0.5, 0), '#5d4a3c', 0.3), mat, this.bits.length); this.shards.frustumCulled = false; w.scene.add(this.shards);
  }
  clear() { while (this.list.length) this.free.push(this.list.pop()!); for (const h of this.whirls) this.release(h); this.whirls = []; }
  add(kind: Kind, x: number, z: number, o: Partial<Item> = {}) {
    let n = 0; for (const i of this.list) if (i.kind === kind) n++; if (n >= SPECS[kind].cap) return;
    const i = this.free.pop() ?? ({} as Item);
    Object.assign(i, { kind, x, z, y: 0, lift: 0, vx: 0, yaw: kind === 'log' || kind === 'arch' || kind === 'fin' ? 0 : kind === 'wreck' ? (Math.random() - 0.5) * 0.25 : Math.random() * 6.28, s: 1, age: 0, passed: false, dead: false, seed: Math.random() * 100 }, o);
    this.list.push(i);
  }
  whirl(x: number, z: number, r = 8) { if (this.whirls.length < 4) this.whirls.push({ x, z, r, hit: false }); }
  private release(h: { x: number; z: number }) { for (const d of this.w.sea.dents) if (d.x === h.x && d.y === h.z) d.set(0, 9999, 1, 0); }
  /** Remove obstacles in a z range, e.g. to clear a landing zone */
  clearRange(z0: number, z1: number) { for (const i of this.list) if (i.kind !== 'pearl' && i.z > z0 && i.z < z1) i.dead = true; }
  smash(i: Item, power = 1) {
    i.dead = true; const big = i.kind === 'wreck' || i.kind === 'spire' ? 26 : 10, k = SPECS[i.kind];
    for (let n = 0; n < big; n++) {
      const b = this.bits[this.bit = (this.bit + 1) % this.bits.length];
      b.p.set(i.x + (Math.random() * 2 - 1) * k.hx, i.y + Math.random() * Math.min(8, k.top), i.z + (Math.random() * 2 - 1) * k.hz * 0.6);
      b.v.set((Math.random() * 2 - 1) * 14, 7 + Math.random() * 13, -14 * power * Math.random() - 8); b.s = (big > 10 ? 1.5 : 0.8) * (0.4 + Math.random()); b.t = 2;
    }
    this.w.spray.emit({ x: i.x, y: i.y + 1.5, z: i.z, n: big * 2.5, vy: 10, spread: 7, size: big > 10 ? 2.4 : 1.1, life: 1, box: k.hx });
    if (i.kind === 'mine') this.w.spray.emit({ x: i.x, y: i.y + 1, z: i.z, n: 40, vy: 7, spread: 9, size: 1.3, life: 0.6, box: 0.6, color: '#ff7a2a', glow: 1 });
  }
  update(dt: number, moved: number, time: number) {
    const { sea, ocean } = this.w, count = {} as Record<Kind, number>;
    for (const h of this.whirls) { this.release(h); h.z += moved; }
    this.whirls = this.whirls.filter(h => h.z < 45);
    for (let i = 0; i < 4; i++) { const h = this.whirls[i]; this.spouts.set(i, h?.x ?? 0, h ? sea.height(h.x, h.z) : 0, h?.z ?? 0, h ? Math.min(1, (h.z + 310) / 90) * (h.z > 0 ? Math.max(0, 1 - h.z / 12) : 1) : 0); }
    this.whirls.forEach((h, i) => {
      sea.dents[i].set(h.x, h.z, h.r, 3.4);
      if (h.z > -230) for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28, r = h.r * (0.5 + Math.random() * 0.7); this.w.spray.emit({ x: h.x + Math.cos(a) * r, y: 0.5, z: h.z + Math.sin(a) * r, n: 1, vx: -Math.sin(a) * 13, vy: 8, vz: Math.cos(a) * 13, spread: 1.5, size: 1.5, life: 0.8, box: 0.4 }); }
    });
    const near: Item[] = [];
    for (let n = this.list.length - 1; n >= 0; n--) {
      const i = this.list[n]; i.z += moved; i.x += i.vx * dt; i.age += dt;
      if (i.dead || i.z > 26) { this.free.push(i); this.list[n] = this.list[this.list.length - 1]; this.list.pop(); continue; }
      if (i.kind === 'fin' && Math.abs(i.x) > 14) i.vx *= -1;
      const spec = SPECS[i.kind], s = sea.sample(i.x, i.z), rise = Math.min(1, i.age / 0.8);
      i.y = s.h - spec.sink + i.lift; const big = i.kind === 'rock' || i.kind === 'spire' || i.kind === 'wreck', f = big ? 0 : 0.8;
      if (big) i.y -= s.h * 0.75;
      const k = (count[i.kind] ?? 0); count[i.kind] = k + 1;
      E.set(s.dz * f, i.kind === 'pearl' ? time * 3 : i.kind === 'fin' ? Math.sign(-i.vx) * 0.9 + Math.PI : i.yaw + (i.kind === 'mine' ? time * 0.4 : 0), -s.dx * f + (i.kind === 'debris' ? Math.sin(time * 2 + i.seed) * 0.12 : 0));
      P.set(i.x, i.y - (1 - rise * rise * (3 - 2 * rise)) * Math.min(24, spec.top + 2) + (i.kind === 'pearl' ? Math.sin(time * 3 + i.seed) * 0.12 : 0), i.z); S.setScalar(i.s);
      this.mesh[i.kind].setMatrixAt(k, M.compose(P, Q.setFromEuler(E), S));
      if (spec.foam && i.z < 6 && i.z > -170) near.push(i);
    }
    for (const k of Object.keys(this.mesh) as Kind[]) { const m = this.mesh[k]; m.count = count[k] ?? 0; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
    near.sort((a, b) => b.z - a.z); const spots = ocean.u.uSpots.value;
    for (let i = 0; i < spots.length; i++) { const o = near[i]; if (o) spots[i].set(o.x, o.z, SPECS[o.kind].foam, Math.min(1, o.age)); else spots[i].set(0, 999, 1, 0); }
    this.bits.forEach((b, i) => {
      if (b.t > 0) { b.t -= dt; b.v.y -= 25 * dt; b.p.addScaledVector(b.v, dt); b.p.z += moved; }
      E.set(b.r + b.t * 7, b.t * 9, b.r); S.setScalar(b.t > 0 ? b.s : 0); this.shards.setMatrixAt(i, M.compose(b.p, Q.setFromEuler(E), S));
    });
    this.shards.instanceMatrix.needsUpdate = true;
  }
}
/** Overlap test between a player and an item. Exported for tests. */
export function hitTest(i: Pick<Item, 'kind' | 'x' | 'z' | 'y'>, px: number, py: number, diving: boolean): 'none' | 'glance' | 'direct' {
  const s = SPECS[i.kind], dx = Math.abs(i.x - px); if (Math.abs(i.z) > s.hz + 0.5 || dx > s.hx + 0.3) return 'none';
  const feet = py - i.y; if (feet > s.top) return 'none';
  if (diving ? s.bot > -0.7 : feet + 1.7 < s.bot) return 'none';
  return dx > s.hx * 0.62 ? 'glance' : 'direct';
}
