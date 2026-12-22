/** Bot-vs-bot balance report: every duel pairing plus random 4v4s. Run with `npm run balance [n]`. */
import { World } from '../src/game/world';
import { FIGHTERS } from '../src/characters/roster';
import { ARENA_IDS } from '../src/arenas/arenas';
import { Rng } from '../src/core/math';
import type { Difficulty } from '../src/ai/brain';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
/** Matches are independent, so they are sharded over worker processes; results are deterministic. */
const SH = Number(process.env.SHARD ?? -1), SHN = Number(process.env.SHARDS ?? 1);
const mine = (k: number): boolean => k % SHN === SH;
const N = Number(process.argv[2] ?? 3), diff = (process.argv[3] ?? 'expert') as Difficulty, ids = FIGHTERS.map(f => f.id);
const win: Record<string, [number, number]> = Object.fromEntries(ids.map(i => [i, [0, 0]]));
const cell: Record<string, number> = {}; let dur = 0, n = 0;
if (SH >= 0) for (const a of ids) for (const b of ids) if (a < b) for (let s = 0; s < N; s++) {
  if (!mine(n)) { n++; continue; } const flip = s % 2, w = new World({ mode: 'duel', arena: ARENA_IDS[(s + n) % 6]!, seed: n * 7919 + s, difficulty: diff, intro: 0.1, players: [flip ? b : a, flip ? a : b].map((c, i) => ({ name: c, char: c, team: i, bot: true })) });
  while (w.match.phase !== 'over') { w.step(); w.events.length = 0; }
  const wc = w.runners[w.match.winner]!.ch.id, lc = w.runners[1 - w.match.winner]!.ch.id; win[wc]![0]++; win[wc]![1]++; win[lc]![1]++; cell[a + b] = (cell[a + b] ?? 0) + (wc === a ? 1 : 0); dur += w.t; n++;
}
const reportDuels = (): void => {
console.log(`DUELS n=${n} avg ${(dur / n).toFixed(0)}s`);
for (const a of ids) console.log(a.padEnd(9), ((win[a]![0] / win[a]![1]) * 100).toFixed(0).padStart(3) + '%', ' ', ids.map(b => a === b ? '  - ' : (((a < b ? cell[a + b]! : N - cell[b + a]!) / N) * 100).toFixed(0).padStart(4)).join(''));
};
const tw: Record<string, [number, number, number, number]> = Object.fromEntries(ids.map(i => [i, [0, 0, 0, 0]])), rng = new Rng(99); let dur2 = 0;
const T = N * 14, agg = { dodge: 0, parry: 0, clash: 0, exec: 0, int: 0, brk: 0, slam: 0, ult: 0, elim: 0 };
if (SH >= 0) for (let s = 0; s < T; s++) {
  const pick = (): string[] => [...ids].sort(() => rng.next() - 0.5).slice(0, 4), A = pick(), B = pick(); if (!mine(s)) continue;
  const w = new World({ mode: (['elim', 'zone', 'core'] as const)[s % 3]!, arena: ARENA_IDS[s % 6]!, seed: s * 31 + 1, difficulty: diff, intro: 0.1, players: [...A.map(c => ({ name: c, char: c, team: 0, bot: true })), ...B.map(c => ({ name: c, char: c, team: 1, bot: true }))] });
  while (w.match.phase !== 'over') { w.step(); for (const e of w.events) { if (e.t === 'dodge') agg.dodge++; if (e.t === 'parry') agg.parry++; if (e.t === 'clash') agg.clash++; if (e.t === 'exec') agg.exec++; if (e.t === 'intercept') agg.int++; if (e.t === 'breaker') agg.brk++; if (e.t === 'slam') agg.slam++; if (e.t === 'ult') agg.ult++; if (e.t === 'elim') agg.elim++; } w.events.length = 0; }
  dur2 += w.t; for (const r of w.runners) { const c = tw[r.ch.id]!; c[1]++; if (r.team === w.match.winner) c[0]++; c[2] += r.rating; c[3] += r.stats.dmg; }
}
if (SH >= 0) process.send!({ win, cell, dur, dur2, agg, tw });
else {
  const shards = Math.max(1, availableParallelism() - 1); n = ids.length * (ids.length - 1) / 2 * N;
  const add = (a: any, b: any): void => { for (const k in b) if (typeof b[k] === 'object') add((a[k] ??= Array.isArray(b[k]) ? [] : {}), b[k]); else a[k] = (a[k] ?? 0) + b[k]; };
  await Promise.all(Array.from({ length: shards }, (_, i) => new Promise<void>((ok, bad) => { const c = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env: { ...process.env, SHARD: String(i), SHARDS: String(shards) } }); c.on('message', (m: any) => { add(win, m.win); add(cell, m.cell); add(agg, m.agg); add(tw, m.tw); dur += m.dur; dur2 += m.dur2; }); c.on('exit', x => (x ? bad(new Error('shard failed')) : ok())); })));
  reportDuels();
console.log(`\n4v4 n=${T} avg ${(dur2 / T).toFixed(0)}s; per match:`, Object.fromEntries(Object.entries(agg).map(([k, v]) => [k, +(v / T).toFixed(1)])));
for (const a of ids) { const c = tw[a]!; console.log(a.padEnd(9), ((c[0] / c[1]) * 100).toFixed(0).padStart(3) + '%', ' rating', (c[2] / c[1]).toFixed(0), ' dmg', (c[3] / c[1]).toFixed(0)); }
}
