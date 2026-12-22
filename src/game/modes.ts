/** Mode metadata and rules. Each mode owns scoring, respawns, victory and its own HUD numbers. */
import { dist } from '../core/math';
import { gainUlt } from '../combat/damage';
import type { Runner } from '../combat/types';
import type { World } from './world';

export type ModeId = 'elim' | 'zone' | 'core' | 'duel' | 'ffa' | 'boss' | 'training';
export interface ModeInfo { id: ModeId; name: string; short: string; players: string; time: number; goal: number; desc: string; win: string; teams: boolean; size: number }
export const MODES: Record<ModeId, ModeInfo> = {
  elim: { id: 'elim', name: 'Team Elimination', short: 'Elimination', players: '4v4', time: 240, goal: 14, desc: 'Each team shares 14 reinforcements. Drain theirs, then hunt down whoever is left.', win: 'Eliminate every enemy, or have more reinforcements when time expires.', teams: true, size: 8 },
  zone: { id: 'zone', name: 'Zone Control', short: 'Zones', players: '4v4', time: 270, goal: 100, desc: 'Three floating zones. Hold them to score; hold all three to score double.', win: 'First to 100 points.', teams: true, size: 8 },
  core: { id: 'core', name: 'Core Assault', short: 'Core', players: '4v4', time: 300, goal: 24000, desc: 'Break the enemy core while keeping yours alive. Cores fight back when undefended attackers linger.', win: 'Destroy the core, or deal more core damage.', teams: true, size: 8 },
  duel: { id: 'duel', name: 'Solo Duel', short: 'Duel', players: '1v1', time: 80, goal: 2, desc: 'One opponent, no respawns, best of three.', win: 'Win two rounds.', teams: true, size: 2 },
  ffa: { id: 'ffa', name: 'Free-for-All', short: 'Free-for-all', players: '8 solo', time: 240, goal: 10, desc: 'Eight Runners, zero friends.', win: 'First to 10 eliminations.', teams: false, size: 8 },
  boss: { id: 'boss', name: 'Boss Challenge', short: 'Boss', players: '1-4 co-op', time: 420, goal: 1, desc: 'A giant with patterns to learn. Perfect dodges and parries break its guard.', win: 'Bring it down before the team runs out of revives.', teams: true, size: 4 },
  training: { id: 'training', name: 'Training Arena', short: 'Training', players: 'Solo', time: 0, goal: 0, desc: 'Learn movement, test abilities and spar at your own pace.', win: '', teams: true, size: 2 },
};
export const MODE_IDS: ModeId[] = ['elim', 'zone', 'core', 'duel', 'ffa', 'boss', 'training'];

export interface CtrlZone { pos: { x: number; y: number; z: number }; r: number; owner: number; prog: number; contested: boolean }
export interface MatchState {
  phase: 'intro' | 'live' | 'roundend' | 'over'; mode: ModeId; clock: number; introT: number; score: [number, number]; round: number; winner: number;
  zones: CtrlZone[]; overtime: boolean; evT: number; evOn: number; mvp: number; reason: string;
}
export const RESPAWN: Record<ModeId, number> = { elim: 5, zone: 5, core: 6, duel: 99, ffa: 3.5, boss: 7, training: 1.5 };

export const initMode = (w: World): void => {
  const m = w.match, info = MODES[m.mode];
  m.clock = info.time;
  if (m.mode === 'elim') m.score = [info.goal, info.goal];
  if (m.mode === 'boss') m.score = [4, 0];
  if (m.mode === 'zone') m.zones = w.arena.zones.map(p => ({ pos: { ...p }, r: 17, owner: -1, prog: 0, contested: false }));
  if (m.mode === 'core') w.arena.cores.forEach((p, t) => { const u = w.addUnit({ team: t, kind: 'core', pos: { ...p }, r: 6.5, hp: info.goal, name: t ? 'Enemy core' : 'Your core' }); w.cores[t] = u; });
};

const aliveIn = (w: World, t: number): number => w.runners.filter(r => r.team === t && r.alive).length;
const lead = (m: MatchState): number => (m.score[0] === m.score[1] ? -1 : m.score[0] > m.score[1] ? 0 : 1);

export const onElim = (w: World, v: Runner, k: Runner | null): void => {
  const m = w.match;
  if (m.phase !== 'live') return;
  v.respawnT = RESPAWN[m.mode] + (m.mode === 'core' ? Math.min(4, (MODES.core.time - m.clock) / 60) : 0);
  switch (m.mode) {
    case 'elim': { const s = m.score; if (s[v.team as 0 | 1] > 0 && !m.overtime) s[v.team as 0 | 1]--; else v.respawnT = 1e9; if (aliveIn(w, v.team) === 0 && s[v.team as 0 | 1] === 0) finish(w, 1 - v.team, 'Enemy team eliminated'); else if (m.overtime) finish(w, 1 - v.team, 'Overtime elimination'); break; }
    case 'duel': endRound(w, 1 - v.team); break;
    case 'ffa': if (k && k.stats.elims >= MODES.ffa.goal) finish(w, k.team, 'Reached 10 eliminations'); break;
    case 'boss': if (m.score[0] > 0) m.score[0]--; else v.respawnT = 1e9; if (aliveIn(w, 0) === 0 && w.runners.every(r => r.respawnT > 1e8)) finish(w, 1, 'The team ran out of revives'); break;
  }
};

const endRound = (w: World, win: number): void => {
  const m = w.match; m.score[win as 0 | 1]++;
  w.ev('roundend', win, 0, w.runners[0]!.pos, m.round);
  if (m.score[win as 0 | 1] >= MODES.duel.goal) finish(w, win, 'Two rounds won');
  else { m.phase = 'roundend'; m.introT = 3.2; }
};

