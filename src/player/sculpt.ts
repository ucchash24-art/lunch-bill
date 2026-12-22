import * as THREE from 'three';

/** Signed-distance sculpting: blend simple volumes into one smooth surface, then mesh it once at load. */
export type P3 = [number, number, number];
export interface Blob { a: P3; b: P3; ra: number; rb: number; k: number; cut?: boolean; squash?: P3 }

/** Tapered capsule from a to b. `k` is how softly it melts into what came before; `cut` carves instead of adding. */
export const cone = (a: P3, b: P3, ra: number, rb: number, k = 0.03, o: Partial<Blob> = {}): Blob => ({ a, b, ra, rb, k, ...o });
/** Ellipsoid */
export const ball = (c: P3, r: P3, k = 0.03, o: Partial<Blob> = {}): Blob => { const m = Math.min(...r); return { a: c, b: c, ra: m, rb: m, k, squash: [m / r[0], m / r[1], m / r[2]], ...o }; };

function one(s: Blob, x: number, y: number, z: number) {
  const q = s.squash; let px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2];
  if (q) { px *= q[0]; py *= q[1]; pz *= q[2]; }
  const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], l = bx * bx + by * by + bz * bz;
  const t = l > 0 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / l)) : 0;
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (s.ra + (s.rb - s.ra) * t);
}
export function field(blobs: Blob[]) {
  return (x: number, y: number, z: number) => {
    let d = 1e3;
    for (const s of blobs) {
      const e = one(s, x, y, z);
      if (s.cut) { const h = Math.max(s.k - Math.abs(d + e), 0) / s.k; d = Math.max(d, -e) + h * h * s.k * 0.25; }
      else { const h = Math.max(s.k - Math.abs(d - e), 0) / s.k; d = Math.min(d, e) - h * h * s.k * 0.25; }
    }
    return d;
  };
}

/** Naive surface nets, with vertices then snapped onto the true surface */
export function sculpt(f: (x: number, y: number, z: number) => number, lo: P3, hi: P3, cell: number) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n, v = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const d = v[at(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    // far from the surface: the next few samples cannot cross it
    if (d > cell * 4) { const skip = Math.min(nx - 1 - i, Math.floor((d / cell) * 0.45)); for (let s = 1; s <= skip; s++) v[at(i + s, j, k)] = d; i += skip; }
  }
  const id = new Int32Array(v.length).fill(-1), pos: number[] = [], idx: number[] = [], C = [0, 1, 2, 3, 4, 5, 6, 7].map(c => [c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0, x = 0, y = 0, z = 0;
    for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) {
      if (c & b) continue; const p = C[c], q = C[c | b], a0 = v[at(i + p[0], j + p[1], k + p[2])], a1 = v[at(i + q[0], j + q[1], k + q[2])];
      if (a0 < 0 === a1 < 0) continue; const t = a0 / (a0 - a1); m++; x += p[0] + (q[0] - p[0]) * t; y += p[1] + (q[1] - p[1]) * t; z += p[2] + (q[2] - p[2]) * t;
    }
    if (m) { id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell); }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const nor: number[] = [], e = cell * 0.4;
  for (let i = 0; i < pos.length; i += 3) for (let pass = 0; pass < 3; pass++) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1;
    if (pass === 2) { nor.push(gx / l, gy / l, gz / l); break; }
    const d = Math.max(-cell, Math.min(cell, f(x, y, z))) * 0.8; pos[i] -= (gx / l) * d; pos[i + 1] -= (gy / l) * d; pos[i + 2] -= (gz / l) * d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
