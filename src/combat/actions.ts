/** Runner state machine: turns buffered inputs into attacks, defences, specials and scripted dashes. */
import { add, addTo, clamp, clone, damp, dirOf, dist, dot, len, mul, norm, pitchOf, rightOf, sub, wrap, yawOf, type V3 } from '../core/math';
import { B, BUFFER, EXECUTE_HP, LOCK_RANGE, PERFECT_DODGE } from '../core/constants';
import { FE, integrate, iframes, stepFlight, type FlightMods, type FlightStats } from '../movement/flight';
import { addBuff, gainUlt, giveShield, hit, perfectDodge, rawDamage, setState, stagger, toFly } from './damage';
import { leadDir, spawnProj } from '../projectiles/projectiles';
import { FIRE, warpBehind } from '../abilities/abilities';
import { inDanger } from '../abilities/zones';
import type { World } from '../game/world';
import type { Clash, Runner, Unit } from './types';

export const flightStats = (r: Runner): FlightStats => ({ speed: r.ch.speed, turn: r.ch.turn, evadeCost: r.ch.evadeCost, boost: r.ch.boost });

/** Speed / energy modifiers from buffs and state; shared with client prediction. */
export const flightMods = (r: Runner, lock: Unit | null, env: { speed: number; energy: number }): FlightMods => {
  let s = env.speed;
  if (r.buffs.slow) s *= 1 - r.buffs.slow.mag;
  if (r.buffs.haste) s *= 1 + r.buffs.haste.mag;
  if (r.buffs.citadel) s *= 0.8;
  if (r.guard) s *= 0.82;
  if (r.st === 'beam') s *= 0.35; else if (r.st === 'cast' && r.cast === 'f') s *= 0.55;
  return { lock: lock ? lock.pos : null, standoff: r.ch.standoff + (lock ? lock.r : 0), speed: s, energy: env.energy * (r.guard ? 0 : 1), control: true, wish: null };
};

export interface Threat { tti: number; src: number; ult: boolean; kind: 'melee' | 'proj' | 'zone' | 'cast'; pos: V3; parry: boolean }

/** Everything about to hit this runner. Drives perfect dodges, AI defence and the HUD danger cue. */
export const threats = (w: World, r: Runner, horizon = 1.2): Threat[] => {
  const out: Threat[] = [];
  for (const o of w.runners) {
    if (!o.alive || o.team === r.team) continue;
    const d = dist(o.pos, r.pos);
    if (o.st === 'melee' && !o.hitDone && o.act === r.id) {
      const s = stepOf(o), gap = Math.max(0, d - o.ch.reach - 1.3) / 60;
      const t = Math.max(s.wind - o.stT, gap);
      if (o.stT < s.wind + s.act && d < o.ch.lunge + 8) out.push({ tti: t, src: o.id, ult: false, kind: 'melee', pos: o.pos, parry: !o.isCounter });
    } else if (o.st === 'exec' && o.act === r.id) out.push({ tti: Math.max(0, o.stD - o.stT), src: o.id, ult: true, kind: 'melee', pos: o.pos, parry: false });
    else if (o.st === 'rush' && o.rush!.tgt === r.id && !o.rush!.passed && !o.rush!.warp) out.push({ tti: Math.max(0, d - 3.4) / o.rush!.speed, src: o.id, ult: o.rush!.ult, kind: 'melee', pos: o.pos, parry: true });
    else if (o.st === 'cast' && o.act === r.id && (o.cast === 'f' || (o.cast === 'q' && o.ch.q.id === 'rail'))) { const t = o.stD - o.stT; if (t < horizon) out.push({ tti: t, src: o.id, ult: o.cast === 'f', kind: 'cast', pos: o.pos, parry: false }); }
    else if (o.st === 'cast' && o.cast && o.ch[o.cast].use === 'close' && d < o.ch[o.cast].range) out.push({ tti: o.stD - o.stT, src: o.id, ult: false, kind: 'cast', pos: o.pos, parry: true });
  }
  for (const p of w.projs) {
    if (p.team === r.team) continue;
    const rel = sub(r.pos, p.pos), rv = sub(p.vel, r.vel), sp = len(rv);
    if (sp < 1) continue;
    const t = dot(rel, rv) / (sp * sp);
    if (t < 0 || t > horizon) continue;
    const miss = len(sub(rel, mul(rv, t)));
    if (miss < p.r + r.r + (p.homing ? 2.2 : 0.8)) out.push({ tti: t, src: p.owner, ult: false, kind: 'proj', pos: p.pos, parry: true });
  }
  for (const z of w.zones) {
    if (z.team === r.team) continue;
    if ((z.kind === 'tele' || z.kind === 'bolt' || z.kind === 'teleline') && z.ttl < horizon && inDanger(z, r.pos)) out.push({ tti: z.ttl, src: z.owner, ult: false, kind: 'zone', pos: z.pos, parry: true });
    else if (z.kind === 'ring') { const t = (dist(z.pos, r.pos) - z.r) / z.len; if (t > 0 && t < horizon) out.push({ tti: t, src: z.owner, ult: false, kind: 'zone', pos: z.pos, parry: true }); }
  }
  return out.sort((a, b) => a.tti - b.tti);
};

