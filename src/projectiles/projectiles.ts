import { type V3, add, addTo, clamp, clone, dist, dot, len, mul, norm, segDist, sub, v3 } from '../core/math';
import { addBuff, hit, stagger } from '../combat/damage';
import type { World } from '../game/world';
import type { Projectile, Runner, Unit } from '../combat/types';
import { spawnZone } from '../abilities/zones';

export const spawnProj = (w: World, o: { id: number; team: number }, pos: V3, dir: V3, speed: number, p: Partial<Projectile> & { kind: string }): Projectile => {
  const pr: Projectile = {
    id: w.nextId(), owner: o.id, team: o.team, pos: clone(pos), vel: mul(dir, speed), r: 0.8, dmg: 20, type: 'energy', ttl: 2, homing: 0, tgt: 0,
    origin: clone(pos), ability: '', reflected: false, stag: 0, kb: 0, curve: null, ...p,
  };
  w.projs.push(pr);
  return pr;
};

/** First-order intercept: where to aim so a projectile of `speed` meets the target. */
export const leadDir = (from: V3, u: Unit, speed: number, amount = 0.85): V3 => {
  const d = sub(u.pos, from), t = clamp(len(d) / speed, 0, 1.2) * amount;
  return norm(add(d, mul(u.vel, t)));
};

export const reflect = (w: World, p: Projectile, by: Runner): void => {
  const src = w.runner(p.owner) ?? w.unit(p.owner);
  p.team = by.team; p.tgt = p.owner; p.owner = by.id; p.reflected = true; p.ttl = Math.max(p.ttl, 1.6); p.homing = Math.max(p.homing, 3); p.dmg *= 1.35; p.origin = clone(p.pos);
  const s = Math.max(len(p.vel) * 1.25, 80);
  p.vel = mul(src ? norm(sub(src.pos, p.pos)) : mul(norm(p.vel), -1), s);
  w.ev('reflect', by.id, p.id, p.pos);
};

const onEnd = (w: World, p: Projectile, struck: Runner | null): void => {
  const o = w.runner(p.owner);
  if (p.kind === 'wellseed' && o) spawnZone(w, o, 'well', p.pos, 14, 4.2, { dmg: 24 });
  if (p.kind === 'snare' && struck) { addBuff(struck, 'slow', 2.4, 0.5, p.owner); addBuff(struck, 'silence', 1.6, 1, p.owner); if (struck.st === 'cast') stagger(w, struck, 0.35); }
  if (p.kind === 'mark' && struck) addBuff(struck, 'mark', 5, 1, p.owner);
};

export const stepProjectiles = (w: World, dt: number): void => {
  const f = w.arena.field, from = v3();
  for (let i = w.projs.length - 1; i >= 0; i--) {
    const p = w.projs[i]!;
    p.ttl -= dt;
    let dead = p.ttl <= 0, struck: Runner | null = null;
    if (p.homing && p.tgt) {
      const u = w.unit(p.tgt);
      if (u && u.alive && !(u.kind === 'runner' && (u as Runner).buffs.cloak)) {
        const s = len(p.vel), d = norm(sub(u.pos, p.pos)), c = mul(p.vel, 1 / s);
        // a sharp evade breaks tracking
        const loose = u.kind === 'runner' && (u as Runner).body.evAge < 0.4 ? 0.12 : 1;
        if (dot(d, c) > -0.2) { const k = clamp(p.homing * loose * dt * 2.2, 0, 0.5); p.vel = mul(norm({ x: c.x + (d.x - c.x) * k, y: c.y + (d.y - c.y) * k, z: c.z + (d.z - c.z) * k }), s); }
      }
    }
    if (p.curve) { addTo(p.vel, p.curve, dt); p.curve = mul(p.curve, 1 - 3 * dt); }
    from.x = p.pos.x; from.y = p.pos.y; from.z = p.pos.z;
    addTo(p.pos, p.vel, dt);
    for (const z of w.zones) if (z.kind === 'dome' && z.team !== p.team && dist(z.pos, p.pos) < z.r && dist(z.pos, p.origin) > z.r) { dead = true; w.ev('block', z.owner, p.owner, p.pos, 0); }
    if (!dead) for (const u of w.targets()) {
      if (u.team === p.team || !u.alive) continue;
      if (segDist(from, p.pos, u.pos) > p.r + u.r) continue;
      const res = hit(w, u, { dmg: p.dmg, type: p.type, dir: norm(p.vel), kb: p.kb, stag: p.stag, src: p.owner, pos: p.pos, proj: p, ability: p.ability || undefined, basic: !p.ability });
      if (res === 'dodge' || res === 'immune') continue;
      const r = u.kind === 'runner' ? (u as Runner) : null;
      if (r && (res === 'parry' || (res === 'block' && r.ch.guard.kind === 'mirror'))) { reflect(w, p, r); break; }
      dead = true; if (res === 'hit') struck = r;
      break;
    }
    if (!dead && f.sdf(p.pos) < p.r * 0.4) { dead = true; w.ev('boom', p.owner, 0, p.pos, 1, 'wall'); }
    if (dead) { onEnd(w, p, struck); w.projs.splice(i, 1); }
  }
};
