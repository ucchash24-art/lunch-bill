/** Minimal allocation-light vector maths shared by the simulation (client AND server). No DOM / Three.js here. */
export interface V3 { x: number; y: number; z: number }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (o: V3, a: V3): V3 => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const clone = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
/** o += a * s (in place) */
export const addTo = (o: V3, a: V3, s = 1): V3 => { o.x += a.x * s; o.y += a.y * s; o.z += a.z * s; return o; };
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const norm = (a: V3): V3 => { const l = len(a); return l > 1e-6 ? mul(a, 1 / l) : v3(0, 0, -1); };
export const mix3 = (a: V3, b: V3, t: number): V3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const wrap = (a: number): number => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
/** Frame-rate independent smoothing factor. */
export const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
export const smooth = (t: number): number => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Heading convention: yaw 0 looks down -Z, positive yaw turns right (+X), positive pitch climbs. */
export const dirOf = (yaw: number, pitch: number): V3 => {
  const c = Math.cos(pitch);
  return { x: Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
};
export const yawOf = (d: V3): number => Math.atan2(d.x, -d.z);
export const pitchOf = (d: V3): number => Math.atan2(d.y, Math.hypot(d.x, d.z));
export const rightOf = (yaw: number): V3 => ({ x: Math.cos(yaw), y: 0, z: Math.sin(yaw) });

/** Small fast seeded RNG (mulberry32) so matches, arenas and bakes are reproducible. */
export class Rng {
  constructor(public s: number) {}
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(a: number, b: number): number { return Math.floor(this.range(a, b + 1)); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]!; }
  chance(p: number): boolean { return this.next() < p; }
  unit(): V3 {
    const y = this.range(-1, 1), a = this.range(0, TAU), r = Math.sqrt(1 - y * y);
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
  }
}

/** Closest approach of segment a->b to point p: returns distance. */
export const segDist = (a: V3, b: V3, p: V3): number => {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 > 1e-9 ? clamp(dot(sub(p, a), ab) / l2, 0, 1) : 0;
  return Math.hypot(a.x + ab.x * t - p.x, a.y + ab.y * t - p.y, a.z + ab.z * t - p.z);
};