const COUNTER = 99;
export const stepOf = (r: Runner): { wind: number; act: number; rec: number; dmg: number; kb: number; stag: number } => {
  if (r.step === COUNTER) { const l = r.ch.melee[r.ch.melee.length - 1]!; return { wind: 0.12, act: 0.3, rec: 0.2, dmg: l.dmg * 1.45, kb: 30, stag: 0.6 }; }
  return r.ch.melee[Math.min(r.step, r.ch.melee.length - 1)]!;
};

/** Best unlocked target: nearest enemy inside a forward cone. */
export const softTarget = (w: World, r: Runner, range = 70): Unit | null => {
  const f = dirOf(r.body.yaw, r.body.pitch);
  let best: Unit | null = null, bs = -1e9;
  for (const u of w.targets()) {
    if (!u.alive || u.team === r.team || (u.kind === 'runner' && (u as Runner).buffs.cloak)) continue;
    const d = sub(u.pos, r.pos), l = len(d);
    if (l > range + u.r) continue;
    const c = dot(d, f) / (l || 1);
    if (c < 0.45 && l > 9) continue;
    const s = c * 40 - l + (u.kind === 'runner' ? 4 : 0);
    if (s > bs) { bs = s; best = u; }
  }
  return best;
};

const canAct = (r: Runner): boolean => r.st === 'fly' || r.st === 'shoot';

const beginMelee = (w: World, r: Runner, u: Unit, step: number): void => {
  setState(r, 'melee'); r.act = u.id; r.step = step; r.isCounter = step === COUNTER; r.guard = false;
  delete r.buffs.cloak;
  w.ev('swing', r.id, u.id, r.pos, step, r.isCounter ? 'counter' : '');
  if (r.isCounter) { r.stats.counters++; w.ev('counter', r.id, u.id, r.pos); }
};

const tryAttack = (w: World, r: Runner): boolean => {
  const u = w.validTarget(r) ?? softTarget(w, r, r.ch.ranged.range);
  if (r.counterT > 0) {
    const c = w.unit(r.counterTgt), t = c && c.alive && c.team !== r.team && dist(c.pos, r.pos) < 46 + c.r ? c : u;
    if (t && dist(t.pos, r.pos) < 46 + t.r) { r.counterT = 0; beginMelee(w, r, t, COUNTER); return true; }
  }
  if (u && u.kind === 'runner' && !(u as Runner).dummy && u.hp / u.maxHp < EXECUTE_HP && dist(u.pos, r.pos) < 17 && !(u as Runner).buffs.spawn && (r.execT ?? 0) <= w.t) {
    r.execT = w.t + 4; setState(r, 'exec', 0.48); r.act = u.id; w.ev('exec', r.id, u.id, u.pos); return true;
  }
  if (u && dist(u.pos, r.pos) < r.ch.lunge + u.r) {
    beginMelee(w, r, u, r.comboT > 0 ? (r.step + 1) % r.ch.melee.length : 0); return true;
  }
  setState(r, 'shoot'); r.act = u?.id ?? 0; r.shotsLeft = r.ch.ranged.burst; r.shotT = r.ch.ranged.wind; delete r.buffs.cloak;
  return true;
};

