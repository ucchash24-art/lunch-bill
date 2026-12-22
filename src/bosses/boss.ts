/**
 * Boss encounters. Each boss is a set of lockable parts, a pattern list per phase, and a Break meter.
 * Perfect dodges, parries and reflected projectiles fill Break fastest: skill beats raw damage.
 */
import { add, addTo, clamp, clone, cross, damp, dirOf, dist, dot, len, mul, norm, pitchOf, sub, v3, wrap, yawOf, type V3 } from '../core/math';
import { addBuff, hit } from '../combat/damage';
import { spawnZone } from '../abilities/zones';
import { spawnProj, leadDir } from '../projectiles/projectiles';
import type { HitSpec, Runner, Unit } from '../combat/types';
import type { World } from '../game/world';
import { finish } from '../game/modes';

export type BossId = 'colossus' | 'wyrm' | 'emperor' | 'archon';
export interface BossInfo { id: BossId; name: string; epithet: string; arena: string; hp: number; desc: string; tips: string[]; phases: number[] }
export const BOSSES: Record<BossId, BossInfo> = {
  colossus: { id: 'colossus', name: 'The Colossus', epithet: 'Siege engine of a war nobody won', arena: 'foundry', hp: 13500, phases: [0.66, 0.33],
    desc: 'A mechanical titan the size of a tower block. Slow, armoured, and very thorough.', tips: ['Destroy both shoulder reactors to crack the chest open.', 'Its slam can be parried.', 'Evade through the shockwave ring, not away from it.'] },
  wyrm: { id: 'wyrm', name: 'Void Wyrm', epithet: 'It swallowed the sky once already', arena: 'ruins', hp: 12000, phases: [0.66, 0.33],
    desc: 'A serpent that swims between places. Portals open where it means to be.', tips: ['A portal means it is about to arrive there.', 'Dodge the lunge at the last moment to stun it.', 'Break the glowing glands to thin out its volleys.'] },
  emperor: { id: 'emperor', name: 'Storm Emperor', epithet: 'The weather has a name, and a grudge', arena: 'storm', hp: 11500, phases: [0.66, 0.33],
    desc: 'Rules lightning, wind and distance. Hides behind three storm wards.', tips: ['Destroy the orbiting wards, or reflect a spear, to drop his shield.', 'Hide behind solid cover when the gale starts.', 'Keep moving: lightning strikes where you were heading.'] },
  archon: { id: 'archon', name: 'The Archon', epithet: 'It has watched every match you ever played', arena: 'orbital', hp: 16500, phases: [0.75, 0.5, 0.25],
    desc: 'The first Runner, or what is left. It learns.', tips: ['It hardens against whatever hurts it most. Vary your damage.', 'Its timing changes when you dodge well. Watch, do not memorise.', 'Every phase borrows from another boss.'] },
};
export const BOSS_IDS: BossId[] = ['colossus', 'wyrm', 'emperor', 'archon'];
export type AdaptKind = 'melee' | 'ranged' | 'ability';

export interface Part extends Unit { mul: number; own: number; key: string; off: V3 }
interface Atk { wind: number; dur: number; run: (w: World, b: Boss, k: number, t: Runner) => void }

export class Boss {
  hp: number; maxHp: number; phase = 0; pos: V3; vel: V3 = v3(); yaw = 0; pitch = 0; parts: Part[] = [];
  /** current animation id and its clock, consumed by the renderer */ anim = 'idle'; animT = 0; animD = 1;
  brk = 0; stun = 0; inv = 0; dying = 0; dead = false;
  adapt: AdaptKind | '' = ''; private tally: Record<AdaptKind, number> = { melee: 0, ranged: 0, ability: 0 }; private adaptT = 14; private feint = 0;
  trail: V3[] = []; hidden = 0; gust: V3 | null = null; gustT = 0;
  private cd = 2.5; private fired = 0; private cur: Atk | null = null; private last = ''; private tgt = 0; private tgtT = 0; private dash: V3 | null = null; private goal: V3 = v3(0, 60, 0); private goalT = 0;
  team = 1; id = 900;

