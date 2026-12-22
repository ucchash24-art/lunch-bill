import { describe, expect, it } from 'vitest';
import { ECHO, PRESENT, TUNE, laneX } from '../src/sim/config';
import { make } from '../src/sim/entity';
import { World, type GameEvent } from '../src/sim/world';

const empty = (seed = 1) => { const w = new World(seed); w.ents = []; w.director.fill = () => {}; return w; };
const run = (w: World, t: number, dt = 1 / 60) => { for (let i = 0; i < t / dt; i++) w.step(dt); };
const drain = <T extends GameEvent['type']>(w: World, type: T) => w.events.filter(e => e.type === type) as Extract<GameEvent, { type: T }>[];

describe('driving', () => {
  it('moves forward with no input and speeds up with distance', () => { const w = empty(); run(w, 5); const v = w.p.v; expect(w.p.s).toBeGreaterThan(200); w.calm = 1e9; run(w, 40); expect(w.p.v).toBeGreaterThan(v + 5); });
  it('changes lane within a quarter of a second and does not overshoot', () => {
    const w = empty(); run(w, 1); w.steer(1); let peak = 0; for (let i = 0; i < 60; i++) { w.step(1 / 60); peak = Math.max(peak, w.p.x); if (i === 14) expect(w.p.x).toBeGreaterThan(laneX(3) * 0.93); }
    expect(peak).toBeLessThan(laneX(3) + 0.05);
  });
  it('feels the same at 30 and 144 fps', () => { const a = empty(), b = empty(); for (const [w, f] of [[a, 30], [b, 144]] as const) { run(w, 1, 1 / f); w.steer(-1); run(w, 0.2, 1 / f); } expect(Math.abs(a.p.x - b.p.x)).toBeLessThan(0.12); });
  it('boost is faster, brake is slower, both wear off', () => { const w = empty(); run(w, 4); const v = w.p.v; w.boost(); run(w, 1); expect(w.p.v).toBeGreaterThan(v * 1.25); run(w, 5); w.brake(); run(w, 0.5); expect(w.p.v).toBeLessThan(v * 0.8); run(w, 4); expect(w.p.v).toBeGreaterThan(v * 0.95); });
  it('steering while braking drifts', () => { const w = empty(); run(w, 1); w.brake(); w.step(1 / 60); w.steer(1); expect(w.p.drift).toBeGreaterThan(0); });
  it('a ramp throws the car over a barrier', () => { const w = empty(); run(w, 3); w.ents.push(make('ramp', w.p.s + 60, 0, 0), make('block', w.p.s + 95, 0, 0)); run(w, 3); expect(drain(w, 'jump')).toHaveLength(1); expect(drain(w, 'hit')).toHaveLength(0); expect(w.p.y).toBe(0); });
});

describe('shifting', () => {
  const ahead = (w: World, t: number, mask: 0 | 1 = 0) => { const e = make('container', w.p.s + w.p.v * t, 0, mask); w.ents.push(e); return e; };
  it('passes through something that is only in the present', () => { const w = empty(); run(w, 3); ahead(w, 0.5); run(w, 0.2); w.shift(); run(w, 1); expect(w.p.dim).toBe(ECHO); expect(w.p.armor).toBe(3); expect(drain(w, 'dodge')).toHaveLength(1); });
  it('pays more the later it is', () => { const pts = [0.6, 0.15].map(t => { const w = empty(); run(w, 3); const e = ahead(w, 3); while (w.impact(e) > t) w.step(1 / 120); w.shift(); return drain(w, 'dodge')[0].points; }); expect(pts[1]).toBeGreaterThan(pts[0] * 1.5); });
  it('without the shift the same obstacle hurts', () => { const w = empty(); run(w, 3); ahead(w, 0.5); run(w, 1); expect(w.p.armor).toBeLessThan(3); });
  it('costs energy, refuses when empty, and the echo throws you out', () => {
    const w = empty(); w.shift(); expect(w.p.energy).toBe(100 - TUNE.shiftCost); run(w, 12); expect(w.p.dim).toBe(PRESENT); expect(drain(w, 'shift').some(e => e.forced)).toBe(true);
    w.p.energy = 5; w.p.cool = 0; expect(w.shift()).toBe(false); expect(drain(w, 'denied')).toHaveLength(1);
  });
  it('shifting into something solid is forgiven for a moment', () => { const w = empty(); run(w, 3); w.ents.push(make('pod', w.p.s + 5, 0, 1)); w.shift(); run(w, 0.3); expect(w.p.armor).toBe(3); });
  it('the rift road exists only in the echo', () => {
    for (const dim of [PRESENT, ECHO]) { const w = empty(); run(w, 3); w.p.energy = 1e4; if (dim) w.shift(); const a = w.p.s + 80; w.ents.push(make('rift', a, 0, 1), make('deck', a + 16 + 150, 0, 1, { hl: 150 })); run(w, 3); expect(w.p.y > 7).toBe(dim === ECHO); if (dim) { w.p.cool = 0; w.shift(); run(w, 2); expect(w.p.y).toBe(0); expect(w.p.armor).toBe(3); } }
  });
});

describe('near misses', () => {
  const pass = (leave: number) => { const w = empty(); run(w, 3); const e = make('sedan', w.p.s + 200, 0, 0, { v: 15, lane: 2, mode: 'cruise', seed: 0 }); w.ents.push(e); while (w.impact(e) > leave) w.step(1 / 120); w.steer(1); run(w, 2); return w; };
  it('a late dodge pays, an early one does not', () => { expect(drain(pass(0.32), 'near')).toHaveLength(1); expect(drain(pass(1.2), 'near')).toHaveLength(0); });
});

describe('pursuit', () => {
  it('starts, escalates, attacks with a warning, and can be escaped in the echo', () => {
    const w = empty(); w.calm = 0.01; w.p.armor = 99; run(w, 25); expect(w.level).toBeGreaterThan(0); expect(w.ents.some(e => e.kind === 'police') || w.stats.takedowns > 0).toBe(true); expect(drain(w, 'warn').length).toBeGreaterThan(0);
    w.p.energy = 1e4; w.p.cool = 0; if (w.p.dim === PRESENT) w.shift(); run(w, 12); expect(w.stats.escapes).toBe(1); expect(w.coins).toBeGreaterThan(0);
  });
});

describe('the road', () => {
  it('is the same for the same seed', () => { const sig = (n: number) => new World(n).ents.map(e => `${e.kind}${e.s.toFixed(1)}${e.x}`).join(); expect(sig(7)).toBe(sig(7)); expect(sig(7)).not.toBe(sig(8)); });
});
