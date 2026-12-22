/** One authoritative match: owns the World, consumes validated inputs, sends each player their own view. */
import { World, type PlayerSpec, type WorldConfig } from '../src/game/world';
import { finish, MODES } from '../src/game/modes';
import { CloakGuard, encode, readInput, SNAP_EVERY, statRow, type S2C } from '../src/networking/protocol';
import type { Ev } from '../src/combat/types';
import type { Input } from '../src/movement/flight';
import type { Client } from './client';

export interface Human { acct: string; slot: number; client: Client | null; q: Input[]; ack: number; loaded: boolean; left: boolean; guard: CloakGuard; deep: number }
const MAX_QUEUE = 12, LOAD_LIMIT = 25_000, ABANDON = 60;
export class GameMatch {
  world: World; humans: Human[] = []; done = false; started = false; private evs: Ev[] = []; private born = Date.now(); private acc = 0; private overT = 0; private settled = false; private empty = 0;
  constructor(public cfg: WorldConfig, seats: (Client | null)[], public ranked: boolean, private onEnd: (m: GameMatch) => Promise<Map<string, { before: number; after: number }>>, private onClose: (m: GameMatch) => void) {
    this.world = new World(cfg);
    seats.forEach((c, i) => { if (c) { this.humans.push({ acct: c.me!.id, slot: i + 1, client: c, q: [], ack: 0, loaded: false, left: false, guard: new CloakGuard(), deep: 0 }); c.match = this; } });
    for (const h of this.humans) this.begin(h);
  }
  private begin(h: Human): void {
    const { seed: _seed, ...pub } = this.cfg; // the seed would let a modified client foresee hazards
    h.client?.send({ t: 'start', cfg: { ...pub, seed: 1 }, me: h.slot, ranked: this.ranked, bots: this.cfg.players.filter(p => p.bot).length });
  }
  human(c: Client): Human | undefined { return this.humans.find(h => h.client === c); }
  loaded(c: Client): void { const h = this.human(c); if (!h) return; h.loaded = true; c.send({ t: 'st', s: this.world.runners.map(statRow) }); }
  input(c: Client, rows: unknown): void {
    const h = this.human(c); if (!h || !Array.isArray(rows) || rows.length > 8) return;
    for (const r of rows) { const i = readInput(r); if (!i) { c.strike(); return; } const last = h.q.length ? h.q[h.q.length - 1]!.seq : h.ack; if (i.seq > last && i.seq < last + 600) h.q.push(i); }
    // one input is spent per tick no matter how many arrive, so flooding buys nothing
    if (h.q.length > MAX_QUEUE) h.q.splice(0, h.q.length - MAX_QUEUE);
  }
  /** Connection dropped: an AI flies on until they return. */
  drop(c: Client): void { const h = this.human(c); if (!h) return; h.client = null; h.q.length = 0; c.match = null; const r = this.world.runner(h.slot); if (r && !this.over()) this.world.setBot(r, true); }
  /** Player chose to leave: no way back in, and ranked counts it as a loss. */
  leave(c: Client): void { const h = this.human(c); if (h && !this.over()) h.left = true; this.drop(c); if (h && this.ranked && !this.over()) this.forfeit(); }
  resume(c: Client): boolean {
    const h = this.humans.find(x => x.acct === c.me!.id && !x.left); if (!h || this.over()) return false;
    if (h.client && h.client !== c) { h.client.match = null; h.client.bye('You signed in from another window.'); }
    h.client = c; h.q.length = 0; h.ack = 0; h.loaded = false; c.match = this; const r = this.world.runner(h.slot)!; this.world.setBot(r, false); this.begin(h); return true;
  }
  private over(): boolean { return this.world.match.phase === 'over'; }
  private forfeit(): void { for (const t of [0, 1]) if (this.humans.filter(h => this.team(h) === t).every(h => h.left)) { finish(this.world, 1 - t, 'The other team left'); return; } }
  private team(h: Human): number { return this.world.runner(h.slot)!.team; }
  update(dt: number): void {
    if (this.done) return;
    if (!this.started) { if (this.humans.every(h => h.loaded || !h.client) || Date.now() - this.born > LOAD_LIMIT) this.started = true; else return; }
    if (this.humans.some(h => h.client)) this.empty = 0; else if ((this.empty += dt) > (this.humans.every(h => h.left) ? 0 : ABANDON) && !this.over()) { this.close(); return; }
    this.acc = Math.min(this.acc + dt, 0.25); while (this.acc >= 1 / 60 && !this.done) { this.acc -= 1 / 60; this.tick(); }
  }
  private tick(): void {
    const w = this.world;
    if (this.over()) { this.settle(); this.overT += 1 / 60; if (this.overT > 1) this.close(); return; }
    for (const h of this.humans) {
      const r = w.runner(h.slot); if (!r || !h.client) continue;
      r.latency = h.client.rtt / 2000;
      // drain a persistent backlog one input at a time instead of letting delay grow; never lose a flick
      h.deep = h.q.length > 5 ? h.deep + 1 : 0; let i = h.q.shift(); if (i && h.deep > 30 && h.q.length) { const n = h.q.shift()!; i = { ...n, btn: n.btn | i.btn, fx: n.fx || i.fx, fy: n.fy || i.fy }; h.deep = 0; }
      if (i) { h.ack = i.seq; w.setInput(h.slot, i); }
    }
    w.step(); if (w.events.length) { this.evs.push(...w.events); w.events = []; }
    if (w.tick % SNAP_EVERY === 0 || this.over()) this.broadcast();
    if (this.over()) this.settle();
  }
  /** exactly once, however the match ended: by the rules, a forfeit, or an admin stop */
  private settle(): void { if (this.settled) return; this.settled = true; void this.conclude(); }
  private broadcast(): void {
    const w = this.world, st = w.tick % 60 === 0 ? w.runners.map(statRow) : null;
    for (const h of this.humans) if (h.client && h.loaded) { h.client.send({ t: 's', d: encode(w, w.runner(h.slot)!, h.ack, this.evs, h.guard) }, true); if (st) h.client.send({ t: 'st', s: st }); }
    this.evs = [];
  }
  private async conclude(): Promise<void> {
    const w = this.world, m = w.match, stats = w.runners.map(statRow); let elo = new Map<string, { before: number; after: number }>();
    try { elo = await this.onEnd(this); } catch (e) { console.error('could not record match:', (e as Error).message); }
    for (const h of this.humans) h.client?.send({ t: 'end', winner: m.winner, mvp: m.mvp, reason: m.reason, stats, elo: elo.get(h.acct) ?? null } satisfies S2C);
  }
  private close(): void { if (this.done) return; this.done = true; for (const h of this.humans) if (h.client?.match === this) h.client.match = null; this.onClose(this); }
}

