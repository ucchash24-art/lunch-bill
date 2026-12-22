/**
 * The authoritative simulation. Runs at 60Hz, identically in the browser (offline) and on the server
 * (online). It knows nothing about rendering, audio, UI or sockets: it consumes Inputs, emits Events.
 */
import { type V3, clone, dist, mul, norm, Rng, sub, v3, yawOf } from '../core/math';
import { DT } from '../core/constants';
import { makeBody, noInput, type FlightEnv, type Input } from '../movement/flight';
import { FIGHTER, FIGHTERS, type Fighter } from '../characters/roster';
import { getArena, type ArenaDef } from '../arenas/arenas';
import { addBuff, giveShield, heal, setState, toFly } from '../combat/damage';
import { stepClashes, tickRunner } from '../combat/actions';
import { stepProjectiles } from '../projectiles/projectiles';
import { spawnZone, stepZones } from '../abilities/zones';
import { newStats, type Clash, type Ev, type EvType, type HitSpec, type Pickup, type Projectile, type Runner, type Unit, type Zone } from '../combat/types';
import { initMode, onElim, rate, stepMode, RESPAWN, type MatchState, type ModeId } from './modes';
import { Brain, type Difficulty, type Persona } from '../ai/brain';
import { makeBoss, type Boss, type BossId } from '../bosses/boss';

export interface PlayerSpec { name: string; char: string; team: number; bot: boolean; persona?: Persona; skin?: string; trail?: string; fx?: string; title?: string }
export interface WorldConfig { mode: ModeId; arena: string; seed: number; difficulty: Difficulty; players: PlayerSpec[]; boss?: BossId; intro?: number }

export class World {
  t = 0; tick = 0; rng: Rng; arena: ArenaDef; env: FlightEnv; envMods = { speed: 1, energy: 1 };
  runners: Runner[] = []; units: Unit[] = []; projs: Projectile[] = []; zones: Zone[] = []; pickups: Pickup[] = []; clashes: Clash[] = [];
  clashCd = 0; cores: [Unit | null, Unit | null] = [null, null]; coreT: [number, number] = [3, 3];
  boss: Boss | null = null; events: Ev[] = []; match: MatchState; brains = new Map<number, Brain>();
  private uid = 1000; private cacheT = -1; private cache: Unit[] = [];

  constructor(public cfg: WorldConfig) {
    this.rng = new Rng(cfg.seed);
    this.arena = getArena(cfg.arena); this.env = { field: this.arena.field, bounds: this.arena.bounds };
    this.match = { phase: 'intro', mode: cfg.mode, clock: 0, introT: cfg.intro ?? 3.6, score: [0, 0], round: 1, winner: -1, zones: [], overtime: false, evT: 38, evOn: 0, mvp: 0, reason: '' };
    cfg.players.forEach((p, i) => this.addRunner(p, i));
    for (const p of this.arena.pickups) this.pickups.push({ id: this.nextId(), kind: p.kind, pos: clone(p.pos), active: cfg.mode !== 'duel', t: 0 });
    initMode(this);
    if (cfg.mode === 'boss') { this.boss = makeBoss(this, cfg.boss ?? 'colossus'); }
  }

  // ---- registry
  nextId(): number { return ++this.uid; }
  ev(t: EvType, a: number, b: number, p: V3, n = 0, s = ''): void { this.events.push({ t, a, b, p: { x: p.x, y: p.y, z: p.z }, n, s }); }
  runner(id: number): Runner | null { const r = this.runners[id - 1]; return r && r.id === id ? r : null; }
  unit(id: number): Unit | null { return id > 0 ? this.runner(id) ?? this.units.find(u => u.id === id) ?? null : null; }
  /** Every damageable thing. Rebuilt lazily once per tick. */
  targets(): Unit[] { if (this.cacheT !== this.tick || this.cache.length !== this.runners.length + this.units.length) { this.cache = [...this.runners, ...this.units]; this.cacheT = this.tick; } return this.cache; }
  addUnit(u: Partial<Unit> & { team: number; kind: Unit['kind']; pos: V3; r: number; hp: number; name: string }): Unit {
    const n: Unit = { id: this.nextId(), vel: v3(), maxHp: u.hp, alive: true, ...u }; this.units.push(n); return n;
  }
  removeUnit(id: number): void { const i = this.units.findIndex(u => u.id === id); if (i >= 0) this.units.splice(i, 1); }
  clampPos(p: V3): void { const b = this.arena.bounds, r = Math.hypot(p.x, p.z); if (r > b.r) { p.x *= b.r / r; p.z *= b.r / r; } p.y = Math.max(b.y0, Math.min(b.y1, p.y)); }
  validTarget(r: Runner): Unit | null {
    const u = this.unit(r.tgt);
    return u && u.alive && u.team !== r.team && !(u.kind === 'runner' && (u as Runner).buffs.cloak) && dist(u.pos, r.pos) < 175 + u.r ? u : null;
  }

