import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { parse } from '../src/core/save';
import { RideCamera } from '../src/ride/camera';
import { Rider, type Controls } from '../src/ride/rider';
import { Session } from '../src/ride/session';
import { Sea } from '../src/sea/sea';

/** Repeatable random numbers */
const rng = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
function ride(seconds: number, hands: (t: number, r: Rider, s: Session) => Controls & { hop?: boolean }, each: (t: number, r: Rider, s: Session, sea: Sea, cam: THREE.PerspectiveCamera) => void = () => {}, fps = 60, wave = false, aspect = 1.78) {
  const sea = new Sea(), r = new Rider(sea), s = new Session(sea, r), c = new THREE.PerspectiveCamera(56, aspect), rc = new RideCamera(c, sea), rnd = rng(7); rc.portrait = Math.max(0, 1 - aspect); s.onShift = d => rc.shift(-d);
  if (wave) { sea.amp = 1; sea.offset = -6; sea.peel = 13; s.phase = 'wave'; s.length = 95; }
  for (let i = 0; i < seconds * fps; i++) { const t = i / fps, h = hands(t, r, s); if (h.hop) r.hop(); s.step(1 / fps, rnd); r.step(1 / fps, h); rc.update(1 / fps, r); c.updateMatrixWorld(); each(t, r, s, sea, c); r.events.length = 0; }
  return { r, s, sea };
}
const none = () => ({ steer: 0, stall: 0 });
const restless = (seed: number) => { const g = rng(seed); let steer = 0, stall = 0, next = 0; return (t: number) => { let hop = false; if (t > next) { next = t + 0.3 + g() * 2.2; steer = [-1, -0.5, 0, 0.5, 1][Math.floor(g() * 5)]; stall = g() < 0.22 ? 1 : 0; hop = g() < 0.15; } return { steer, stall, hop }; }; };

describe('the ride', () => {
  it('flows from open ocean to the wave and back again, for ever', () => {
    const seen: string[] = []; ride(330, none, (_, __, s) => { if (seen.at(-1) !== s.phase) seen.push(s.phase); });
    expect(seen.slice(0, 7)).toEqual(['open', 'rise', 'wave', 'fade', 'open', 'rise', 'wave']);
  });
  it('holds a line on the face with hands off', () => {
    ride(80, none, (t, r) => { if (t > 5) { expect(r.q).toBeGreaterThan(0.4); expect(r.q).toBeLessThan(1.1); expect(r.air).toBe(false); } }, 60, true);
  });
  for (const seed of [3, 11, 29]) it(`stays on the water, in bounds and in control under restless hands (${seed})`, () => {
    let far = 0; ride(240, restless(seed), (_, r, s, sea) => {
      for (const v of [r.u, r.speed, r.heading, r.pos.x, r.pos.y, sea.peel, r.quat.x]) expect(Number.isFinite(v)).toBe(true);
      expect(r.speed).toBeGreaterThanOrEqual(6); expect(r.speed).toBeLessThanOrEqual(19); if (s.phase === 'wave') far = Math.max(far, r.q); if (!r.air) expect(r.pos.distanceTo(r.frame.p)).toBeLessThan(0.01);
    }); expect(far).toBeLessThan(3.6);
  });
  it('climbs with left, drops with right', () => {
    const up = ride(2, () => ({ steer: -0.5, stall: 0 }), undefined, 60, true).r.q, down = ride(2, () => ({ steer: 0.5, stall: 0 }), undefined, 60, true).r.q; expect(up).toBeLessThan(0.45); expect(down).toBeGreaterThan(0.95);
  });
  it('flies off the lip and always comes back down to the face', () => {
    let up = 0, high = 0; const { r } = ride(6, t => ({ steer: t < 2.6 ? -1 : 0, stall: 0 }), (_, r) => { for (const e of r.events) if (e.k === 'launch') up++; if (r.air) high = Math.max(high, r.pos.y - r.frame.p.y); }, 60, true); expect(up).toBeGreaterThan(0); expect(high).toBeGreaterThan(0.8); expect(r.air).toBe(false);
  });
  it('lets the barrel catch a stalled surfer, then lets them out', () => {
    let inside = 0; const out: number[] = []; ride(30, t => ({ steer: 0, stall: t > 1 && t < 12 ? 1 : 0 }), (_, r) => { inside = Math.max(inside, r.barrel); for (const e of r.events) if (e.k === 'barrelOut') out.push(e.v); }, 60, true); expect(inside).toBeGreaterThan(0.95); expect(out[0]).toBeGreaterThan(4);
  });
  it('feels the same at 30 and 144 frames a second', () => {
    const h = (t: number) => ({ steer: Math.sin(t * 1.3) * 0.7, stall: 0 }), a = ride(8, h, undefined, 30, true).r, b = ride(8, h, undefined, 144, true).r; expect(Math.abs(a.q - b.q)).toBeLessThan(0.08); expect(Math.abs(a.speed - b.speed)).toBeLessThan(0.5);
  });
});

