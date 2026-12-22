import type { V3 } from '../core/math';
import type { FlightBody, Input } from '../movement/flight';
import type { DmgType, Fighter } from '../characters/roster';

export type State = 'fly' | 'melee' | 'shoot' | 'cast' | 'rush' | 'beam' | 'stagger' | 'clash' | 'exec' | 'execd' | 'dead';

export type EvType =
  | 'flick' | 'reversal' | 'evade' | 'boost' | 'wallkick' | 'bump' | 'plunge'
  | 'swing' | 'shot' | 'cast' | 'fire' | 'ult' | 'hit' | 'block' | 'parry' | 'dodge' | 'escape' | 'counter' | 'reflect'
  | 'clash' | 'clashwin' | 'intercept' | 'breaker' | 'exec' | 'elim' | 'stagger' | 'guardbreak' | 'slam' | 'ram' | 'heal'
  | 'boom' | 'pickup' | 'spawn' | 'zone' | 'capture' | 'corehit' | 'coredown' | 'arena' | 'phase' | 'bossbreak' | 'bossdown'
  | 'roundstart' | 'roundend' | 'over' | 'go' | 'overtime' | 'sharp' | 'tele' | 'interrupt' | 'blink' | 'bossatk' | 'ring' | 'lightning';

export interface Ev { t: EvType; a: number; b: number; p: V3; n: number; s: string }

export interface Stats {
  elims: number; deaths: number; assists: number; dmg: number; taken: number; dodges: number; parries: number; obj: number; heal: number;
  casts: number; abHits: number; abDmg: number; clashes: number; execs: number; intercepts: number; counters: number; breakers: number;
  slams: number; escapes: number; maxCombo: number; reversals: number; wallkicks: number; ultHits: number; bestSpree: number; saves: number;
}
export const newStats = (): Stats => ({
  elims: 0, deaths: 0, assists: 0, dmg: 0, taken: 0, dodges: 0, parries: 0, obj: 0, heal: 0, casts: 0, abHits: 0, abDmg: 0, clashes: 0, execs: 0,
  intercepts: 0, counters: 0, breakers: 0, slams: 0, escapes: 0, maxCombo: 0, reversals: 0, wallkicks: 0, ultHits: 0, bestSpree: 0, saves: 0,
});

export type BuffKind = 'slow' | 'haste' | 'silence' | 'amp' | 'cloak' | 'armor' | 'mark' | 'exposed' | 'next' | 'citadel' | 'surge' | 'spawn' | 'reveal';
export interface Buff { t: number; mag: number; src: number }

/** Anything that can be locked onto and damaged. */
export interface Unit {
  id: number; team: number; kind: 'runner' | 'part' | 'core' | 'decoy';
  pos: V3; vel: V3; r: number; hp: number; maxHp: number; alive: boolean; name: string;
}

/** Scripted multi-hit dash used by several specials and ultimates. */
export interface Rush {
  id: string; hits: number; speed: number; maxT: number; t: number; dmg: number; last: number; kb: number; lastKb: number; stag: number;
  type: DmgType; warp: boolean; ult: boolean; tgt: number; dir: V3; gap: number; passed: boolean;
}

export interface Runner extends Unit {
  kind: 'runner'; ch: Fighter; bot: boolean; body: FlightBody; input: Input; prevBtn: number;
  shield: number; shieldT: number; ult: number; st: State; stT: number; stD: number;
  tgt: number; act: number; step: number; comboT: number; hitDone: boolean; shotsLeft: number; shotT: number; basicHits: number;
  cast: '' | 'q' | 'e' | 'f'; cdq: number; cde: number; buf: Record<'atk' | 'q' | 'e' | 'f' | 'guard', number>;
  guard: boolean; guardAge: number; guardCd: number; phaseT: number; counterT: number; counterTgt: number; isCounter: boolean; sharp: boolean;
  buffs: Partial<Record<BuffKind, Buff>>; rush: Rush | null; beamDir: V3; clash: Clash | null; stagImm: number; comboTaken: number; comboTakenT: number;
  comboHits: number; comboHitsT: number; hitBy: Map<number, number>; lastHitBy: number; respawnT: number; lives: number; spree: number;
  stats: Stats; rating: number; dc: boolean; skin: string; trail: string; fx: string; title: string; latency: number; dummy: string; launchT: number; ramT?: number; execT?: number; wish: { yaw: number; pitch: number } | null;
}

export interface Clash { a: number; b: number; t: number; dur: number; beat: number; ult: boolean; pa: number; pb: number }

export interface Projectile {
  id: number; kind: string; owner: number; team: number; pos: V3; vel: V3; r: number; dmg: number; type: DmgType; ttl: number; homing: number; tgt: number;
  origin: V3; ability: string; reflected: boolean; stag: number; kb: number; curve: V3 | null;
}
export interface Zone {
  id: number; kind: string; owner: number; team: number; pos: V3; r: number; ttl: number; age: number; tick: number;
  follow: boolean; dmg: number; dir: V3; len: number; n: number;
}
export interface Pickup { id: number; kind: 'heal' | 'energy' | 'ult'; pos: V3; active: boolean; t: number }

export interface HitSpec {
  dmg: number; type: DmgType; dir: V3; kb: number; stag: number; src: number; pos: V3;
  melee?: boolean; ability?: string; ult?: boolean; proj?: Projectile; unblockable?: boolean; dot?: boolean; basic?: boolean; undodgeable?: boolean;
}
export type HitResult = 'hit' | 'dodge' | 'parry' | 'block' | 'immune';