  addRunner(p: PlayerSpec, i: number): Runner {
    const ch: Fighter = FIGHTER[p.char] ?? FIGHTERS[0]!;
    const { pos, yaw } = this.spawnPoint(p.team, i);
    const body = makeBody(pos, yaw);
    const r: Runner = {
      id: i + 1, team: p.team, kind: 'runner', pos: body.pos, vel: body.vel, r: 1.35, hp: ch.hp, maxHp: ch.hp, alive: true, name: p.name, ch, bot: p.bot, body,
      input: noInput(), prevBtn: 0, shield: 0, shieldT: 0, ult: 0, st: 'fly', stT: 0, stD: 0, tgt: 0, act: 0, step: 0, comboT: 0, hitDone: false, shotsLeft: 0, shotT: 0, basicHits: 0,
      cast: '', cdq: 0, cde: 0, buf: { atk: 0, q: 0, e: 0, f: 0, guard: 0 }, guard: false, guardAge: 9, guardCd: 0, phaseT: 0, counterT: 0, counterTgt: 0, isCounter: false, sharp: false,
      buffs: {}, rush: null, beamDir: v3(0, 0, -1), clash: null, stagImm: 0, comboTaken: 0, comboTakenT: 0, comboHits: 0, comboHitsT: 0, hitBy: new Map(), lastHitBy: 0, respawnT: 0, lives: 0, spree: 0,
      stats: newStats(), rating: 0, dc: false, skin: p.skin ?? 'default', trail: p.trail ?? 'default', fx: p.fx ?? 'default', title: p.title ?? '', latency: 0, dummy: '', launchT: 0, wish: null,
    };
    this.runners.push(r);
    if (p.bot) this.brains.set(r.id, new Brain(r.id, this.cfg.difficulty, p.persona, this.cfg.seed + i * 77));
    return r;
  }
  /** Swap a human for a bot (disconnect) or back (reconnect). */
  setBot(r: Runner, bot: boolean): void { r.bot = bot; r.dc = bot; r.wish = null; r.input = noInput(); if (bot) this.brains.set(r.id, new Brain(r.id, 'normal', undefined, this.cfg.seed + r.id)); else this.brains.delete(r.id); }

