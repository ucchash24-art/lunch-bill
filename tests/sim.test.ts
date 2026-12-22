import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { FIGHTERS } from '../src/characters/roster';
import { ARENA_IDS, getArena } from '../src/arenas/arenas';
import { BOSS_IDS, BOSSES } from '../src/bosses/boss';
import { MODES, type ModeId } from '../src/game/modes';
import { makeBody, noInput, stepFlight, type FlightMods } from '../src/movement/flight';
import { CollisionField, solid } from '../src/arenas/sdf';
import { B, DT } from '../src/core/constants';
import { dist, dirOf, v3, wrap, dot, len } from '../src/core/math';
import type { Difficulty } from '../src/ai/brain';

const open = { field: new CollisionField([]), bounds: { r: 1e4, y0: -1e4, y1: 1e4 } };
const st = { speed: 1, turn: 1, evadeCost: 1, boost: 1 };
const free: FlightMods = { lock: null, standoff: 5, speed: 1, energy: 1, control: true, wish: null };
const duel = (a = 'kairo', b = 'kairo'): World => {
  const w = new World({ mode: 'training', arena: 'training', seed: 1, difficulty: 'normal', intro: 0, players: [{ name: 'A', char: a, team: 0, bot: false }, { name: 'B', char: b, team: 1, bot: false }] });
  w.step(); w.step();
  return w;
};
const place = (w: World, gap = 6): void => { const [a, b] = w.runners; Object.assign(a!.pos, v3(0, 90, 0)); Object.assign(b!.pos, v3(0, 90, -gap)); a!.body.yaw = a!.body.tYaw = 0; b!.body.yaw = b!.body.tYaw = Math.PI; a!.vel.x = a!.vel.y = a!.vel.z = b!.vel.x = b!.vel.y = b!.vel.z = 0; a!.tgt = a!.input.tgt = 2; };
const evs = (w: World, t: string): number => w.events.filter(e => e.t === t).length;

describe('flight', () => {
  it('always flies forward with no input', () => { const b = makeBody(v3(), 0); for (let i = 0; i < 60; i++) stepFlight(b, noInput(), 0, DT, st, open, free); expect(b.pos.z).toBeLessThan(-20); });
  for (const [name, fx, fy] of [['left', -1, 0], ['right', 1, 0], ['up', 0, 1], ['down', 0, -1], ['up-right', 0.7, 0.7], ['down-left', -0.7, -0.7]] as const)
    it(`flick ${name} redirects within 120ms and keeps speed`, () => {
      const b = makeBody(v3(), 0); let i: ReturnType<typeof noInput> = { ...noInput(), fx, fy };
      for (let k = 0; k < 7; k++) { stepFlight(b, i, 0, DT, st, open, free); i = noInput(); }
      if (fx) expect(Math.sign(b.vel.x)).toBe(Math.sign(fx)); if (fy) expect(Math.sign(b.vel.y)).toBe(Math.sign(fy));
      expect(Math.hypot(b.vel.x, b.vel.y)).toBeGreaterThan(10); expect(len(b.vel)).toBeGreaterThan(22);
    });
  it('double flick reverses heading', () => {
    const b = makeBody(v3(), 0); for (let k = 0; k < 45; k++) stepFlight(b, { ...noInput(), fx: k === 0 || k === 12 ? 1 : 0 }, 0, DT, st, open, free);
    expect(Math.abs(wrap(b.yaw - Math.PI))).toBeLessThan(0.1); expect(len(b.vel)).toBeGreaterThan(22);
  });
  it('dives gain speed, climbs lose it, boost drains energy', () => {
    const run = (fy: number, btn: number): ReturnType<typeof makeBody> => { const b = makeBody(v3(), 0); let p = 0; for (let k = 0; k < 60; k++) { stepFlight(b, { ...noInput(), sy: fy, btn }, p, DT, st, open, free); p = btn; } return b; };
    expect(run(-1, 0).spd).toBeGreaterThan(run(0, 0).spd + 5); expect(run(1, 0).spd).toBeLessThan(run(0, 0).spd); expect(run(0, B.EVADE).energy).toBeLessThan(75); expect(run(0, B.EVADE).spd).toBeGreaterThan(38);
  });
  it('never tunnels or sticks to walls', () => {
    const env = { field: new CollisionField([solid('box', v3(0, 0, -40), v3(30, 30, 1), 'x')]), bounds: open.bounds }, b = makeBody(v3(), 0); let min = 9;
    for (let k = 0; k < 240; k++) { stepFlight(b, { ...noInput(), btn: B.EVADE }, k ? B.EVADE : 0, DT, st, env, free); min = Math.min(min, env.field.sdf(b.pos)); }
    expect(min).toBeGreaterThan(1); expect(len(b.vel)).toBeGreaterThan(12);
  });
});

