/**
 * Bot decision making. Bots press the same buttons a player does and are bound by the same turn rates,
 * energy, cooldowns and buffers. Skill comes from reaction delay, accuracy and judgement, not cheats.
 *
 * Layers: perception (delayed) -> goal (fight / objective / retreat / assist / pickup) -> steering with
 * obstacle avoidance -> combat timing (dodge, parry, combo, ability choice, clash timing).
 */
import { add, addTo, clamp, dirOf, dist, dot, len, mul, norm, pitchOf, Rng, sub, v3, yawOf, type V3 } from '../core/math';
import { B, EXECUTE_HP } from '../core/constants';
import { threats, type Threat } from '../combat/actions';
import { inDanger } from '../abilities/zones';
import type { Runner, Unit } from '../combat/types';
import type { World } from '../game/world';
import type { AbilityDef } from '../characters/roster';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type Persona = 'aggressor' | 'duelist' | 'flanker' | 'protector' | 'sniper' | 'opportunist';
export interface Skill { react: number; dodge: number; parry: number; iq: number; tempo: number; dmg: number; clash: number; aim: number }
export const SKILL: Record<Difficulty, Skill> = {
  easy: { react: 0.5, dodge: 0.1, parry: 0.03, iq: 0.25, tempo: 1.1, dmg: 0.62, clash: 0.3, aim: 0.5 },
  normal: { react: 0.32, dodge: 0.28, parry: 0.1, iq: 0.55, tempo: 0.55, dmg: 0.82, clash: 0.17, aim: 0.75 },
  hard: { react: 0.22, dodge: 0.42, parry: 0.2, iq: 0.8, tempo: 0.26, dmg: 0.95, clash: 0.09, aim: 0.9 },
  expert: { react: 0.15, dodge: 0.56, parry: 0.32, iq: 1, tempo: 0.1, dmg: 1, clash: 0.05, aim: 1 },
};
const DEFAULT_PERSONA: Record<string, Persona> = { kairo: 'aggressor', nyx: 'flanker', bastion: 'protector', solenne: 'sniper', tesk: 'duelist', vesper: 'opportunist', orrin: 'sniper', ayla: 'protector' };
/** Per-persona weights: aggression, retreat threshold, isolation hunting, ally care, objective focus. */
const PW: Record<Persona, { agg: number; flee: number; lone: number; ally: number; obj: number }> = {
  aggressor: { agg: 1.3, flee: 0.16, lone: 0.2, ally: 0.3, obj: 0.8 }, duelist: { agg: 1, flee: 0.24, lone: 0.7, ally: 0.4, obj: 0.8 },
  flanker: { agg: 0.95, flee: 0.32, lone: 1, ally: 0.2, obj: 0.9 }, protector: { agg: 0.8, flee: 0.22, lone: 0, ally: 1.2, obj: 1.3 },
  sniper: { agg: 0.75, flee: 0.34, lone: 0.2, ally: 0.5, obj: 0.8 }, opportunist: { agg: 0.9, flee: 0.32, lone: 0.8, ally: 0.2, obj: 0.7 },
};
type Goal = 'fight' | 'retreat' | 'zone' | 'core' | 'defend' | 'pickup' | 'assist' | 'roam';

export class Brain {
  skill: Skill; persona: Persona | undefined; rng: Rng; goal: Goal = 'roam'; goalPos: V3 = v3(0, 55, 0);
  private think1 = 0; private atkT = 0; private plan: { t: number; kind: 'evade' | 'guard'; x: number; y: number } | null = null;
  private seen = new Map<number, number>(); private orbit = 1; private orbitT = 0; private boostT = 0; private guardT = 0; private abT = 0; private clashAt = -1; private stuck = 0; private atkHold = 0; private roamT = 0;
  /** drill behaviour for training bots */ mode: 'normal' | 'attack' | 'idle' | 'shoot' = 'normal';
  constructor(public id: number, public diff: Difficulty, persona: Persona | undefined, seed: number) { this.skill = SKILL[diff]; this.persona = persona; this.rng = new Rng(seed * 31 + 7); this.orbit = this.rng.chance(0.5) ? 1 : -1; }

