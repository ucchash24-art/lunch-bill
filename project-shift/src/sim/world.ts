import { DISTRICTS, ECHO, LANES, LANE_W, PRESENT, ROAD_HALF, TUNE, inDim, laneX, type Dim, type District } from './config';
import { Director } from './director';
import { SHAPES, isPickup, isSurface, make, type Ent } from './entity';
import { Rng } from './rng';
import { Track } from './track';

export type GameEvent =
  | { type: 'near'; x: number; close: number; points: number; insane: boolean; thread: boolean }
  | { type: 'shift'; dim: Dim; forced: boolean } | { type: 'dodge'; close: number; points: number } | { type: 'denied'; what: 'shift' | 'boost' }
  | { type: 'boost' } | { type: 'brake' } | { type: 'drift'; dir: number } | { type: 'steer'; dir: number } | { type: 'scrape'; side: number }
  | { type: 'hit'; ent: Ent; heavy: boolean } | { type: 'smash'; ent: Ent } | { type: 'dead'; ent: Ent | null }
  | { type: 'coin'; ent: Ent } | { type: 'cell'; ent: Ent } | { type: 'repair'; ent: Ent }
  | { type: 'jump' } | { type: 'land'; force: number; air: number; points: number } | { type: 'rift' }
  | { type: 'heat'; level: number } | { type: 'warn'; ent: Ent } | { type: 'takedown'; ent: Ent; points: number } | { type: 'escape'; level: number; points: number; coins: number }
  | { type: 'jack'; ent: Ent } | { type: 'cross'; ent: Ent } | { type: 'district'; district: District } | { type: 'gear'; gear: number; up: boolean };

/** What a car and its upgrades change. */
export interface Spec { speed: number; steer: number; boost: number; core: number; armor: number }
export const BASE_SPEC: Spec = { speed: 1, steer: 1, boost: 1, core: 1, armor: 3 };

export interface Player {
  s: number; x: number; vx: number; lane: number; y: number; vy: number; air: number; v: number; dim: Dim;
  energy: number; energyMax: number; cool: number; phase: number; inv: number; armor: number; armorMax: number;
  charge: number; boost: number; brake: number; drift: number; driftDir: number; gear: number; rpm: number; onDeck: boolean;
}
const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The whole game without a screen: the renderer, the sound and the tests only read this and drain `events`. */
export class World {
  readonly track: Track; readonly director: Director;
  ents: Ent[] = []; events: GameEvent[] = []; p: Player;
  time = 0; score = 0; coins = 0; mult = 1; combo = 0; best = { mult: 1, speed: 0 };
  stats = { near: 0, dodges: 0, escapes: 0, takedowns: 0, shifts: 0, rifts: 0, jumps: 0, smashes: 0 };
  heat = 0; evade = 0; calm = 14; escapes = 0; over = false; killer: Ent | null = null;
  private ai = 0; private cop = 3; private rand: Rng; private airPoints = 0;

  constructor(seed: number, readonly spec: Spec = BASE_SPEC, readonly rules: { heatRate?: number; coinRate?: number } = {}) {
    this.rand = new Rng(seed ^ 0x55aa55aa); this.track = new Track(new Rng(seed ^ 0x1234567)); this.director = new Director(new Rng(seed), this.track, e => this.ents.push(e));
    this.p = { s: 0, x: 0, vx: 0, lane: 2, y: 0, vy: 0, air: 0, v: 30, dim: PRESENT, energy: 100 * spec.core, energyMax: 100 * spec.core, cool: 0, phase: 0, inv: 0, armor: spec.armor, armorMax: spec.armor, charge: 1, boost: 0, brake: 0, drift: 0, driftDir: 0, gear: 2, rpm: 0.5, onDeck: false };
    this.director.fill(TUNE.viewAhead, 0);
  }
  get level() { return Math.min(5, Math.floor(this.heat)); }

