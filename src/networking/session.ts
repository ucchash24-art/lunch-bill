/**
 * Online session. Mirrors the server's World into a local one that the renderer reads as usual.
 *  own flight : predicted immediately, then corrected by replaying unacknowledged inputs
 *  others     : interpolated a tenth of a second behind the server, never guessed
 *  hazards    : advanced to "when my dodge will arrive", so timing windows feel the same as offline
 */
import { World, type WorldConfig } from '../game/world';
import type { Session } from '../game/session';
import type { Ev, EvType, Runner } from '../combat/types';
import { copyBody, FE, makeBody, stepFlight, type FlightBody, type Input } from '../movement/flight';
import { flightMods, flightStats } from '../combat/actions';
import { DT } from '../core/constants';
import { v3, wrap } from '../core/math';
import { BUFFS, INTERP, inputRow, readBody, readStats, STATES, type RunnerRow, type Snap } from './protocol';
import type { AdaptKind, Boss } from '../bosses/boss';
const PREDICT = new Set(['fly', 'shoot', 'cast', 'beam']);
export interface Wire { send: (rows: number[][]) => void; ping: () => number; leave: () => void; status: () => string }
export class NetSession implements Session {
  world: World; online = true; ended = false; corrections = 0; private q: Snap[] = []; private rt = -1; private evs: Ev[] = []; private pend: Input[] = []; private out: number[][] = []; private pred: FlightBody; private off = v3(); private shown = 0; private late: (() => void)[] = [];
  constructor(cfg: WorldConfig, public me: number, private wire: Wire) { this.world = new World(cfg); this.world.events.length = 0; this.world.brains.clear(); this.pred = makeBody(this.self.pos, this.self.body.yaw); }
  private get self(): Runner { return this.world.runner(this.me)!; }
  ping(): number { return this.wire.ping(); } status(): string { return this.wire.status(); } leave(): void { this.wire.leave(); }
  drain(): Ev[] { const e = this.evs; this.evs = []; return e; }
  stats(rows: number[][]): void { readStats(this.world, rows); }
  /** after a reconnect the server numbers inputs from scratch on our next batch */ resume(): void { this.q.length = 0; this.rt = -1; this.pend.length = 0; }
  over(winner: number, mvp: number, reason: string, stats: number[][]): void { const m = this.world.match; readStats(this.world, stats); m.phase = 'over'; m.winner = winner; m.mvp = mvp; m.reason = reason; this.ended = true; this.evs.push({ t: 'over', a: winner, b: mvp, p: v3(), n: 0, s: reason }); }