  constructor(w: World, public kind: BossId) {
    const n = w.runners.length, k = 0.55 + n * 0.45, diff = { easy: 0.7, normal: 1, hard: 1.25, expert: 1.5 }[w.cfg.difficulty];
    this.maxHp = this.hp = Math.round(BOSSES[kind].hp * k * diff * 0.8);
    this.pos = v3(0, 58, 0);
    const P = (key: string, r: number, off: V3, m: number, own = 0): void => { const u = w.addUnit({ team: 1, kind: 'part', pos: add(this.pos, off), r, hp: own || this.maxHp, name: key }) as Part; u.mul = m; u.own = own; u.key = key; u.off = off; this.parts.push(u); };
    const own = (x: number): number => Math.round(x * k * diff * 0.8);
    if (kind === 'colossus') { P('head', 4.5, v3(0, 19, -2), 1.25); P('chest', 7.5, v3(0, 6, -3), 0.4); P('reactorL', 4.5, v3(-13, 14, 1), 1, own(1900)); P('reactorR', 4.5, v3(13, 14, 1), 1, own(1900)); P('fistL', 5, v3(-17, -6, -5), 0.6); P('fistR', 5, v3(17, -6, -5), 0.6); }
    if (kind === 'wyrm') { P('head', 4.2, v3(), 1.2); for (let i = 1; i <= 12; i++) { const g = i % 4 === 2; P(g ? 'gland' + i : 'seg' + i, g ? 3.8 : 3.4 - i * 0.12, v3(0, 0, i * 5.4), g ? 1.1 : 0.6, g ? own(1300) : 0); } for (let i = 0; i < 90; i++) this.trail.push(add(this.pos, v3(0, 0, i * 0.8))); }
    if (kind === 'emperor') { P('body', 5, v3(0, 0, 0), 1); P('crown', 2.6, v3(0, 8.5, 0), 1.5); for (let i = 0; i < 3; i++) P('ward' + i, 2.4, v3(), 1, own(700)); }
    if (kind === 'archon') { P('core', 5, v3(0, 0, 0), 1); P('head', 2.4, v3(0, 8, -0.5), 1.4); for (let i = 0; i < 4; i++) P('blade' + i, 2.8, v3(), 0.8, own(1100)); }
    this.place(w);
  }

  // ---- queries
  weight(u: Unit): number { const p = u as Part; return p.own ? 1.3 : p.mul >= 1 ? 1 : this.kind === 'colossus' && p.key === 'chest' && this.exposed() ? 2 : 0.2; }
  exposed(): boolean { return this.kind === 'colossus' ? !this.parts.some(p => p.key.startsWith('reactor') && p.alive) : this.stun > 0; }
  shielded(): boolean { return this.kind === 'emperor' && this.stun <= 0 && this.parts.some(p => p.key.startsWith('ward') && p.alive); }

  onPerfect(w: World, src: number): void { if (src === this.id && !this.dead) { this.addBreak(w, 13); this.feint += 0.18; } }
  private addBreak(w: World, n: number): void {
    if (this.stun > 0 || this.inv > 0 || this.dead) return;
    this.brk += n;
    if (this.brk >= 100) { this.brk = 0; this.stun = 5.5; this.cur = null; this.setAnim('stun', 5.5); this.dash = null; this.hidden = 0; this.gustT = 0; w.zones = w.zones.filter(z => z.owner !== this.id); w.ev('bossbreak', this.id, 0, this.pos); this.drop(w); }
  }
  private drop(w: World): void { const p = add(this.pos, v3(w.rng.range(-20, 20), -14, w.rng.range(-20, 20))); w.pickups.push({ id: w.nextId(), kind: 'heal', pos: p, active: true, t: -1 }); }