describe('split-second combat', () => {
  const swing = (w: World, act: (k: number) => number, n = 40): void => { for (let k = 0; k < n; k++) { w.setInput(1, { ...noInput(), tgt: 2, btn: k === 0 ? B.ATTACK : 0 }); w.setInput(2, { ...noInput(), btn: act(k) }); w.step(); } };
  it('melee lands', () => { const w = duel(); place(w); swing(w, () => 0); expect(w.runners[1]!.hp).toBeLessThan(w.runners[1]!.maxHp); });
  it('perfect dodge avoids damage and opens a counter', () => { const w = duel(); place(w); swing(w, k => (k === 6 ? B.EVADE : 0)); expect(evs(w, 'dodge')).toBe(1); expect(w.runners[1]!.hp).toBe(w.runners[1]!.maxHp); expect(w.runners[1]!.counterT).toBeGreaterThan(0); });
  it('an early evade is not perfect', () => { const w = duel(); place(w, 18); for (let k = 0; k < 30; k++) { w.setInput(2, { ...noInput(), btn: k === 0 ? B.EVADE : 0 }); w.step(); } expect(evs(w, 'dodge')).toBe(0); });
  it('perfect parry staggers the attacker', () => { const w = duel(); place(w); swing(w, k => (k >= 5 && k < 20 ? B.GUARD : 0), 24); expect(evs(w, 'parry')).toBe(1); expect(w.runners[0]!.st).toBe('stagger'); });
  it('an early guard only blocks', () => { const w = duel(); place(w); for (let k = 0; k < 30; k++) { w.setInput(2, { ...noInput(), btn: B.GUARD }); w.step(); place(w); } swing(w, () => B.GUARD); expect(evs(w, 'parry')).toBe(0); expect(evs(w, 'block')).toBeGreaterThan(0); });
  it('simultaneous swings clash and the closest press wins', () => {
    const w = duel(); place(w); w.runners[1]!.tgt = 1;
    let clash = 0;
    for (let k = 0; k < 140; k++) { const c = w.clashes[0]; if (c) clash = c.t; w.setInput(1, { ...noInput(), tgt: 2, btn: k === 0 || (clash > 0.66 && clash < 0.7) ? B.ATTACK : 0 }); w.setInput(2, { ...noInput(), tgt: 1, btn: k === 0 ? B.ATTACK : 0 }); w.step(); }
    expect(evs(w, 'clash')).toBe(1); expect(w.events.find(e => e.t === 'clashwin')!.a).toBe(1);
  });
  it('parried projectiles fly back', () => { const w = duel('solenne', 'kairo'); place(w, 40); let near = false; for (let k = 0; k < 90; k++) { near ||= w.projs.some(p => p.team === 0 && dist(p.pos, w.runners[1]!.pos) < 9); w.setInput(1, { ...noInput(), tgt: 2, btn: k === 0 ? B.ATTACK : 0 }); w.setInput(2, { ...noInput(), btn: near ? B.GUARD : 0 }); w.step(); } expect(evs(w, 'reflect')).toBe(1); });
  it('combo breaker frees a staggered fighter', () => { const w = duel(); place(w); const b = w.runners[1]!; for (let k = 0; k < 120; k++) { w.setInput(1, { ...noInput(), tgt: 2, btn: k % 6 < 3 ? B.ATTACK : 0 }); w.setInput(2, { ...noInput(), btn: b.st === 'stagger' && b.comboTaken >= 2 ? B.GUARD : 0 }); w.step(); } expect(evs(w, 'breaker')).toBeGreaterThan(0); });
  it('ultimates collide', () => { const w = duel(); place(w, 30); for (const r of w.runners) r.ult = 100; for (let k = 0; k < 140; k++) { w.setInput(1, { ...noInput(), tgt: 2, btn: k === 0 ? B.ULT : 0 }); w.setInput(2, { ...noInput(), tgt: 1, btn: k === 6 ? B.ULT : 0 }); w.step(); } expect(w.events.some(e => e.t === 'clash' && e.n === 1)).toBe(true); });
  it('execution finishes a weakened opponent and can be dodged', () => {
    const go = (dodge: boolean): World => { const w = duel(); place(w, 12); w.runners[1]!.hp = 100; for (let k = 0; k < 60; k++) { w.setInput(1, { ...noInput(), tgt: 2, btn: k === 0 ? B.ATTACK : 0 }); w.setInput(2, { ...noInput(), btn: dodge && k === 20 ? B.EVADE : 0 }); w.step(); } return w; };
    expect(evs(go(false), 'elim')).toBe(1); const d = go(true); expect(evs(d, 'elim')).toBe(0); expect(evs(d, 'escape')).toBe(1);
  });
});