  snap(s: Snap): void {
    const w = this.world, m = w.match, rtt = Math.min(0.25, this.ping() / 1000), half = Math.min(0.1, rtt / 2); if (this.q.length && s.k <= this.q[this.q.length - 1]!.k) return; if (this.ended) return;
    this.q.push(s); if (this.q.length > 20) this.q.splice(0, this.q.length - 20); if (this.rt < 0 || s.k - INTERP - this.rt > 30) this.rt = s.k - INTERP; w.tick = s.k;
    m.phase = s.m[0] as typeof m.phase; m.clock = s.m[1] as number; m.introT = s.m[2] as number; m.score = [s.m[3] as number, s.m[4] as number]; m.round = s.m[5] as number; m.overtime = !!s.m[6]; w.t = s.m[7] as number; [w.envMods.speed, w.envMods.energy] = s.ev; s.z3.forEach((z, i) => { const q = m.zones[i]; if (q) { q.owner = z[0]!; q.prog = z[1]!; q.contested = !!z[2]; } });
    // projectiles and zones: replaced wholesale, nudged forward by the one-way trip
    const old = new Map(w.projs.map(p => [p.id, p])); w.projs = s.p.map(a => { const [id, kind, owner, team, x, y, z, vx, vy, vz, r, hom, ttl] = a as [number, string, number, number, ...number[]]; const p = old.get(id) ?? { id, kind, owner, team, pos: v3(x, y, z), vel: v3(), r: r!, dmg: 0, type: 'energy' as const, ttl: ttl!, homing: hom!, tgt: 0, origin: v3(x, y, z), ability: '', reflected: false, stag: 0, kb: 0, curve: null }; const tx = x! + vx! * half, ty = y! + vy! * half, tz = z! + vz! * half, k = old.has(id) ? 0.5 : 1; p.pos.x += (tx - p.pos.x) * k; p.pos.y += (ty - p.pos.y) * k; p.pos.z += (tz - p.pos.z) * k; p.vel.x = vx!; p.vel.y = vy!; p.vel.z = vz!; p.owner = owner; p.team = team; p.ttl = ttl!; return p; });
    w.zones = s.z.map(a => ({ id: a[0] as number, kind: a[1] as string, owner: a[2] as number, team: a[3] as number, pos: v3(a[4] as number, a[5] as number, a[6] as number), r: a[7] as number, ttl: a[8] as number, age: a[9] as number, tick: 0, follow: false, dmg: 0, dir: v3(a[10] as number, a[11] as number, a[12] as number), len: a[13] as number, n: 0 }));
    const us = new Map(w.units.map(u => [u.id, u])); w.units = s.u.map(a => { const id = a[0] as number, u = us.get(id) ?? { id, team: a[1] as number, kind: a[2] as 'decoy', pos: v3(), vel: v3(), r: a[9] as number, hp: 0, maxHp: 1, alive: true, name: a[10] as string }; u.pos.x = a[3] as number; u.pos.y = a[4] as number; u.pos.z = a[5] as number; u.hp = a[6] as number; u.maxHp = a[7] as number; u.alive = !!a[8]; return u; });
    const pk = new Map(w.pickups.map(p => [p.id, p])); w.pickups = s.pk.map(a => { const id = a[0] as number, p = pk.get(id) ?? { id, kind: a[2] as 'heal', pos: v3(a[3] as number, a[4] as number, a[5] as number), active: true, t: 0 }; p.active = !!a[1]; return p; });
    w.clashes = s.c.map(a => { const o = w.clashes.find(c => c.a === a[0] && c.b === a[1]), c = o ?? { a: a[0]!, b: a[1]!, t: 0, dur: a[3]!, beat: a[4]!, ult: !!a[5], pa: 9, pb: 9 }; c.t = a[2]! + rtt; if (a[6]) c.pa = 0; if (a[7]) c.pb = 0; return c; }); for (const r of w.runners) r.clash = w.clashes.find(c => c.a === r.id || c.b === r.id) ?? null;
    if (w.boss && s.b) this.boss(w.boss, s.b);
    for (const e of s.e) this.evs.push({ t: e[0] as EvType, a: e[1], b: e[2], p: v3(e[3], e[4], e[5]), n: e[6], s: e[7] });
    const row = s.r.find(r => r[0] === this.me); if (row) this.own(row, s.a);
  }
  private boss(b: Boss, a: (number | string)[]): void {
    const n = a as number[]; b.pos.x = n[0]!; b.pos.y = n[1]!; b.pos.z = n[2]!; b.yaw = n[3]!; b.pitch = n[4]!; if (b.anim !== a[5] || Math.abs(b.animT - n[6]!) > 0.25) b.animT = n[6]!; b.anim = a[5] as string; b.animD = n[7]!; b.hp = n[8]!; b.phase = n[9]!; b.brk = n[10]!; b.stun = n[11]!; b.inv = n[12]!; b.hidden = n[13]!; b.dying = n[14]!; b.dead = !!n[15]; b.adapt = a[16] as AdaptKind | '';
    const u = new Map(this.world.units.map(x => [x.id, x])); for (const p of b.parts) { const q = u.get(p.id); if (q && q !== p) { p.pos.x = q.pos.x; p.pos.y = q.pos.y; p.pos.z = q.pos.z; p.hp = q.hp; p.maxHp = q.maxHp; p.alive = q.alive; } }
  }
  private common(r: Runner, row: RunnerRow): void {
    const a = row[1], f = a[0]!, b = r.body; if (!(f & 1) && r.alive) b.boosting = false; r.alive = !!(f & 1); r.guard = !!(f & 2); r.isCounter = !!(f & 8); r.dc = !!(f & 16); r.bot = !!(f & 32); r.hitDone = !!(f & 64); r.hp = a[9]!; r.shield = a[10]!; const st = STATES[a[11]!] ?? 'fly'; if (r.st !== st || Math.abs(r.stT - a[12]!) > 0.15) r.stT = a[12]!; r.st = st; r.stD = a[13]!; if (r.id !== this.me) r.tgt = a[14]!; r.act = a[15]!; r.step = a[16]!; r.cast = (['', 'q', 'e', 'f'] as const)[a[17]!] ?? ''; r.ult = a[18]!; r.respawnT = a[19]! < 0 ? 1e9 : a[19]!; r.guardAge = a[20]!; r.phaseT = a[26]!; r.beamDir.x = a[27]!; r.beamDir.y = a[28]!; r.beamDir.z = a[29]!;
    r.rush = a[30] ? { id: '', hits: 0, speed: a[32]!, maxT: 1, t: 0, dmg: 0, last: 0, kb: 0, lastKb: 0, stag: 0, type: 'kinetic', warp: !!(a[33]! & 1), ult: !!(a[33]! & 2), tgt: a[31]!, dir: v3(), gap: 0, passed: !!(a[33]! & 4) } : null; r.buffs = {}; for (let i = 0; i < row[2].length; i += 3) r.buffs[BUFFS[row[2][i]!]!] = { t: row[2][i + 1]!, mag: row[2][i + 2]!, src: 0 };
  }
  private own(row: RunnerRow, ack: number): void {
    const r = this.self, x = row[3]; if (!x) return; const was = r.st, bx = this.pred.pos.x, by = this.pred.pos.y, bz = this.pred.pos.z, alive = r.alive; this.common(r, row); const o = 33; r.ult = x[o]!; r.cdq = x[o + 1]!; r.cde = x[o + 2]!; r.guardCd = x[o + 3]!; r.counterT = x[o + 4]!; r.counterTgt = x[o + 5]!; r.comboHits = x[o + 6]!; r.execT = x[o + 7]!;
    readBody(this.pred, x); while (this.pend.length && this.pend[0]!.seq <= ack) this.pend.shift(); let pb = x[o + 8]!;
    if (r.alive && this.world.match.phase !== 'intro') { if (PREDICT.has(r.st)) for (const i of this.pend) { this.fly(i, pb); pb = i.btn; } else { const t = Math.min(0.15, this.pend.length * DT); this.pred.pos.x += (this.pred.vel.x + this.pred.kb.x) * t; this.pred.pos.y += (this.pred.vel.y + this.pred.kb.y) * t; this.pred.pos.z += (this.pred.vel.z + this.pred.kb.z) * t; } }
    // fold the error into a visual offset that melts away, unless we respawned or were teleported
    this.off.x += bx - this.pred.pos.x; this.off.y += by - this.pred.pos.y; this.off.z += bz - this.pred.pos.z; const e = Math.hypot(this.off.x, this.off.y, this.off.z); if (e > 0.5) this.corrections++; if (e > 14 || !alive || was === 'dead' || r.st === 'dead') this.off = v3(); this.show();
  }
  private fly(i: Input, prev: number): number { const r = this.self, w = this.world, keep = r.body; r.body = this.pred; r.pos = this.pred.pos; r.vel = this.pred.vel; const u = w.unit(i.tgt), m = flightMods(r, u && u.alive && u.team !== r.team ? u : null, w.envMods); if (r.st === 'cast' && r.cast !== 'f' && this.pred.evT <= 0) m.speed *= 0.9; const ev = stepFlight(this.pred, { ...i }, prev, DT, flightStats(r), w.env, m); r.body = keep; r.pos = keep.pos; r.vel = keep.vel; return ev; }
  private show(): void { const b = this.self.body, p = this.off; copyBody(b, this.pred); b.pos.x += p.x; b.pos.y += p.y; b.pos.z += p.z; }