  think(w: World, r: Runner, dt: number): void {
    const s = this.skill, P = PW[this.persona ?? DEFAULT_PERSONA[r.ch.id]!], i = r.input;
    i.fx = i.fy = i.sx = i.sy = 0; let btn = 0;
    this.atkT -= dt; this.boostT -= dt; this.abT -= dt; this.orbitT -= dt; this.guardT -= dt; this.atkHold -= dt;
    if (w.match.phase !== 'live' || this.mode === 'idle') { i.btn = 0; r.wish = { yaw: r.body.yaw + 0.25, pitch: 0 }; this.avoid(w, r, dirOf(r.wish.yaw, 0)); return; }

    // ---- clash duel
    if (r.st === 'clash' && r.clash) {
      if (this.clashAt < 0) this.clashAt = r.clash.beat + (this.rng.next() + this.rng.next() - 1) * s.clash * 1.6;
      i.btn = r.clash.t >= this.clashAt && !(r.prevBtn & B.ATTACK) ? B.ATTACK : 0; return;
    }
    this.clashAt = -1;

    // ---- strategic layer, a few times per second
    if ((this.think1 -= dt) <= 0) { this.think1 = 0.18 + s.react * 0.4 + this.rng.next() * 0.1; this.decide(w, r, P); }
    const u = w.validTarget(r);

    // ---- reactive defence
    if (this.mode !== 'shoot' && this.mode !== 'attack') this.defend(w, r, threats(w, r, 0.7), P);
    if (this.plan && (this.plan.t -= dt) <= 0) {
      if (this.plan.kind === 'evade') { i.sx = this.plan.x; i.sy = this.plan.y; btn |= B.EVADE; this.boostT = this.rng.chance(0.3) ? 0.3 : 0; } else this.guardT = 0.3;
      this.plan = null;
    }
    if (this.guardT > 0) btn |= B.GUARD;
    if (r.st === 'stagger' && r.comboTaken >= 3 && r.body.energy > 50 && this.rng.chance(s.iq * dt * 3)) btn |= B.GUARD;

    // ---- steering
    let dir = this.steer(w, r, u, P);
    // slide around danger zones that are about to go off
    for (const z of w.zones) if (z.team !== r.team && (z.kind === 'tele' || z.kind === 'bolt' || z.kind === 'teleline' || z.kind === 'horizon' || z.kind === 'well' || z.kind === 'mine') && (z.kind === 'horizon' || z.kind === 'well' || z.kind === 'mine' ? dist(z.pos, r.pos) < z.r + 3 : inDanger(z, r.pos, 4)) && z.age > s.react) {
      const a = norm(sub(r.pos, z.pos)); dir = norm(add(mul(dir, 0.35), a)); if (r.body.energy > 25 && z.kind !== 'mine') this.boostT = Math.max(this.boostT, 0.15);
    }
    this.avoid(w, r, dir);

    // ---- offence
    if (u && (this.goal !== 'retreat' || dist(u.pos, r.pos) < 14)) btn |= this.attack(w, r, u, P);
    if (this.boostT > 0 && r.body.energy > 12) btn |= B.EVADE;
    i.btn = btn;
  }

