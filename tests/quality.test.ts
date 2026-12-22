import { describe, expect, it } from 'vitest';
import { Adaptive } from '../src/core/quality';
import { sculpt, ball, cone } from '../src/player/sculpt';

/** Plays a screen that only ever shows whole refreshes, as phones do; `cost` is GPU ms at full resolution */
const play = (a: Adaptive, sec: number, cost: (t: number) => number, hz = 60) => { let t = 0, changes = 0; while (t < sec) { const tick = 1000 / hz, ms = Math.max(1, Math.ceil((cost(t) * a.scale * a.scale) / tick - 0.02)) * tick; if (a.update(ms)) changes++; t += ms / 1000; } return changes; };

describe('resolution scaling', () => {
  it('gets sharp again on a 60 Hz screen after a slow moment', () => {
    const a = new Adaptive(); play(a, 6, () => 40); expect(a.scale).toBeLessThan(0.8); play(a, 90, () => 9); expect(a.scale).toBe(1);
  });
  it('settles instead of pumping when full resolution is just too slow', () => {
    const a = new Adaptive(); play(a, 60, () => 22); const later = play(a, 180, () => 22); expect(later).toBeLessThan(12); expect(a.scale).toBeGreaterThan(0.6); expect(a.scale * a.scale * 22).toBeLessThan(20);
  });
  it('asks for a lower preset only when the lowest resolution is still slow', () => {
    const a = new Adaptive(); play(a, 12, () => 120); expect(a.stuck).toBe(true); const b = new Adaptive(); play(b, 12, () => 20); expect(b.stuck).toBe(false);
  });
});
describe('sculpting', () => {
  it('makes a closed surface that sits on the shape it was given', () => {
    const g = sculpt([ball([0, 0, 0], [0.1, 0.1, 0.1]), cone([0, 0, 0], [0.2, 0, 0], 0.05, 0.03, 0.02)], [-0.15, -0.15, -0.15], [0.28, 0.15, 0.15], 0.01), p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.getIndex()!, edges = new Map<string, number>();
    for (let i = 0; i < ix.count; i += 3) for (let k = 0; k < 3; k++) { const a = ix.getX(i + k), b = ix.getX(i + ((k + 1) % 3)), key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
    expect([...edges.values()].every(c => c === 2)).toBe(true);
    for (let i = 0; i < p.count; i++) if (p.getX(i) < -0.02) { const r = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); expect(Math.abs(r - 0.1)).toBeLessThan(0.001); expect((n.getX(i) * p.getX(i) + n.getY(i) * p.getY(i) + n.getZ(i) * p.getZ(i)) / r).toBeGreaterThan(0.995); }
  });
});