  damage(w: World, u: Unit, dmg: number, h: HitSpec, a: Runner | null): void {
    if (this.dead || this.inv > 0 || this.hidden > 0) return;
    const p = u as Part, kind: AdaptKind = h.ability ? 'ability' : h.proj ? 'ranged' : 'melee';
    if (this.shielded() && !p.own) dmg *= 0.3;
    if (this.kind === 'colossus' && p.key === 'chest' && this.exposed()) dmg *= 3.6; else dmg *= p.mul;
    if (this.stun > 0) dmg *= 1.55;
    if (this.adapt === kind) dmg *= 0.42;
    if (h.dot) dmg *= 0.75;
    this.tally[kind] += dmg; this.hp -= dmg; this.addBreak(w, (dmg / this.maxHp) * 170);
    if (h.proj?.reflected) this.addBreak(w, 10);
    w.ev('hit', h.src, u.id, h.pos, dmg, 'boss');
    if (a) a.stats.obj += dmg / 400;
    if (p.own) { p.hp -= dmg; if (p.hp <= 0) { p.alive = false; w.ev('boom', this.id, 0, p.pos, 12, 'part'); this.addBreak(w, 34); if (a) a.stats.obj += 5; this.drop(w); if (this.kind === 'colossus' && this.exposed()) { this.brk = 100; this.addBreak(w, 1); } } }
    else p.hp = this.hp;
    if (h.proj?.reflected && h.proj.kind === 'spear') { const wd = this.parts.find(q => q.key.startsWith('ward') && q.alive); if (wd) { wd.alive = false; w.ev('boom', this.id, 0, wd.pos, 8, 'part'); } }
    const th = BOSSES[this.kind].phases[this.phase];
    if (this.hp > 0 && th !== undefined && this.hp / this.maxHp < th) this.nextPhase(w);
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.dying = 4.5; this.cur = null; this.gustT = 0; this.hidden = 0; this.setAnim('death', 4.5); w.zones = w.zones.filter(z => z.owner !== this.id); w.projs = w.projs.filter(q => q.team !== 1); for (const q of this.parts) q.alive = false; w.ev('bossdown', this.id, h.src, this.pos); if (a) a.stats.elims++; }
  }
  private nextPhase(w: World): void {
    this.phase++; this.inv = 2.4; this.stun = 0; this.cur = null; this.dash = null; this.hidden = 0; this.cd = 2.6; this.setAnim('roar', 2.4);
    w.zones = w.zones.filter(z => z.owner !== this.id); w.ev('phase', this.id, this.phase, this.pos);
    spawnZone(w, this, 'ring', this.pos, 10, 2.8, { dmg: 60, len: 42 });
    if (this.kind === 'emperor') for (const p of this.parts) if (p.key.startsWith('ward')) { p.alive = true; p.hp = p.maxHp * 0.8; }
    if (this.kind === 'archon') for (const p of this.parts) if (p.key.startsWith('blade') && !p.alive && this.phase % 2 === 0) { p.alive = true; p.hp = p.maxHp * 0.6; }
    this.drop(w);
  }
  private setAnim(a: string, d: number): void { this.anim = a; this.animT = 0; this.animD = d; }

  // ---- per-tick
  idle(w: World, dt: number): void { this.animT += dt; this.move(w, dt, null); this.place(w); }
  step(w: World, dt: number): void {
    this.animT += dt;
    if (this.dead) { if (this.dying > 0) { this.dying -= dt; this.pos.y -= dt * 3; if (this.dying <= 0) finish(w, 0, `${BOSSES[this.kind].name} defeated`); } this.place(w); return; }
    if (w.match.phase !== 'live') { this.place(w); return; }
    this.inv -= dt; this.brk = Math.max(0, this.brk - dt * 0.8);
    if (this.stun > 0) { this.stun -= dt; if (this.stun <= 0) { this.setAnim('idle', 1); this.cd = 1; } this.place(w); return; }
    const live = w.runners.filter(r => r.alive);
    if (!live.length) { this.place(w); return; }
    if ((this.tgtT -= dt) <= 0 || !w.runner(this.tgt)?.alive) { this.tgtT = 6; this.tgt = w.rng.pick(live).id; }
    const t = w.runner(this.tgt)!;
    if (this.kind === 'archon') { this.adaptT -= dt; if (this.adaptT <= 0) { this.adaptT = 13; const e = (Object.entries(this.tally) as [AdaptKind, number][]).sort((a, b) => b[1] - a[1])[0]!; this.adapt = e[1] > 0 ? e[0] : ''; this.tally = { melee: 0, ranged: 0, ability: 0 }; w.ev('phase', this.id, -1, this.pos, 0, this.adapt); } }
    if (this.gustT > 0 && this.gust) { // wind: cover negates it
      this.gustT -= dt;
      for (const r of live) { const up = sub(r.pos, mul(this.gust, 60)); if (w.arena.field.clear(r.pos, up, 0.2)) { addTo(r.body.kb, this.gust, 62 * dt * (r.body.boosting ? 0.5 : 1)); } }
    }
    this.hidden = Math.max(0, this.hidden - dt);
    if (this.cur) {
      const p = (this.animT - this.cur.wind) / this.cur.dur;
      while (this.fired < 60 && p >= this.fired / 60 && this.cur) { this.cur.run(w, this, this.fired++, t); }
      if (this.cur && this.animT > this.cur.wind + this.cur.dur) { this.cur = null; this.dash = null; this.setAnim('idle', 1); this.cd = Math.max(0.55, 1.9 - this.phase * 0.4) * (w.cfg.difficulty === 'easy' ? 1.6 : w.cfg.difficulty === 'expert' ? 0.65 : 1); }
    } else if ((this.cd -= dt) <= 0) this.choose(w);
    this.move(w, dt, t);
    this.place(w);
    // contact damage
    for (const r of live) for (const p of this.parts) if (p.alive && this.hidden <= 0 && dist(r.pos, p.pos) < p.r + 0.4 && !w.zones.some(z => z.kind === 'touch' + r.id)) {
      spawnZone(w, this, 'touch' + r.id, r.pos, 1, 0.8); hit(w, r, { dmg: this.dash ? 130 : 45, type: 'kinetic', dir: norm(sub(r.pos, p.pos)), kb: 34, stag: 0.4, src: this.id, pos: r.pos, melee: true });
    }
  }
  private choose(w: World): void {
    const list = PATTERNS[this.kind].slice(0, PATTERNS[this.kind].length).filter(p => p.phase <= this.phase && p.id !== this.last);
    const c = w.rng.pick(list); this.last = c.id;
    let wind = c.wind * (w.cfg.difficulty === 'easy' ? 1.25 : 1);
    if (this.kind === 'archon') { wind *= 1 + clamp(this.feint, 0, 0.6) * w.rng.range(-0.35, 0.8); this.feint *= 0.8; } // breaks memorised timing
    this.cur = { wind, dur: c.dur, run: c.run }; this.fired = 0; this.setAnim(c.id, wind + c.dur); w.ev('bossatk', this.id, this.tgt, this.pos, wind, c.id);
  }
  private move(w: World, dt: number, t: Runner | null): void {
    const c = w.arena.bounds;
    if (this.kind === 'wyrm') {
      if ((this.goalT -= dt) <= 0) { this.goalT = 2.6; const a = w.rng.range(0, 6.28), r = w.rng.range(30, 78); this.goal = v3(Math.sin(a) * r, w.rng.range(32, 88), Math.cos(a) * r); }
      const to = this.dash ?? norm(sub(this.anim === 'coil' && t ? add(t.pos, v3(Math.sin(this.animT * 2.2) * 26, Math.sin(this.animT * 3) * 8, Math.cos(this.animT * 2.2) * 26)) : this.goal, this.pos));
      const y = yawOf(to), p = pitchOf(to), k = damp(this.dash ? 20 : 2, dt); this.yaw = wrap(this.yaw + wrap(y - this.yaw) * k); this.pitch += (p - this.pitch) * k;
      const sp = this.dash ? 98 : this.cur && this.animT < this.cur.wind && this.anim === 'lunge' ? 6 : 27 + this.phase * 4;
      this.vel = mul(dirOf(this.yaw, this.pitch), sp); addTo(this.pos, this.vel, dt);
      const rr = Math.hypot(this.pos.x, this.pos.z); if (rr > c.r - 8) { this.pos.x *= (c.r - 8) / rr; this.pos.z *= (c.r - 8) / rr; this.goalT = 0; } this.pos.y = clamp(this.pos.y, c.y0 + 8, c.y1 - 8);
      if (dist(this.pos, this.trail[0]!) > 0.8) { const n = Math.min(12, Math.floor(dist(this.pos, this.trail[0]!) / 0.8)), a = this.trail[0]!; for (let i = 1; i <= n; i++) this.trail.unshift({ x: a.x + ((this.pos.x - a.x) * i) / n, y: a.y + ((this.pos.y - a.y) * i) / n, z: a.z + ((this.pos.z - a.z) * i) / n }); this.trail.length = 90; }
      return;
    }
    if (t && !(this.cur && this.animT > this.cur.wind * 0.8)) { const d = sub(t.pos, this.pos); this.yaw = wrap(this.yaw + wrap(yawOf(d) - this.yaw) * damp(this.kind === 'colossus' ? 1.5 : 4, dt)); }
    if ((this.goalT -= dt) <= 0) { this.goalT = this.kind === 'colossus' ? 7 : 4; const a = w.rng.range(0, 6.28), r = w.rng.range(4, this.kind === 'colossus' ? 16 : 34); this.goal = v3(Math.sin(a) * r, w.rng.range(44, 70), Math.cos(a) * r); }
    if (this.dash) addTo(this.pos, this.dash, 92 * dt); else { const d = sub(this.goal, this.pos), l = len(d), sp = this.kind === 'colossus' ? 5 : 15; if (l > 1) addTo(this.pos, d, (Math.min(sp, l) * dt) / l); }
    const rr = Math.hypot(this.pos.x, this.pos.z); if (rr > 70) { this.pos.x *= 70 / rr; this.pos.z *= 70 / rr; } this.pos.y = clamp(this.pos.y, 30, 86);
  }
  /** Updates hitbox transforms to match the visible pose. */
  private place(w: World): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const rot = (o: V3): V3 => ({ x: this.pos.x + o.x * c - o.z * s, y: this.pos.y + o.y, z: this.pos.z + o.x * s + o.z * c });
    this.parts.forEach((p, i) => {
      if (this.kind === 'wyrm') { const q = this.trail[Math.min(this.trail.length - 1, Math.round(i * 6.6))]!; p.pos = clone(q); }
      else if (p.key.startsWith('ward')) { const a = w.t * 1.1 + ((i - 2) / 3) * 6.283; p.pos = rot(v3(Math.sin(a) * 12, Math.sin(w.t * 1.7 + i) * 3, Math.cos(a) * 12)); }
      else if (p.key.startsWith('blade')) p.pos = rot(bladeOffset(i - 2, w.t));
      else if (p.key.startsWith('fist')) p.pos = rot(fistOffset(p.key === 'fistL' ? -1 : 1, this.anim, this.animT, this.animD));
      else p.pos = rot(p.off);
      p.vel = this.vel;
    });
  }
  portal(w: World, t: Runner): void { // dive out, arrive near the target
    const a = w.rng.range(0, 6.28), p = add(t.pos, v3(Math.sin(a) * 34, w.rng.range(-10, 14), Math.cos(a) * 34)); w.clampPos(p); p.y = clamp(p.y, 20, 100);
    w.ev('blink', this.id, 0, clone(this.pos)); w.ev('zone', this.id, 0, p, 9, 'portal'); this.goal = p; this.hidden = 1.1;
    spawnZone(w, this, 'portal', p, 9, 1.3); spawnZone(w, this, 'portal', this.pos, 9, 1.0);
  }
  arrive(w: World, t: Runner): void { this.pos = clone(this.goal); for (const q of this.trail) { q.x = this.pos.x; q.y = this.pos.y; q.z = this.pos.z; } const d = sub(t.pos, this.pos); this.yaw = yawOf(d); this.pitch = pitchOf(d); w.ev('blink', this.id, 1, clone(this.pos)); }
  lunge(d: V3 | null): void { this.dash = d; }
}
export const fistOffset = (s: number, anim: string, t: number, d: number): V3 => {
  const base = v3(17 * s, -6 + Math.sin(t * 1.4 + s) * 1.2, -5);
  if (anim === 'slam') { const k = t / d; const up = clamp(k * 2.2, 0, 1), dn = clamp((k - 0.62) * 9, 0, 1); return v3(17 * s - 8 * s * dn, -6 + 34 * up - 38 * dn, -5 - 16 * dn); }
  if (anim === 'sweep' || anim === 'rain') { const k = clamp(t * 1.5, 0, 1) * clamp((d - t) * 2, 0, 1); return v3((17 + 8 * k) * s, -6 + 20 * k, -5 - 4 * k); }
  return base;
};
export const bladeOffset = (i: number, t: number): V3 => { const a = i * Math.PI / 2 + Math.PI / 4 + Math.sin(t * 0.7) * 0.25; return v3(Math.cos(a) * 11, Math.sin(a) * 11 + 1, 3); };

