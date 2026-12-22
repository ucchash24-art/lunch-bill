/**
 * Arena collision. Every solid is an analytic signed-distance primitive; a 3D hash grid makes
 * queries local. Sphere collision, wall sliding, raycasts, AI avoidance and camera occlusion all
 * use the same `sdf(p)` query, on both client and server.
 */
import { type V3, v3, clamp } from '../core/math';

export type Shape = 'box' | 'cyl' | 'tube' | 'torus' | 'ell';
export interface Solid {
  shape: Shape;
  p: V3;
  /** box: half extents. cyl: x=radius y=half height. tube (axis local z): x=radius y=thickness z=half length.
   *  torus (axis local z): x=major y=minor. ell: radii. */
  s: V3;
  yaw: number;
  tilt: number;
  /** Visual recipe used by the renderer; ignored by the sim. */
  style: string;
  seed: number;
  /** cached trig */ cy: number; sy: number; ct: number; st: number;
  br: number;
}

export const solid = (shape: Shape, p: V3, s: V3, style: string, yaw = 0, tilt = 0, seed = 1): Solid => {
  const br = shape === 'box' ? Math.hypot(s.x, s.y, s.z) : shape === 'cyl' ? Math.hypot(s.x, s.y)
    : shape === 'tube' ? Math.hypot(s.x + s.y, s.z) : shape === 'torus' ? s.x + s.y : Math.max(s.x, s.y, s.z);
  return { shape, p, s, style, yaw, tilt, seed, cy: Math.cos(yaw), sy: Math.sin(yaw), ct: Math.cos(tilt), st: Math.sin(tilt), br };
};

/** World -> local. Matches Three's Euler(tilt, -yaw, 0, 'YXZ'). */
const L = v3();
const toLocal = (s: Solid, p: V3): V3 => {
  const dx = p.x - s.p.x, dy = p.y - s.p.y, dz = p.z - s.p.z;
  const x = dx * s.cy + dz * s.sy, z = -dx * s.sy + dz * s.cy;
  L.x = x; L.y = dy * s.ct + z * s.st; L.z = -dy * s.st + z * s.ct;
  return L;
};

export const solidDist = (s: Solid, p: V3): number => {
  const l = toLocal(s, p);
  switch (s.shape) {
    case 'box': {
      const qx = Math.abs(l.x) - s.s.x, qy = Math.abs(l.y) - s.s.y, qz = Math.abs(l.z) - s.s.z;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
    }
    case 'cyl': {
      const qr = Math.hypot(l.x, l.z) - s.s.x, qy = Math.abs(l.y) - s.s.y;
      return Math.hypot(Math.max(qr, 0), Math.max(qy, 0)) + Math.min(Math.max(qr, qy), 0);
    }
    case 'tube': {
      const qr = Math.abs(Math.hypot(l.x, l.y) - s.s.x) - s.s.y, qz = Math.abs(l.z) - s.s.z;
      return Math.hypot(Math.max(qr, 0), Math.max(qz, 0)) + Math.min(Math.max(qr, qz), 0);
    }
    case 'torus':
      return Math.hypot(Math.hypot(l.x, l.y) - s.s.x, l.z) - s.s.y;
    case 'ell': {
      const k0 = Math.hypot(l.x / s.s.x, l.y / s.s.y, l.z / s.s.z);
      const k1 = Math.hypot(l.x / (s.s.x * s.s.x), l.y / (s.s.y * s.s.y), l.z / (s.s.z * s.s.z));
      return k1 < 1e-6 ? -Math.min(s.s.x, s.s.y, s.s.z) : (k0 * (k0 - 1)) / k1;
    }
  }
};

const CELL = 16, MARGIN = 10;
const key = (x: number, y: number, z: number): number => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);

export class CollisionField {
  private grid = new Map<number, Solid[]>();
  constructor(public solids: Solid[]) {
    for (const s of solids) {
      const r = s.br + MARGIN;
      const lo = [s.p.x - r, s.p.y - r, s.p.z - r].map(v => Math.floor(v / CELL));
      const hi = [s.p.x + r, s.p.y + r, s.p.z + r].map(v => Math.floor(v / CELL));
      for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
        const c = v3((x + 0.5) * CELL, (y + 0.5) * CELL, (z + 0.5) * CELL);
        // conservative reject: the cell's circumscribed sphere plus the query margin
        if (solidDist(s, c) > CELL * 0.87 + MARGIN && s.shape !== 'ell') continue;
        const k = key(x, y, z), a = this.grid.get(k);
        if (a) a.push(s); else this.grid.set(k, [s]);
      }
    }
  }
  /** Signed distance to the closest solid, saturating at MARGIN. */
  sdf(p: V3): number {
    const a = this.grid.get(key(Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(p.z / CELL)));
    let d = MARGIN;
    if (a) for (let i = 0; i < a.length; i++) { const e = solidDist(a[i]!, p); if (e < d) d = e; }
    return d;
  }
  normal(p: V3): V3 {
    const e = 0.08, q = v3(p.x, p.y, p.z);
    q.x = p.x + e; const x1 = this.sdf(q); q.x = p.x - e; const x0 = this.sdf(q); q.x = p.x;
    q.y = p.y + e; const y1 = this.sdf(q); q.y = p.y - e; const y0 = this.sdf(q); q.y = p.y;
    q.z = p.z + e; const z1 = this.sdf(q); q.z = p.z - e; const z0 = this.sdf(q);
    const x = x1 - x0, y = y1 - y0, z = z1 - z0, l = Math.hypot(x, y, z);
    return l > 1e-6 ? v3(x / l, y / l, z / l) : v3(0, 1, 0);
  }
  /** Sphere-traced ray with radius; returns distance to hit, or `max` when clear. */
  ray(from: V3, dir: V3, max: number, r = 0): number {
    let t = 0;
    const p = v3();
    for (let i = 0; i < 96 && t < max; i++) {
      p.x = from.x + dir.x * t; p.y = from.y + dir.y * t; p.z = from.z + dir.z * t;
      const d = this.sdf(p) - r;
      if (d < 0.05) return t;
      t += Math.max(d * 0.95, 0.12);
    }
    return Math.min(t, max);
  }
  clear(a: V3, b: V3, r = 0): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return true;
    return this.ray(a, { x: dx / l, y: dy / l, z: dz / l }, l, r) >= l - 0.01;
  }
  /** Push a sphere out of geometry. Returns the contact normal or null. */
  resolve(p: V3, r: number): V3 | null {
    let n: V3 | null = null;
    for (let i = 0; i < 3; i++) {
      const d = this.sdf(p) - r;
      if (d >= 0) break;
      n = this.normal(p);
      const push = clamp(-d, 0, 4);
      p.x += n.x * push; p.y += n.y * push; p.z += n.z * push;
    }
    return n;
  }
}
