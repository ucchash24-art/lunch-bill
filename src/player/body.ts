import * as THREE from 'three';
import { ball, cone, sculpt, type Blob, type P3 } from './sculpt';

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
    cone([0, 1.09, -0.05], [-0.005, 1.22, -0.075], 0.1, 0.103, 0.06), cone([0, 1.09, 0.05], [-0.005, 1.22, 0.075], 0.1, 0.103, 0.06), cone([-0.005, 1.3, 0], [0.012, 1.385, 0], 0.064, 0.058, 0.05),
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
  B.push(cone([0.014, 1.4, 0], [0.026, 1.56, 0], 0.041, 0.041, 0.014, { cut: true })); // collar opening
  return B;
}

/** Wetsuit with skin weights: each vertex follows its nearest bone and blends across the joint to that bone's neighbours */
export function suitGeometry(cell: number) {
  const g = sculpt(suitBlobs(), [-0.19, -0.11, -0.65], [0.17, 1.47, 0.65], cell);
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

/** Eyeballs sit in real lids, so the gaze reads as relaxed instead of startled */
export const EYE = { x: 0.0305, y: 0.004, z: -0.0705, r: 0.0122 };
/** Head looks along -z, origin at the middle of the skull */
export function headGeometry(cell: number) {
  const B: Blob[] = [
    ball([0, 0.026, 0.016], [0.0735, 0.086, 0.093], 0.03), ball([0, -0.026, -0.03], [0.058, 0.066, 0.056], 0.045), // skull, face
    cone([0, -0.045, 0.022], [0, -0.1, 0.03], 0.045, 0.045, 0.03), ball([0, -0.091, -0.066], [0.02, 0.014, 0.0145], 0.03), // neck, chin
    cone([-0.03, 0.044, -0.07], [0.03, 0.044, -0.07], 0.012, 0.012, 0.03), // forehead
  ];
  for (const s of [-1, 1]) B.push(
    cone([s * 0.054, -0.048, 0.004], [s * 0.017, -0.089, -0.058], 0.013, 0.012, 0.035), // jaw
    cone([s * 0.013, 0.0235, -0.0845], [s * 0.043, 0.0245, -0.068], 0.0068, 0.0055, 0.018), // brow ridge
    ball([s * 0.045, -0.02, -0.057], [0.018, 0.0125, 0.0185], 0.026), // cheekbone
    ball([s * 0.0305, 0.003, -0.0925], [0.0185, 0.0125, 0.0145], 0.014, { cut: true }), // socket
  );
  B.push(cone([0, 0.014, -0.0835], [0, -0.014, -0.0985], 0.0052, 0.0078, 0.014), ball([0, -0.0205, -0.1005], [0.0092, 0.0082, 0.009], 0.009)); // nose
  B.push(cone([0, -0.034, -0.086], [0, -0.068, -0.082], 0.012, 0.01, 0.02)); // muzzle under the lips
  for (const s of [-1, 1]) {
    const e = EYE;
    B.push(
      ball([s * 0.0098, -0.0235, -0.0915], [0.0062, 0.0056, 0.0085], 0.006), // nostril
      cone([s * 0.0205, -0.0555, -0.0815], [s * 0.004, -0.0512, -0.0945], 0.0026, 0.0044, 0.005), cone([s * 0.019, -0.0565, -0.0815], [s * 0.002, -0.0612, -0.0925], 0.0028, 0.0056, 0.0045), // lips
      ball([s * e.x, e.y, e.z], [0.0149, 0.0149, 0.0149], 0.0045), ball([s * (e.x + 0.0008), e.y - 0.0008, e.z - 0.0135], [0.0126, 0.005, 0.0095], 0.0018, { cut: true }), // lids, opening
      ball([s * 0.0775, -0.002, 0.012], [0.0068, 0.029, 0.0175], 0.008), ball([s * 0.0755, -0.026, 0.003], [0.006, 0.0085, 0.008], 0.008), ball([s * 0.0865, 0, 0.009], [0.0062, 0.0165, 0.0092], 0.005, { cut: true }), // ear
    );
  }
  return sculpt(B, [-0.1, -0.15, -0.125], [0.1, 0.13, 0.125], cell);
}
const KNOT: P3 = [0, 0.03, 0.122];
/** Wet hair pulled back into a knot: a thin cap with many overlapping locks */
export function hairGeometry(cell: number) {
  const B: Blob[] = [ball([0, 0.0315, 0.0215], [0.0785, 0.0865, 0.0935], 0.02), ball([0, -0.042, -0.088], [0.088, 0.103, 0.078], 0.012, { cut: true }), ball([0, -0.1, 0.02], [0.12, 0.068, 0.085], 0.02, { cut: true })];
  const on = (a: number, t: number, lift: number): P3 => { // t 0 at the hairline, 1 at the knot
    const f = -1.02 + 0.42 * Math.abs(a) / 1.9 + t * (2.45 - 0.42 * Math.abs(a) / 1.9), w = Math.cos(Math.max(-1.5, Math.min(1.5, f - 0.12))) ** 0.8, k = 1 + lift;
    return [Math.sin(a) * 0.078 * w * k, 0.0315 + Math.cos(a) * 0.086 * w * k * (1 - 0.1 * t), 0.0215 + Math.sin(Math.min(1.45, f)) * 0.094 * k];
  };
  for (let i = 0; i < 34; i++) {
    const a = ((i + 0.5) / 34 - 0.5) * 3.9, j = Math.sin(i * 12.99) * 0.5, r = 0.0062 + 0.0018 * Math.sin(i * 7.7), s0 = 0.03 + 0.05 * (j + 0.5), P = [s0, 0.3, 0.58, 0.82].map((t, n) => on(a * (1 - 0.2 * t) + j * 0.05 * n, t, -0.02 + 0.018 * j)); P.push(KNOT);
    for (let n = 0; n < 4; n++) B.push(cone(P[n], P[n + 1], n ? r : r * 0.45, n === 3 ? r * 0.8 : r, 0.0045));
  }
  B.push(ball(KNOT, [0.018, 0.018, 0.014], 0.008)); return sculpt(B, [-0.11, -0.09, -0.1], [0.11, 0.145, 0.155], cell);
}
/** Loose strands the wind and salt have pulled free */
export function flyaways() {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], r = (i: number) => { const x = Math.sin(i * 91.7) * 4375.5; return x - Math.floor(x); };
  for (let i = 0; i < 20; i++) {
    const a = (r(i) - 0.5) * 3.7, w = 0.0007 + r(i + 9) * 0.0004, len = 0.05 + r(i + 5) * 0.06, y0 = 0.0315 + Math.cos(a) * 0.087, x0 = Math.sin(a) * 0.08, z0 = -0.045 + 0.02 * Math.abs(a) + r(i + 2) * 0.09, base = pos.length / 3, side = Math.sign(a) || 1;
    for (let n = 0; n <= 6; n++) { const t = n / 6, o = t * t * (0.014 + 0.02 * r(i + 3)), q = [x0 * (1 + o * 9) + side * o * 0.5, y0 + o * Math.cos(a) * 0.8 - t * t * (0.02 + 0.02 * r(i + 4)), z0 + t * len], k = w * (1 - 0.85 * t); for (let m = 0; m < 3; m++) { const b = m * 2.094; pos.push(q[0] + Math.cos(b) * k, q[1] + Math.sin(b) * k, q[2]); nor.push(Math.cos(b), Math.sin(b), 0); } if (n < 6) for (let m = 0; m < 3; m++) { const A = base + n * 3 + m, C = base + n * 3 + ((m + 1) % 3); idx.push(A, A + 3, C, C, A + 3, C + 3); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
/** One mesh per eye, coloured in rings around the gaze */
export function eyeGeometry() {
  const g = new THREE.SphereGeometry(EYE.r - 0.0003, 28, 40).rotateX(-Math.PI / 2), p = g.getAttribute('position'), c = new Float32Array(p.count * 3), S = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) { const a = Math.acos(Math.max(-1, Math.min(1, -p.getZ(i) / (EYE.r - 0.0003)))), iris = S(0.53, 0.46, a), pupil = S(0.23, 0.18, a), rim = S(0.36, 0.5, a), spoke = 0.8 + 0.2 * Math.sin(Math.atan2(p.getY(i), p.getX(i)) * 14); const w = [0.3, 0.275, 0.26], b = [0.04, 0.021, 0.01]; for (let n = 0; n < 3; n++) c[i * 3 + n] = (w[n] * (1 - iris) + b[n] * spoke * (1 - 0.75 * rim) * iris) * (1 - 0.95 * pupil); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
/** Hand hangs along -y from the wrist, palm towards -x, thumb forward for side `s` */
export function handGeometry(s: number, cell: number) {
  const B: Blob[] = [cone([0, 0.03, 0], [0, -0.02, 0], 0.027, 0.024, 0.01), ball([0, -0.052, 0], [0.036, 0.04, 0.017], 0.02)];
  for (let i = 0; i < 4; i++) { const x = -0.026 + i * 0.0175, l = [0.052, 0.064, 0.068, 0.06][i], z = -s * 0.008; B.push(cone([x, -0.082, 0], [x * 1.25, -0.082 - l * 0.55, z], 0.0098, 0.0088, 0.008), cone([x * 1.25, -0.082 - l * 0.55, z], [x * 1.3, -0.08 - l, z * 3], 0.0088, 0.0072, 0.004)); }
  B.push(cone([0.022, -0.03, 0], [0.05, -0.066, -s * 0.008], 0.013, 0.0105, 0.014), cone([0.05, -0.066, -s * 0.008], [0.056, -0.094, -s * 0.014], 0.0105, 0.0082, 0.004));
  return sculpt(B, [-0.055, -0.17, -0.05], [0.085, 0.07, 0.05], cell);
}
/** Bare foot, toes along +x, ankle at the origin, sole at y = -0.072 */
export function footGeometry(s: number, cell: number) {
  const B: Blob[] = [cone([-0.004, 0.012, 0], [0, -0.015, 0], 0.034, 0.034, 0.02), ball([-0.03, -0.044, 0], [0.034, 0.028, 0.029], 0.03), cone([0.01, -0.026, 0], [0.1, -0.052, 0], 0.031, 0.021, 0.04), ball([0.1, -0.054, 0], [0.042, 0.018, 0.04], 0.03)];
  for (let i = 0; i < 5; i++) { const z = s * (-0.029 + i * 0.0148); B.push(cone([0.12, -0.059, z], [0.158 - i * 0.0075, -0.062, z * 1.1], i ? 0.0095 : 0.0125, i ? 0.0085 : 0.0115, 0.008)); }
  return sculpt(B, [-0.08, -0.085, -0.06], [0.185, 0.1, 0.06], cell);
}
