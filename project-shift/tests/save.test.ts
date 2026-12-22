import { describe, expect, it } from 'vitest';
import { CARS, Save, daySeed, today, twist } from '../src/core/save';

const box = (init?: string) => { let v = init ?? null; return { getItem: () => v, setItem: (_: string, x: string) => { v = x; } }; };
const run = (score: number, daily = false, date = '2026-01-01') => ({ score, dist: score, date, car: 'vesper', daily });

describe('save data', () => {
  it('survives a reload', () => { const b = box(), s = new Save(b); s.finish(run(500), 1000); expect(s.buyCar('lancet')).toBe(true); const t = new Save(b); expect(t.d.car).toBe('lancet'); expect(t.d.coins).toBe(1000 - CARS[1].price); expect(t.d.bestScore).toBe(500); });
  it('starts again from damaged data', () => { expect(new Save(box('{oops')).d.coins).toBe(0); expect(new Save(box('{"car":"gone"}')).d.car).toBe('vesper'); expect(new Save(null).d.owned).toEqual(['vesper']); });
  it('never sells what cannot be paid for, or sells it twice', () => { const s = new Save(box()); expect(s.buyCar('lancet')).toBe(false); expect(s.upgrade('engine')).toBe(false); s.finish(run(1), 5000); s.buyCar('lancet'); const c = s.d.coins; expect(s.buyCar('lancet')).toBe(false); expect(s.d.coins).toBe(c); });
  it('caps upgrades and makes each one count', () => { const s = new Save(box()), before = s.spec(); s.finish(run(1), 1e6); for (let i = 0; i < 9; i++) s.upgrade('armor'); expect(s.d.up.armor).toBe(5); expect(s.spec().armor).toBe(before.armor + 2); s.upgrade('engine'); expect(s.spec().speed).toBeGreaterThan(before.speed); });
  it('keeps the ten best and only calls a real record a record', () => { const s = new Save(box()); expect(s.finish(run(100), 0).score).toBe(false); expect(s.finish(run(50), 0).score).toBe(false); expect(s.finish(run(200), 0).score).toBe(true); for (let i = 0; i < 20; i++) s.finish(run(i), 0); expect(s.d.runs.length).toBe(10); expect(s.d.runs[0].score).toBe(200); });
  it('starts a new daily each day, the same for everyone', () => { const s = new Save(box()); s.finish(run(300, true), 0); s.finish(run(100, true), 0); expect(s.d.daily).toEqual({ day: '2026-01-01', score: 300, tries: 2 }); s.finish(run(10, true, '2026-01-02'), 0); expect(s.d.daily).toEqual({ day: '2026-01-02', score: 10, tries: 1 }); expect(daySeed('2026-01-01')).toBe(daySeed('2026-01-01')); expect(daySeed('2026-01-01')).not.toBe(daySeed('2026-01-02')); expect(twist(today())).toBeTruthy(); });
});
