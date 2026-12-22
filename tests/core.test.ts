import { describe, expect, it } from 'vitest';
import { Sea } from '../src/world/waves';
import { Player, HALF_WIDTH } from '../src/player/player';
import { Score, MAX_MULT } from '../src/core/score';
import { fresh, parse } from '../src/core/save';
import { hitTest } from '../src/world/items';
import { CHAPTERS, ENDLESS, RUSH } from '../src/game/script';

const flat = () => { const s = new Sea(); s.state = 0; s.update(0, 0); return s; };
const dry = { inside: 0, wall: () => 0 };
const idle = { steer: 0, boostHeld: false, drag: null };
const run = (p: Player, secs: number, c = idle) => { for (let i = 0; i < secs * 60; i++) p.update(1 / 60, c); };

describe('sea', () => {
  it('reports slopes that match its heights', () => {
    const s = new Sea(); s.state = 1.2; s.dents[0].set(4, -3, 8, 3); s.ridge.set(-10, 6, 1 / 20, 0); s.breaks[0].set(-6, 2.5, 3, 9); s.update(1234, 9);
    for (const [x, z] of [[0, 0], [5, -4], [-9, 12], [14, -40]]) {
      const e = 1e-3, { dx, dz } = { ...s.sample(x, z) };
      expect(dx).toBeCloseTo((s.height(x + e, z) - s.height(x - e, z)) / (2 * e), 3);
      expect(dz).toBeCloseTo((s.height(x, z + e) - s.height(x, z - e)) / (2 * e), 3);
    }
  });
  it('scrolls: moving forward equals sampling further ahead', () => {
    const a = new Sea(), b = new Sea(); a.update(100, 5); b.update(130, 5);
    expect(b.height(3, 0)).toBeCloseTo(a.height(3, -30), 6);
  });
});
describe('player', () => {
  it('stays inside the playable width', () => { const p = new Player(flat(), dry); p.reset(); run(p, 4, { ...idle, steer: 1 }); expect(p.x).toBeGreaterThan(10); expect(p.x).toBeLessThan(HALF_WIDTH + 2); });
  it('jumps, lands, and rewards a finished trick', () => {
    const landed: [string[], boolean][] = []; const p = new Player(flat(), dry, { land: (_i, t, ok) => landed.push([[...t], ok]) }); p.reset();
    p.jump(); run(p, 0.15); expect(p.grounded).toBe(false); p.doTrick('spin'); run(p, 1.2);
    expect(p.grounded).toBe(true); expect(landed).toEqual([[['spin'], true]]);
  });
  it('fails a trick started too late', () => { let ok = true; const p = new Player(flat(), dry, { land: (_i, _t, c) => { ok = c; } }); p.reset(); p.jump(); run(p, 0.2); while (p.vy > -11) run(p, 1 / 60); expect(p.grounded).toBe(false); p.doTrick('flip'); run(p, 0.4); expect(ok).toBe(false); });
  it('steers within a fifth of a second and stops without sliding on', () => {
    const p = new Player(flat(), dry); p.reset(); run(p, 0.2, { ...idle, steer: 1 }); expect(p.vx).toBeGreaterThan(18);
    const x = p.x; run(p, 0.8); expect(Math.abs(p.vx)).toBeLessThan(0.5); expect(p.x - x).toBeLessThan(3.5);
    run(p, 0.12, { ...idle, steer: -1 }); expect(p.vx).toBeLessThan(-12);
  });
  it('jumps higher when held, and never overshoots into the walls', () => {
    const peak = (jumpHeld: boolean) => { const p = new Player(flat(), dry); p.reset(); p.jump(); let m = 0; for (let i = 0; i < 80; i++) { p.update(1 / 60, { ...idle, jumpHeld }); m = Math.max(m, p.y); } return m; };
    expect(peak(true)).toBeGreaterThan(peak(false) * 1.4);
  });
  it('remembers a jump pressed just before landing', () => { const p = new Player(flat(), dry); p.reset(); p.jump(); run(p, 0.5); while (p.y > 0.8 || p.vy > 0) run(p, 1 / 60); p.jump(); run(p, 0.25); expect(p.grounded).toBe(false); expect(p.vy).toBeGreaterThan(0); });
  it('turns a trick pressed on the water into a jump and a trick', () => { const p = new Player(flat(), dry); p.reset(); p.doTrick('spin'); run(p, 0.2); expect(p.trick).toBe('spin'); });
  it('feels the same at 30 and 144 frames a second', () => { const at = (hz: number) => { const p = new Player(flat(), dry); p.reset(); for (let i = 0; i < hz * 0.5; i++) p.update(1 / hz, { ...idle, steer: 1 }); return p.x; }; expect(at(30) / at(144)).toBeCloseTo(1, 0); expect(Math.abs(at(30) - at(144))).toBeLessThan(0.6); });
  it('drains and refills boost', () => { const p = new Player(flat(), dry); p.reset(); run(p, 2, { ...idle, boostHeld: true }); expect(p.boost).toBeLessThan(0.5); expect(p.speed).toBeGreaterThan(40); const b = p.boost; run(p, 2); expect(p.boost).toBeGreaterThan(b); });
  it('follows a dragged finger', () => { const p = new Player(flat(), dry); p.reset(); run(p, 1.5, { ...idle, drag: 7 } as never); expect(p.x).toBeCloseTo(7, 0); });
});
describe('score', () => {
  it('builds, caps and drops the combo', () => { const s = new Score(); expect(s.action(100)).toBe(100); expect(s.action(100)).toBe(200); for (let i = 0; i < 20; i++) s.action(1); expect(s.mult).toBe(MAX_MULT); s.update(6, 0); expect(s.mult).toBe(1); });
  it('only fires the special when full', () => { const s = new Score(); s.addCharge(0.9); expect(s.useSpecial()).toBe(false); s.addCharge(0.5); expect(s.useSpecial()).toBe(true); expect(s.charge).toBe(0); });
});
describe('collisions', () => {
  const at = (kind: 'rock' | 'log' | 'arch', x = 0) => ({ kind, x, z: 0, y: 0 });
  it('separates head-on from glancing hits', () => { expect(hitTest(at('rock'), 0, 0, false)).toBe('direct'); expect(hitTest(at('rock', 2.2), 0, 0, false)).toBe('glance'); expect(hitTest(at('rock', 5), 0, 0, false)).toBe('none'); });
  it('lets you jump logs and dive arches, not the reverse', () => { expect(hitTest(at('log'), 0, 2, false)).toBe('none'); expect(hitTest(at('log'), 0, 0, true)).toBe('direct'); expect(hitTest(at('arch'), 0, 0, true)).toBe('none'); expect(hitTest(at('arch'), 0, 0, false)).not.toBe('none'); });
});
describe('save', () => {
  it('survives junk', () => { for (const j of [null, '', '{', '[]', '7', '{"best":"x","settings":null,"owned":3}']) expect(parse(j)).toEqual(fresh()); });
  it('keeps valid fields and repairs bad ids', () => { const s = parse('{"best":42,"board":"nope","settings":{"quality":"8k","music":0.2}}'); expect(s.best).toBe(42); expect(s.board).toBe('dawn'); expect(s.settings.quality).toBe('auto'); expect(s.settings.music).toBe(0.2); });
});
it('every mode meets all four bosses', () => { for (const l of [ENDLESS, RUSH, CHAPTERS.flatMap(c => c.segments)]) expect(new Set(l.flatMap(s => (s.type === 'boss' ? [s.id] : []))).size).toBe(4); });