const BOT_POOL = ['kairo', 'nyx', 'bastion', 'vesper', 'tesk', 'orrin', 'solenne', 'ayla'];
/** Seats people first, then AI if asked. AI players are always flagged so clients can label them. */
export const lineup = (mode: WorldConfig['mode'], people: { c: Client; team: number }[], fill: boolean, names: Record<string, string>): { players: PlayerSpec[]; seats: (Client | null)[] } => {
  const players: PlayerSpec[] = [], seats: (Client | null)[] = [], used = new Set(people.map(p => p.c.look.char)), pool = [...BOT_POOL.filter(c => !used.has(c)), ...BOT_POOL].sort((a, b) => Number(used.has(a)) - Number(used.has(b)) || Math.random() - 0.5);
  const add = (c: Client | null, team: number): void => { if (c) players.push({ name: c.me!.name, char: c.look.char, team, bot: false, skin: c.look.skin, trail: c.look.trail, fx: c.look.fx, title: c.look.title }); else { const ch = pool.shift() ?? 'kairo'; players.push({ name: names[ch] ?? 'AI', char: ch, team, bot: true }); } seats.push(c); };
  if (mode === 'ffa') { people.forEach((p, i) => add(p.c, i)); if (fill) while (players.length < MODES.ffa.size) add(null, players.length); return { players, seats }; }
  const per = mode === 'duel' ? 1 : 4;
  for (const t of mode === 'boss' ? [0] : [0, 1]) { const g = people.filter(p => p.team === t); for (const p of g) add(p.c, t); if (fill) for (let i = g.length; i < per; i++) add(null, t); }
  return { players, seats };
};
