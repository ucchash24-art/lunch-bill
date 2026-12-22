/** Damage resolution: the single place where a hit becomes a dodge, parry, block, stagger or elimination. */
import { add, addTo, clamp, dirOf, dist, dot, mul, norm, sub, v3, yawOf, pitchOf } from '../core/math';
import { COUNTER_WINDOW, ENERGY_MAX, FLOW_MAX } from '../core/constants';
import { iframes } from '../movement/flight';
import type { World } from '../game/world';
import type { BuffKind, HitResult, HitSpec, Runner, State, Unit } from './types';
import { DUEL_EDGE } from '../characters/roster';

export const setState = (r: Runner, st: State, d = 0): void => { r.st = st; r.stT = 0; r.stD = d; r.hitDone = false; };
export const addBuff = (r: Runner, k: BuffKind, t: number, mag = 0, src = 0): void => {
  const b = r.buffs[k];
  if (b && b.t > t && b.mag >= mag) return;
  r.buffs[k] = { t, mag, src };
};
export const gainUlt = (r: Runner, n: number): void => { if (r.st !== 'dead') r.ult = clamp(r.ult + n, 0, 100); };

export const toFly = (r: Runner): void => {
  setState(r, 'fly'); r.rush = null; r.clash = null; r.cast = ''; r.isCounter = false;
  r.body.tYaw = r.body.yaw; r.body.tPitch = r.body.pitch; r.body.offHold = 0.2;
};

export const stagger = (w: World, r: Runner, t: number, force = false): boolean => {
  if (!force && (r.stagImm > 0 || r.buffs.citadel || r.st === 'clash')) return false;
  if (!force && r.st === 'cast' && r.cast && r.ch[r.cast].armor) return false;
  if (!force && r.st === 'rush' && r.rush!.ult) return false;
  if (r.st === 'cast' && r.cast) {
    w.ev('interrupt', r.id, r.lastHitBy, r.pos, 0, r.cast);
    if (r.cast === 'q') r.cdq = r.ch.q.cd * 0.5; else if (r.cast === 'e') r.cde = r.ch.e.cd * 0.5; else r.ult = 55;
  }
  if (r.st === 'stagger') r.stD = Math.min(r.stT + t, 1.5); else setState(r, 'stagger', t);
  r.rush = null; r.cast = ''; r.guard = false; r.body.boosting = false;
  // passive: Brann shrugs off back-to-back light staggers
  if (r.ch.id === 'bastion' && !force) r.stagImm = t + 0.45;
  return true;
};

export const heal = (w: World, r: Runner, n: number, by: Runner | null): void => {
  if (!r.alive || n <= 0) return;
  const got = Math.min(n, r.maxHp - r.hp);
  if (got <= 0) return;
  r.hp += got;
  if (by) { by.stats.heal += got; if (by !== r) gainUlt(by, got * 0.03); }
  w.ev('heal', by?.id ?? 0, r.id, r.pos, got);
};
export const giveShield = (r: Runner, n: number, t = 6): void => { r.shield = Math.min(350, r.shield + n); r.shieldT = Math.max(r.shieldT, t); };

export const perfectDodge = (w: World, r: Runner, srcId: number, ult: boolean): void => {
  r.stats.dodges++; r.counterT = COUNTER_WINDOW; r.counterTgt = srcId;
  r.body.energy = Math.min(ENERGY_MAX, r.body.energy + 24); r.body.flow = Math.min(FLOW_MAX, r.body.flow + 1); r.body.flowT = 2.5;
  gainUlt(r, 6);
  w.ev(ult ? 'escape' : 'dodge', r.id, srcId, r.pos);
  if (ult) r.stats.escapes++;
  const a = w.runner(srcId);
  if (a) {
    addBuff(a, 'exposed', 0.9, 0.2);
    if (a.st === 'melee') { a.hitDone = true; a.stT = Math.max(a.stT, 0.3); addBuff(a, 'slow', 0.7, 0.45); }
    if (a.st === 'rush' && !a.rush!.warp) { a.rush!.passed = true; if (a.rush!.ult) { a.rush!.hits = 1; a.rush!.maxT = Math.min(a.rush!.maxT, a.rush!.t + 0.15); } }
  }
  w.boss?.onPerfect(w, srcId);
};

