import type { District } from '../sim/config';
import type { Segment } from '../sim/track';

/** Ground types understood by `segAt` / `terrainH` in the shaders. This file is the same function for the CPU, used to stand houses and trees on the hills. */
export const TYPE: Record<District, number> = { cliff: 0, town: 1, bridge: 2 };
export const typeOf = (g: Segment) => (g.tunnel ? 3 : TYPE[g.district]);
let data: Uint8Array, size = 0;
export const setNoise = (d: Uint8Array, n: number) => { data = d; size = n; };
function tex(u: number, v: number, c: number) {
  const x = (u - Math.floor(u)) * size - 0.5, y = (v - Math.floor(v)) * size - 0.5, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const at = (i: number, j: number) => data[(((j + size) % size) * size + ((i + size) % size)) * 4 + c] / 255;
  return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy;
}
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function heightAt(x: number, s: number, g: number): number {
  const a = Math.abs(x) - 10.6, sd = Math.sign(x), u = s * 0.0042 + sd * 0.31, v = x * 0.0052, r = tex(u, v, 0), al = tex(u, v, 3), mu = s * 0.021, mv = x * 0.026 + 0.4;
  const crag = (tex(mu, mv, 0) - 0.5) * 9 + (tex(mu, mv, 1) - 0.5) * 2.4, up = smooth(1.5, 8 + 9 * r, a), hill = up * (7 + 30 * r) + Math.max(a - 9, 0) * (0.3 + 0.55 * al) + crag * up, down = smooth(0.6, 13 + 12 * al, a);
  if (g === 0) return sd > 0 ? hill : -0.35 - down * 27 + crag * down * 1.3;
  if (g === 1) return sd > 0 ? -0.4 + Math.max(a - 46, 0) * (0.5 + 0.4 * r) + crag * smooth(46, 60, a) * 0.6 : -0.4 - smooth(38, 62, a) * 24;
  return -46;
}