  private decide(w: World, r: Runner, P: (typeof PW)[Persona]): void {
    const m = w.match, s = this.skill;
    // --- target: threat, vulnerability, distance, focus fire, isolation
    let best: Unit | null = null, bs = -1e9;
    for (const u of w.targets()) {
      if (!u.alive || u.team === r.team) continue;
      const d = dist(u.pos, r.pos); let v = -d * 0.55;
      if (u.kind === 'runner') {
        const o = u as Runner; if (o.buffs.cloak || o.buffs.spawn) continue;
        v += (1 - o.hp / o.maxHp) * 42 * s.iq; if (o.hp / o.maxHp < 0.25) v += 18 * s.iq;
        if (o.tgt === r.id) v += 9;
        if (o.st === 'stagger' || o.st === 'beam' || o.buffs.exposed) v += 14 * s.iq; // punish mistakes
        if (o.ch.role === 'Support') v += 10 * s.iq;
        const mates = w.runners.filter(a => a.alive && a.team === o.team && a !== o && dist(a.pos, o.pos) < 32).length; v += mates === 0 ? 16 * P.lone : -mates * 3 * P.lone;
        const focus = w.runners.filter(a => a.alive && a.team === r.team && a !== r && a.tgt === o.id).length; v += w.cfg.mode === 'ffa' ? 0 : focus === 1 ? 9 * s.iq : focus > 2 ? -8 : 0; // coordinate, but don't dogpile
        const ward = w.unit(o.tgt); if (ward?.kind === 'runner' && ward.team === r.team && ward !== r && ward.hp / ward.maxHp < 0.5) v += 20 * P.ally; // peel for a hurt ally
        if (o.buffs.citadel) v -= 30 * s.iq;
      } else if (u.kind === 'core') v += this.goal === 'core' ? 60 : -40;
      else if (u.kind === 'part') { const boss = w.boss!; v += 20 * boss.weight(u) * (0.4 + s.iq); }
      else v += s.iq < 0.7 ? 20 : -15; // decoy: weaker bots fall for it
      if (u.id === r.tgt) v += 9;
      if (v > bs) { bs = v; best = u; }
    }
    // --- goal
    const hp = r.hp / r.maxHp, foesNear = w.runners.filter(o => o.alive && o.team !== r.team && dist(o.pos, r.pos) < 40).length, matesNear = w.runners.filter(o => o.alive && o.team === r.team && o !== r && dist(o.pos, r.pos) < 40).length;
    this.goal = best ? 'fight' : 'roam';
    if (hp < P.flee * (0.5 + s.iq * 0.7) && foesNear > 0 && m.mode !== 'duel') this.goal = 'retreat';
    const med = w.pickups.filter(p => p.active && (p.kind === 'heal' ? hp < 0.55 : p.kind === 'energy' ? r.body.energy < 25 : true)).sort((a, b) => dist(a.pos, r.pos) - dist(b.pos, r.pos))[0];
    if (med && dist(med.pos, r.pos) < (hp < 0.4 ? 90 : med.kind === 'ult' ? 80 : 35) && this.rng.chance(0.35 + s.iq * 0.6)) { this.goal = 'pickup'; this.goalPos = med.pos; }
    else if (m.mode === 'zone' && this.goal !== 'retreat') {
      // spread the team across zones by need, not proximity alone
      let zb = -1e9, zi = 0;
      m.zones.forEach((z, k) => {
        const mates = w.runners.filter(a => a.alive && a.team === r.team && a !== r && dist(a.pos, z.pos) < 26).length;
        const en = w.runners.filter(a => a.alive && a.team !== r.team && dist(a.pos, z.pos) < 26).length;
        const v = (z.owner === r.team ? (en ? 26 : 2) : 34) - dist(z.pos, r.pos) * 0.28 - mates * 13 + (en === 1 ? 5 : 0) - Math.max(0, en - mates - 1) * 9;
        if (v > zb) { zb = v; zi = k; }
      });
      const z = m.zones[zi]!, dz = dist(z.pos, r.pos), de = best ? dist(best.pos, r.pos) : 99;
      this.goalPos = z.pos as V3;
      if (dz > z.r * 0.8 && !(de < 20 && P.obj < 1 && this.rng.chance(0.6))) this.goal = 'zone'; else if (z.owner !== r.team && dz <= z.r) this.goal = de < 26 ? 'fight' : 'zone';
    } else if (m.mode === 'core' && this.goal !== 'retreat') {
      const mine = w.cores[r.team as 0 | 1]!, theirs = w.cores[(1 - r.team) as 0 | 1]!;
      const siege = w.runners.filter(o => o.alive && o.team !== r.team && dist(o.pos, mine.pos) < 46).length;
      const guards = w.runners.filter(o => o.alive && o.team === r.team && o !== r && dist(o.pos, mine.pos) < 50).length;
      if (siege > guards && (P.ally > 0.8 || dist(r.pos, mine.pos) < 95)) { this.goal = 'defend'; this.goalPos = mine.pos; const t = w.runners.filter(o => o.alive && o.team !== r.team && !o.buffs.cloak).sort((a, b) => dist(a.pos, mine.pos) - dist(b.pos, mine.pos))[0]; if (t && dist(t.pos, mine.pos) < 55) best = t; }
      else if (!(best && best.kind === 'runner' && dist(best.pos, r.pos) < 28 && this.rng.chance(0.75))) { this.goal = 'core'; this.goalPos = theirs.pos; if (dist(theirs.pos, r.pos) < 70) best = theirs; }
    } else if (P.ally > 0.7 && matesNear === 0 && m.mode !== 'ffa' && m.mode !== 'duel' && this.goal === 'fight' && best && dist(best.pos, r.pos) > 45) {
      const a = w.runners.filter(o => o.alive && o.team === r.team && o !== r).sort((x, y) => dist(x.pos, r.pos) - dist(y.pos, r.pos))[0]; if (a) { this.goal = 'assist'; this.goalPos = a.pos; }
    }
    r.input.tgt = best && dist(best.pos, r.pos) < 150 ? best.id : 0;
    if (!best && (this.roamT -= 0.3) <= 0) { this.roamT = 4; this.goalPos = v3(this.rng.range(-60, 60), this.rng.range(30, 80), this.rng.range(-60, 60)); }
    if (this.orbitT <= 0) { this.orbitT = this.rng.range(1.1, 3); if (this.rng.chance(0.5)) this.orbit *= -1; }
  }