export const finish = (w: World, winner: number, reason: string): void => {
  const m = w.match;
  if (m.phase === 'over') return;
  m.phase = 'over'; m.winner = winner; m.reason = reason;
  m.mvp = [...w.runners].sort((a, b) => rate(w, b) - rate(w, a))[0]?.id ?? 0;
  w.ev('over', winner, m.mvp, w.runners[0]!.pos, 0, reason);
};

/** Performance score 0-100: rewards defence, support and objectives alongside eliminations. */
export const rate = (_w: World, r: Runner): number => {
  const s = r.stats;
  const v = s.elims * 5 + s.assists * 3 + s.dmg / 190 + s.heal / 150 + s.dodges * 1.6 + s.parries * 2 + s.obj * 0.55 + s.intercepts * 1.2 + s.clashes * 0.8 + s.execs + s.saves * 2 - s.deaths * 2.2 - s.taken / 700 + 18;
  return Math.max(1, Math.min(100, Math.round(100 * (1 - Math.exp(-Math.max(0, v) / 95)))));
};
export const grade = (n: number): string => (n >= 90 ? 'S+' : n >= 82 ? 'S' : n >= 70 ? 'A' : n >= 55 ? 'B' : n >= 40 ? 'C' : 'D');

export const stepMode = (w: World, dt: number): void => {
  const m = w.match;
  if (m.phase === 'intro' || m.phase === 'roundend') {
    m.introT -= dt;
    if (m.introT <= 0) {
      if (m.phase === 'roundend') { m.round++; m.clock = MODES.duel.time; w.resetRound(); m.phase = 'intro'; m.introT = 2.4; w.ev('roundstart', m.round, 0, w.runners[0]!.pos); }
      else { m.phase = 'live'; w.ev('go', 0, 0, w.runners[0]!.pos); }
    }
    return;
  }
  if (m.phase !== 'live') return;
  if (m.mode === 'training') return;
  m.clock = Math.max(0, m.clock - dt);

  if (m.mode === 'zone') {
    let held: [number, number] = [0, 0];
    for (const z of m.zones) {
      const inA = w.runners.filter(r => r.alive && r.team === 0 && dist(r.pos, z.pos) < z.r), inB = w.runners.filter(r => r.alive && r.team === 1 && dist(r.pos, z.pos) < z.r);
      z.contested = inA.length > 0 && inB.length > 0;
      const net = z.contested ? 0 : Math.min(2.2, inA.length) - Math.min(2.2, inB.length);
      if (net) {
        const was = z.owner; z.prog = Math.max(-1, Math.min(1, z.prog + net * dt * 0.42));
        if (z.prog >= 1) z.owner = 0; else if (z.prog <= -1) z.owner = 1; else if ((z.owner === 0 && z.prog <= 0) || (z.owner === 1 && z.prog >= 0)) z.owner = -1;
        for (const r of net > 0 ? inA : inB) { r.stats.obj += dt * (was === r.team ? 0.35 : 1.4); gainUlt(r, dt * 0.5); }
        if (z.owner !== was && z.owner >= 0) w.ev('capture', z.owner, m.zones.indexOf(z), z.pos);
      }
      if (z.owner >= 0 && !z.contested) held[z.owner as 0 | 1]++;
    }
    for (const t of [0, 1] as const) if (held[t]) m.score[t] = Math.min(100, m.score[t] + dt * (held[t] === 3 ? 1.5 : held[t] * 0.34));
    if (m.score[0] >= 100 || m.score[1] >= 100) return finish(w, m.score[0] >= m.score[1] ? 0 : 1, 'Zone score reached 100');
  }
  if (m.mode === 'core') {
    for (const t of [0, 1] as const) {
      const c = w.cores[t]!; m.score[t] = Math.max(0, Math.round(c.hp));
      if (c.hp <= 0) { w.ev('coredown', t, 0, c.pos); return finish(w, 1 - t, 'Core destroyed'); }
      // defence turret: only fires on attackers who camp the core with no defender present
      const near = w.runners.filter(r => r.alive && r.team !== t && dist(r.pos, c.pos) < 34);
      w.coreT[t] -= dt;
      if (near.length && w.coreT[t] <= 0) { w.coreT[t] = 3; w.strike(c, near[Math.floor(w.rng.next() * near.length)]!); }
    }
  }
  if (m.clock <= 0) {
    if (m.mode === 'duel') { const [a, b] = [w.runners[0]!, w.runners[1]!]; return endRound(w, a.hp / a.maxHp >= b.hp / b.maxHp ? a.team : b.team); }
    if (m.mode === 'ffa') { const t = [...w.runners].sort((a, b) => b.stats.elims - a.stats.elims || a.stats.deaths - b.stats.deaths)[0]!; return finish(w, t.team, 'Most eliminations'); }
    if (m.mode === 'boss') return finish(w, 1, 'Time expired');
    const l = lead(m);
    if (l < 0 && !m.overtime) { m.overtime = true; m.clock = 45; w.ev('overtime', 0, 0, w.runners[0]!.pos); }
    else if (l < 0) { const d = [0, 1].map(t => w.runners.filter(r => r.team === t).reduce((s, r) => s + r.stats.dmg, 0)); finish(w, d[0]! >= d[1]! ? 0 : 1, 'Decided on damage'); }
    else finish(w, l, m.mode === 'elim' ? 'More reinforcements left' : m.mode === 'zone' ? 'Higher zone score' : 'Healthier core');
  }
};