const onParry = (w: World, r: Runner, h: HitSpec): void => {
  r.stats.parries++; r.guardAge = 0; r.counterT = COUNTER_WINDOW; r.counterTgt = h.src;
  r.body.energy = Math.min(ENERGY_MAX, r.body.energy + 26);
  gainUlt(r, 8);
  w.ev('parry', r.id, h.src, h.pos, h.proj ? 1 : 0);
  const a = w.runner(h.src);
  if (a && h.melee) {
    stagger(w, a, 1.0, true); addBuff(a, 'exposed', 1.1, 0.2);
    addTo(a.body.kb, norm(sub(a.pos, r.pos)), 9);
    if (r.ch.guard.kind === 'riposte') { // Vesper steps behind the attacker
      const f = dirOf(a.body.yaw, 0), p = add(a.pos, mul(f, -4));
      w.arena.field.resolve(p, 1.4); w.ev('blink', r.id, 0, { ...r.pos }); r.pos.x = p.x; r.pos.y = p.y; r.pos.z = p.z;
      const d = sub(a.pos, r.pos); r.body.yaw = r.body.tYaw = yawOf(d); r.body.pitch = r.body.tPitch = pitchOf(d);
      addBuff(r, 'next', 1.4, 0.25);
    }
  }
  w.boss?.onPerfect(w, h.src);
};

export const hit = (w: World, u: Unit, h: HitSpec): HitResult => {
  if (!u.alive || w.match.phase !== 'live') return 'immune';
  const a = w.runner(h.src);
  let dmg = h.dmg;
  // ---- attacker modifiers
  if (a) {
    if (a.buffs.amp) dmg *= 1 + a.buffs.amp.mag;
    if (a.buffs.next && !h.dot) { dmg *= 1 + a.buffs.next.mag; delete a.buffs.next; }
    if (a.ch.id === 'kairo' && h.melee) dmg *= 1 + clamp((a.body.spd - 26) / 24, 0, 1) * 0.25;
    if (a.ch.id === 'solenne' && h.proj) dmg *= 1 + clamp((dist(h.proj.origin, u.pos) - 20) / 50, 0, 1) * 0.25;
    if (a.ch.id === 'vesper' && u.kind === 'runner' && !h.dot && dot(dirOf((u as Runner).body.yaw, (u as Runner).body.pitch), norm(sub(u.pos, a.pos))) > 0.35) dmg *= 1.28;
    if (a.ch.id === 'orrin' && u.kind === 'runner' && (u as Runner).buffs.slow) dmg *= 1.15;
    if (a.bot) dmg *= w.botDamage(a);
    if (w.cfg.mode === 'duel') dmg *= (DUEL_EDGE[a.ch.id] ?? 1) / (DUEL_EDGE[(u as Runner).ch?.id ?? ''] ?? 1);
  }
  if (u.kind !== 'runner') {
    w.hitUnit(u, dmg, h, a);
    if (a) credit(a, dmg, h);
    return 'hit';
  }
  const r = u as Runner;
  if (r.buffs.spawn || r.st === 'execd' || r.st === 'clash') return 'immune';
  if (r.st === 'rush' && r.rush!.warp) return 'immune';
  if (r.phaseT > 0) return 'dodge';
  if (iframes(r.body) && !h.undodgeable && !h.dot) return 'dodge';
  // ---- guard & parry (latency leniency favours the defender, capped so it cannot be abused)
  if (r.guard && !h.unblockable && !h.dot) {
    if (r.guardAge < r.ch.guard.window + Math.min(r.latency, 0.08)) { onParry(w, r, h); return 'parry'; }
    const g = r.ch.guard;
    r.body.energy -= dmg * (g.kind === 'bulwark' ? 0.055 : 0.12);
    dmg *= 1 - g.block;
    if (g.kind === 'static' && h.melee && a) addBuff(a, 'slow', 1.2, 0.4, r.id);
    if (r.body.energy <= 0) { r.body.energy = 0; w.ev('guardbreak', r.id, h.src, h.pos); stagger(w, r, 1.1, true); }
    applyDamage(w, r, dmg, h, a);
    addTo(r.body.kb, h.dir, h.kb * 0.35);
    w.ev('block', r.id, h.src, h.pos, dmg);
    return 'block';
  }
  dmg *= r.ch.res[h.type];
  if (r.buffs.armor) dmg *= 1 - r.buffs.armor.mag;
  if (r.buffs.exposed) dmg *= 1 + r.buffs.exposed.mag;
  if (r.buffs.citadel) { dmg *= 0.6; if (a && !h.dot && h.src !== r.id) { applyDamage(w, a, dmg * 0.35, { ...h, dmg: 0, src: r.id, dot: true }, r); w.ev('hit', r.id, a.id, a.pos, dmg * 0.35, 'thorn'); } }
  if (r.comboTaken > 3) dmg *= Math.max(0.5, 1 - (r.comboTaken - 3) * 0.09); // damage scaling keeps combos fair
  // ---- interception: catching someone mid-escape
  if (a && !h.dot && !h.proj && (r.body.boosting || (r.body.evAge > 0.34 && r.body.evAge < 0.75)) && h.stag > 0 && dist(a.pos, r.pos) < 14) {
    dmg *= 1.22; a.stats.intercepts++; gainUlt(a, 4); w.ev('intercept', a.id, r.id, h.pos); stagger(w, r, Math.max(h.stag, 0.55));
  }
  if (r.buffs.mark && a && a.id === r.buffs.mark.src && h.melee) { dmg += 125; delete r.buffs.mark; w.ev('boom', a.id, r.id, r.pos, 5, 'mark'); }
  if (!h.dot) {
    r.comboTaken++; r.comboTakenT = 1.1;
    if (h.stag > 0 && stagger(w, r, h.stag)) w.ev('stagger', r.id, h.src, r.pos, h.stag);
    if (r.comboTaken >= 7) { r.stagImm = Math.max(r.stagImm, 1.1); r.comboTaken = 3; } // no infinite juggles
  }
  if (h.kb) { const s = r.buffs.citadel ? 0.2 : 1; addTo(r.body.kb, h.dir, h.kb * s); if (h.kb >= 24) r.launchT = 0.7; }
  if (a && a.ch.id === 'tesk' && h.basic && ++a.basicHits % 3 === 0) r.body.energy = Math.max(0, r.body.energy - 12);
  if (a && a.ch.id === 'ayla' && h.basic) {
    for (const o of w.runners) if (o.alive && o.team === a.team && dist(o.pos, a.pos) < 30) heal(w, o, dmg * (o === a ? 0.18 : 0.35), a);
  }
  w.ev('hit', h.src, r.id, h.pos, dmg, h.ability ?? (h.melee ? 'melee' : h.proj ? h.proj.kind : 'env'));
  applyDamage(w, r, dmg, h, a);
  return 'hit';
};

