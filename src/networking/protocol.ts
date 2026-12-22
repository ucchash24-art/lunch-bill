/**
 * Wire format shared by browser and server. Control messages are JSON objects tagged with `t`; the
 * 20Hz snapshot is a compact positional array inside the same framing. Only the viewer's own private
 * state (energy, cooldowns, exact ultimate charge) is sent to them, and a cloaked opponent's position
 * is withheld, so a modified client has nothing extra to read.
 */
import type { World, WorldConfig } from '../game/world';
import type { Boss, AdaptKind } from '../bosses/boss';
import type { BuffKind, Ev, Projectile, Runner, State, Stats, Unit, Zone } from '../combat/types';
import type { FlightBody, Input } from '../movement/flight';
import type { V3 } from '../core/math';
import type { ModeId } from '../game/modes';
import type { Difficulty } from '../ai/brain';
import type { BossId } from '../bosses/boss';

export const PROTO = 1, SNAP_EVERY = 3, INTERP = 6;
export type QueueKind = 'casual' | 'ranked';
export interface Look { char: string; skin: string; trail: string; fx: string; title: string }
export interface Seat { slot: number; team: number; name: string; char: string; ready: boolean; host: boolean; you: boolean; elo: number }
export interface RoomInfo { code: string; mode: ModeId; arena: string; boss: BossId; fill: boolean; diff: Difficulty; max: number; seats: Seat[] }
export interface Me { id: string; name: string; elo: number; games: number; wins: number; season: string }
export interface LbRow { rank: number; name: string; elo: number; games: number; wins: number; you: boolean }

export type C2S =
  | { t: 'hello'; v: number; token: string; name: string; look: Look } | { t: 'look'; look: Look } | { t: 'name'; name: string } | { t: 'queue'; kind: QueueKind; mode: ModeId } | { t: 'cancel' }
  | { t: 'create'; mode: ModeId; arena: string; boss: BossId } | { t: 'join'; code: string } | { t: 'set'; mode?: ModeId; arena?: string; boss?: BossId; fill?: boolean; diff?: Difficulty } | { t: 'team' } | { t: 'ready'; on: boolean } | { t: 'start' } | { t: 'leave' }
  | { t: 'i'; i: number[][] } | { t: 'loaded' } | { t: 'p'; c: number; r: number } | { t: 'lb' };
export type S2C =
  | { t: 'welcome'; me: Me; token: string; online: number; resume: boolean } | { t: 'queued'; kind: QueueKind; mode: ModeId; n: number; need: number; wait: number; fill: number } | { t: 'idle' } | { t: 'room'; room: RoomInfo } | { t: 'start'; cfg: WorldConfig; me: number; ranked: boolean; bots: number }
  | { t: 's'; d: Snap } | { t: 'st'; s: number[][] } | { t: 'end'; winner: number; mvp: number; reason: string; stats: number[][]; elo: { before: number; after: number } | null } | { t: 'p'; c: number } | { t: 'lb'; rows: LbRow[]; season: string } | { t: 'err'; code: string; msg: string } | { t: 'count'; online: number } | { t: 'bye'; msg: string };

export const STATES: State[] = ['fly', 'melee', 'shoot', 'cast', 'rush', 'beam', 'stagger', 'clash', 'exec', 'execd', 'dead'];
export const BUFFS: BuffKind[] = ['slow', 'haste', 'silence', 'amp', 'cloak', 'armor', 'mark', 'exposed', 'next', 'citadel', 'surge', 'spawn', 'reveal'];
export const STAT_KEYS = ['elims', 'deaths', 'assists', 'dmg', 'taken', 'dodges', 'parries', 'obj', 'heal', 'casts', 'abHits', 'abDmg', 'clashes', 'execs', 'intercepts', 'counters', 'breakers', 'slams', 'escapes', 'maxCombo', 'reversals', 'wallkicks', 'ultHits', 'bestSpree', 'saves'] as const satisfies readonly (keyof Stats)[];
/** movement events the owner predicts, so the server's echo to that player is dropped */
export const PREDICTED = new Set(['flick', 'reversal', 'evade', 'boost', 'wallkick', 'bump', 'plunge']);
export type RunnerRow = [number, number[], number[], (number[] | 0)?];
export interface Snap { k: number; a: number; m: (number | string)[]; r: RunnerRow[]; p: (number | string)[][]; z: (number | string)[][]; u: (number | string)[][]; c: number[][]; b: (number | string)[] | 0; pk: (number | string)[][]; z3: number[][]; e: [string, number, number, number, number, number, number, string][]; ev: [number, number] }