  // --- Controls: each is a single call that takes effect on the same frame -------------------------------------------
  steer(dir: 1 | -1) {
    const p = this.p; if (this.over) return; const to = p.lane + dir;
    if (to < 0 || to >= LANES) { p.vx += dir * 5; this.events.push({ type: 'scrape', side: dir }); return; }
    p.lane = to;
    if (p.brake > 0 && p.air === 0) { if (!p.drift) this.addScore(80); p.drift = 0.75; p.driftDir = dir; this.gainCharge(0.16); this.events.push({ type: 'drift', dir }); }
    else this.events.push({ type: 'steer', dir });
  }
  boost() {
    const p = this.p; if (this.over) return; if (p.charge < 1 || p.boost > 0.2) { this.events.push({ type: 'denied', what: 'boost' }); return; }
    p.charge -= 1; p.boost = TUNE.boostTime * this.spec.boost; p.brake = 0; this.events.push({ type: 'boost' });
  }
  brake() { const p = this.p; if (this.over) return; if (p.brake <= 0.1) this.events.push({ type: 'brake' }); p.brake = TUNE.brakeTime; p.boost = Math.min(p.boost, 0.1); }
  shift(forced = false) {
    const p = this.p; if (this.over || (p.cool > 0 && !forced)) return false;
    if (p.dim === PRESENT && p.energy < TUNE.shiftCost) { this.events.push({ type: 'denied', what: 'shift' }); return false; }
    // What would have hit us in the world we are leaving?
    let close = 0; for (const e of this.ents) if (!e.dead && !isPickup(e.kind) && !isSurface(e.kind) && inDim(e.mask, p.dim) && e.mask !== 2 && this.inPath(e, 0.15)) { const t = this.impact(e); if (t >= 0 && t < TUNE.phaseDodgeTime) close = Math.max(close, 1 - t / TUNE.phaseDodgeTime); }
    if (p.dim === PRESENT) p.energy -= TUNE.shiftCost;
    p.dim = p.dim === PRESENT ? ECHO : PRESENT; p.cool = TUNE.shiftCooldown; p.phase = forced ? 1.1 : TUNE.phaseTime; this.stats.shifts++;
    this.events.push({ type: 'shift', dim: p.dim, forced });
    if (close > 0 && !forced) { this.stats.dodges++; this.gainCharge(0.34); const points = this.addScore(Math.round(200 + 600 * close)); this.bump(close > 0.6 ? 2 : 1); this.events.push({ type: 'dodge', close, points }); }
    return true;
  }

  // --- Scoring -----------------------------------------------------------------------------------------------------
  private addScore(n: number) { const v = Math.round(n * this.mult); this.score += v; return v; }
  private bump(n = 1) { this.mult = Math.min(TUNE.comboMax, this.mult + n); this.combo = TUNE.comboTime; this.best.mult = Math.max(this.best.mult, this.mult); }
  private gainCharge(n: number) { this.p.charge = Math.min(TUNE.boostCharges, this.p.charge + n); }

  // --- Geometry ----------------------------------------------------------------------------------------------------
  private inPath(e: Ent, margin = 0) { return Math.abs(e.x - this.p.x) < e.hw + TUNE.playerHalfWid + margin && this.p.y < e.y + e.h && this.p.y + TUNE.playerHeight > e.y; }
  /** Seconds until the noses meet at the current closing speed. Negative once overlapping or past. */
  impact(e: Ent) { const d = e.s - e.hl - (this.p.s + TUNE.playerHalfLen), c = this.p.v - e.v; return d < 0 ? (e.s + e.hl > this.p.s - TUNE.playerHalfLen ? 0 : -1) : c > 1 ? d / c : Infinity; }
  /** Highest surface under the car that it could be standing on. */
  private floor(y: number) {
    const p = this.p; let f = 0;
    for (const e of this.ents) { if (!isSurface(e.kind) || !inDim(e.mask, p.dim) || Math.abs(e.x - p.x) > e.hw + 0.4 || Math.abs(e.s - p.s) > e.hl) continue; const h = e.kind === 'deck' ? e.h : e.h * (p.s - e.s + e.hl) / (2 * e.hl); if (h <= y + 1.3 && h > f) f = h; }
    return f;
  }

  step(dt: number) { const n = Math.max(1, Math.ceil(dt * 90)); for (let i = 0; i < n; i++) this.tick(dt / n); }