  step(i: Input): void {
    const w = this.world, r = this.self, m = w.match; w.t += DT; w.tick++; r.tgt = i.tgt; const prev = this.pend[this.pend.length - 1]?.btn ?? this.shown; this.shown = i.btn; this.out.push(inputRow(i)); if (this.out.length >= 2) { this.wire.send(this.out); this.out = []; } this.pend.push({ ...i }); if (this.pend.length > 90) this.pend.shift();
    if (m.phase === 'live' || m.phase === 'roundend') m.clock = Math.max(0, m.clock - (m.phase === 'live' ? DT : 0)); else if (m.phase === 'intro') m.introT = Math.max(0, m.introT - DT);
    if (r.alive && m.phase !== 'intro') {
      if (PREDICT.has(r.st)) { const e = this.fly(i, prev), ev = (t: EvType, n = 0): void => { this.evs.push({ t, a: r.id, b: 0, p: { ...r.pos }, n, s: '' }); }; if (e & FE.EVADE) ev('evade'); if (e & FE.REVERSAL) ev('reversal'); else if (e & FE.PLUNGE) ev('plunge'); else if (e & FE.FLICK) ev('flick', this.pred.flow); if (e & FE.WALLKICK) ev('wallkick'); if (e & FE.BOOST) ev('boost'); if (e & FE.BUMP) ev('bump'); }
      else { const b = this.pred; b.pos.x += (b.vel.x + b.kb.x) * DT; b.pos.y += (b.vel.y + b.kb.y) * DT; b.pos.z += (b.vel.z + b.kb.z) * DT; w.env.field.resolve(b.pos, 1.3); }
    }
    const k = Math.exp(-DT * 9); this.off.x *= k; this.off.y *= k; this.off.z *= k; this.show();
    for (const p of w.projs) { p.pos.x += p.vel.x * DT; p.pos.y += p.vel.y * DT; p.pos.z += p.vel.z * DT; } for (const z of w.zones) { z.ttl -= DT; z.age += DT; if (z.kind === 'ring') z.r += z.len * DT; } for (const c of w.clashes) c.t += DT; for (const o of w.runners) { o.stT += DT; o.guardAge += DT; if (o !== r) { o.body.flickAge += DT; o.body.evT -= DT; } if (o.respawnT < 1e8) o.respawnT = Math.max(0, o.respawnT - DT); }
    r.cdq = Math.max(0, r.cdq - DT); r.cde = Math.max(0, r.cde - DT); r.counterT -= DT; r.guardCd -= DT; if (w.boss) w.boss.animT += DT;
    this.others();
  }
  /** Interpolate everyone else between the two snapshots around the render tick. */
  private others(): void {
    if (this.rt < 0 || !this.q.length) return; const last = this.q[this.q.length - 1]!.k, goal = this.world.tick - INTERP; this.rt += 1 + Math.max(-0.12, Math.min(0.12, (goal - this.rt) * 0.03)); if (this.rt > last + 9) this.rt = last + 9;
    while (this.q.length > 2 && this.q[1]!.k <= this.rt) this.q.shift(); const a = this.q[0]!, b = this.q[1] ?? a, span = Math.max(1, b.k - a.k), t = Math.max(0, (this.rt - a.k) / span);
    for (const ra of a.r) { if (ra[0] === this.me) continue; const r = this.world.runner(ra[0]), rb = b.r.find(x => x[0] === ra[0]); if (!r || !rb) continue; const x = ra[1], y = rb[1], c = t >= 1 ? rb : ra, o = r.body; if ((r as Runner & { sk?: number }).sk !== (t >= 1 ? b.k : a.k)) { (r as Runner & { sk?: number }).sk = t >= 1 ? b.k : a.k; this.common(r, c); const z = c[1]; o.boosting = !!(z[0]! & 4); o.flickAge = z[21]!; o.evT = z[22]!; o.evDir.x = z[23]!; o.evDir.z = z[24]!; o.flow = z[25]!; }
      const jump = Math.hypot(y[1]! - x[1]!, y[2]! - x[2]!, y[3]! - x[3]!) > 12 || !(x[0]! & 1), e = jump ? (t >= 1 ? 1 : 0) : Math.min(1, t), ex = !jump && t > 1 ? (t - 1) * span * DT : 0; o.pos.x = x[1]! + (y[1]! - x[1]!) * e + y[4]! * ex; o.pos.y = x[2]! + (y[2]! - x[2]!) * e + y[5]! * ex; o.pos.z = x[3]! + (y[3]! - x[3]!) * e + y[6]! * ex; o.vel.x = x[4]! + (y[4]! - x[4]!) * e; o.vel.y = x[5]! + (y[5]! - x[5]!) * e; o.vel.z = x[6]! + (y[6]! - x[6]!) * e; o.kb.x = o.kb.y = o.kb.z = 0; o.yaw = wrap(x[7]! + wrap(y[7]! - x[7]!) * Math.min(1, t)); o.pitch = x[8]! + (y[8]! - x[8]!) * Math.min(1, t); }
  }
}