const R2 = (n: number): number => Math.round(n * 100) / 100, R3 = (n: number): number => Math.round(n * 1000) / 1000;
export const inputRow = (i: Input): number[] => [i.seq, R3(i.fx), R3(i.fy), R3(i.sx), R3(i.sy), i.btn, i.tgt];
const cl = (x: unknown, m: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(-m, Math.min(m, x)) : 0);
/** Server side: every field is clamped to what a real controller can produce. */
export const readInput = (a: unknown): Input | null => {
  if (!Array.isArray(a) || a.length !== 7) return null; const seq = cl(a[0], 1e9), tgt = cl(a[6], 1e7); if (!Number.isInteger(seq) || seq < 0 || !Number.isInteger(tgt)) return null; let fx = cl(a[1], 1.4), fy = cl(a[2], 1.4), sx = cl(a[3], 1), sy = cl(a[4], 1); const l = Math.hypot(fx, fy); if (l > 1.4) { fx *= 1.4 / l; fy *= 1.4 / l; } const s = Math.hypot(sx, sy); if (s > 1.42) { sx /= s; sy /= s; } return { seq, fx, fy, sx, sy, btn: cl(a[5], 63) & 63, tgt };
};

const bodyRow = (b: FlightBody): number[] => [b.pos.x, b.pos.y, b.pos.z, b.vel.x, b.vel.y, b.vel.z, b.kb.x, b.kb.y, b.kb.z, b.evDir.x, b.evDir.y, b.evDir.z, b.yaw, b.pitch, b.tYaw, b.tPitch, b.spd, b.energy, b.boosting ? 1 : 0, b.flickAge, b.lfx, b.lfy, b.flickYaw, b.offYaw, b.offPitch, b.offHold, b.evT, b.evAge, b.evCd, b.wallT, b.flow, b.flowT, b.tired ? 1 : 0].map(n => Math.round(Math.min(n, 999) * 1e4) / 1e4);
export const readBody = (b: FlightBody, a: number[]): void => {
  b.pos.x = a[0]!; b.pos.y = a[1]!; b.pos.z = a[2]!; b.vel.x = a[3]!; b.vel.y = a[4]!; b.vel.z = a[5]!; b.kb.x = a[6]!; b.kb.y = a[7]!; b.kb.z = a[8]!; b.evDir.x = a[9]!; b.evDir.y = a[10]!; b.evDir.z = a[11]!; b.yaw = a[12]!; b.pitch = a[13]!; b.tYaw = a[14]!; b.tPitch = a[15]!; b.spd = a[16]!; b.energy = a[17]!; b.boosting = !!a[18]; b.flickAge = a[19]!; b.lfx = a[20]!; b.lfy = a[21]!; b.flickYaw = a[22]!; b.offYaw = a[23]!; b.offPitch = a[24]!; b.offHold = a[25]!; b.evT = a[26]!; b.evAge = a[27]!; b.evCd = a[28]!; b.wallT = a[29]!; b.flow = a[30]!; b.flowT = a[31]!; b.tired = !!a[32];
};
/** last position an opponent was seen at before cloaking, per world */
export class CloakGuard { private p = new Map<number, V3>(); at(r: Runner): V3 { if (!r.buffs.cloak) { this.p.delete(r.id); return r.pos; } let v = this.p.get(r.id); if (!v) this.p.set(r.id, (v = { ...r.pos })); return v; } }
const cloaked = (r: Runner, v: Runner): boolean => !!r.buffs.cloak && r.team !== v.team;

