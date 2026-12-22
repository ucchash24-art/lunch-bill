/** Matchmaking, private rooms and match lifecycle. */
import { randomInt } from 'node:crypto';
import { Accounts, type Account } from './store';
import { Client } from './client';
import { GameMatch, lineup } from './match';
import { balance, eloAfter } from './elo';
import { MODES, MODE_IDS, type ModeId } from '../src/game/modes';
import { ARENA_IDS } from '../src/arenas/arenas';
import { BOSSES, BOSS_IDS, type BossId } from '../src/bosses/boss';
import { FIGHTER, FIGHTERS } from '../src/characters/roster';
import { IMPACTS, SKINS, TITLES, TRAILS } from '../src/characters/skins';
import { cleanName } from '../src/core/names';
import { PROTO, type C2S, type Look, type QueueKind, type RoomInfo } from '../src/networking/protocol';
import type { Difficulty } from '../src/ai/brain';

export const seasonId = (d = new Date()): string => `${d.getUTCFullYear()}-S${Math.floor(d.getUTCMonth() / 3) + 1}`;
const PLAYABLE: ModeId[] = MODE_IDS.filter(m => m !== 'training'), RANKED: ModeId[] = ['elim', 'zone', 'core', 'duel'], DIFFS: Difficulty[] = ['easy', 'normal', 'hard', 'expert'];
const NAMES = Object.fromEntries(FIGHTERS.map(f => [f.id, f.name.split(' ')[0]!]));
const pick = <T>(a: readonly T[]): T => a[randomInt(a.length)]!;
export interface Room { code: string; host: Client; seats: { c: Client; team: number; ready: boolean }[]; mode: ModeId; arena: string; boss: BossId; fill: boolean; diff: Difficulty; match: GameMatch | null }
interface Waiting { c: Client; kind: QueueKind; mode: ModeId; at: number }
export interface LobbyOpts { fillAfter?: number; newPerHour?: number }

export class Lobby {
  clients = new Set<Client>(); matches = new Set<GameMatch>(); rooms = new Map<string, Room>(); private queue: Waiting[] = []; private made = new Map<string, number[]>(); private seated = new Map<string, GameMatch>(); private lastCount = -1;
  constructor(private db: Accounts, private o: LobbyOpts = {}) {}

