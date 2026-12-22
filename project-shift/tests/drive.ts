import { expect } from 'vitest';
import { Autopilot } from '../src/sim/autopilot';
import { World } from '../src/sim/world';

/** Plays whole games without a screen. Exits early once the time limit is reached. */
export function drive(seeds: number[], reaction: number, horizon: number, limit: number) {
  const out: { s: number; t: number; score: number; coins: number; k: string }[] = [], seen = new Set<string>(), districts = new Set<string>();
  for (const seed of seeds) {
    const w = new World(seed), bot = new Autopilot(w, reaction, horizon);
    while (!w.over && w.time < limit) { bot.update(1 / 60); w.step(1 / 60); for (const e of w.events) { seen.add(e.type); if (e.type === 'district') districts.add(e.district); } w.events.length = 0; expect(w.ents.length).toBeLessThan(420); }
    out.push({ s: Math.round(w.p.s), t: Math.round(w.time), score: Math.round(w.score), coins: w.coins, k: w.killer ? `${w.killer.kind}/${w.killer.mode}${w.p.dim}` : '-' });
  }
  out.sort((a, b) => a.s - b.s); const tally: Record<string, number> = {}; for (const o of out) tally[o.k] = (tally[o.k] ?? 0) + 1;
  const mid = out[out.length >> 1], low = out[Math.floor(out.length / 10)];
  console.log(JSON.stringify({ reaction, low, mid, high: out[out.length - 1], tally })); return { low, mid, seen, districts };
}
export const seeds = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