const tryCast = (w: World, r: Runner, k: 'q' | 'e' | 'f'): boolean => {
  if (r.buffs.silence) return false;
  const a = r.ch[k];
  if (k === 'f' ? r.ult < 100 : (k === 'q' ? r.cdq : r.cde) > 0 || r.body.energy < a.energy) return false;
  const u = w.validTarget(r) ?? softTarget(w, r, a.range + 10);
  if (k === 'f') r.ult = 0; else { r.body.energy -= a.energy; if (k === 'q') r.cdq = a.cd; else r.cde = a.cd; }
  setState(r, 'cast', a.wind); r.cast = k; r.act = u?.id ?? 0; r.guard = false; r.stats.casts++;
  if (a.id !== 'afterimage') delete r.buffs.cloak;
  r.beamDir = u ? norm(sub(u.pos, r.pos)) : dirOf(r.body.yaw, r.body.pitch);
  w.ev(k === 'f' ? 'ult' : 'cast', r.id, r.act, r.pos, a.wind, a.id);
  return true;
};

export const startClash = (w: World, a: Runner, b: Runner, ult: boolean): void => {
  const c: Clash = { a: a.id, b: b.id, t: 0, dur: ult ? 1.35 : 0.95, beat: ult ? 1.0 : 0.68, ult, pa: 9, pb: 9 };
  for (const r of [a, b]) { setState(r, 'clash', c.dur); r.clash = c; r.rush = null; r.buf.atk = 0; }
  a.stats.clashes++; b.stats.clashes++;
  w.clashes.push(c);
  w.ev('clash', a.id, b.id, mul(add(a.pos, b.pos), 0.5), ult ? 1 : 0);
};

/** Clashes are a timing duel: press attack as the ring closes. Closest press wins. */
export const stepClashes = (w: World, dt: number): void => {
  for (let i = w.clashes.length - 1; i >= 0; i--) {
    const c = w.clashes[i]!, a = w.runner(c.a), b = w.runner(c.b);
    c.t += dt;
    if (!a || !b || !a.alive || !b.alive) { for (const r of [a, b]) if (r?.alive && r.st === 'clash') toFly(r); w.clashes.splice(i, 1); continue; }
    if (c.t < c.dur) continue;
    w.clashes.splice(i, 1);
    const tie = Math.abs(c.pa - c.pb) < 0.012, win = c.pa <= c.pb ? a : b, lose = win === a ? b : a, away = norm(sub(lose.pos, win.pos));
    const f = c.ult ? win.cast || 'f' : '';
    toFly(a); toFly(b);
    if (tie) { addTo(a.body.kb, away, win === a ? -28 : 28); addTo(b.body.kb, away, win === a ? 28 : -28); w.ev('clashwin', 0, 0, a.pos); continue; }
    win.body.energy = Math.min(100, win.body.energy + 25); win.counterT = 1; win.counterTgt = lose.id; win.stats.obj += 0; gainUlt(win, c.ult ? 0 : 8);
    w.ev('clashwin', win.id, lose.id, lose.pos, c.ult ? 1 : 0);
    hit(w, lose, { dmg: c.ult ? 130 : 92, type: 'kinetic', dir: away, kb: 40, stag: 0.7, src: win.id, pos: lose.pos, unblockable: true, undodgeable: true });
    if (f && c.ult) { win.act = lose.id; FIRE[win.ch.f.id]!(w, win, lose.alive ? lose : null); }
  }
};

const faceTo = (r: Runner, d: V3, dt: number, k = 18): void => {
  const y = yawOf(d), p = pitchOf(d);
  r.body.yaw = wrap(r.body.yaw + wrap(y - r.body.yaw) * damp(k, dt)); r.body.pitch += (clamp(p, -1.45, 1.45) - r.body.pitch) * damp(k, dt);
  r.body.tYaw = r.body.yaw; r.body.tPitch = r.body.pitch;
};
const drive = (w: World, r: Runner, dir: V3, sp: number, dt: number, grip = 16): number => {
  const k = damp(grip, dt), v = r.body.vel;
  v.x += (dir.x * sp - v.x) * k; v.y += (dir.y * sp - v.y) * k; v.z += (dir.z * sp - v.z) * k;
  r.body.spd = Math.max(r.body.spd * 0.995, 24); r.body.evAge += dt; r.body.evCd -= dt; r.body.flickAge += dt;
  return integrate(r.body, dt, w.env);
};

