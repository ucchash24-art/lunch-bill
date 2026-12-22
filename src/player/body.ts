import * as THREE from 'three';
import { ball, cone, field, sculpt, type Blob, type P3 } from './sculpt';

/** The surfer's anatomy in a neutral A-pose. Faces +x, +y up; `s` is -1 for the leading (left) side, +1 for the trailing side. */
export const THIGH = 0.45, SHIN = 0.44, UPPER = 0.3, FORE = 0.27;
const mul = (a: P3, d: P3, k: number): P3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
export const REST = (() => {
  const side = (s: number) => {
    const hip: P3 = [0, 0.83, s * 0.085], ld: P3 = [0, -0.985, s * 0.1726], sh: P3 = [0, 1.255, s * 0.175], ad: P3 = [0, -Math.SQRT1_2, s * Math.SQRT1_2];
    return { hip, knee: mul(hip, ld, THIGH), ankle: mul(hip, ld, THIGH + SHIN), sh, elbow: mul(sh, ad, UPPER), wrist: mul(sh, ad, UPPER + FORE), ld, ad };
  };
  return { pelvis: [0, 0.86, 0] as P3, chest: [0, 1.33, 0] as P3, side: [side(-1), side(1)] };
})();
export const BONES = ['pelvis', 'chest', 'thigh0', 'shin0', 'upper0', 'fore0', 'thigh1', 'shin1', 'upper1', 'fore1'] as const;

function suitBlobs(): Blob[] {
  const B: Blob[] = [
    cone([0, 0.86, -0.055], [0, 0.86, 0.055], 0.1, 0.1), cone([0.005, 0.93, -0.03], [0.005, 1.06, -0.035], 0.098, 0.096, 0.06), cone([0.005, 0.93, 0.03], [0.005, 1.06, 0.035], 0.098, 0.096, 0.06),
    cone([0, 1.09, -0.05], [-0.005, 1.22, -0.075], 0.1, 0.103, 0.06), cone([0, 1.09, 0.05], [-0.005, 1.22, 0.075], 0.1, 0.103, 0.06), cone([-0.005, 1.3, 0], [0.012, 1.372, 0], 0.064, 0.058, 0.05),
  ];
  for (const s of [-1, 1]) {
    const r = REST.side[s < 0 ? 0 : 1], L = (k: number, x = 0, z = 0): P3 => { const p = mul(r.hip, r.ld, k); return [p[0] + x, p[1], p[2] + z]; }, A = (k: number, x = 0): P3 => { const p = mul(r.sh, r.ad, k); return [p[0] + x, p[1], p[2]]; };
    B.push(
      ball([-0.058, 0.825, s * 0.062], [0.078, 0.088, 0.076], 0.05), // glute
      ball([0.062, 1.205, s * 0.066], [0.052, 0.06, 0.074], 0.045), ball([-0.055, 1.18, s * 0.085], [0.055, 0.11, 0.07], 0.05), // pec, lat
      cone([-0.012, 1.34, s * 0.02], [-0.012, 1.275, s * 0.15], 0.042, 0.05, 0.05), ball([0, 1.246, s * 0.186], [0.063, 0.062, 0.058], 0.045), // trapezius, deltoid
      cone(A(0.02), A(UPPER), 0.05, 0.041, 0.04), ball(A(0.15, 0.014), [0.041, 0.07, 0.041], 0.03), ball(A(0.13, -0.017), [0.04, 0.075, 0.04], 0.03),
      cone(A(UPPER), A(UPPER + FORE - 0.012), 0.042, 0.03, 0.03), ball(A(UPPER + 0.07, 0.006), [0.043, 0.062, 0.043], 0.03),
      cone(L(0), L(THIGH), 0.086, 0.055, 0.045), ball(L(0.17, 0.026), [0.07, 0.15, 0.072], 0.05), ball(L(0.2, -0.026), [0.062, 0.14, 0.064], 0.05), // thigh, quad, hamstring
      ball(L(THIGH, 0.022), [0.041, 0.05, 0.043], 0.03), cone(L(THIGH), L(THIGH + SHIN - 0.02), 0.052, 0.036, 0.04), ball(L(THIGH + 0.13, -0.026), [0.047, 0.1, 0.05], 0.04), // knee, shin, calf
    );
  }
  return B;
}

/** Wetsuit with skin weights: each vertex follows its nearest bone and blends across the joint to that bone's neighbours */
export function suitGeometry(cell: number) {
  const g = sculpt(field(suitBlobs()), [-0.19, -0.11, -0.65], [0.17, 1.47, 0.65], cell);
  const [l, r] = REST.side, seg: [P3, P3, number][] = [[[0, 0.8, 0], [0, 0.98, 0], 0.1], [[0, 1.1, 0], [0, 1.36, 0], 0.12]];
  for (const q of [l, r]) seg.push([q.hip, q.knee, 0.075], [q.knee, q.ankle, 0.045], [q.sh, q.elbow, 0.045], [q.elbow, q.wrist, 0.035]);
  const near: number[][] = [[1, 2, 6], [0, 4, 8], [0, 3, 6], [2], [1, 5], [4], [0, 7, 2], [6], [1, 9], [8]];
  const p = g.getAttribute('position'), si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4), sigma = [0.17, 0.17, 0.08, 0.07, 0.07, 0.06, 0.08, 0.07, 0.07, 0.06];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = seg.map(([a, b, rad]) => one(a, b, rad, x, y, z)); let n = 0; for (let b = 1; b < 10; b++) if (d[b] < d[n]) n = b;
    const w: [number, number][] = [[n, 1]]; for (const b of near[n]) { const k = Math.max(0, 1 - (d[b] - d[n]) / Math.max(sigma[b], sigma[n])); if (k > 0) w.push([b, k * k]); }
    const sum = w.reduce((a, q) => a + q[1], 0); w.slice(0, 4).forEach(([b, k], j) => { si[i * 4 + j] = b; sw[i * 4 + j] = k / sum; });
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); return g;
}
function one(a: P3, b: P3, r: number, x: number, y: number, z: number) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - r;
}

