/** What each special actually does when its wind-up completes. Metadata lives in characters/roster.ts. */
import { add, addTo, clone, cross, dirOf, dist, dot, len, mul, norm, pitchOf, rightOf, sub, v3, yawOf, type V3 } from '../core/math';
import { addBuff, giveShield, heal, hit, setState } from '../combat/damage';
import type { World } from '../game/world';
import type { Runner, Rush, Unit } from '../combat/types';
import { allies, blast, foes, spawnZone } from './zones';
import { leadDir, spawnProj } from '../projectiles/projectiles';

const rush = (w: World, r: Runner, t: Unit | null, o: Partial<Rush> & { id: string }): void => {
  const dir = t ? norm(sub(t.pos, r.pos)) : dirOf(r.body.yaw, r.body.pitch);
  r.rush = { hits: 1, speed: 70, maxT: 0.6, t: 0, dmg: 100, last: 100, kb: 10, lastKb: 26, stag: 0.4, type: 'kinetic', warp: false, ult: false, tgt: t?.id ?? 0, dir, gap: 0, passed: false, ...o };
  setState(r, 'rush', r.rush.maxT);
};
const muzzle = (r: Runner): V3 => add(r.pos, mul(dirOf(r.body.yaw, r.body.pitch), 1.6));

const teleport = (w: World, r: Runner, p: V3, face: V3 | null): void => {
  w.ev('blink', r.id, 0, clone(r.pos));
  w.arena.field.resolve(p, 1.5); w.arena.field.resolve(p, 1.5);
  r.pos.x = p.x; r.pos.y = p.y; r.pos.z = p.z; w.clampPos(r.pos);
  if (face) { const d = sub(face, r.pos); r.body.yaw = r.body.tYaw = yawOf(d); r.body.pitch = r.body.tPitch = pitchOf(d); }
  r.body.vel = mul(dirOf(r.body.yaw, r.body.pitch), 26);
  w.ev('blink', r.id, 1, clone(r.pos));
};
export const warpBehind = (w: World, r: Runner, u: Unit, d = 4.2): void => {
  const f = u.kind === 'runner' ? dirOf((u as Runner).body.yaw, (u as Runner).body.pitch) : norm(sub(u.pos, r.pos));
  const back = u.kind === 'runner' ? mul(f, -(d + u.r)) : mul(f, -(d + u.r));
  teleport(w, r, add(u.pos, back), u.pos);
};