const meleeTick = (w: World, r: Runner, dt: number): boolean => {
  const s = stepOf(r), u = w.unit(r.act);
  if (r.stT < s.wind + s.act && !r.hitDone) {
    if (!u || !u.alive) { r.hitDone = true; return false; }
    const d = sub(u.pos, r.pos), l = len(d), n = norm(d), reach = r.ch.reach + u.r;
    faceTo(r, d, dt);
    const sp = r.isCounter ? 92 : l > reach * 0.8 ? clamp(l * 5.5, r.body.spd * 0.9, 66) : Math.max(8, len(u.vel) * 0.9);
    drive(w, r, l > 2.4 ? n : norm(add(n, mul(u.vel, 0.03))), sp, dt);
    // two swings meeting head on: CLASH
    if (u.kind === 'runner' && !r.isCounter) {
      const o = u as Runner;
      if (o.st === 'melee' && o.act === r.id && !o.hitDone && !o.isCounter && l < reach + 2 && r.stT > s.wind * 0.55 && o.stT > stepOf(o).wind * 0.45 && o.stT < stepOf(o).wind + stepOf(o).act && w.clashCd <= 0) { w.clashCd = 2.5; startClash(w, r, o, false); return true; }
    }
    if (r.stT >= s.wind && l < reach) {
      r.hitDone = true;
      const k = r.sharp ? 1.2 : 1;
      const res = hit(w, u, { dmg: s.dmg * k, type: 'kinetic', dir: norm(add(n, { x: 0, y: 0.12, z: 0 })), kb: s.kb, stag: s.stag, src: r.id, pos: add(r.pos, mul(n, Math.max(0, l - u.r))), melee: true, basic: true, unblockable: r.isCounter });
      if (res === 'hit' || res === 'block') r.comboT = s.rec + 0.55; else if (res !== 'parry') { r.stT = Math.max(r.stT, s.wind + s.act); }
    }
    return true;
  }
  // recovery: full steering returns, whiffs recover slower and are punishable
  const rec = s.rec * (r.hitDone && r.comboT > 0 ? 1 : 1.9);
  if (r.stT >= s.wind + s.act + rec || (r.hitDone && r.comboT > 0 && r.stT > s.wind + s.act + rec * 0.45 && r.buf.atk > 0)) { r.isCounter = false; toFlyKeep(r); }
  return false;
};
const toFlyKeep = (r: Runner): void => { r.st = 'fly'; r.stT = 0; r.body.offHold = 0.1; };

const shootTick = (w: World, r: Runner, dt: number): void => {
  const g = r.ch.ranged; r.shotT -= dt;
  if (r.shotsLeft > 0) {
    if (r.shotT > 0) return;
    const u = w.unit(r.act), f = dirOf(r.body.yaw, r.body.pitch), from = add(r.pos, mul(f, 1.2));
    const ok = u && u.alive && dist(u.pos, r.pos) < g.range * 1.15 + u.r;
    let d = ok ? leadDir(from, u, g.speed) : f;
    if (g.spread) d = norm(add(d, mul(w.rng.unit(), g.spread)));
    spawnProj(w, r, from, d, g.speed, { kind: g.kind, dmg: g.dmg * (r.sharp ? 1.2 : 1), homing: ok ? g.homing : 0, tgt: ok ? u.id : 0, r: g.r, ttl: g.range / g.speed, stag: g.dmg > 35 ? 0.1 : 0, kb: 2 });
    w.ev('shot', r.id, r.act, from, 0, g.kind);
    r.shotsLeft--; r.shotT = r.shotsLeft ? g.gap : g.rec;
  } else if (r.shotT <= 0) toFlyKeep(r);
};