/** Head looks along -z, origin at the middle of the skull */
export function headGeometry() {
  const B: Blob[] = [ball([0, 0.022, 0.014], [0.076, 0.09, 0.095], 0.03), ball([0, -0.045, -0.03], [0.054, 0.056, 0.06], 0.05), ball([0, -0.083, -0.066], [0.021, 0.016, 0.018], 0.035), cone([0, -0.045, 0.02], [0, -0.085, 0.026], 0.045, 0.044, 0.04),
    cone([-0.032, 0.026, -0.076], [0.032, 0.026, -0.076], 0.013, 0.013, 0.025), cone([0, 0.012, -0.085], [0, -0.022, -0.105], 0.008, 0.0125, 0.02), ball([0, -0.054, -0.083], [0.021, 0.0075, 0.009], 0.012)];
  for (const s of [-1, 1]) B.push(ball([s * 0.04, -0.016, -0.06], [0.022, 0.018, 0.02], 0.03), ball([s * 0.077, -0.004, 0.012], [0.009, 0.027, 0.017], 0.012), ball([s * 0.03, 0.004, -0.092], [0.016, 0.0085, 0.012], 0.012, { cut: true }));
  return sculpt(field(B), [-0.11, -0.16, -0.14], [0.11, 0.135, 0.13], 0.0065);
}
/** Swept-back wet hair, sculpted as overlapping locks */
export function hairGeometry() {
  const B: Blob[] = [ball([0, 0.034, 0.026], [0.084, 0.09, 0.098], 0.02), ball([0, -0.055, -0.075], [0.075, 0.095, 0.07], 0.02, { cut: true })];
  for (let i = 0; i < 17; i++) { const a = (i / 16 - 0.5) * 2.5, x = Math.sin(a) * 0.072, y = 0.03 + Math.cos(a) * 0.082, j = Math.sin(i * 12.9) * 0.008; B.push(cone([x * 0.86, y * 0.86 + 0.012 + j, -0.062 + Math.abs(a) * 0.022], [x * 1.02, y + j * 0.4, 0.03], 0.014, 0.017, 0.012), cone([x * 1.02, y + j * 0.4, 0.03], [x * 0.25, 0.028, 0.122], 0.016, 0.012, 0.012)); }
  B.push(ball([0, 0.026, 0.126], [0.024, 0.024, 0.02], 0.016));
  return sculpt(field(B), [-0.12, -0.11, -0.11], [0.12, 0.16, 0.17], 0.0065);
}
/** Hand hangs along -y from the wrist, palm towards -x, thumb forward for side `s` */
export function handGeometry(s: number) {
  const B: Blob[] = [cone([0, 0.03, 0], [0, -0.02, 0], 0.027, 0.024, 0.01), ball([0, -0.052, 0], [0.036, 0.04, 0.017], 0.02)];
  for (let i = 0; i < 4; i++) { const x = -0.026 + i * 0.0175, l = [0.052, 0.064, 0.068, 0.06][i], z = -s * 0.008; B.push(cone([x, -0.082, 0], [x * 1.25, -0.082 - l * 0.55, z], 0.0098, 0.0088, 0.008), cone([x * 1.25, -0.082 - l * 0.55, z], [x * 1.3, -0.08 - l, z * 3], 0.0088, 0.0072, 0.004)); }
  B.push(cone([0.022, -0.03, 0], [0.05, -0.066, -s * 0.008], 0.013, 0.0105, 0.014), cone([0.05, -0.066, -s * 0.008], [0.056, -0.094, -s * 0.014], 0.0105, 0.0082, 0.004));
  return sculpt(field(B), [-0.055, -0.17, -0.05], [0.085, 0.07, 0.05], 0.0052);
}
/** Bare foot, toes along +x, ankle at the origin, sole at y = -0.072 */
export function footGeometry(s: number) {
  const B: Blob[] = [cone([-0.004, 0.06, 0], [0, -0.015, 0], 0.035, 0.034, 0.02), ball([-0.03, -0.044, 0], [0.034, 0.028, 0.029], 0.03), cone([0.01, -0.026, 0], [0.1, -0.052, 0], 0.031, 0.021, 0.04), ball([0.1, -0.054, 0], [0.042, 0.018, 0.04], 0.03)];
  for (let i = 0; i < 5; i++) { const z = s * (-0.029 + i * 0.0148); B.push(cone([0.12, -0.059, z], [0.158 - i * 0.0075, -0.062, z * 1.1], i ? 0.0095 : 0.0125, i ? 0.0085 : 0.0115, 0.008)); }
  return sculpt(field(B), [-0.08, -0.085, -0.06], [0.185, 0.1, 0.06], 0.0065);
}
