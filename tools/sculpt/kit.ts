/** SDF sculpting kit: primitives, smooth blending, surface-nets meshing, auto-skinning, AO + edge baking. */
export type P = [number, number, number];
export interface Prim { d: (x: number, y: number, z: number) => number; c: P; br: number; bone: number; mat: number; k: number; rigid: boolean; cut: boolean }
const len = Math.hypot, cl = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class Sculpt {
  prims: Prim[] = [];
  bone = 0; mat = 0; k = 0.03; rigid = false; cut = false; mirrorBone: Record<number, number> = {};
  /** thinnest sheet the current mesh resolution can represent (half thickness); set by mesh() */ minTh = 0.0085;
  set(o: Partial<Pick<Sculpt, 'bone' | 'mat' | 'k' | 'rigid' | 'cut'>>): this { Object.assign(this, o); return this; }
  add(d: Prim['d'], c: P, br: number): this { this.prims.push({ d, c, br, bone: this.bone, mat: this.mat, k: this.k, rigid: this.rigid, cut: this.cut }); return this; }
  /** tapered capsule */
  cone(a: P, b: P, r1: number, r2: number): this {
    const this_ = this;
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1e-9, l = Math.sqrt(l2);
    return this.add((x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = cl((px * bx + py * by + pz * bz) / l2, 0, 1); return len(px - bx * t, py - by * t, pz - bz * t) - Math.max(this_.minTh * 0.75, r1 + (r2 - r1) * t); }, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], l / 2 + Math.max(r1, r2));
  }
  /** multi-segment tapered tube through points [x,y,z,r] */
  tube(pts: [number, number, number, number][]): this { for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i]!, b = pts[i + 1]!; this.cone([a[0], a[1], a[2]], [b[0], b[1], b[2]], a[3], b[3]); } return this; }
  ell(c: P, r: P, rot: P = [0, 0, 0]): this {
    const L = local(c, rot);
    return this.add((x, y, z) => { const [a, b, d] = L(x, y, z), k0 = len(a / r[0], b / r[1], d / r[2]), k1 = len(a / (r[0] * r[0]), b / (r[1] * r[1]), d / (r[2] * r[2])); return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1; }, c, Math.max(...r));
  }
  /** rounded box; `taper` narrows x/z towards +y */
  box(c: P, h: P, round = 0.01, rot: P = [0, 0, 0], taper = 0): this {
    const L = local(c, rot);
    return this.add((x, y, z) => { const [a, b, d] = L(x, y, z), s = 1 - taper * cl((b / h[1] + 1) / 2, 0, 1), qx = Math.abs(a) - h[0] * s + round, qy = Math.abs(b) - h[1] + round, qz = Math.abs(d) - h[2] * s + round; return (len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round) * (taper ? 0.85 : 1); }, c, len(...h));
  }
  torus(c: P, R: number, r: number, rot: P = [0, 0, 0]): this { const L = local(c, rot); return this.add((x, y, z) => { const [a, b, d] = L(x, y, z); return len(len(a, b) - R, d) - r; }, c, R + r); }
  cyl(c: P, r: number, h: number, round = 0.01, rot: P = [0, 0, 0]): this { const L = local(c, rot); return this.add((x, y, z) => { const [a, b, d] = L(x, y, z), qr = len(a, d) - r + round, qy = Math.abs(b) - h + round; return len(Math.max(qr, 0), Math.max(qy, 0)) + Math.min(Math.max(qr, qy), 0) - round; }, c, len(r, h)); }
  /** curved armour plate: an ellipsoidal shell clipped by a box */
  plate(c: P, r: P, th: number, clip: P, cr: P, rot: P = [0, 0, 0]): this {
    const L = local(c, rot), this_ = this;
    return this.add((x, y, z) => { const [a, b, d] = L(x, y, z), k0 = len(a / r[0], b / r[1], d / r[2]), k1 = len(a / (r[0] * r[0]), b / (r[1] * r[1]), d / (r[2] * r[2])) || 1e-6, e = Math.abs((k0 * (k0 - 1)) / k1) - Math.max(th, this_.minTh); const qx = Math.abs(a - clip[0]) - cr[0], qy = Math.abs(b - clip[1]) - cr[1], qz = Math.abs(d - clip[2]) - cr[2]; return Math.max(e, Math.max(qx, qy, qz)); }, c, Math.max(...r) + th);
  }
  /** flat blade / fin through a triangle-ish profile: a -> b with width at the root, sharp at the tip */
  blade(a: P, b: P, w: number, th: number, up: P): this {
    const this_ = this, ax: P = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = len(...ax); const f = ax.map(v => v / l) as P; const dt = f[0] * up[0] + f[1] * up[1] + f[2] * up[2]; let u: P = [up[0] - f[0] * dt, up[1] - f[1] * dt, up[2] - f[2] * dt]; const ul = len(...u); u = u.map(v => v / ul) as P; const n: P = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    return this.add((x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = (px * f[0] + py * f[1] + pz * f[2]) / l, q = Math.abs(px * u[0] + py * u[1] + pz * u[2]), m = Math.abs(px * n[0] + py * n[1] + pz * n[2]), tt = cl(t, 0, 1), ww = Math.max(this_.minTh, w * (1 - tt * tt * 0.94)), th2 = Math.max(this_.minTh, th * (1 - tt * 0.8) * (1 - 0.7 * cl(q / (ww + 1e-4), 0, 1))); return Math.max(q - ww, m - th2, (t - 1) * l, -t * l) * 0.8; }, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], l / 2 + w);
  }
  /** run `f` for both sides; s is +1 (right, bones as given) and -1 (left, bones mirrored) */
  both(f: (s: 1 | -1, b: (n: number) => number) => void): this { f(1, n => n); f(-1, n => this.mirrorBone[n] ?? n); return this; }

  eval(x: number, y: number, z: number): number { return this.sample(x, y, z, false).d; }
  sample(x: number, y: number, z: number, full: boolean): { d: number; mat: number; b0: number; b1: number; w: number } {
    let d = 1e3, best = 1e3, mat = 0, bp: Prim | null = null; const near: [number, number][] = [];
    for (const p of this.prims) {
      const far = len(x - p.c[0], y - p.c[1], z - p.c[2]) - p.br;
      if (p.cut) { if (!full && far > -d + p.k) continue; const e = -p.d(x, y, z); if (e > d) d = e; if (e > best) best = e; continue; }
      if (far > d + p.k && far > 0.15) continue;
      const e = p.d(x, y, z);
      if (full) { const eb = e - (p.rigid ? this.minTh * 0.9 : 0); if (eb < best) { best = eb; mat = p.mat; bp = p; } if (!p.rigid) near.push([e, p.bone]); }
      if (p.k > 0) { const h = Math.max(p.k - Math.abs(d - e), 0) / p.k; d = Math.min(d, e) - h * h * p.k * 0.25; } else d = Math.min(d, e);
    }
    if (!full) return { d, mat: 0, b0: 0, b1: 0, w: 1 };
    let b0 = bp?.bone ?? 0, b1 = b0, w = 1;
    if (bp && !bp.rigid) {
      const m = new Map<number, number>(); for (const [e, b] of near) m.set(b, Math.min(m.get(b) ?? 9, e));
      const s = [...m].sort((a, b) => a[1] - b[1]); b0 = s[0]![0]; if (s[1]) { b1 = s[1][0]; const a = Math.exp(-Math.max(0, s[0]![1]) * 26), b = Math.exp(-Math.max(0, s[1][1]) * 26); w = cl(a / (a + b) , 0.5, 1); if (s[1][1] - s[0]![1] > 0.09) w = 1; }
    }
    return { d, mat, b0, b1, w };
  }
}
const local = (c: P, r: P): ((x: number, y: number, z: number) => P) => {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(r[0]), Math.sin(r[0]), Math.cos(r[1]), Math.sin(r[1]), Math.cos(r[2]), Math.sin(r[2])];
  return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; let a = x * cy - z * sy, b = x * sy + z * cy; x = a; z = b; a = y * cx + z * sx; b = -y * sx + z * cx; y = a; z = b; return [x * cz + y * sz, -x * sz + y * cz, z]; };
};