// ---------------------------------------------------------------- patterns
interface Pattern { id: string; phase: number; wind: number; dur: number; run: Atk['run'] }
/** `run` is called with k = 0..59, spread evenly over `dur`. */
const tele = (w: World, b: Boss, p: V3, r: number, ttl: number, dmg: number, melee = 0): void => { spawnZone(w, b, 'tele', p, r, ttl, { dmg, n: melee }); };
const line = (w: World, b: Boss, p: V3, d: V3, l: number, r: number, ttl: number, dmg: number): void => { spawnZone(w, b, 'teleline', p, r, ttl, { dmg, dir: d, len: l }); };
const ahead = (t: Runner, s: number): V3 => add(t.pos, mul(t.vel, s));

const slam: Pattern = { id: 'slam', phase: 0, wind: 0.1, dur: 2.4, run: (w, b, k, t) => { if (k === 0) tele(w, b, ahead(t, 0.7), 14, 1.45, 135, 1); if (k === 26 && b.phase > 0) tele(w, b, ahead(t, 0.6), 12, 1.1, 110, 1); if (k === 36) spawnZone(w, b, 'ring', add(b.pos, v3(0, -8, 0)), 8, 2.6, { dmg: 70, len: 48 }); } };
const sweep: Pattern = { id: 'sweep', phase: 0, wind: 0.5, dur: 3, run: (w, b, k, t) => { if (k % 12 === 0) { const from = add(b.pos, v3(0, 8, 0)), d = norm(sub(ahead(t, 0.5), from)), n = 1 + b.phase; for (let i = -n; i <= n; i++) { const y = yawOf(d) + i * 0.3; line(w, b, from, dirOf(y, pitchOf(d)), 150, 3.2, 1.0, 85); } } } };
const rain: Pattern = { id: 'rain', phase: 0, wind: 0.6, dur: 3.4, run: (w, b, k, t) => { if (k % 4 === 0) { const p = add(ahead(t, w.rng.range(0.4, 1.5)), mul(w.rng.unit(), 13)); tele(w, b, p, 8, 1.25, 78); } } };
const missiles: Pattern = { id: 'missiles', phase: 1, wind: 0.6, dur: 2, run: (w, b, k, t) => { if (k % 6 === 0) { const s = k % 12 ? 1 : -1, r = add(b.pos, v3(13 * s, 16, 0)); spawnProj(w, b, r, norm(add(norm(sub(t.pos, r)), v3(s * 0.7, 0.8, 0))), 42, { kind: 'missile', dmg: 62, homing: 1.9, tgt: w.rng.pick(w.runners.filter(q => q.alive)).id, ttl: 4.5, r: 1.6, stag: 0.35, kb: 14 }); } } };
const ringer: Pattern = { id: 'ringer', phase: 1, wind: 0.9, dur: 2.2, run: (w, b, k) => { if (k % 18 === 0) spawnZone(w, b, 'ring', b.pos, 8, 2.8, { dmg: 72, len: 46 }); } };