  // ---------------------------------------------------------------- messages
  on = (c: Client, m: C2S): void => {
    if (m.t === 'hello') { void this.hello(c, m); return; }
    if (m.t === 'p') { c.send({ t: 'p', c: Number(m.c) || 0 }); return; }
    if (!c.me) { c.strike(); return; }
    switch (m.t) {
      case 'i': c.match?.input(c, m.i); break;
      case 'loaded': c.match?.loaded(c); break;
      case 'look': if (!c.match) { c.look = this.look(m.look); this.sync(c.room); } break;
      case 'name': { const n = cleanName(String(m.name ?? '')); if (n && !c.match) { c.me.name = n; void this.db.rename(c.me.id, n).catch(this.oops); this.sync(c.room); } break; }
      case 'queue': this.enqueue(c, m.kind, m.mode); break;
      case 'cancel': this.dequeue(c); c.send({ t: 'idle' }); break;
      case 'create': this.create(c, m.mode, m.arena, m.boss); break;
      case 'join': this.join(c, String(m.code ?? '').toUpperCase().trim()); break;
      case 'set': case 'team': case 'ready': case 'start': this.room(c, m); break;
      case 'leave': if (c.match) { c.match.leave(c); this.seated.delete(c.me.id); } else { this.quit(c); c.send({ t: 'idle' }); } break;
      case 'lb': void this.board(c).catch(this.oops); break;
      default: c.strike();
    }
  };
  private oops = (e: Error): void => { console.error('storage error:', e.message); };
  private look(l: unknown): Look { const o = (l ?? {}) as Partial<Look>, has = (a: { id: string }[], x: unknown): string => (a.some(k => k.id === x) ? String(x) : 'default'), char = typeof o.char === 'string' && Object.hasOwn(FIGHTER, o.char) ? o.char : 'kairo'; return { char, skin: has(SKINS[char]!, o.skin), trail: has(TRAILS, o.trail), fx: has(IMPACTS, o.fx), title: TITLES.some(t => t.id === o.title) ? o.title! : 'rookie' }; }
  private async hello(c: Client, m: Extract<C2S, { t: 'hello' }>): Promise<void> {
    if (c.me || c.busy) return; c.busy = true;
    try {
      if (m.v !== PROTO) { c.err('version', 'This page is out of date. Reload to update.'); return; }
      const name = cleanName(String(m.name ?? '')) || 'Runner'; let me: Account | null = typeof m.token === 'string' && m.token ? await this.db.auth(m.token) : null, token = me ? m.token : '';
      if (!me) { // new device: at most a handful of accounts per address per hour
        const now = Date.now(), l = (this.made.get(c.ip) ?? []).filter(t => now - t < 3_600_000); if (l.length >= (this.o.newPerHour ?? 60)) { c.err('limit', 'Too many new profiles from this network. Try again later.'); return; }
        l.push(now); this.made.set(c.ip, l); ({ me, token } = await this.db.create(name));
      } else if (me.name !== name) { me.name = name; await this.db.rename(me.id, name); }
      for (const o of this.clients) if (o !== c && o.me?.id === me.id) { if (o.match) o.match.drop(o); this.off(o); o.bye('You signed in from another window.'); }
      c.look = this.look(m.look); c.me = me; const live = this.seated.get(me.id), can = !!live && !live.done;
      c.send({ t: 'welcome', me, token, online: this.online(), resume: can }); if (can && !live!.resume(c)) this.seated.delete(me.id); this.count();
    } catch (e) { this.oops(e as Error); c.err('storage', 'The server could not open your profile. Try again shortly.'); } finally { c.busy = false; }
  }
  off = (c: Client): void => { this.dequeue(c); this.quit(c); c.match?.drop(c); this.clients.delete(c); this.count(); };
  online(): number { let n = 0; for (const c of this.clients) if (c.me) n++; return n; }
  private count(): void { const n = this.online(); if (n === this.lastCount) return; this.lastCount = n; for (const c of this.clients) if (c.me && !c.match) c.send({ t: 'count', online: n }); }
  private async board(c: Client): Promise<void> { const rows = await this.db.top(50); c.send({ t: 'lb', season: seasonId(), rows: rows.map((r, i) => ({ rank: i + 1, name: r.name, elo: r.elo, games: r.games, wins: r.wins, you: r.id === c.me!.id })) }); }

  // ---------------------------------------------------------------- matchmaking
  private enqueue(c: Client, kind: QueueKind, mode: ModeId): void {
    if (c.match || c.room) { c.err('busy', 'Leave your room first.'); return; } if ((kind !== 'casual' && kind !== 'ranked') || !(kind === 'ranked' ? RANKED : PLAYABLE).includes(mode)) { c.strike(); return; }
    this.dequeue(c); this.queue.push({ c, kind, mode, at: Date.now() }); this.tellQueue();
  }
  private dequeue(c: Client): void { const n = this.queue.length; this.queue = this.queue.filter(q => q.c !== c); if (this.queue.length !== n) this.tellQueue(); }
  private group(k: QueueKind, m: ModeId): Waiting[] { return this.queue.filter(q => q.kind === k && q.mode === m); }
  private need(m: ModeId): number { return m === 'boss' ? 4 : MODES[m].size; }
  private fillIn(g: Waiting[], k: QueueKind, m: ModeId): number { return k === 'casual' && m !== 'duel' && g.length >= 2 ? Math.max(0, (this.o.fillAfter ?? 20) - (Date.now() - g[1]!.at) / 1000) : -1; }
  private tellQueue(): void { for (const q of this.queue) { const g = this.group(q.kind, q.mode); q.c.send({ t: 'queued', kind: q.kind, mode: q.mode, n: g.length, need: this.need(q.mode), wait: Math.round((Date.now() - q.at) / 1000), fill: Math.ceil(this.fillIn(g, q.kind, q.mode)) }); } }
  /** once a second */
  matchmake(): void {
    for (const m of PLAYABLE) {
      let g = this.group('casual', m); const n = this.need(m);
      while (g.length >= n) { this.form(g.slice(0, n), 'casual', m, false); g = this.group('casual', m); }
      if (this.fillIn(g, 'casual', m) === 0) this.form(g, 'casual', m, true);
      if (!RANKED.includes(m)) continue;
      // ranked never uses AI: widen the skill window the longer the oldest player has waited
      for (const q of this.group('ranked', m)) {
        const all = this.group('ranked', m); if (!all.includes(q) || all.length < n) continue; const win = 120 + ((Date.now() - q.at) / 1000) * 12;
        const near = all.filter(o => o !== q && Math.abs(o.c.me!.elo - q.c.me!.elo) <= Math.max(win, 120 + ((Date.now() - o.at) / 1000) * 12)).sort((a, b) => Math.abs(a.c.me!.elo - q.c.me!.elo) - Math.abs(b.c.me!.elo - q.c.me!.elo)).slice(0, n - 1);
        if (near.length === n - 1) this.form([q, ...near], 'ranked', m, false);
      }
    }
    if (this.queue.length) this.tellQueue();
  }
  private form(g: Waiting[], k: QueueKind, m: ModeId, fill: boolean): void {
    this.queue = this.queue.filter(q => !g.includes(q)); const cs = g.map(q => q.c); let ppl: { c: Client; team: number }[];
    if (MODES[m].teams && m !== 'boss' && cs.length % 2 === 0) { const [a, b] = balance(cs.map(c => ({ c, elo: c.me!.elo }))); ppl = [...a.map(x => ({ c: x.c, team: 0 })), ...b.map(x => ({ c: x.c, team: 1 }))]; } else ppl = [...cs].sort((a, b) => b.me!.elo - a.me!.elo).map((c, i) => ({ c, team: m === 'boss' ? 0 : i % 2 }));
    this.launch(m, pick(ARENA_IDS), pick(BOSS_IDS), 'normal', ppl, fill, k === 'ranked', null);
  }