  private tick(dt: number) {
    const p = this.p; this.time += dt; if (this.over) { p.v = damp(p.v, 0, 1.6, dt); p.s += p.v * dt; this.moveEnts(dt); return; }
    // Speed: always forward, always creeping up.
    const cruise = Director.nominal(p.s) * this.spec.speed; let want = cruise;
    if (p.boost > 0) { p.boost -= dt; want *= TUNE.boostFactor; } if (p.brake > 0) { p.brake -= dt; want *= TUNE.brakeFactor; } if (p.onDeck) want *= 1.18;
    const rate = p.boost > 0 ? 3.2 : p.brake > 0 ? 4.5 : p.v > want ? 1.2 : TUNE.accel; p.v = damp(p.v, want, rate, dt); this.best.speed = Math.max(this.best.speed, p.v);
    p.s += p.v * dt; this.score += p.v * dt * (1 + (this.mult - 1) * 0.25); this.gears(dt);
    // Steering: a critically damped spring to the lane, nearly instant but never a teleport.
    const w = 2 / (TUNE.steerTime / this.spec.steer) * (p.drift > 0 ? 0.62 : p.air > 0 ? 0.7 : 1), dx = p.x - laneX(p.lane), k = Math.exp(-w * dt), tmp = (p.vx + w * dx) * dt; p.vx = (p.vx - w * tmp) * k; p.x = laneX(p.lane) + (dx + tmp) * k; p.x = clamp(p.x, -ROAD_HALF + 1.2, ROAD_HALF - 1.2);
    if (p.drift > 0) { p.drift -= dt; p.brake = Math.max(p.brake, 0.05); }
    this.height(dt);
    // Energy: drains in the echo, returns in the present.
    p.cool -= dt; p.phase -= dt; p.inv -= dt;
    if (p.dim === ECHO) { p.energy -= TUNE.echoDrain * dt; if (p.energy <= 0) { p.energy = 0; this.shift(true); } } else p.energy = Math.min(p.energyMax, p.energy + TUNE.presentRegen * dt);
    if (this.mult > 1 && (this.combo -= dt) <= 0) { this.mult = 1; }
    this.moveEnts(dt); this.contacts(); this.police(dt); this.road();
  }

  private gears(dt: number) {
    const p = this.p, top = [0, 14, 24, 35, 47, 60, 76, 130], g = p.gear, r = p.v / top[g]; let next = g;
    if (r > 0.985 && g < 7) next = g + 1; else if (g > 1 && p.v < top[g - 1] * 0.86) next = g - 1;
    if (next !== g) { p.gear = next; this.events.push({ type: 'gear', gear: next, up: next > g }); }
    p.rpm = damp(p.rpm, clamp(p.v / top[p.gear], 0.25, 1), 14, dt);
  }

  private height(dt: number) {
    const p = this.p, f = this.floor(p.y), was = p.onDeck; p.onDeck = f > 7.5;
    if (p.onDeck && !was) { this.stats.rifts++; this.events.push({ type: 'rift' }); this.bump(1); }
    if (p.air === 0) {
      if (f >= p.y - 0.25) { p.vy = f > p.y ? Math.min(TUNE.maxLaunch, (f - p.y) / dt) : 0; p.y = f; return; }
      p.air = 1e-4; if (p.vy > 3) { this.stats.jumps++; this.events.push({ type: 'jump' }); } this.airPoints = 0;
    }
    p.air += dt; p.vy -= TUNE.gravity * dt; p.y += p.vy * dt;
    if (p.y <= f && p.vy <= 0) {
      const force = -p.vy, air = p.air; p.y = f; p.vy = 0; p.air = 0; let points = 0;
      if (air > 0.55) { points = this.addScore(Math.round(air * 250) + this.airPoints); this.bump(); this.gainCharge(0.3); }
      this.events.push({ type: 'land', force, air, points });
    }
  }

  private moveEnts(dt: number) {
    const p = this.p; this.ai -= dt; const think = this.ai <= 0; if (think) this.ai = 0.1;
    for (const e of this.ents) {
      if (e.hit) { e.vy -= 24 * dt; e.y += e.vy * dt; if (e.y < 0) { e.y = 0; e.vy *= -0.35; e.v *= 0.8; e.vx *= 0.7; e.spin *= 0.7; } e.yaw += e.spin * dt; e.roll += e.spin * 0.7 * dt * (e.y > 0.05 ? 1 : 0); e.x += e.vx * dt; e.s += e.v * dt; continue; }
      switch (e.mode) {
        case 'cruise': {
          if (think) this.drive(e);
          if (e.kind === 'tanker' && e.t === 0 && this.impact(e) < 2.3) { e.mode = 'jack'; e.t = 0; e.blink = 0; this.events.push({ type: 'jack', ent: e }); }
          if (e.vx) { const to = laneX(e.lane), d = to - e.x; if (Math.abs(d) < Math.abs(e.vx) * dt) { e.x = to; e.vx = 0; e.blink = 0; e.yaw = 0; } else { e.x += e.vx * dt; e.yaw = damp(e.yaw, e.vx * 0.03, 8, dt); } }
          e.s += e.v * dt; break;
        }
        case 'jack': { e.t += dt; const k = clamp(e.t / 0.95, 0, 1), q = k * k * (3 - 2 * k); e.yaw = q * 1.5; e.v = damp(e.v, 6, 1.6, dt); e.x = damp(e.x, 0, 3, dt); e.hw = 1.25 + q * 7.4; e.hl = 7 - q * 5.4; e.brake = true; e.s += e.v * dt; break; }
        case 'cross': {
          const tti = (e.s - p.s) / Math.max(20, p.v); if (e.vx === 0) { if (tti < 2.4) { e.vx = (e.t - e.x) / Math.max(0.4, tti); this.events.push({ type: 'cross', ent: e }); } }
          else { if (tti > 0.05) e.vx = (e.t - e.x) / Math.max(0.25, tti) * (tti > 0.6 ? 1 : 0.9); e.x += e.vx * dt; } break;
        }
      }
    }
    if (this.ents.length) this.ents = this.ents.filter(e => !e.dead && e.s + e.hl > p.s - TUNE.keepBehind && !(e.kind === 'police' && e.hit && e.s < p.s - 25));
  }