const beamTick = (w: World, r: Runner, dt: number): void => {
  const u = w.unit(r.act);
  if (u && u.alive) {
    const want = norm(sub(add(u.pos, mul(u.vel, 0.08)), r.pos)), ang = Math.acos(clamp(dot(want, r.beamDir), -1, 1));
    if (ang > 1e-3) { const k = Math.min(1, (0.85 * dt) / ang); r.beamDir = norm({ x: r.beamDir.x + (want.x - r.beamDir.x) * k, y: r.beamDir.y + (want.y - r.beamDir.y) * k, z: r.beamDir.z + (want.z - r.beamDir.z) * k }); }
  }
  faceTo(r, r.beamDir, dt, 14);
  r.shotT -= dt;
  if (r.shotT <= 0) {
    r.shotT = 0.1;
    const max = w.arena.field.ray(r.pos, r.beamDir, 140, 0.3);
    for (const t of w.targets()) {
      if (!t.alive || t.team === r.team) continue;
      const v = sub(t.pos, r.pos), k = dot(v, r.beamDir);
      if (k < 0 || k > max + t.r || len(sub(v, mul(r.beamDir, k))) > t.r + 1.5) continue;
      hit(w, t, { dmg: 33, type: 'energy', dir: r.beamDir, kb: 1.5, stag: 0, src: r.id, pos: t.kind === 'runner' ? t.pos : add(r.pos, mul(r.beamDir, Math.max(0, k - t.r))), ability: 'sunlance', ult: true });
    }
  }
  if (r.stT >= r.stD) toFly(r);
};

const rushTick = (w: World, r: Runner, dt: number): void => {
  const q = r.rush!; q.t += dt; q.gap -= dt;
  const u = w.unit(q.tgt), live = u && u.alive;
  const strike = (t: Unit): void => {
    const last = q.hits <= 1, d = norm(sub(t.pos, r.pos));
    const res = hit(w, t, { dmg: last ? q.last : q.dmg, type: q.type, dir: d, kb: last ? q.lastKb : q.kb, stag: q.stag, src: r.id, pos: t.kind === 'runner' ? t.pos : add(r.pos, mul(d, 1.5)), melee: true, ability: q.id, ult: q.ult });
    q.hits--;
    if (r.st !== 'rush') return;
    if (res === 'dodge' || res === 'parry') q.hits = 0;
  };
  if (q.warp) { // Thousand Cuts: hop between enemies
    if (q.gap <= 0) {
      const c = w.targets().filter(t => t.alive && t.team !== r.team && dist(t.pos, r.pos) < 48 + t.r);
      if (!c.length) { toFly(r); return; }
      const t = live && w.rng.chance(0.55) ? u : w.rng.pick(c);
      warpBehind(w, r, t, 3); strike(t); q.gap = 0.24;
    }
    drive(w, r, dirOf(r.body.yaw, r.body.pitch), 30, dt);
  } else {
    if (live && !q.passed) {
      const d = sub(u.pos, r.pos), l = len(d), n = norm(d), turn = q.ult ? 9 : 4.5;
      if (dot(n, q.dir) < -0.1 && !q.ult) q.passed = true;
      else { const k = damp(turn, dt); q.dir = norm({ x: q.dir.x + (n.x - q.dir.x) * k, y: q.dir.y + (n.y - q.dir.y) * k, z: q.dir.z + (n.z - q.dir.z) * k }); }
      if (u.kind === 'runner') { const o = u as Runner; if ((o.st === 'rush' && o.rush!.tgt === r.id && !o.rush!.warp || (o.st === 'melee' && o.act === r.id && !o.hitDone && !o.isCounter && o.stT > 0.08)) && l < 6 && w.clashCd <= 0 && !q.ult) { w.clashCd = 2.5; startClash(w, r, o, false); return; } }
      if (l < 3.2 + u.r && q.gap <= 0) {
        strike(u);
        if (r.st !== 'rush') return;
        if (q.hits > 0) { q.gap = 0.26; q.dir = norm(add(mul(q.dir, 0.4), w.rng.unit())); q.passed = false; } else q.maxT = Math.min(q.maxT, q.t + 0.12);
        if (q.hits <= 0) q.passed = true;
      }
    }
    faceTo(r, q.dir, dt, 26);
    if (drive(w, r, q.dir, q.gap > 0 ? q.speed * 0.6 : q.speed, dt, 24) & FE.BUMP && !q.ult) q.maxT = q.t;
  }
  if (q.t >= q.maxT || q.hits <= 0) {
    const miss = q.hits > 0;
    toFly(r);
    if (miss) { addBuff(r, 'exposed', 0.6, 0.15); addBuff(r, 'slow', 0.45, 0.35); } // whiffed commitment is punishable
  }
};

