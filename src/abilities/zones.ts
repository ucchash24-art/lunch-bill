/** Area effects: domes, wells, mines, storms, and every telegraphed boss / hazard attack. */
import { type V3, add, addTo, clone, dist, dot, len, mul, norm, sub, v3 } from '../core/math';
import { addBuff, gainUlt, heal, hit, perfectDodge, rawDamage } from '../combat/damage';
import { iframes } from '../movement/flight';
import type { World } from '../game/world';
import type { Runner, Zone } from '../combat/types';

export const spawnZone = (w: World, o: { id: number; team: number }, kind: string, pos: V3, r: number, ttl: number, z: Partial<Zone> = {}): Zone => {
  const zn: Zone = { id: w.nextId(), kind, owner: o.id, team: o.team, pos: clone(pos), r, ttl, age: 0, tick: 0, follow: false, dmg: 0, dir: v3(0, -1, 0), len: 0, n: 0, ...z };
  w.zones.push(zn);
  w.ev('zone', o.id, zn.id, pos, r, kind);
  return zn;
};

export const foes = (w: World, team: number, p: V3, r: number): Runner[] => w.runners.filter(o => o.alive && o.team !== team && dist(o.pos, p) < r + o.r);
export const allies = (w: World, team: number, p: V3, r: number): Runner[] => w.runners.filter(o => o.alive && o.team === team && dist(o.pos, p) < r + o.r);

/** Radial burst against runners and other units. */
export const blast = (w: World, o: { id: number; team: number }, p: V3, r: number, dmg: number, kb: number, stag: number, ability: string, ult = false, type: 'kinetic' | 'energy' = 'energy'): number => {
  let n = 0;
  for (const u of w.targets()) {
    if (!u.alive || u.team === o.team || dist(u.pos, p) > r + u.r) continue;
    if (hit(w, u, { dmg, type, dir: norm(add(sub(u.pos, p), v3(0, 0.5, 0))), kb, stag, src: o.id, pos: u.kind === 'runner' ? u.pos : add(u.pos, mul(norm(sub(p, u.pos)), u.r)), ability, ult }) === 'hit') n++;
  }
  w.ev('boom', o.id, 0, p, r, ability);
  return n;
};

const freed = (r: Runner): boolean => r.body.boosting || iframes(r.body);
const pull = (w: World, z: Zone, force: number, dt: number): void => {
  for (const r of foes(w, z.team, z.pos, z.r)) {
    if (r.buffs.spawn || r.buffs.citadel) continue;
    const d = sub(z.pos, r.pos), l = len(d);
    if (l > 1) addTo(r.body.kb, d, (force * (freed(r) ? 0.3 : 1) * dt * 3.2) / l);
    if (!freed(r)) addBuff(r, 'slow', 0.25, 0.35, z.owner);
  }
};

/** Whether a runner currently stands inside a telegraphed danger area. */
export const inDanger = (z: Zone, p: V3, pad = 1.2): boolean => {
  if (z.kind === 'tele' || z.kind === 'bolt') return dist(z.pos, p) < z.r + pad;
  if (z.kind === 'teleline') {
    const d = sub(p, z.pos), t = dot(d, z.dir);
    return t > -pad && t < z.len + pad && len(sub(d, mul(z.dir, t))) < z.r + pad;
  }
  if (z.kind === 'ring') return Math.abs(dist(z.pos, p) - z.r) < 2 + pad;
  return false;
};

const owner = (w: World, z: Zone): Runner | null => w.runner(z.owner);