  spawnPoint(team: number, i: number): { pos: V3; yaw: number } {
    let pos: V3;
    if (this.cfg.mode === 'ffa') {
      // furthest-from-danger spawn around the rim
      const c = Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * Math.PI * 2 + 0.3; return v3(Math.sin(a) * 104, 46 + (k % 3) * 14, Math.cos(a) * 104); });
      const score = (p: V3): number => Math.min(200, ...this.runners.filter(r => r.alive).map(r => dist(r.pos, p)));
      pos = c.sort((a, b) => score(b) - score(a))[0]!;
    } else if (this.cfg.mode === 'duel') pos = v3(0, 54, team === 0 ? 74 : -74);
    else { const s = this.arena.spawns[(team as 0 | 1) % 2 as 0 | 1]!; pos = clone(s[i % s.length]!); }
    this.arena.field.resolve(pos, 2);
    return { pos, yaw: yawOf(sub(v3(0, pos.y, 0), pos)) };
  }

  // ---- damage hooks
  botDamage(a: Runner): number { return this.brains.get(a.id)?.skill.dmg ?? 1; }
  hitUnit(u: Unit, dmg: number, h: HitSpec, a: Runner | null): void {
    if (u.kind === 'part') { this.boss?.damage(this, u, dmg, h, a); return; }
    if (u.kind === 'core') {
      const real = dmg * (h.dot ? 0.6 : 1) * 0.8; u.hp = Math.max(0, u.hp - real); if (a) a.stats.obj += real / 90;
      this.ev('corehit', h.src, u.id, h.pos, real); this.ev('hit', h.src, u.id, h.pos, real, 'core'); return;
    }
    u.hp -= dmg; this.ev('hit', h.src, u.id, h.pos, dmg, 'decoy'); if (u.hp <= 0) u.alive = false;
  }
  /** Core defence bolt. */
  strike(c: Unit, r: Runner): void { spawnZone(this, c, 'bolt', r.pos, 7, 0.9, { dmg: 85 }); }

  kill(v: Runner, by: number, how: string): void {
    if (!v.alive) return;
    v.alive = false; v.hp = 0; v.shield = 0; v.stats.deaths++; v.guard = false; v.rush = null; v.cast = ''; v.buffs = {}; v.tgt = 0; v.body.boosting = false;
    setState(v, 'dead');
    const k = this.runner(by), killer = k && k !== v && k.team !== v.team ? k : null;
    if (killer) {
      killer.stats.elims++; killer.spree++; killer.stats.bestSpree = Math.max(killer.stats.bestSpree, killer.spree); killer.ult = Math.min(100, killer.ult + 8);
      for (const f of this.runners) if (f.alive && f.team === killer.team && f !== killer && f.lastHitBy === v.id && this.t - (f.hitBy.get(v.id) ?? -9) < 2.5 && f.hp < f.maxHp * 0.35) killer.stats.saves++;
    }
    for (const [id, t] of v.hitBy) { const a = this.runner(id); if (a && a !== killer && a.team !== v.team && this.t - t < 8) a.stats.assists++; }
    v.hitBy.clear(); v.spree = 0; v.ult *= 0.75;
    this.ev('elim', killer?.id ?? 0, v.id, v.pos, killer?.spree ?? 0, how);
    onElim(this, v, killer);
  }
  respawn(r: Runner, protect = 2): void {
    const { pos, yaw } = this.spawnPoint(r.team, r.id - 1);
    r.alive = true; r.hp = r.maxHp; r.respawnT = 0; r.comboTaken = 0; r.stagImm = 0; r.counterT = 0; r.lastHitBy = 0; r.clash = null; r.launchT = 0;
    const b = makeBody(pos, yaw); r.body = b; r.pos = b.pos; r.vel = b.vel; toFly(r); addBuff(r, 'spawn', protect, 1);
    this.ev('spawn', r.id, 0, pos);
  }
  resetRound(): void {
    this.projs.length = 0; this.zones.length = 0; this.clashes.length = 0;
    for (const r of this.runners) { const u = Math.min(60, r.ult); this.respawn(r, 0.01); r.cdq = r.cde = 0; r.buffs = {}; r.ult = u; r.hitBy.clear(); }
  }

  // ---- arena life
  private stepArena(dt: number): void {
    const m = this.match, e = this.arena.event;
    if (m.mode !== 'training' && m.mode !== 'boss' && e.id !== 'none') {
      m.evT -= dt;
      if (m.evOn > 0) {
        m.evOn -= dt;
        if (e.id === 'lightning' && this.rng.chance(dt * 1.5)) { const l = this.runners.filter(r => r.alive); if (l.length) { const r = this.rng.pick(l), p = clone(r.pos); p.x += this.rng.range(-14, 14) + r.vel.x * 0.5; p.y += this.rng.range(-6, 6); p.z += this.rng.range(-14, 14) + r.vel.z * 0.5; spawnZone(this, { id: 0, team: -9 }, 'bolt', p, 8, 1.05, { dmg: 90 }); } }
        if (e.id === 'vents' && this.rng.chance(dt * 1.2)) { const p = this.rng.pick(this.arena.hot); if (!this.zones.some(z => z.kind === 'tele' && dist(z.pos, p) < 1)) spawnZone(this, { id: 0, team: -9 }, 'tele', p, 15, 1.5, { dmg: 100 }); }
        if (e.id === 'updraft') for (const r of this.runners) for (const h of this.arena.hot) if (r.alive && Math.hypot(r.pos.x - h.x, r.pos.z - h.z) < 11) r.body.kb.y = Math.min(30, r.body.kb.y + 95 * dt);
        if (m.evOn <= 0) { this.envMods.speed = 1; this.envMods.energy = 1; this.ev('arena', 0, 0, v3(), 0, 'end'); }
      } else if (m.evT <= 0) {
        m.evT = 62; m.evOn = 13; this.ev('arena', 0, 0, v3(), 13, e.id);
        if (e.id === 'overcharge') this.envMods.energy = 2; if (e.id === 'zerog') this.envMods.speed = 1.25;
        if (e.id === 'relic') this.pickups.push({ id: this.nextId(), kind: 'ult', pos: clone(this.arena.hot[0]!), active: true, t: -1 });
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]!;
      if (!p.active) { if (m.mode === 'duel') continue; p.t -= dt; if (p.t <= 0) p.active = true; continue; }
      for (const r of this.runners) if (r.alive && dist(r.pos, p.pos) < 4.2) {
        if (p.kind === 'heal' && r.hp > r.maxHp * 0.97) continue;
        if (p.kind === 'energy' && r.body.energy > 92) continue;
        if (p.kind === 'heal') heal(this, r, 240, null); else if (p.kind === 'energy') { r.body.energy = 100; r.body.flow = Math.min(5, r.body.flow + 2); r.body.flowT = 3; }
        else { for (const a of this.runners) if (a.alive && a.team === r.team) { heal(this, a, 320, r); giveShield(a, 100); a.ult = Math.min(100, a.ult + 15); } }
        this.ev('pickup', r.id, p.id, p.pos, 0, p.kind);
        if (p.t < 0) this.pickups.splice(i, 1); else { p.active = false; p.t = 17; }
        break;
      }
    }
  }

  /** Push human inputs for this tick. */
  setInput(id: number, i: Input): void { const r = this.runner(id); if (r && !r.bot) { r.input = i; } }

  step(dt = DT): void {
    this.t += dt; this.tick++;
    const live = this.match.phase === 'live' || this.match.phase === 'roundend';
    stepMode(this, dt);
    if (this.match.phase === 'intro') { // hold formation, hovering: nobody gets a head start
      for (const r of this.runners) { r.input.fx = r.input.fy = 0; r.prevBtn = r.input.btn; }
      this.boss?.idle(this, dt);
      return;
    }
    this.clashCd -= dt;
    for (const r of this.runners) {
      r.rating = rate(this, r);
      if (!r.alive) { if (r.respawnT < 1e8 && live && this.match.mode !== 'duel') { r.respawnT -= dt; if (r.respawnT <= 0) this.respawn(r); } r.input.fx = r.input.fy = 0; r.prevBtn = r.input.btn; continue; }
      const b = this.brains.get(r.id); if (b) b.think(this, r, dt);
      tickRunner(this, r, dt);
    }
    // bodies never interpenetrate
    for (let i = 0; i < this.runners.length; i++) for (let j = i + 1; j < this.runners.length; j++) {
      const a = this.runners[i]!, c = this.runners[j]!; if (!a.alive || !c.alive) continue;
      const d = dist(a.pos, c.pos); if (d >= 2.2) continue;
      const n = d > 0.01 ? norm(sub(c.pos, a.pos)) : v3(1, 0, 0), p = mul(n, (2.2 - d) * 0.5);
      a.pos.x -= p.x; a.pos.y -= p.y; a.pos.z -= p.z; c.pos.x += p.x; c.pos.y += p.y; c.pos.z += p.z;
    }
    stepClashes(this, dt); stepProjectiles(this, dt); stepZones(this, dt); this.boss?.step(this, dt);
    if (live) this.stepArena(dt);
  }
}
export { RESPAWN, setState };