  private defend(w: World, r: Runner, th: Threat[], P: (typeof PW)[Persona]): void {
    const s = this.skill;
    if (this.plan || r.st === 'stagger' || this.guardT > 0) return;
    for (const t of th) {
      const key = t.src * 8 + ['melee', 'proj', 'zone', 'cast'].indexOf(t.kind), last = this.seen.get(key) ?? -9;
      if (w.t - last < (t.kind === 'proj' ? 0.45 : 0.6)) continue; // each threat gets one roll, not one per frame
      this.seen.set(key, w.t);
      const heavy = t.ult ? 1.5 : t.kind === 'zone' ? 1.6 : t.kind === 'proj' ? 0.55 : 1;
      const roll = this.rng.next();
      if (t.tti < s.react * (t.kind === 'zone' ? 0.3 : 0.6)) continue; // too fast to react to
      const err = (this.rng.next() - 0.35) * s.react * 0.5;
      if (t.parry && t.kind !== 'zone' && roll < s.parry * (r.ch.guard.kind === 'phase' ? 0.5 : 1) * heavy && r.guardCd <= 0) { this.plan = { t: Math.max(0, t.tti - 0.09 + err), kind: 'guard', x: 0, y: 0 }; return; }
      if (roll < (s.parry + s.dodge) * heavy && r.body.energy > 24) {
        const a = this.rng.range(0, 6.28); this.plan = { t: Math.max(0, t.tti - 0.13 + err), kind: 'evade', x: Math.cos(a), y: Math.sin(a) * 0.7 }; return;
      }
      if (t.kind === 'melee' && roll < (s.parry + s.dodge) * heavy + 0.18 * P.ally && r.body.energy > 30) { this.guardT = 0.5; return; }
    }
  }