const credit = (a: Runner, dmg: number, h: HitSpec): void => {
  a.stats.dmg += dmg; gainUlt(a, dmg * (h.ult ? 0.004 : 0.026));
  if (h.ability) { a.stats.abHits++; a.stats.abDmg += dmg; }
  if (h.ult) a.stats.ultHits++;
  if (!h.dot) { a.comboHits++; a.comboHitsT = 1.6; a.stats.maxCombo = Math.max(a.stats.maxCombo, a.comboHits); }
};

const applyDamage = (w: World, r: Runner, dmg: number, h: HitSpec, a: Runner | null): void => {
  if (!r.alive) return;
  const sh = Math.min(r.shield, dmg * (h.type === 'pierce' ? 0.3 : 1));
  r.shield -= sh;
  const real = Math.min(dmg - sh, r.hp);
  r.hp -= dmg - sh;
  r.stats.taken += real; gainUlt(r, real * 0.016);
  if (a && a !== r) { credit(a, real + sh, h); r.hitBy.set(a.id, w.t); r.lastHitBy = a.id; } else if (h.src) r.lastHitBy = h.src;
  if (r.hp <= 0) {
    if (r.dummy) { r.hp = r.maxHp; return; }
    w.kill(r, a ? a.id : (w.t - (r.hitBy.get(r.lastHitBy) ?? -9) < 6 ? r.lastHitBy : h.src), h.ability ?? '');
  }
};
/** Unblockable, undodgeable damage for wall slams and hazards. */
export const rawDamage = (w: World, r: Runner, dmg: number, src: number, why: string): void => {
  if (!r.alive || r.buffs.spawn || w.match.phase !== 'live') return;
  w.ev('hit', src, r.id, r.pos, dmg, why);
  applyDamage(w, r, dmg, { dmg, type: 'kinetic', dir: v3(), kb: 0, stag: 0, src, pos: r.pos, dot: true }, w.runner(src));
};