export interface Mesh { pos: number[]; nrm: number[]; mat: number[]; ao: number[]; edge: number[]; b0: number[]; b1: number[]; w: number[]; idx: number[] }

/** Naive surface nets with a coarse skip pass, then SDF-projected vertices for crisp silhouettes. */
export const mesh = (s: Sculpt, lo: P, hi: P, cell: number): Mesh => {
  s.minTh = cell * 0.78;
  const n = [0, 1, 2].map(i => Math.ceil((hi[i]! - lo[i]!) / cell) + 1) as P, [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(9), S = 4, at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const need = new Uint8Array(nx * ny * nz), skip = cell * S * 0.87 + cell * 2 + 0.02;
  for (let k = 0; k < nz; k += S) for (let j = 0; j < ny; j += S) for (let i = 0; i < nx; i += S) {
    const d = s.eval(lo[0] + (i + S / 2) * cell, lo[1] + (j + S / 2) * cell, lo[2] + (k + S / 2) * cell);
    const on = Math.abs(d) < skip * 1.35;
    for (let c = k; c < Math.min(nz, k + S + 1); c++) for (let b = j; b < Math.min(ny, j + S + 1); b++) for (let a = i; a < Math.min(nx, i + S + 1); a++) { const q = at(a, b, c); if (on && !need[q]) { need[q] = 1; F[q] = s.eval(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell); } else if (!need[q]) F[q] = d; }
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), m: Mesh = { pos: [], nrm: [], mat: [], ao: [], edge: [], b0: [], b1: [], w: [], idx: [] };
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map(q => F[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!); let neg = 0; for (const v of c) if (v < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    let x = 0, y = 0, z = 0, cnt = 0;
    for (const [a, b] of E) { const da = c[a]!, db = c[b]!; if (da < 0 === db < 0) continue; const t = da / (da - db); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; cnt++; }
    x = lo[0] + (i + x / cnt) * cell; y = lo[1] + (j + y / cnt) * cell; z = lo[2] + (k + z / cnt) * cell;
    const g = (px: number, py: number, pz: number, e: number): P => { const a = s.eval(px + e, py - e, pz - e), b = s.eval(px - e, py - e, pz + e), c2 = s.eval(px - e, py + e, pz - e), d = s.eval(px + e, py + e, pz + e); const q: P = [a - b - c2 + d, -a - b + c2 + d, -a + b - c2 + d], l = len(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l]; };
    let nn = g(x, y, z, cell * 0.3); const d0 = cl(s.eval(x, y, z), -cell * 0.5, cell * 0.5); x -= nn[0] * d0; y -= nn[1] * d0; z -= nn[2] * d0; nn = g(x, y, z, cell * 0.35);
    let ao = 0; const u = cell * 2.2; for (let q = 1; q <= 5; q++) ao += Math.max(0, q * u - s.eval(x + nn[0] * q * u, y + nn[1] * q * u, z + nn[2] * q * u)) / (q * u) / 5;
    const e2 = cell * 1.6, inn = s.eval(x - nn[0] * e2, y - nn[1] * e2, z - nn[2] * e2), sm = s.sample(x, y, z, true);
    // convexity: at a sharp edge, stepping inwards gains less depth than the step length
    let cv = 0; const t1: P = Math.abs(nn[1]) < 0.9 ? [nn[2], 0, -nn[0]] : [1, 0, 0], tl = len(...t1), tx = t1[0] / tl, tz = t1[2] / tl, bx = nn[1] * tz, by = nn[2] * tx - nn[0] * tz, bz = -nn[1] * tx; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) cv += s.eval(x + (tx * a + bx * b) * e2, y + by * b * e2, z + (tz * a + bz * b) * e2);
    vid[at(i, j, k)] = m.pos.length / 3; m.pos.push(x, y, z); m.nrm.push(...nn); m.mat.push(sm.mat); m.ao.push(cl(1 - ao * 0.85, 0, 1)); m.edge.push(cl(cv / e2 / 1.6, 0, 1)); m.b0.push(sm.b0); m.b1.push(sm.b1); m.w.push(sm.w); void inn;
  }
  const quad = (a: number, b: number, c: number, d: number, f: boolean): void => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) m.idx.push(a, b, c, a, c, d); else m.idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const f = F[at(i, j, k)]! < 0;
    if (f !== F[at(i + 1, j, k)]! < 0) quad(vid[at(i, j - 1, k - 1)]!, vid[at(i, j, k - 1)]!, vid[at(i, j, k)]!, vid[at(i, j - 1, k)]!, f);
    if (f !== F[at(i, j + 1, k)]! < 0) quad(vid[at(i - 1, j, k - 1)]!, vid[at(i - 1, j, k)]!, vid[at(i, j, k)]!, vid[at(i, j, k - 1)]!, f);
    if (f !== F[at(i, j, k + 1)]! < 0) quad(vid[at(i - 1, j - 1, k)]!, vid[at(i, j - 1, k)]!, vid[at(i, j, k)]!, vid[at(i - 1, j, k)]!, f);
  }
  return m;
};