describe('every ability does something and respects its cooldown', () => {
  for (const f of FIGHTERS) for (const k of ['q', 'e', 'f'] as const) it(`${f.id} ${f[k].name}`, () => {
    const w = duel(f.id, 'bastion'); place(w, f[k].use === 'close' ? 6 : f[k].use === 'ranged' ? 60 : 14); const [a, b] = w.runners; a!.hp *= 0.5; a!.ult = 100; const hp = b!.hp, ahp = a!.hp, btn = { q: B.Q, e: B.E, f: B.ULT }[k];
    let uses = 0;
    for (let i = 0; i < 200; i++) { w.setInput(1, { ...noInput(), tgt: 2, btn: i % 10 < 3 ? btn : 0 }); w.setInput(2, noInput()); w.step(); }
    uses = w.events.filter(e => (e.t === 'cast' || e.t === 'ult') && e.a === 1 && e.s === f[k].id).length;
    expect(uses).toBe(1);
    expect(b!.hp < hp || a!.hp > ahp || Object.keys(a!.buffs).length > 0 || w.zones.length > 0 || w.events.some(e => e.t === 'blink' || (e.t === 'zone' && e.a === 1))).toBe(true);
    if (k !== 'f') expect(k === 'q' ? a!.cdq : a!.cde).toBeGreaterThan(0);
  });
});

describe('arenas', () => {
  for (const id of [...ARENA_IDS, 'training']) it(`${id}: key points are reachable and symmetric`, () => {
    const a = getArena(id);
    for (const p of [...a.spawns.flat(), ...a.pickups.map(p => p.pos), ...a.cores]) expect(a.field.sdf(p), JSON.stringify(p)).toBeGreaterThan(1.4);
    for (const z of a.zones) { let ok = 0; for (let i = 0; i < 40; i++) { const d = dirOf(i * 0.7, Math.sin(i) * 1.2); if (a.field.sdf(v3(z.x + d.x * 10, z.y + d.y * 10, z.z + d.z * 10)) > 1.5) ok++; } expect(ok).toBeGreaterThan(18); }
    if (id !== 'training') for (let i = 0; i < 300; i++) { const p = v3(Math.sin(i) * 90, 10 + (i % 90), Math.cos(i * 1.7) * 90), q = v3(-p.x, p.y, -p.z); expect(Math.abs(a.field.sdf(p) - a.field.sdf(q))).toBeLessThan(5); }
  });
});

const play = (mode: ModeId, diff: Difficulty, arena: string, boss?: (typeof BOSS_IDS)[number], seed = 5): World => {
  const ids = FIGHTERS.map(f => f.id), n = MODES[mode].size;
  const w = new World({ mode, arena, seed, difficulty: diff, boss, players: Array.from({ length: n }, (_, i) => ({ name: 'B' + i, char: ids[(i * 3 + seed) % 8]!, team: mode === 'ffa' ? i : mode === 'boss' ? 0 : i % 2, bot: true })) });
  for (let i = 0; i < 60 * 460 && w.match.phase !== 'over'; i++) { w.step(); for (const r of w.runners) if (!Number.isFinite(r.pos.x + r.hp + r.vel.y)) throw new Error('NaN'); }
  return w;
};
describe('full matches reach a legitimate conclusion', () => {
  (['elim', 'zone', 'core', 'duel', 'ffa'] as ModeId[]).forEach((m, i) => it(m, () => {
    const w = play(m, 'hard', ARENA_IDS[i]!); expect(w.match.phase).toBe('over'); expect(w.match.winner).toBeGreaterThanOrEqual(0);
    expect(w.runners.reduce((s, r) => s + r.stats.elims, 0)).toBeGreaterThan(0);
    console.log(m, w.t.toFixed(0) + 's', w.match.score, w.match.reason, 'elims', w.runners.map(r => r.stats.elims).join(','), 'dodges', w.runners.map(r => r.stats.dodges).join(','), 'parries', w.runners.reduce((s, r) => s + r.stats.parries, 0), 'clashes', evs(w, 'clash'), 'exec', evs(w, 'exec'), 'int', evs(w, 'intercept'), 'brk', evs(w, 'breaker'), 'slam', evs(w, 'slam'));
  }, 60000));
  for (const b of BOSS_IDS) it('boss ' + b, () => { const w = play('boss', 'normal', BOSSES[b].arena + '#boss', b); console.log(b, w.t.toFixed(0) + 's', w.match.reason, 'boss hp', (w.boss!.hp / w.boss!.maxHp).toFixed(2), 'phase', w.boss!.phase, 'breaks', evs(w, 'bossbreak'), 'revives left', w.match.score[0]); expect(w.match.phase).toBe('over'); }, 60000);
  it('is deterministic for a given seed', () => { const a = play('duel', 'expert', 'ruins', undefined, 9), b = play('duel', 'expert', 'ruins', undefined, 9); expect(a.t).toBe(b.t); expect(a.runners[0]!.stats).toEqual(b.runners[0]!.stats); });
});
void dot;