const lunge: Pattern = { id: 'lunge', phase: 0, wind: 1.05, dur: 0.95, run: (w, b, k, t) => { if (k === 0) { const d = norm(sub(ahead(t, 0.25), b.pos)); b.lunge(d); w.ev('boom', b.id, 0, b.pos, 6, 'dash'); } if (k === 50) b.lunge(null); } };
const spit: Pattern = { id: 'spit', phase: 0, wind: 0.5, dur: 1.8, run: (w, b, k, t) => { const g = b.parts.filter(p => p.own && p.alive).length; if (k % 10 === 0) for (let i = 0; i <= g + 1; i++) { const d = norm(add(leadDir(b.pos, t, 58), mul(w.rng.unit(), 0.12 + i * 0.05))); spawnProj(w, b, add(b.pos, mul(d, 5)), d, 58, { kind: 'voidspit', dmg: 48, homing: 0.4, tgt: t.id, ttl: 2.8, r: 1.5, stag: 0.15, kb: 8 }); } } };
const portal: Pattern = { id: 'portal', phase: 0, wind: 0.4, dur: 2.4, run: (w, b, k, t) => { if (k === 0) b.portal(w, t); if (k === 27) b.arrive(w, t); if (k === 34) b.lunge(norm(sub(ahead(t, 0.2), b.pos))); if (k === 54) b.lunge(null); } };
const coil: Pattern = { id: 'coil', phase: 1, wind: 0.2, dur: 4, run: (w, b, k, t) => { if (k % 8 === 0) tele(w, b, add(ahead(t, 0.5), mul(w.rng.unit(), 8)), 9, 1.1, 70); } };
const scream: Pattern = { id: 'scream', phase: 1, wind: 0.8, dur: 1.8, run: (w, b, k) => { if (k % 20 === 0) spawnZone(w, b, 'ring', b.pos, 6, 2.8, { dmg: 68, len: 50 }); } };

