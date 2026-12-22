import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** What a vertex is made of. `code` drives behaviour in the kit shader. */
export interface Mat { c: string; r?: number; m?: number; e?: number; code?: number }
export const CODE = { plain: 0, paint: 1, brake: 2, blinkL: 3, blinkR: 4, red: 5, blue: 6, head: 7, window: 8, hazard: 9, hover: 10, amber: 11, stone: 12, nightOnly: 13, leaf: 14, run: 15 } as const;

/** Assembles props and vehicles from simple solids into one geometry per kind, so each kind is a single draw call. */
export class Build {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, m: Mat, crease = 0): this {
    g = g.index ? g.toNonIndexed() : g; if (crease) g = toCreasedNormals(g, crease); else if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, col = new THREE.Color(m.c), a = new Float32Array(n * 3), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { a.set([col.r, col.g, col.b], i * 3); b.set([m.r ?? 0.6, m.m ?? 0, m.e ?? 0, m.code ?? 0], i * 4); }
    g.setAttribute('aCol', new THREE.BufferAttribute(a, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(b, 4)); this.parts.push(g); return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, m: Mat, ry = 0, rx = 0, rz = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); return this.add(g.translate(x, y, z), m); }
  /** Cylinder along an axis. */
  cyl(r0: number, r1: number, len: number, axis: 'x' | 'y' | 'z', x: number, y: number, z: number, m: Mat, seg = 12, open = false) { const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, open); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); return this.add(g.translate(x, y, z), m); }
  /** A skin through cross-sections along z: [z, halfWidthBottom, halfWidthTop, yBottom, yTop]. Corners are rounded. */
  loft(sec: [number, number, number, number, number][], m: Mat, round = 0.12, crease = 0.7) {
    const ring = ([z, wb, wt, y0, y1]: number[]) => { const h = y1 - y0, r = Math.min(round, h * 0.45), p: number[][] = []; p.push([-wb + r, y0, z], [wb - r, y0, z], [wb, y0 + r, z], [(wb + wt) / 2 + 0.02, y0 + h * 0.55, z], [wt, y1 - r, z], [wt - r * 1.3, y1, z], [-wt + r * 1.3, y1, z], [-wt, y1 - r, z], [-(wb + wt) / 2 - 0.02, y0 + h * 0.55, z], [-wb, y0 + r, z]); return p; };
    const rings = sec.map(ring), v: number[] = [], n = rings[0].length, quad = (a: number[], b: number[], c: number[], d: number[]) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; quad(rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]); }
    for (const r of [rings[0], rings[rings.length - 1]]) for (let j = 1; j < n - 1; j++) v.push(...r[0], ...r[j], ...r[j + 1]); // drawn double-sided, so winding is free
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return this.add(g, m, crease);
  }
  wheels(track: number, zs: number[], r: number, w = 0.3) { for (const z of zs) for (const s of [-1, 1]) { this.cyl(r, r, w, 'x', s * track, r, z, { c: '#050506', r: 0.85 }, 16); this.cyl(r * 0.62, r * 0.62, 0.02, 'x', s * (track + w / 2 + 0.005), r, z, { c: '#7f8894', r: 0.3, m: 0.9 }, 10); } return this; }
  geometry(): THREE.BufferGeometry { const g = mergeGeometries(this.parts)!; g.computeBoundingSphere(); return g; }
}