  private steer(w: World, r: Runner, u: Unit | null, P: (typeof PW)[Persona]): V3 {
    const s = this.skill, to = (p: V3): V3 => sub(p, r.pos);
    if (this.goal === 'retreat') {
      let away = v3(0, 0.1, 0);
      for (const o of w.runners) if (o.alive && o.team !== r.team) { const d = sub(r.pos, o.pos), l = len(d); if (l < 60) addTo(away, d, 1 / (l * l * 0.02 + 1)); }
      const a = w.runners.filter(o => o.alive && o.team === r.team && o !== r).sort((x, y) => dist(x.pos, r.pos) - dist(y.pos, r.pos))[0];
      if (a) addTo(away, norm(to(a.pos)), 0.6); if (Math.hypot(r.pos.x, r.pos.z) > 100) addTo(away, norm(v3(-r.pos.x, 0, -r.pos.z)), 1.5);
      if (r.body.energy > 40 && this.rng.chance(0.05)) this.boostT = 0.5;
      return norm(away);
    }
    if (this.goal !== 'fight' && this.goal !== 'roam') {
      const d = to(this.goalPos), l = len(d);
      if (l > 45 && r.body.energy > 55 && this.rng.chance(0.03)) this.boostT = 0.7;
      const hold = this.goal === 'pickup' ? 0 : this.goal === 'core' || this.goal === 'defend' ? 26 : this.goal === 'assist' ? 15 : 7;
      if (l > hold) return norm(d);
      const n = norm(d); return norm(v3(-n.z * this.orbit, Math.sin(w.t * 0.8 + r.id) * 0.35, n.x * this.orbit)); // circle the objective
    }
    if (!u) return norm(to(this.goalPos));
    const lead = add(u.pos, mul(u.vel, clamp(dist(u.pos, r.pos) / 70, 0, 0.8) * s.aim)), d = to(lead), l = len(d) - u.r, n = norm(d); // interception course
    const want = u.kind === 'runner' && (u as Runner).buffs.citadel ? 32 : r.counterT > 0 ? 2 : r.ch.standoff * (P.agg > 1 ? 0.8 : 1) + (r.hp / r.maxHp < 0.4 ? 8 : 0);
    const side = v3(-n.z * this.orbit, Math.sin(w.t * 1.3 + r.id * 2) * 0.5, n.x * this.orbit);
    if (l > want * 1.5) { if (l > want + 34 && r.body.energy > 58 && this.rng.chance(0.025 * P.agg)) this.boostT = 0.6; return norm(add(n, mul(side, 0.3))); }
    if (l < want * 0.6) return norm(add(mul(n, -0.75), side));
    return norm(add(mul(n, 0.35), side));
  }