const execTick = (w: World, r: Runner, dt: number): void => {
  const u = w.unit(r.act) as Runner | null;
  if (!u || !u.alive) { toFly(r); return; }
  const d = sub(u.pos, r.pos), l = len(d);
  faceTo(r, d, dt); drive(w, r, norm(d), clamp(l * 9, 10, 95), dt, 20);
  if (r.stT < r.stD) return;
  if (l < 6 && !iframes(u.body) && u.phaseT <= 0 && !u.buffs.spawn && !u.buffs.citadel) { r.stats.execs++; toFly(r); gainUlt(r, 8); r.hp = Math.min(r.maxHp, r.hp + 90); u.shield = 0; hit(w, u, { dmg: 5000, type: 'pierce', dir: norm(d), kb: 40, stag: 1, src: r.id, pos: u.pos, unblockable: true, ability: 'execution' }); }
  else { toFly(r); addBuff(r, 'slow', 0.6, 0.4); addBuff(r, 'exposed', 0.7, 0.2); }
};

export const tickRunner = (w: World, r: Runner, dt: number): void => {
  const i = r.input, pressed = i.btn & ~r.prevBtn, held = i.btn, b = r.body;
  // ---- timers
  r.stT += dt; r.cdq = Math.max(0, r.cdq - dt); r.cde = Math.max(0, r.cde - dt); r.guardAge += dt; r.guardCd -= dt; r.phaseT -= dt;
  r.counterT -= dt; r.stagImm -= dt; r.comboT -= dt; r.launchT -= dt;
  if ((r.comboTakenT -= dt) <= 0) r.comboTaken = 0;
  if ((r.comboHitsT -= dt) <= 0) r.comboHits = 0;
  if ((r.shieldT -= dt) <= 0) r.shield = Math.max(0, r.shield - 80 * dt);
  for (const k in r.buffs) { const f = r.buffs[k as 'slow']!; f.t -= dt; if (f.t <= 0) delete r.buffs[k as 'slow']; }
  for (const k in r.buf) r.buf[k as 'atk'] -= dt;
  gainUlt(r, dt * 0.62);

  // ---- target
  if (i.tgt !== r.tgt) { const u = w.unit(i.tgt); r.tgt = u && u.alive && u.team !== r.team && dist(u.pos, r.pos) < LOCK_RANGE + u.r ? i.tgt : 0; }
  const lock = w.validTarget(r);
  if (!lock) r.tgt = 0;

  // ---- input buffering
  if (pressed & B.ATTACK) {
    if (r.st === 'clash' && r.clash) { const c = r.clash, e = Math.abs(c.t - c.beat); if (c.a === r.id) { if (c.pa > 8) c.pa = e; } else if (c.pb > 8) c.pb = e; }
    else {
      const s = r.st === 'melee' ? stepOf(r) : null, rt = s ? r.stT - s.wind - s.act : r.st === 'shoot' && r.shotsLeft === 0 ? r.ch.ranged.rec - r.shotT : -1;
      r.sharp = rt >= 0 && rt < 0.13 && r.buf.atk <= 0; if (r.sharp) w.ev('sharp', r.id, 0, r.pos);
      r.buf.atk = BUFFER;
    }
  } else if (held & B.ATTACK && r.st !== 'clash') { if (r.buf.atk <= 0) { r.buf.atk = 0.02; r.sharp = r.st === 'fly' ? false : r.sharp; } }
  if (pressed & B.Q) r.buf.q = BUFFER;
  if (pressed & B.E) r.buf.e = BUFFER;
  if (pressed & B.ULT) r.buf.f = BUFFER;
  if (pressed & B.GUARD) r.buf.guard = 0.15;

  // ---- defence: allowed out of wind-ups (feints) and recoveries
  const cancel = r.st === 'melee' ? r.hitDone || r.stT < stepOf(r).wind * 0.8 || r.stT > stepOf(r).wind + stepOf(r).act : r.st === 'shoot' || (r.st === 'cast' && r.cast !== 'f');
  if (r.st === 'stagger' && r.buf.guard > 0 && r.comboTaken >= 2 && b.energy >= 45) { // COMBO BREAKER
    r.buf.guard = 0; b.energy -= 45; toFly(r); r.stagImm = 0.9; r.stats.breakers++; r.comboTaken = 0;
    w.ev('breaker', r.id, r.lastHitBy, r.pos);
    for (const o of w.runners) if (o.alive && o.team !== r.team && dist(o.pos, r.pos) < 11) { addTo(o.body.kb, norm(sub(o.pos, r.pos)), 30); stagger(w, o, 0.5); }
  } else if (r.buf.guard > 0 && r.guardCd <= 0 && (r.st === 'fly' || cancel) && !r.guard) {
    r.buf.guard = 0;
    if (cancel) toFly(r);
    r.guardAge = 0; r.guardCd = 0.5;
    const g = r.ch.guard.kind;
    if (g === 'phase') { r.phaseT = 0.5; r.guardCd = 3.4; w.ev('blink', r.id, 2, clone(r.pos)); if ((threats(w, r, 0.3)[0]?.tti ?? 9) < r.ch.guard.window + 0.06) perfectDodge(w, r, threats(w, r, 0.3)[0]!.src, false); }
    else {
      r.guard = true;
      if (g === 'recoil' && lock && dist(lock.pos, r.pos) < 26) addTo(b.kb, norm(sub(r.pos, lock.pos)), 34);
      if (g === 'ward') { const a = w.runners.filter(o => o !== r && o.alive && o.team === r.team && dist(o.pos, r.pos) < 30).sort((x, y) => dist(x.pos, r.pos) - dist(y.pos, r.pos))[0]; if (a && a.shield < 40) giveShield(a, 40, 3); }
    }
  }
  if (r.guard) {
    b.energy = Math.max(0, b.energy - (r.ch.guard.kind === 'bulwark' ? 5 : 9) * dt);
    if (!(held & B.GUARD) && r.guardAge > 0.2 || b.energy <= 0 || r.st !== 'fly') { r.guard = false; r.guardCd = Math.max(r.guardCd, 0.25); }
  }

  // ---- offence
  if (canAct(r) && !r.guard && r.phaseT <= 0) {
    if (r.buf.f > 0 && tryCast(w, r, 'f')) r.buf.f = 0;
    else if (r.buf.q > 0 && tryCast(w, r, 'q')) r.buf.q = 0;
    else if (r.buf.e > 0 && tryCast(w, r, 'e')) r.buf.e = 0;
    else if (r.st === 'fly' && r.buf.atk > 0 && b.evT <= 0) { r.buf.atk = 0; tryAttack(w, r); }
  }

  // ---- motion
  const evadeNow = (pressed & B.EVADE) !== 0;
  if (evadeNow && cancel && r.st !== 'fly') toFly(r);
  let owned = false;
  if (r.st === 'melee') owned = meleeTick(w, r, dt);
  else if (r.st === 'rush') { rushTick(w, r, dt); owned = true; }
  else if (r.st === 'exec') { execTick(w, r, dt); owned = true; }
  else if (r.st === 'stagger' || r.st === 'execd') {
    const k = damp(4, dt); b.vel.x -= b.vel.x * k; b.vel.y -= b.vel.y * k; b.vel.z -= b.vel.z * k; b.spd = Math.max(14, b.spd - 30 * dt); b.evAge += dt; b.evCd -= dt;
    const e = integrate(b, dt, w.env); owned = true; slamCheck(w, r, e);
    if (r.stT >= r.stD) toFly(r);
  } else if (r.st === 'clash') {
    const c = r.clash!, o = w.runner(c.a === r.id ? c.b : c.a);
    if (o) { faceTo(r, sub(o.pos, r.pos), dt); const mid = mul(add(r.pos, o.pos), 0.5), want = add(mid, mul(norm(sub(r.pos, o.pos)), c.ult ? 9 : 2)); b.vel = mul(sub(want, r.pos), 9); integrate(b, dt, w.env); }
    owned = true;
  }
  if (!owned) {
    const m = flightMods(r, lock, w.envMods);
    m.wish = r.bot ? r.wish : null;
    if (r.st === 'cast' && r.cast !== 'f' && b.evT <= 0) m.speed *= 0.9;
    // perfect dodge is judged the instant you evade: was something about to land?
    const wasEv = b.evT > 0, th = evadeNow && !wasEv ? threats(w, r, 0.4)[0] : undefined;
    const ev = stepFlight(b, i, r.prevBtn, dt, flightStats(r), w.env, m);
    if (ev & FE.EVADE) {
      w.ev('evade', r.id, 0, clone(r.pos));
      const win = PERFECT_DODGE + (r.ch.id === 'nyx' ? 0.07 : 0.02) + Math.min(r.latency, 0.08);
      if (th && th.tti < win) perfectDodge(w, r, th.src, th.ult);
    }
    if (ev & FE.REVERSAL) { r.stats.reversals++; w.ev('reversal', r.id, 0, r.pos); } else if (ev & FE.PLUNGE) w.ev('plunge', r.id, 0, r.pos); else if (ev & FE.FLICK) w.ev('flick', r.id, 0, r.pos, b.flow);
    if (ev & FE.WALLKICK) { r.stats.wallkicks++; w.ev('wallkick', r.id, 0, r.pos); }
    if (ev & FE.BOOST) w.ev('boost', r.id, 0, r.pos);
    if (ev & FE.BUMP) w.ev('bump', r.id, 0, r.pos);
    slamCheck(w, r, ev);
    if (b.boosting) ramCheck(w, r);
  }
  if (r.st === 'shoot') shootTick(w, r, dt);
  else if (r.st === 'beam') beamTick(w, r, dt);
  else if (r.st === 'cast') {
    const u = w.unit(r.act);
    if (r.cast === 'q' && r.ch.q.id === 'rail' && u && r.stT < r.stD - 0.12) r.beamDir = leadDir(r.pos, u, 900);
    if (r.stT >= r.stD) {
      const k = r.cast as 'q' | 'e' | 'f', a = r.ch[k], t = u && u.alive ? u : null;
      if (k === 'f') { // ULTIMATE CLASH
        const o = w.runners.find(e => e.alive && e.team !== r.team && e.st === 'cast' && e.cast === 'f' && dist(e.pos, r.pos) < 85 && (e.act === r.id || r.act === e.id));
        if (o) { startClash(w, r, o, true); r.cast = o.cast = 'f'; r.prevBtn = held; return; }
      }
      r.cast = ''; toFlyKeep(r); r.stats.casts += 0;
      w.ev('fire', r.id, r.act, clone(r.pos), 0, a.id);
      FIRE[a.id]!(w, r, t);
    }
  }
  r.prevBtn = held; i.fx = 0; i.fy = 0;
  void rightOf;
};