  /** Civilian driving: keep the lane, stop for trouble, sometimes signal and move over. */
  private drive(e: Ent) {
    let limit = e.t < 0 ? 0 : 99; for (const o of this.ents) { if (o === e || o.dead || !inDim(o.mask, 0) || isPickup(o.kind) || isSurface(o.kind) || o.kind === 'cones') continue; const d = o.s - o.hl - (e.s + e.hl); if (d > -1 && d < 26 && Math.abs(o.x - e.x) < o.hw + e.hw - 0.1) limit = Math.min(limit, o.v + Math.max(0, d - 4) * 0.8); }
    const goal = Math.min(limit, 15 + e.seed * 8); e.brake = goal < e.v - 1; e.v += clamp(goal - e.v, -3.2, 1);
    const tti = this.impact(e); // a lane change is always announced by a blinker, and never sprung on a player who is already there
    if (e.blink && !e.vx && (e.t += 0.1) > 0.9) { e.t = 0.01; if (tti > 0.9 || tti < 0) { e.lane += e.blink; e.vx = e.blink * 4.2; } else e.blink = 0; }
    else if (!e.blink && !e.vx && e.kind !== 'tanker' && !SHAPES[e.kind].heavy && tti > 2 && tti < 4 && this.rand.chance(0.012 + 0.03 * Director.difficulty(this.p.s))) {
      const dir = this.rand.chance(0.5) ? 1 : -1, l = e.lane + dir; if (l >= 0 && l < LANES && !this.ents.some(o => o !== e && inDim(o.mask, 0) && !isPickup(o.kind) && Math.abs(o.s - e.s) < o.hl + 16 && Math.abs(o.x - laneX(l)) < o.hw + 1)) { e.blink = dir as 1 | -1; e.t = 0.01; }
    }
  }