/** Compact binary: u32 headerLen, JSON header, then per-LOD attribute blocks (documented in docs/ARCHITECTURE.md). */
export const pack = (name: string, lods: Mesh[]): Buffer => {
  let ext = 0; for (const l of lods) for (const v of l.pos) ext = Math.max(ext, Math.abs(v));
  const head: { name: string; scale: number; lods: { v: number; i: number; off: number; wide: boolean }[] } = { name, scale: ext / 32767, lods: [] }, parts: Buffer[] = []; let off = 0;
  for (const l of lods) {
    const v = l.pos.length / 3, wide = v > 65535, B = Buffer.alloc((v * 16 + l.idx.length * (wide ? 4 : 2) + 3) & ~3);
    for (let i = 0; i < v; i++) {
      for (let a = 0; a < 3; a++) { B.writeInt16LE(Math.round(l.pos[i * 3 + a]! / head.scale), i * 8 + a * 2); B.writeInt8(Math.round(l.nrm[i * 3 + a]! * 127), v * 8 + i * 4 + a); }
      B.writeUInt8(l.mat[i]!, i * 8 + 6); B.writeUInt8(Math.round(l.ao[i]! * 255), i * 8 + 7); B.writeUInt8(Math.round(l.edge[i]! * 255), v * 8 + i * 4 + 3);
      B.writeUInt8(l.b0[i]!, v * 12 + i * 4); B.writeUInt8(l.b1[i]!, v * 12 + i * 4 + 1); B.writeUInt8(Math.round(l.w[i]! * 255), v * 12 + i * 4 + 2); B.writeUInt8(255 - Math.round(l.w[i]! * 255), v * 12 + i * 4 + 3);
    }
    l.idx.forEach((q, i) => (wide ? B.writeUInt32LE(q, v * 16 + i * 4) : B.writeUInt16LE(q, v * 16 + i * 2)));
    head.lods.push({ v, i: l.idx.length, off, wide }); parts.push(B); off += B.length;
  }
  let j = JSON.stringify(head); while ((j.length + 4) % 4) j += ' ';
  const h = Buffer.alloc(4); h.writeUInt32LE(j.length); return Buffer.concat([h, Buffer.from(j), ...parts]);
};