const bolts: Pattern = { id: 'bolts', phase: 0, wind: 0.5, dur: 2.8, run: (w, b, k) => { if (k % 8 === 0) for (const r of w.runners) if (r.alive) spawnZone(w, b, 'bolt', add(ahead(r, 0.95), mul(w.rng.unit(), 3)), 7.5, 1.0, { dmg: 84 }); } };
const gale: Pattern = { id: 'gale', phase: 0, wind: 1.2, dur: 3.2, run: (w, b, k, t) => { if (k === 0) { const d = norm(sub(t.pos, b.pos)); b.gust = norm(v3(d.x, d.y * 0.3, d.z)); b.gustT = 3.1; w.ev('bossatk', b.id, 0, b.pos, 3.1, 'gust'); } if (k % 15 === 7) line(w, b, add(b.pos, mul(cross(b.gust ?? v3(1, 0, 0), v3(0, 1, 0)), w.rng.range(-30, 30))), b.gust ?? v3(0, 0, -1), 150, 5, 1.0, 80); } };
const spear: Pattern = { id: 'spear', phase: 0, wind: 0.8, dur: 1.8, run: (w, b, k, t) => { if (k % (b.phase > 1 ? 14 : 24) === 0) { const d = leadDir(b.pos, t, 88); spawnProj(w, b, add(b.pos, mul(d, 6)), d, 88, { kind: 'spear', dmg: 120, homing: 0.6, tgt: t.id, ttl: 2.4, r: 1.9, stag: 0.6, kb: 28 }); } } };
const cage: Pattern = { id: 'cage', phase: 1, wind: 0.6, dur: 2.8, run: (w, b, k, t) => { if (k % 18 === 0) { const c = clone(t.pos), n = 9, R = 24 - (k / 18) * 5, open = w.rng.int(0, n - 1); for (let i = 0; i < n; i++) if (i !== open) { const a = (i / n) * 6.283; spawnZone(w, b, 'bolt', add(c, v3(Math.sin(a) * R, w.rng.range(-3, 3), Math.cos(a) * R)), 8, 1.15, { dmg: 78 }); } } } };
const descend: Pattern = { id: 'descend', phase: 1, wind: 0.3, dur: 2.2, run: (w, b, k, t) => { if (k === 0) { b.hidden = 0.9; w.ev('blink', b.id, 0, clone(b.pos)); const p = ahead(t, 0.9); tele(w, b, p, 17, 1.35, 140, 1); (b as unknown as { goal: V3 }).goal = add(p, v3(0, 12, 0)); } if (k === 32) { b.pos = clone((b as unknown as { goal: V3 }).goal); w.ev('blink', b.id, 1, clone(b.pos)); } } };