  private contacts() {
    const p = this.p, passing: Ent[] = [];
    for (const e of this.ents) {
      if (e.dead || e.hit || isSurface(e.kind)) continue; const here = inDim(e.mask, p.dim);
      if (isPickup(e.kind)) { if (Math.abs(e.s - p.s) < e.hl + 2.4 && Math.abs(e.x - p.x) < e.hw + 0.9 && Math.abs(e.y - p.y) < 1.9 && here) this.pick(e); continue; }
      const tti = this.impact(e), inPath = this.inPath(e);
      if (here) { if (inPath && tti >= 0 && tti < 2) e.left = tti; else if (!inPath && e.left !== Infinity && tti > 0 && tti < 2) { /* left the path: keep the time of escape */ } }
      if (here && inPath && Math.abs(e.s - p.s) < e.hl + TUNE.playerHalfLen) { this.touch(e); if (this.over) return; continue; }
      if (!e.passed && e.s + e.hl < p.s - TUNE.playerHalfLen) { e.passed = true; if (here && e.kind !== 'divider' && e.kind !== 'arc') passing.push(e); }
    }
    for (const e of passing) {
      const gap = Math.abs(e.x - p.x) - e.hw - TUNE.playerHalfWid, over = p.y > e.y + e.h - 0.2 && Math.abs(e.x - p.x) < e.hw + 0.9;
      if (over) { this.airPoints += 150; continue; }
      if (p.y > 2 || p.v - e.v < 12) continue; const late = e.left < TUNE.nearTime; if (!late && gap > 0.55) continue;
      const close = clamp(late ? 1 - e.left / TUNE.nearTime : 0.35, 0.1, 1), insane = e.left < TUNE.insaneTime; const thread = passing.some(o => o !== e && Math.sign(o.x - p.x) !== Math.sign(e.x - p.x));
      this.stats.near++; const points = this.addScore(Math.round((100 + 250 * close) * (thread ? 1.5 : 1))); this.bump(insane ? 2 : 1); this.gainCharge(insane ? 0.4 : 0.25); p.energy = Math.min(p.energyMax, p.energy + 5); if (this.calm <= 0) this.heat += 0.06;
      this.events.push({ type: 'near', x: Math.sign(e.x - p.x) || 1, close, points, insane, thread }); break;
    }
  }
  private pick(e: Ent) {
    e.dead = true; const p = this.p;
    if (e.kind === 'coin') { this.coins += this.rules.coinRate ?? 1; this.addScore(10); this.gainCharge(0.025); this.events.push({ type: 'coin', ent: e }); }
    else if (e.kind === 'cell') { p.energy = Math.min(p.energyMax, p.energy + 40); this.events.push({ type: 'cell', ent: e }); }
    else { p.armor = Math.min(p.armorMax, p.armor + 1); this.events.push({ type: 'repair', ent: e }); }
  }
  private fling(e: Ent, power: number) { e.hit = true; e.v = Math.max(e.v, this.p.v * 0.75) + power; e.vy = 4 + power * 0.25; e.vx = (Math.sign(e.x - this.p.x) || 1) * (4 + power * 0.4); e.spin = (e.x > this.p.x ? 1 : -1) * 5; }
  private touch(e: Ent) {
    const p = this.p; if (p.phase > 0 || p.inv > 0) return; const shape = SHAPES[e.kind];
    if (shape.soft && p.boost > 0) { this.fling(e, 14); this.stats.smashes++; this.addScore(50); this.events.push({ type: 'smash', ent: e }); return; }
    if (e.kind === 'police' && p.boost > 0 && e.mode !== 'ram') { this.takedown(e); return; }
    const heavy = !!shape.heavy || e.mode === 'jack' || e.mode === 'cross'; p.armor -= heavy ? 2 : 1; this.mult = 1; this.combo = 0; p.boost = 0;
    if (e.kind === 'divider') { p.lane = p.x < 0 || (p.x === 0 && this.rand.chance(0.5)) ? 1 : 3; }
    if (p.armor <= 0) { this.over = true; this.killer = e; p.v *= heavy ? 0.12 : 0.45; if (!heavy) this.fling(e, 6); this.events.push({ type: 'dead', ent: e }); return; }
    p.inv = TUNE.hitInvulnerable; p.v *= TUNE.hitSlow; if (!heavy && e.kind !== 'arc' && e.kind !== 'spikes') this.fling(e, 10); if (this.calm <= 0) this.heat += 0.15; this.events.push({ type: 'hit', ent: e, heavy });
  }