export const stepZones = (w: World, dt: number): void => {
  for (let i = w.zones.length - 1; i >= 0; i--) {
    const z = w.zones[i]!;
    z.age += dt; z.ttl -= dt; z.tick -= dt;
    const o = owner(w, z);
    if (z.follow) { if (!o || !o.alive) z.ttl = 0; else { z.pos.x = o.pos.x; z.pos.y = o.pos.y; z.pos.z = o.pos.z; } }
    const beat = z.tick <= 0;
    switch (z.kind) {
      case 'dome': for (const a of allies(w, z.team, z.pos, z.r)) addBuff(a, 'armor', 0.2, 0.35, z.owner); break;
      case 'well':
        if (z.age > 0.25) pull(w, z, 17, dt);
        if (beat) { z.tick = 0.5; if (z.age > 0.2) for (const r of foes(w, z.team, z.pos, z.r)) hit(w, r, { dmg: z.dmg, type: 'energy', dir: v3(), kb: 0, stag: 0, src: z.owner, pos: r.pos, ability: 'well', dot: true }); }
        break;
      case 'mine':
        if (z.age > 0.6) for (const u of w.targets()) if (u.alive && u.team !== z.team && dist(u.pos, z.pos) < 6.5 + (u.kind === 'runner' ? 0 : u.r)) {
          const e = u.kind === 'runner' ? (u as Runner) : null;
          if (e && iframes(e.body)) { perfectDodge(w, e, z.owner, false); w.ev('boom', z.owner, 0, z.pos, 5, 'mines'); }
          else blast(w, z, z.pos, 9, z.dmg, 22, 0.5, 'mines');
          z.ttl = 0; break;
        }
        break;
      case 'blackout':
        for (const r of foes(w, z.team, z.pos, z.r)) { addBuff(r, 'silence', 0.3, 1, z.owner); addBuff(r, 'slow', 0.3, 0.3, z.owner); }
        if (beat) {
          z.tick = 0.55; const t = w.targets().filter(u => u.alive && u.team !== z.team && dist(u.pos, z.pos) < z.r + u.r);
          if (t.length) { const u = w.rng.pick(t); w.ev('lightning', z.owner, u.id, u.pos, 0, 'blackout'); hit(w, u, { dmg: z.dmg, type: 'energy', dir: v3(0, -1, 0), kb: 4, stag: 0.22, src: z.owner, pos: u.pos, ability: 'blackout', ult: true }); }
        }
        break;
      case 'horizon':
        pull(w, z, 30, dt);
        if (beat) { z.tick = 0.5; for (const u of w.targets()) if (u.alive && u.team !== z.team && dist(u.pos, z.pos) < z.r + u.r) hit(w, u, { dmg: z.dmg, type: 'energy', dir: v3(), kb: 0, stag: 0, src: z.owner, pos: u.pos, ability: 'horizon', ult: true, dot: true }); }
        if (z.ttl <= 0) blast(w, z, z.pos, z.r * 0.75, 230, 42, 0.7, 'horizon', true);
        break;
      case 'chorus':
        for (const a of allies(w, z.team, z.pos, z.r)) { addBuff(a, 'armor', 0.2, 0.2, z.owner); delete a.buffs.slow; delete a.buffs.silence; }
        if (beat) { z.tick = 0.5; for (const a of allies(w, z.team, z.pos, z.r)) heal(w, a, z.dmg, o); }
        break;
      case 'citadel':
        if (beat) { z.tick = 1; blast(w, z, z.pos, z.r, z.dmg, 12, 0.25, 'citadel', true, 'kinetic'); }
        break;
      case 'decoy': {
        const u = w.unit(z.n);
        if (u) { addTo(u.pos, u.vel, dt); if (w.arena.field.sdf(u.pos) < 1) z.ttl = 0; copyPos(z.pos, u.pos); if (!u.alive) z.ttl = 0; }
        if (z.ttl <= 0) { blast(w, z, z.pos, 10, z.dmg, 20, 0.45, 'afterimage'); w.removeUnit(z.n); }
        break;
      }
      // ---- telegraphed strikes (bosses, storms, hazards)
      case 'tele': case 'bolt': case 'teleline':
        if (z.kind === 'teleline' && z.follow && z.ttl > 0.35) break;
        if (z.ttl <= 0) {
          for (const r of w.runners) if (r.alive && r.team !== z.team && inDanger(z, r.pos)) {
            const out = z.kind === 'teleline' ? norm(sub(sub(r.pos, z.pos), mul(z.dir, dot(sub(r.pos, z.pos), z.dir)))) : norm(sub(r.pos, z.pos));
            hit(w, r, { dmg: z.dmg, type: z.kind === 'bolt' ? 'energy' : 'kinetic', dir: out, kb: 26, stag: 0.55, src: z.owner, pos: r.pos, ability: z.kind, melee: z.n === 1 });
          }
          w.ev(z.kind === 'bolt' ? 'lightning' : 'boom', z.owner, 0, z.pos, z.r, z.kind);
        }
        break;
      case 'ring': { // an expanding shell: evade *through* it
        const prev = z.r; z.r += z.len * dt;
        for (const r of w.runners) {
          if (!r.alive || r.team === z.team) continue;
          const d = dist(z.pos, r.pos);
          if (d > prev - 1 && d <= z.r + 1 && z.tick !== r.id) {
            if (iframes(r.body)) { if (r.body.evAge < 0.3 && r.counterT <= 0) perfectDodge(w, r, z.owner, false); }
            else hit(w, r, { dmg: z.dmg, type: 'energy', dir: norm(sub(r.pos, z.pos)), kb: 24, stag: 0.4, src: z.owner, pos: r.pos, ability: 'ring' });
          }
        }
        break;
      }
      case 'hazard': if (beat) { z.tick = 0.4; for (const r of w.runners) if (r.alive && dist(r.pos, z.pos) < z.r) rawDamage(w, r, z.dmg, 0, 'hazard'); } break;
    }
    if (z.ttl <= 0) w.zones.splice(i, 1);
  }
};
const copyPos = (o: V3, a: V3): void => { o.x = a.x; o.y = a.y; o.z = a.z; };
export { gainUlt };