export const FIRE: Record<string, (w: World, r: Runner, t: Unit | null) => void> = {
  comet: (w, r, t) => rush(w, r, t, { id: 'comet', speed: 74, maxT: 0.62, dmg: 128, last: 128, lastKb: 30, stag: 0.6 }),
  nova: (w, r) => {
    blast(w, r, r.pos, 12, 112, 32, 0.6, 'nova', false, 'kinetic');
    for (const p of w.projs) if (p.team !== r.team && dist(p.pos, r.pos) < 14) p.ttl = 0;
  },
  meteor: (w, r, t) => rush(w, r, t, { id: 'meteor', hits: 6, speed: 78, maxT: 2.8, dmg: 72, last: 165, kb: 7, lastKb: 48, stag: 0.42, ult: true, gap: 0.12 }),

  blink: (w, r, t) => {
    if (t && dist(t.pos, r.pos) < 48 + t.r) warpBehind(w, r, t);
    else {
      const i = r.input, R = rightOf(r.body.yaw), f = dirOf(r.body.yaw, r.body.pitch);
      const d = i.sx || i.sy ? norm(add(mul(R, i.sx), v3(0, i.sy, 0))) : f;
      const reach = Math.max(2, w.arena.field.ray(r.pos, d, 24, 1.4) - 0.5);
      teleport(w, r, add(r.pos, mul(d, reach)), null);
    }
    addBuff(r, 'next', 1.6, 0.3);
  },
  afterimage: (w, r) => {
    const u = w.addUnit({ team: r.team, kind: 'decoy', pos: clone(r.pos), vel: mul(dirOf(r.body.yaw, r.body.pitch), 24), r: 1.3, hp: 60, name: r.name });
    spawnZone(w, r, 'decoy', r.pos, 10, 2.6, { dmg: 95, n: u.id });
    addBuff(r, 'cloak', 2.4, 1);
    for (const o of w.runners) if (o.team !== r.team && o.tgt === r.id) { o.tgt = u.id; o.input.tgt = u.id; }
    for (const p of w.projs) if (p.tgt === r.id) p.tgt = u.id;
  },
  thousand: (w, r, t) => rush(w, r, t, { id: 'thousand', hits: 7, speed: 95, maxT: 2.4, dmg: 62, last: 120, kb: 2, lastKb: 26, stag: 0.34, warp: true, ult: true, gap: 0.24 }),

  dome: (w, r) => { spawnZone(w, r, 'dome', r.pos, 13, 7); for (const a of allies(w, r.team, r.pos, 13)) giveShield(a, 70, 5); },
  gravslam: (w, r) => {
    for (const o of foes(w, r.team, r.pos, 24)) { const d = sub(r.pos, o.pos); addTo(o.body.kb, norm(d), Math.min(len(d) * 2.6, 46)); }
    blast(w, r, r.pos, 23, 104, 0, 0.8, 'gravslam', false, 'kinetic');
  },
  citadel: (w, r) => { addBuff(r, 'citadel', 7, 1); giveShield(r, 120, 7); spawnZone(w, r, 'citadel', r.pos, 13, 7, { follow: true, dmg: 44, tick: 0.6 }); },

  rail: (w, r, t) => {
    const d = r.beamDir, m = muzzle(r), max = w.arena.field.ray(m, d, 170, 0.1);
    for (const u of w.targets()) {
      if (!u.alive || u.team === r.team) continue;
      const v = sub(u.pos, m), k = dot(v, d);
      if (k < 0 || k > max + u.r || len(sub(v, mul(d, k))) > u.r + 0.9) continue;
      hit(w, u, { dmg: 178, type: 'pierce', dir: d, kb: 26, stag: 0.5, src: r.id, pos: add(m, mul(d, k)), ability: 'rail', unblockable: true });
    }
    addTo(r.body.kb, d, -14); w.ev('fire', r.id, t?.id ?? 0, add(m, mul(d, max)), max, 'rail');
  },
  seekers: (w, r, t) => {
    const f = dirOf(r.body.yaw, r.body.pitch), R = rightOf(r.body.yaw), U = cross(R, f);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, o = add(mul(R, Math.cos(a)), mul(U, Math.sin(a)));
      spawnProj(w, r, add(muzzle(r), mul(o, 0.8)), norm(add(f, mul(o, 0.75))), 58, { kind: 'seeker', dmg: 33, homing: 3.1, tgt: t?.id ?? 0, ttl: 2.6, r: 0.8, ability: 'seekers', stag: 0.1, kb: 3 });
    }
  },
  sunlance: (w, r, t) => { r.beamDir = t ? norm(sub(t.pos, r.pos)) : dirOf(r.body.yaw, r.body.pitch); setState(r, 'beam', 2.4); r.shotT = 0; },

  snare: (w, r, t) => { spawnProj(w, r, muzzle(r), t ? leadDir(r.pos, t, 92) : dirOf(r.body.yaw, r.body.pitch), 92, { kind: 'snare', dmg: 62, homing: 1.5, tgt: t?.id ?? 0, ttl: 0.95, r: 1.3, ability: 'snare', stag: 0.25 }); },
  emp: (w, r) => {
    for (const o of foes(w, r.team, r.pos, 18)) { addBuff(o, 'silence', 2.4, 1, r.id); o.body.energy = Math.max(0, o.body.energy - 30); }
    for (const p of w.projs) if (p.team !== r.team && dist(p.pos, r.pos) < 18) p.ttl = 0;
    blast(w, r, r.pos, 18, 74, 14, 0.4, 'emp');
  },
  blackout: (w, r) => { spawnZone(w, r, 'blackout', r.pos, 34, 6.5, { follow: true, dmg: 74 }); },

  shadow: (w, r, t) => { const low = t && t.hp / t.maxHp < 0.35; rush(w, r, t, { id: 'shadow', speed: 88, maxT: 0.45, dmg: low ? 200 : 112, last: low ? 200 : 112, lastKb: 8, stag: 0.5 }); },
  mark: (w, r, t) => { spawnProj(w, r, muzzle(r), t ? leadDir(r.pos, t, 100) : dirOf(r.body.yaw, r.body.pitch), 100, { kind: 'mark', dmg: 34, homing: 2, tgt: t?.id ?? 0, ttl: 0.8, r: 1, ability: 'mark' }); },
  sentence: (w, r, t) => { const m = t ? 1 - t.hp / t.maxHp : 0; const d = 250 + (t && t.kind === 'runner' ? m * t.maxHp * 0.45 : 180); rush(w, r, t, { id: 'sentence', speed: 100, maxT: 1.5, dmg: d, last: d, lastKb: 40, stag: 0.9, ult: true }); },

  well: (w, r, t) => {
    const d = t ? leadDir(r.pos, t, 60, 0.9) : dirOf(r.body.yaw, r.body.pitch), range = t ? Math.min(dist(t.pos, r.pos), 75) : 40;
    spawnProj(w, r, muzzle(r), d, 62, { kind: 'wellseed', dmg: 34, homing: 0.4, tgt: t?.id ?? 0, ttl: range / 62 + 0.05, r: 1.1, ability: 'well' });
  },
  mines: (w, r) => {
    const mine = w.zones.filter(z => z.kind === 'mine' && z.owner === r.id);
    for (const z of mine.slice(0, Math.max(0, mine.length - 3))) z.ttl = 0;
    const f = dirOf(r.body.yaw, r.body.pitch), R = rightOf(r.body.yaw);
    for (let i = -1; i <= 1; i++) { const p = add(r.pos, add(mul(f, -4 - Math.abs(i) * 3), mul(R, i * 9))); w.arena.field.resolve(p, 1.2); spawnZone(w, r, 'mine', p, 6.5, 14, { dmg: 98 }); }
  },
  horizon: (w, r, t) => { const p = t && dist(t.pos, r.pos) < 90 ? clone(t.pos) : add(r.pos, mul(dirOf(r.body.yaw, r.body.pitch), 40)); spawnZone(w, r, 'horizon', p, 30, 4.4, { dmg: 40, tick: 0.5 }); },

  mend: (w, r) => { for (const a of allies(w, r.team, r.pos, 28)) heal(w, a, a === r ? 105 : 145, r); w.ev('boom', r.id, 0, r.pos, 28, 'mend'); },
  overdrive: (w, r) => {
    const a = w.runners.filter(o => o !== r && o.alive && o.team === r.team && dist(o.pos, r.pos) < 45).sort((x, y) => dist(x.pos, r.pos) - dist(y.pos, r.pos))[0];
    for (const o of a ? [r, a] : [r]) { addBuff(o, 'haste', 5, 0.22, r.id); addBuff(o, 'amp', 5, a ? 0.2 : 0.26, r.id); w.ev('fire', r.id, o.id, clone(o.pos), 0, 'overdrive'); }
  },
  chorus: (w, r) => { spawnZone(w, r, 'chorus', r.pos, 32, 7, { follow: true, dmg: 34 }); },
};