  /** Whisker-based avoidance on the arena SDF, then hand the heading to the flight model. */
  private avoid(w: World, r: Runner, dir: V3): void {
    const f = w.arena.field, look = clamp(len(r.vel) * 0.55, 10, 26);
    let d = dir;
    const free = f.ray(r.pos, d, look, 1.9);
    if (free < look) {
      let best = -1e9; const yaw = yawOf(d), p = pitchOf(d);
      for (const [a, b] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [1.2, 0], [-1.2, 0], [0.7, 0.6], [-0.7, 0.6], [0, 1.2], [2, 0], [-2, 0]] as const) {
        const c = dirOf(yaw + a, clamp(p + b, -1.3, 1.3)), v = f.ray(r.pos, c, look, 1.9) + dot(c, dir) * 7 + dot(c, dirOf(r.body.yaw, r.body.pitch)) * 3;
        if (v > best) { best = v; d = c; }
      }
    }
    const b = w.arena.bounds;
    if (r.pos.y > b.y1 - 12 && d.y > 0) d = norm(v3(d.x, -0.3, d.z)); else if (r.pos.y < b.y0 + 12 && d.y < 0) d = norm(v3(d.x, 0.3, d.z));
    if (Math.hypot(r.pos.x, r.pos.z) > b.r - 14 && d.x * r.pos.x + d.z * r.pos.z > 0) d = norm(add(d, mul(norm(v3(-r.pos.x, 0, -r.pos.z)), 1.4)));
    if (r.body.wallT > 0) { this.stuck++; if (this.stuck > 40) { this.stuck = 0; const n = f.normal(r.pos); r.input.fx = dot(n, v3(Math.cos(r.body.yaw), 0, Math.sin(r.body.yaw))) > 0 ? 1 : -1; } } else this.stuck = Math.max(0, this.stuck - 1);
    r.wish = { yaw: yawOf(d), pitch: clamp(pitchOf(d), -1.3, 1.3) };
  }

  private useful(w: World, r: Runner, u: Unit, a: AbilityDef, d: number, ult: boolean): boolean {
    const o = u.kind === 'runner' ? (u as Runner) : null, s = this.skill, q = this.rng.next();
    if (d > a.range * 0.95 && a.use !== 'heal' && a.use !== 'buff' && a.use !== 'escape') return false;
    if (o && ult && (o.buffs.spawn || o.phaseT > 0 || (o.buffs.citadel && s.iq > 0.6))) return false;
    const near = (rad: number): number => w.runners.filter(e => e.alive && e.team !== r.team && dist(e.pos, r.pos) < rad).length;
    const los = w.arena.field.clear(r.pos, u.pos, 0.4);
    switch (a.use) {
      case 'gap': return los && (ult ? !o || o.hp / o.maxHp > 0.2 : d > 9) && (q < 0.6 || !o || o.st !== 'fly');
      case 'close': return near(a.range * 0.9) > 0 || (u.kind !== 'runner' && d < a.range * 0.8) ? ult ? near(a.range) >= (w.cfg.mode === 'duel' || w.cfg.mode === 'boss' ? 0 : 2) || q < 0.15 : true : false;
      case 'ranged': return los && d > 7 && (!o || s.iq < 0.6 || o.body.evCd <= 0.3 || o.st !== 'fly');
      case 'escape': return near(18) > 0 && (r.hp / r.maxHp < 0.6 || q < 0.25);
      case 'heal': { const hurt = w.runners.filter(e => e.alive && e.team === r.team && dist(e.pos, r.pos) < a.range && e.hp / e.maxHp < (ult ? 0.6 : 0.75)).length; return hurt >= (ult ? (w.cfg.mode === 'duel' || w.cfg.mode === 'ffa' ? 1 : 2) : 1); }
      case 'buff': return d < 45;
      case 'zone': return los || q < 0.2;
      case 'finish': return los && (ult ? !!o && o.hp / o.maxHp < 0.55 || !o : !o || o.hp / o.maxHp < 0.5 || d > 8);
      case 'guard': return near(60) > 0 && (r.hp / r.maxHp < 0.75 || w.runners.some(e => e.alive && e.team === r.team && dist(e.pos, r.pos) < 13 && e.hp / e.maxHp < 0.6));
    }
  }

  private attack(w: World, r: Runner, u: Unit, _P: (typeof PW)[Persona]): number {
    const s = this.skill, d = dist(u.pos, r.pos) - (u.kind === 'runner' ? 0 : u.r); let b = 0;
    if (this.mode === 'attack') { if (d < r.ch.lunge && this.atkT <= 0) { this.atkT = 1.9; b |= B.ATTACK; } return b; }
    if (this.mode === 'shoot') { if (d > r.ch.lunge && this.atkT <= 0) { this.atkT = 1.4; b |= B.ATTACK; } return b; }
    if (r.st === 'stagger' || this.guardT > 0) return 0;
    const o = u.kind === 'runner' ? (u as Runner) : null;
    // answer an enemy ultimate with your own: ultimate clash
    if (o && r.ult >= 100 && o.st === 'cast' && o.cast === 'f' && o.act === r.id && o.stT > s.react && this.rng.chance(s.iq * 0.3)) return B.ULT;
    if (this.abT <= 0 && r.st === 'fly') {
      this.abT = 0.25 + s.tempo * 0.7 + this.rng.next() * 0.3;
      if (this.rng.chance(0.35 + s.iq * 0.65) && !r.buffs.silence) {
        if (r.ult >= 100 && this.useful(w, r, u, r.ch.f, d, true)) return B.ULT;
        if (r.cdq <= 0 && r.body.energy > r.ch.q.energy + 10 && this.useful(w, r, u, r.ch.q, d, false)) return B.Q;
        if (r.cde <= 0 && r.body.energy > r.ch.e.energy + 10 && this.useful(w, r, u, r.ch.e, d, false)) return B.E;
      }
    }
    if (this.atkT <= 0 && d < r.ch.ranged.range * 0.92) {
      if (o && o.guard && s.iq > 0.7 && this.rng.chance(0.6)) { this.atkT = 0.2; return 0; } // don't feed a parry
      if (d > r.ch.lunge && !w.arena.field.clear(r.pos, u.pos, 0.3)) { this.atkT = 0.2; return 0; }
      const exec = o && o.hp / o.maxHp < EXECUTE_HP;
      this.atkT = (r.st === 'melee' ? 0.16 + s.tempo * 0.35 : 0.12 + s.tempo * this.rng.range(0.5, 1.5)) * (exec ? 0.5 : 1);
      if (!(r.prevBtn & B.ATTACK)) b |= B.ATTACK;
    }
    return b;
  }
}