  // ---------------------------------------------------------------- private rooms
  private create(c: Client, mode: ModeId, arena: string, boss: BossId): void {
    if (c.match || c.room) { c.err('busy', 'You are already in a room.'); return; } this.dequeue(c); let code = ''; do code = Array.from({ length: 5 }, () => pick([...'ABCDEFGHJKMNPQRSTUVWXYZ23456789'])).join(''); while (this.rooms.has(code));
    const r: Room = { code, host: c, seats: [{ c, team: 0, ready: true }], mode: PLAYABLE.includes(mode) ? mode : 'elim', arena: ARENA_IDS.includes(arena) ? arena : ARENA_IDS[0]!, boss: BOSS_IDS.includes(boss) ? boss : 'colossus', fill: true, diff: 'normal', match: null }; this.rooms.set(code, r); c.room = r; this.sync(r);
  }
  private join(c: Client, code: string): void {
    if (c.match || c.room) { c.err('busy', 'Leave your room first.'); return; } const r = this.rooms.get(code); if (!r) { c.err('room', 'No room has that code. Check it with whoever sent it.'); return; } if (r.seats.length >= this.need(r.mode)) { c.err('room', 'That room is full.'); return; } if (r.match) { c.err('room', 'That room is in a match. Try again when it ends.'); return; }
    this.dequeue(c); const n0 = r.seats.filter(s => s.team === 0).length; r.seats.push({ c, team: r.mode === 'boss' ? 0 : n0 > r.seats.length - n0 ? 1 : 0, ready: false }); c.room = r; this.sync(r);
  }
  private quit(c: Client): void { const r = c.room; if (!r) return; c.room = null; r.seats = r.seats.filter(s => s.c !== c); if (!r.seats.length) { this.rooms.delete(r.code); return; } if (r.host === c) { r.host = r.seats[0]!.c; r.seats[0]!.ready = true; } this.sync(r); }
  private room(c: Client, m: Extract<C2S, { t: 'set' | 'team' | 'ready' | 'start' }>): void {
    const r = c.room, s = r?.seats.find(x => x.c === c); if (!r || !s || r.match) return; const host = r.host === c, per = r.mode === 'duel' ? 1 : 4;
    if (m.t === 'ready') s.ready = host || !!m.on;
    else if (m.t === 'team') { if (r.mode === 'ffa' || r.mode === 'boss') return; if (r.seats.filter(x => x.team !== s.team).length >= per) { c.err('room', 'The other team is full.'); return; } s.team = 1 - s.team; }
    else if (!host) { c.err('room', 'Only the host can do that.'); return; }
    else if (m.t === 'set') {
      if (m.mode && PLAYABLE.includes(m.mode)) { if (this.need(m.mode) < r.seats.length) { c.err('room', `${MODES[m.mode].name} has room for ${this.need(m.mode)}. There are ${r.seats.length} of you.`); return; } r.mode = m.mode; r.seats.forEach((x, i) => { x.team = r.mode === 'boss' ? 0 : i % 2; }); } if (m.arena && ARENA_IDS.includes(m.arena)) r.arena = m.arena; if (m.boss && BOSS_IDS.includes(m.boss)) r.boss = m.boss; if (typeof m.fill === 'boolean') r.fill = m.fill; if (m.diff && DIFFS.includes(m.diff)) r.diff = m.diff; for (const x of r.seats) x.ready = x.c === r.host;
    } else {
      if (r.seats.length < 2) { c.err('room', 'Invite at least one other person. To fly alone with AI, use Play from the main menu.'); return; } if (r.seats.some(x => !x.ready)) { c.err('room', 'Not everyone is ready.'); return; }
      if (r.mode !== 'ffa' && r.mode !== 'boss' && !r.fill && [0, 1].some(t => !r.seats.some(x => x.team === t))) { c.err('room', 'Put at least one person on each team, or turn on AI players.'); return; }
      this.launch(r.mode, r.arena, r.boss, r.diff, r.seats.map(x => ({ c: x.c, team: x.team })), r.fill && r.mode !== 'duel', false, r); return;
    }
    this.sync(r);
  }
  private sync(r: Room | null): void { if (!r) return; for (const s of r.seats) { if (s.c.match) continue; const info: RoomInfo = { code: r.code, mode: r.mode, arena: r.arena, boss: r.boss, fill: r.fill, diff: r.diff, max: this.need(r.mode), seats: r.seats.map((x, i) => ({ slot: i, team: x.team, name: x.c.me!.name, char: x.c.look.char, ready: x.ready, host: x.c === r.host, you: x === s, elo: x.c.me!.elo })) }; s.c.send({ t: 'room', room: info }); } }