const runnerRow = (r: Runner, v: Runner, g: CloakGuard): RunnerRow => {
  const own = r === v, b = r.body, hide = cloaked(r, v), p = hide ? g.at(r) : r.pos, bf: number[] = []; for (const [i, k] of BUFFS.entries()) { const q = r.buffs[k]; if (q) bf.push(i, R2(q.t), R2(q.mag)); }
  const f = (r.alive ? 1 : 0) | (r.guard ? 2 : 0) | (b.boosting ? 4 : 0) | (r.isCounter ? 8 : 0) | (r.dc ? 16 : 0) | (r.bot ? 32 : 0) | (r.hitDone ? 64 : 0);
  const main = [f, R2(p.x), R2(p.y), R2(p.z), hide ? 0 : R2(b.vel.x + b.kb.x), hide ? 0 : R2(b.vel.y + b.kb.y), hide ? 0 : R2(b.vel.z + b.kb.z), R3(b.yaw), R3(b.pitch), Math.round(r.hp * 10) / 10, Math.round(r.shield), STATES.indexOf(r.st), R2(r.stT), R2(r.stD), r.tgt, r.act, r.step, r.cast ? 'qef'.indexOf(r.cast) + 1 : 0, own || r.team === v.team ? Math.floor(r.ult) : r.ult >= 100 ? 100 : 0, r.respawnT > 1e8 ? -1 : R2(r.respawnT), R2(Math.min(9, r.guardAge)), R2(Math.min(9, b.flickAge)), R2(b.evT), R2(b.evDir.x), R2(b.evDir.z), Math.floor(b.flow), R2(r.phaseT), R3(r.beamDir.x), R3(r.beamDir.y), R3(r.beamDir.z), r.rush ? 1 : 0, r.rush?.tgt ?? 0, r.rush?.speed ?? 0, r.rush ? (r.rush.warp ? 1 : 0) | (r.rush.ult ? 2 : 0) | (r.rush.passed ? 4 : 0) : 0];
  return own ? [r.id, main, bf, [...bodyRow(b), R2(r.ult), R2(r.cdq), R2(r.cde), R2(Math.max(0, r.guardCd)), R2(Math.max(0, r.counterT)), r.counterTgt, r.comboHits, R2(Math.max(0, (r.execT ?? 0) - 0)), r.prevBtn]] : [r.id, main, bf];
};
const unitRow = (u: Unit): (number | string)[] => [u.id, u.team, u.kind, R2(u.pos.x), R2(u.pos.y), R2(u.pos.z), Math.round(u.hp), Math.round(u.maxHp), u.alive ? 1 : 0, R2(u.r), u.name];
const bossRow = (b: Boss): (number | string)[] => [R2(b.pos.x), R2(b.pos.y), R2(b.pos.z), R3(b.yaw), R3(b.pitch), b.anim, R2(b.animT), R2(b.animD), Math.round(b.hp), b.phase, R2(b.brk), R2(b.stun), R2(b.inv), R2(b.hidden), R2(b.dying), b.dead ? 1 : 0, b.adapt];
export const encode = (w: World, v: Runner, ack: number, evs: readonly Ev[], g: CloakGuard): Snap => {
  const m = w.match;
  return { k: w.tick, a: ack, m: [m.phase, R2(m.clock), R2(m.introT), R2(m.score[0]), R2(m.score[1]), m.round, m.overtime ? 1 : 0, R2(w.t)], r: w.runners.map(r => runnerRow(r, v, g)), p: w.projs.map(p => [p.id, p.kind, p.owner, p.team, R2(p.pos.x), R2(p.pos.y), R2(p.pos.z), R2(p.vel.x), R2(p.vel.y), R2(p.vel.z), R2(p.r), p.homing ? 1 : 0, R2(p.ttl)]), z: w.zones.filter(z => !z.kind.startsWith('touch')).map(z => [z.id, z.kind, z.owner, z.team, R2(z.pos.x), R2(z.pos.y), R2(z.pos.z), R2(z.r), R2(z.ttl), R2(z.age), R3(z.dir.x), R3(z.dir.y), R3(z.dir.z), R2(z.len)]), u: w.units.map(unitRow), c: w.clashes.map(c => [c.a, c.b, R3(c.t), c.dur, c.beat, c.ult ? 1 : 0, c.a === v.id && c.pa < 9 ? 1 : 0, c.b === v.id && c.pb < 9 ? 1 : 0]), b: w.boss ? bossRow(w.boss) : 0, pk: w.pickups.map(p => [p.id, p.active ? 1 : 0, p.kind, R2(p.pos.x), R2(p.pos.y), R2(p.pos.z)]), z3: m.zones.map(z => [z.owner, R3(z.prog), z.contested ? 1 : 0]), ev: [w.envMods.speed, w.envMods.energy],
    e: evs.filter(e => { if (e.a === v.id && PREDICTED.has(e.t)) return false; const a = w.runner(e.a); return !(a && cloaked(a, v) && (PREDICTED.has(e.t) || e.t === 'blink')); }).map(e => [e.t, e.a, e.b, R2(e.p.x), R2(e.p.y), R2(e.p.z), R2(e.n), e.s]) };
};
export const statRow = (r: Runner): number[] => [r.id, r.rating, r.spree, ...STAT_KEYS.map(k => Math.round(r.stats[k] * 10) / 10)];
export const readStats = (w: World, rows: number[][]): void => { for (const a of rows) { const r = w.runner(a[0]!); if (!r) continue; r.rating = a[1]!; r.spree = a[2]!; STAT_KEYS.forEach((k, i) => { r.stats[k] = a[i + 3]!; }); } };
export type { AdaptKind, Projectile, Zone };
