/** How the game feels in the hand: hit weight, camera behaviour and stick handling, without a browser. */
import { describe, expect, it } from 'vitest';
import { HitStop, impactOf } from '../src/effects/impact';
import { DEFAULT_PAD, padNames, radial, StickFlight } from '../src/controls/gamepad';
import { ChaseCam } from '../src/camera/chase';
import { World } from '../src/game/world';
import { sanitize } from '../src/storage/save';
import { FIGHTERS } from '../src/characters/roster';
import { DT } from '../src/core/constants';

describe('hit weight', () => {
  it('grows with damage and never freezes on a light hit', () => {
    let last = impactOf(0); expect(impactOf(39).stop).toBe(0);
    for (let n = 1; n < 300; n++) { const i = impactOf(n); for (const k of ['stop', 'shake', 'kick', 'jolt', 'buzz'] as const) expect(i[k]).toBeGreaterThanOrEqual(last[k] - 1e-9); expect(i.stop).toBeLessThanOrEqual(0.15); last = i; }
  });
  it('two hits 30 ms apart share one freeze, and it ends in real time', () => { const h = new HitStop(); h.add(0.1); h.tick(0.03); h.add(0.1); let t = 0.03; while (h.on && t < 2) { h.tick(0.01); t += 0.01; } expect(t).toBeLessThan(0.115); });
  it('a multi-hit attack leaves more play than freeze', () => { const h = new HitStop(); let froze = 0; for (let i = 0; i < 300; i++) { if (i % 3 === 0) h.add(0.05); if (h.on) froze++; h.tick(0.01); } expect(froze / 300).toBeLessThan(0.35); });
  it('a finisher still lands during the gap after a lighter hit', () => { const h = new HitStop(); h.add(0.04); while (h.on) h.tick(0.01); h.add(0.04); expect(h.on).toBe(false); h.add(0.12); expect(h.on).toBe(true); });
});

describe('camera', () => {
  it('never enters a wall, never whips and mostly keeps the target in view during real fights', () => {
    let inside = 0, frames = 0, off = 0, locked = 0, fastest = 0;
    for (const arena of ['foundry', 'megacity']) {
      const w = new World({ mode: 'elim', arena, seed: 5, difficulty: 'expert', intro: 0.1, players: FIGHTERS.map((f, i) => ({ name: f.id, char: f.id, team: i < 4 ? 0 : 1, bot: true })) });
      const cams = w.runners.map(r => { const c = new ChaseCam(); c.snap(r.body.yaw); return c; }), was = w.runners.map(() => true);
      for (let t = 0; t < 60 * 40; t++) { w.step(); w.events.length = 0; w.runners.forEach((r, i) => { const c = cams[i]!; if (!r.alive) { was[i] = false; return; } if (!was[i]) { was[i] = true; c.snap(r.body.yaw); }
        const u = r.tgt ? w.unit(r.tgt) : null, y = c.yaw; if (t % 40 === 0) { c.shake(0.7); c.push({ x: 1, y: 0, z: 0 }, 0.8); }
        c.update(DT, { pos: r.pos, vel: r.body.vel, yaw: r.body.yaw, pitch: r.body.pitch, spd: 30, boosting: r.body.boosting }, u?.alive ? u.pos : null, 0, w.arena.field, 16 / 9); frames++; if (w.arena.field.sdf(c.cam.position) < 0.3) inside++;
        fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y))) / DT); if (u?.alive) { locked++; const v = c.cam.position.clone().set(u.pos.x, u.pos.y, u.pos.z).project(c.cam); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) off++; } }); }
    }
    expect(inside / frames).toBeLessThan(0.0005); expect(fastest).toBeLessThan(9.01); expect(off / locked).toBeLessThan(0.07);
  });
  it('settles to the same place at 30 and 144 frames per second', () => {
    const w = new World({ mode: 'training', arena: 'training', seed: 1, difficulty: 'normal', intro: 0, players: [{ name: 'A', char: 'kairo', team: 0, bot: false }] });
    const run = (dt: number): { x: number; z: number } => { const c = new ChaseCam(); c.snap(0); for (let t = 0; t < 0.4; t += dt) c.update(dt, { pos: { x: 0, y: 90, z: 0 }, vel: { x: 20, y: 0, z: 0 }, yaw: 1.2, pitch: 0, spd: 20, boosting: false }, null, 0, w.arena.field, 16 / 9); return c.cam.position; };
    const a = run(1 / 30), b = run(1 / 144); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1);
  });
});

describe('gamepad', () => {
  const hold = (s: StickFlight, x: number, y: number, secs: number): { flicks: [number, number][]; steer: [number, number] } => { const flicks: [number, number][] = []; let steer: [number, number] = [0, 0]; for (let t = 0; t < secs; t += DT) { const [a, b, c, d] = s.step(x, y, DT); if (a || b) flicks.push([a, b]); steer = [c, d]; } return { flicks, steer }; };
  it('a snap flicks once, a hold carves', () => { const s = new StickFlight(); hold(s, 0, 0, 0.1); const q = hold(s, 1, 0, 0.1); expect(q.flicks).toEqual([[1, 0]]); expect(q.steer).toEqual([0, 0]); expect(hold(s, 1, 0, 0.3).steer[0]).toBeGreaterThan(0.9); });
  it('needs to come back before the same way flicks again, but a new direction chains', () => { const s = new StickFlight(); hold(s, 0, 0, 0.1); hold(s, 1, 0, 0.3); expect(hold(s, 0.8, 0, 0.3).flicks).toHaveLength(0); expect(hold(s, 0, 1, 0.3).flicks).toHaveLength(1); hold(s, 0, 0, 0.05); expect(hold(s, 0, 1, 0.1).flicks).toHaveLength(1); });
  it('a drifting stick does nothing', () => { const s = new StickFlight(), q = hold(s, 0.12, -0.1, 1); expect(q.flicks).toHaveLength(0); expect(q.steer.every(v => v === 0)).toBe(true); });
  it('the deadzone is round and starts from zero', () => { expect(radial(0.2, 0)).toEqual([0, 0]); const [x, y] = radial(0.7, 0.7, 0.2); expect(x).toBeCloseTo(y); expect(Math.hypot(x, y)).toBeCloseTo((Math.hypot(0.7, 0.7) - 0.2) / 0.8); expect(radial(0.21, 0)[0]).toBeLessThan(0.02); });
  it('names buttons for the pad in hand', () => { expect(padNames('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)')[0]).toBe('A'); expect(padNames('DualSense Wireless Controller (Vendor: 054c)')[0]).toBe('Cross'); expect(padNames('Pro Controller (Vendor: 057e)')[0]).toBe('B'); });
  it('a damaged button map falls back to the defaults', () => { expect(sanitize({ settings: { pad: { ...DEFAULT_PAD, attack: 0 } } }).settings.pad).toEqual(DEFAULT_PAD); expect(sanitize({ settings: { pad: { ...DEFAULT_PAD, attack: 7 } } }).settings.pad.attack).toBe(7); expect(sanitize({}).settings.pad).toEqual(DEFAULT_PAD); });
});