  // ---------------------------------------------------------------- matches
  private launch(mode: ModeId, arena: string, boss: BossId, diff: Difficulty, ppl: { c: Client; team: number }[], fill: boolean, ranked: boolean, room: Room | null): void {
    const { players, seats } = lineup(mode, ppl, fill, NAMES), start = new Map(ppl.map(p => [p.c.me!.id, p.c.me!]));
    const m = new GameMatch({ mode, arena: mode === 'boss' ? BOSSES[boss].arena + '#boss' : arena, seed: randomInt(2 ** 31), difficulty: diff, players, boss: mode === 'boss' ? boss : undefined, intro: mode === 'boss' ? 7 : 5 }, seats, ranked, async g => {
      const w = g.world, mt = w.match, rated = g.humans.map(h => { const a = start.get(h.acct)!; return { id: a.id, team: w.runner(h.slot)!.team, elo: a.elo, games: a.games, left: h.left || !h.client, rating: w.runner(h.slot)!.rating }; }), after = ranked ? eloAfter(rated, mt.winner) : new Map(rated.map(r => [r.id, r.elo])), out = new Map<string, { before: number; after: number }>();
      await this.db.record({ mode, ranked, winner: mt.winner, seconds: w.t, players: rated.map(r => ({ id: r.id, team: r.team, before: r.elo, after: after.get(r.id)!, rating: r.rating, won: r.team === mt.winner && !r.left })) });
      if (ranked) for (const r of rated) { const a = start.get(r.id)!; a.elo += after.get(r.id)! - r.elo; a.games++; if (r.team === mt.winner && !r.left) a.wins++; const cur = [...this.clients].find(c => c.me?.id === r.id)?.me; if (cur && cur !== a) { cur.elo = a.elo; cur.games = a.games; cur.wins = a.wins; } out.set(r.id, { before: r.elo, after: after.get(r.id)! }); } return out;
    }, g => { this.matches.delete(g); for (const h of g.humans) if (this.seated.get(h.acct) === g) this.seated.delete(h.acct); if (room) { room.match = null; for (const s of room.seats) s.ready = s.c === room.host; this.sync(room); } });
    this.matches.add(m); if (room) room.match = m; for (const p of ppl) this.seated.set(p.c.me!.id, m);
  }
  step(dt: number): void { for (const m of this.matches) { try { m.update(dt); } catch (e) { console.error('match crashed:', e); m.done = true; this.matches.delete(m); for (const h of m.humans) { this.seated.delete(h.acct); if (h.client) { h.client.match = null; h.client.send({ t: 'end', winner: -1, mvp: 0, reason: 'The server had to stop this match', stats: [], elo: null }); } } } } }
}