const slamCheck = (w: World, r: Runner, ev: number): void => {
  if (ev & FE.BUMP && r.launchT > 0) {
    r.launchT = 0; const a = w.runner(r.lastHitBy); if (a) a.stats.slams++;
    w.ev('slam', r.lastHitBy, r.id, r.pos); rawDamage(w, r, 58, r.lastHitBy, 'slam'); if (r.alive) stagger(w, r, 0.45, true);
    r.body.kb = mul(r.body.kb, -0.25);
  }
};
const ramCheck = (w: World, r: Runner): void => {
  if (r.body.spd < 36) return;
  for (const o of w.runners) {
    if (!o.alive || o.team === r.team || o.buffs.spawn || dist(o.pos, r.pos) > 2.9 || (r.ramT ?? 0) > w.t) continue;
    r.ramT = o.ramT = w.t + 1; const n = norm(sub(o.pos, r.pos));
    w.ev('ram', r.id, o.id, o.pos);
    if (o.body.boosting && o.body.spd > 36) { addTo(r.body.kb, n, -26); addTo(o.body.kb, n, 26); }
    else { hit(w, o, { dmg: 38, type: 'kinetic', dir: n, kb: 22, stag: 0.35, src: r.id, pos: o.pos }); addTo(r.body.kb, n, -8); }
  }
};
