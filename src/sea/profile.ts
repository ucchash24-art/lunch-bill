/** Cross-section of the great wave, from smooth swell to collapsed white water, baked to one table that the GPU and the physics share. */
export const PU = 512, PS = 65, U_MIN = -5, U_MAX = 5, STAGES = 4;
// Position along the skin of the wave (in wave heights): back of the wave, over the crest, round the lip, down the face, out to the flat
const U = [-5, -3.6, -2.6, -1.8, -1.2, -0.8, -0.55, -0.38, -0.25, -0.12, 0, 0.15, 0.35, 0.6, 0.9, 1.25, 1.7, 2.3, 3.2, 5];
const SHAPES: [number[], number[]][] = [
  // rolling swell
  [U, [0, 0.05, 0.17, 0.38, 0.58, 0.7, 0.755, 0.775, 0.78, 0.775, 0.76, 0.73, 0.67, 0.57, 0.43, 0.27, 0.12, 0.03, 0, 0]],
  // steep, open face
  [[-5, -3.6, -2.6, -1.8, -1.2, -0.85, -0.62, -0.48, -0.37, -0.27, -0.19, -0.1, 0, 0.12, 0.3, 0.58, 1.05, 1.75, 2.85, 5], [0, 0.04, 0.16, 0.42, 0.74, 0.92, 0.985, 1, 0.985, 0.94, 0.87, 0.76, 0.6, 0.41, 0.225, 0.09, 0.015, -0.02, 0, 0]],
  // lip thrown, open barrel
  [[-5, -3.6, -2.6, -1.75, -1.08, -0.55, -0.1, 0.32, 0.66, 0.36, 0.08, -0.13, -0.22, -0.18, 0.0, 0.33, 0.9, 1.65, 2.8, 5], [0, 0.04, 0.16, 0.43, 0.77, 0.99, 1.09, 1.03, 0.66, 0.93, 0.97, 0.86, 0.62, 0.36, 0.15, 0.04, 0, -0.02, 0, 0]],
  // lip has landed: tight, closing barrel
  [[-5, -3.6, -2.6, -1.75, -1.05, -0.48, 0.05, 0.6, 1.0, 0.68, 0.3, 0.0, -0.13, -0.1, 0.06, 0.36, 0.95, 1.7, 2.8, 5], [0, 0.04, 0.15, 0.4, 0.72, 0.93, 1.0, 0.8, 0.02, 0.6, 0.81, 0.75, 0.54, 0.3, 0.12, 0.035, 0, -0.02, 0, 0]],
  // collapsed
  [[-5, -3.6, -2.6, -1.78, -1.15, -0.72, -0.4, -0.12, 0.08, 0.2, 0.32, 0.45, 0.6, 0.8, 1.04, 1.34, 1.75, 2.32, 3.2, 5], [0, 0.03, 0.1, 0.22, 0.34, 0.41, 0.45, 0.47, 0.475, 0.47, 0.46, 0.44, 0.4, 0.32, 0.21, 0.1, 0.03, 0, 0, 0]],
];
function spline(xs: number[], ys: number[], x: number) { // cubic Hermite on uneven knots
  let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++;
  const m = (k: number) => (k <= 0 || k >= xs.length - 1 ? 0 : (((ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k])) * (xs[k] - xs[k - 1]) + ((ys[k] - ys[k - 1]) / (xs[k] - xs[k - 1])) * (xs[k + 1] - xs[k])) / (xs[k + 1] - xs[k - 1]));
  const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, a = t * t * (3 - 2 * t);
  return ys[i] * (1 - a) + ys[i + 1] * a + h * (m(i) * t * (1 - t) ** 2 - m(i + 1) * t * t * (1 - t));
}
/** RG = sideways offset from u, height; both in wave heights */
export const TABLE = (() => {
  const rows = SHAPES.map(([xs, ys]) => {
    let r = Array.from({ length: PU }, (_, i) => { const u = U_MIN + ((U_MAX - U_MIN) * i) / (PU - 1); return [spline(U, xs.map((x, k) => x - U[k]), u), spline(U, ys, u)]; });
    for (let p = 0; p < 5; p++) r = r.map((v, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(PU - 1, i + 1)]; return [(a[0] + 2 * v[0] + b[0]) / 4, (a[1] + 2 * v[1] + b[1]) / 4]; });
    return r;
  });
  const out = new Float32Array(PU * PS * 2);
  for (let j = 0; j < PS; j++) { // Catmull-Rom between stages so the lip swings over in an arc
    const s = (j / (PS - 1)) * STAGES, k = Math.min(STAGES - 1, Math.floor(s)), t = s - k, R = (n: number) => rows[Math.max(0, Math.min(STAGES, n))], [a, b, c, d] = [R(k - 1), R(k), R(k + 1), R(k + 2)];
    for (let i = 0; i < PU; i++) for (let c2 = 0; c2 < 2; c2++) { const p0 = a[i][c2], p1 = b[i][c2], p2 = c[i][c2], p3 = d[i][c2],  m1 = 0.3 * (p2 - p0), m2 = 0.3 * (p3 - p1), t2 = t * t, t3 = t2 * t; out[(j * PU + i) * 2 + c2] = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2; }
  }
  return out;
})();
const tmp: [number, number] = [0, 0];
export function profile(u: number, stage: number): [number, number] {
  const x = Math.max(0, Math.min(PU - 1.001, ((u - U_MIN) / (U_MAX - U_MIN)) * (PU - 1))), y = Math.max(0, Math.min(PS - 1.001, (stage / STAGES) * (PS - 1))), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  for (let c = 0; c < 2; c++) { const q = (I: number, J: number) => TABLE[(J * PU + I) * 2 + c]; tmp[c] = (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }
  return tmp;
}