const cleave: Pattern = { id: 'cleave', phase: 0, wind: 0.6, dur: 2.2, run: (w, b, k, t) => { if (k % 20 === 0) { const d = norm(sub(ahead(t, 0.4), b.pos)); line(w, b, b.pos, d, 120, 4.5, 0.85, 105); } if (k === 45) b.lunge(norm(sub(t.pos, b.pos))); if (k === 58) b.lunge(null); } };
const lattice: Pattern = { id: 'lattice', phase: 0, wind: 0.7, dur: 2.6, run: (w, b, k, t) => { if (k % 30 === 0) { const f = norm(sub(t.pos, b.pos)), r = norm(cross(f, v3(0, 1, 0))); for (let i = -2; i <= 2; i++) line(w, b, add(add(t.pos, mul(r, i * 13)), v3(0, -60, 0)), v3(0, 1, 0), 120, 3, 1.15, 80); for (let i = -1; i <= 1; i++) line(w, b, add(add(t.pos, v3(0, i * 13, 0)), mul(r, -70)), r, 140, 3, 1.55, 80); } } };
const halo: Pattern = { id: 'halo', phase: 0, wind: 0.5, dur: 2.2, run: (w, b, k, t) => { if (k % 3 === 0) { const a = (k / 60) * 12.6; const o = v3(Math.cos(a + b.yaw), Math.sin(a), Math.sin(a + b.yaw)); spawnProj(w, b, add(b.pos, mul(o, 9)), norm(o), 34, { kind: 'halo', dmg: 40, homing: 2.2, tgt: t.id, ttl: 3.6, r: 1.2, stag: 0.12, kb: 6 }); } } };

const PATTERNS: Record<BossId, Pattern[]> = {
  colossus: [slam, sweep, rain, missiles, ringer],
  wyrm: [lunge, spit, portal, coil, scream],
  emperor: [bolts, spear, gale, cage, descend],
  archon: [cleave, lattice, halo, { ...slam, phase: 1 }, { ...bolts, phase: 1 }, { ...portal, id: 'descend', run: descend.run, phase: 2 }, { ...cage, phase: 2 }, { ...ringer, phase: 3 }, { ...spear, phase: 3 }],
};
export const makeBoss = (w: World, k: BossId): Boss => new Boss(w, k);
void addBuff; void dot;