  // --- Pursuit -----------------------------------------------------------------------------------------------------
  private takedown(e: Ent) { this.fling(e, 9); this.stats.takedowns++; this.bump(2); this.gainCharge(0.5); this.evade = Math.min(1, this.evade + 0.18); this.events.push({ type: 'takedown', ent: e, points: this.addScore(600) }); }
  private police(dt: number) {
    const p = this.p, rate = this.rules.heatRate ?? 1; if (this.calm > 0) { this.calm -= dt; if (this.calm <= 0) { this.heat = Math.min(3, 1 + this.escapes * 0.5); this.evade = 0; this.events.push({ type: 'heat', level: this.level }); } return; }
    const was = this.level; this.heat = Math.min(5.99, this.heat + dt * 0.02 * rate); if (this.level > was) this.events.push({ type: 'heat', level: this.level });
    const L = this.level; this.evade += dt * (p.dim === ECHO ? 1 / (4.5 + L * 1.1) : p.boost > 0 ? 1 / 9 : -0.025); this.evade = Math.max(0, this.evade);
    if (this.evade >= 1) {
      this.escapes++; this.stats.escapes++; const coins = 30 * L, points = this.addScore(1000 * L); this.coins += coins; this.bump(2); this.heat = 0; this.evade = 0; this.calm = 15; for (const e of this.ents) if (e.kind === 'police' && !e.hit) e.mode = 'recover';
      this.events.push({ type: 'escape', level: L, points, coins }); return;
    }
    const cops = this.ents.filter(e => e.kind === 'police' && !e.hit), tunnel = this.track.at(p.s).tunnel;
    if (cops.length < Math.min(3, 1 + (L >> 1)) && this.rand.chance(dt * 1.2)) this.ents.push(make('police', p.s - 22 - this.rand.range(0, 10), laneX(this.rand.int(0, 4)), 0, { v: p.v, mode: 'chase', t: 1 }));
    this.cop -= dt; const busy = cops.some(e => e.mode === 'flank' || e.mode === 'aim' || e.mode === 'ram');
    for (const e of cops) {
      const ds = e.s - p.s; e.t -= dt; e.blink = 0;
      const seek = (to: number, k = 2.2) => { e.v = p.v + clamp((to - ds) * k, -26, 26); }, slide = (x: number, k: number) => { const n = damp(e.x, x, k, dt); e.vx = (n - e.x) / dt; e.x = n; };
      switch (e.mode) {
        case 'chase': seek(-13 - e.seed * 7, 1.4); slide(laneX(e.lane), 3); if (Math.abs(e.x - p.x) < 1 && e.t < 0) { e.lane = clamp(p.lane + (e.seed > 0.5 ? 1 : -1), 0, 4); e.t = 1.5; }
          if (!busy && this.cop <= 0 && p.dim === PRESENT && !tunnel && p.y < 1) { const side = p.lane === 0 ? 1 : p.lane === 4 ? -1 : e.seed > 0.5 ? 1 : -1; e.lane = p.lane + side; e.mode = 'flank'; e.t = 3.2; this.cop = 9; } break;
        case 'flank': { const side = Math.sign(e.lane - p.lane) || (p.lane < 2 ? 1 : -1); e.lane = clamp(p.lane + side, 0, 4); seek(3.4, 2.6); slide(laneX(e.lane), 5); if (Math.abs(ds - 3.4) < 1.6 && Math.abs(e.x - laneX(e.lane)) < 0.5 && e.lane !== p.lane) { e.mode = 'aim'; e.t = 0.95 - 0.08 * L; this.events.push({ type: 'warn', ent: e }); } else if (e.t < 0) { e.mode = 'chase'; e.t = 2; } break; }
        case 'aim': seek(3.4, 5); e.roll = Math.sin(this.time * 40) * 0.02; if (e.t < 0) { e.mode = 'ram'; e.t = 0.6; e.lane = clamp(e.lane + (Math.sign(p.x - e.x) || 1), 0, 4); e.roll = 0; } break;
        case 'ram': seek(p.brake > 0 ? 10 : 1.2, 6); slide(laneX(e.lane), 10); if (e.t < 0) { // missed: it over-commits and loses control
          if (Math.abs(e.x - p.x) > 2) { if (this.rand.chance(0.45)) this.takedown(e); else this.addScore(120); } e.mode = 'recover'; e.t = 2; this.cop = Math.max(2, 5.2 - 0.6 * L); } break;
        case 'recover': seek(-60, 0.35); if (ds < -38 && this.calm > 0) e.dead = true; if (e.t < 0) { e.mode = 'chase'; e.t = 1; } break;
      }
      e.yaw = damp(e.yaw, clamp(e.vx * 0.022, -0.35, 0.35), 10, dt); e.s += e.v * dt;
      // Pursuit cars live in the present and pay for the things they hit there.
      if (ds > -6) for (const o of this.ents) if (o !== e && !o.hit && !o.dead && inDim(o.mask, 0) && !isPickup(o.kind) && !isSurface(o.kind) && o.kind !== 'cones' && Math.abs(o.s - e.s) < o.hl + e.hl && Math.abs(o.x - e.x) < o.hw + e.hw - 0.25) { if (!SHAPES[o.kind].heavy && o.kind !== 'suv') this.fling(o, 4); this.takedown(e); break; }
    }
  }

  private road() {
    const p = this.p, seg = this.track.at(p.s); if (seg.tunnel && seg.left && p.s > seg.s0 + 6) { const d = this.track.choose(seg, p.x < 0 ? 'left' : 'right'); this.events.push({ type: 'district', district: d }); }
    this.track.trim(p.s - 60); this.director.fill(p.s + TUNE.viewAhead, this.heat);
  }
  /** For the HUD: what the two bores ahead lead to. */
  fork() { const f = this.track.forkAhead(this.p.s); return f && f.s0 - this.p.s < 420 ? { d: f.s0 - this.p.s, left: DISTRICTS[f.left!], right: DISTRICTS[f.right!] } : null; }
}
export { LANE_W };