describe('smoothness', () => {
  it('never jolts the camera or snaps the board', () => {
    const p = new THREE.Vector3(), v = new THREE.Vector3(), was = new THREE.Vector3(), q = new THREE.Quaternion(); let n = 0, jolt = 0, snap = 0, at = 0, how = '';
    ride(200, restless(5), (t, r, s, sea, c) => { const o = c.position.clone(); o.x += sea.origin; v.copy(o).sub(p).multiplyScalar(60); if (n > 60) { const a = v.distanceTo(was) * 60; if (a > jolt) { jolt = a; at = t; how = `${s.phase} air=${r.air} b=${r.barrel.toFixed(2)}`; } snap = Math.max(snap, q.angleTo(r.quat) * 60); } was.copy(v); p.copy(o); q.copy(r.quat); n++; });
    console.log(`peak camera acceleration ${jolt.toFixed(1)} m/s² at ${at.toFixed(1)} s (${how}); peak board rotation ${snap.toFixed(2)} rad/s`); expect(jolt).toBeLessThan(60); expect(snap).toBeLessThan(5);
  });
  for (const [name, aspect] of [['wide screen', 1.78], ['upright phone', 0.46]] as const) it(`keeps the camera out of the water and the surfer in view (${name})`, () => {
    const e = new THREE.Vector3(); let wet = 0, n = 0, lost = 0; const p = new THREE.Vector3(), a = new THREE.Vector3(), where: string[] = [];
    ride(240, restless(17), (t, r, s, sea, c) => { if (Math.round(t * 60) % 6) return; n++;
      let over = 0; sea.point(-70 + c.position.x, c.position.z, a); for (let u = -69.7; u < 70; u += 0.3) { sea.point(u + c.position.x, c.position.z, p); if ((a.x - c.position.x) * (p.x - c.position.x) <= 0 && a.x !== p.x) { const k = (c.position.x - a.x) / (p.x - a.x); if (a.y + (p.y - a.y) * k > c.position.y) over++; } a.copy(p); }
      if (over % 2) { wet++; if (where.length < 12) where.push(`${t.toFixed(1)}s ${s.phase} st=${sea.stage(c.position.z).toFixed(2)} y=${c.position.y.toFixed(1)} q=${r.q.toFixed(2)} air=${r.air}`); } e.copy(r.pos); e.y += 0.8; e.project(c); if (Math.abs(e.x) > 1 || Math.abs(e.y) > 1) { lost++; if (where.length < 9) where.push(`lost ${t.toFixed(1)} ${s.phase} x=${e.x.toFixed(2)} y=${e.y.toFixed(2)} q=${r.q.toFixed(2)} air=${r.air} px=${r.pos.x.toFixed(1)},${r.pos.y.toFixed(1)} st=${sea.stage(0).toFixed(2)}`); } }, 60, false, aspect);
    console.log(`${name}: camera in water ${((wet / n) * 100).toFixed(2)}% of the time, surfer out of frame ${((lost / n) * 100).toFixed(2)}%`, where); expect(wet / n).toBeLessThan(0.004); expect(lost / n).toBeLessThan(0.002);
  });
});

describe('saves', () => {
  it('survives damaged or hostile data', () => { expect(parse('nonsense').barrel).toBe(0); expect(parse('{"barrel":"x","ride":-4,"settings":{"quality":"huge","music":0.2}}')).toMatchObject({ barrel: 0, ride: 0, settings: { quality: 'auto', music: 0.2 } }); expect(parse('null').air).toBe(0); });
});
