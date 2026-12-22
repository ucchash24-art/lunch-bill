/** The real server over real sockets: sign-in, matchmaking, authority, reconnection, abuse handling. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../server/app';
import { Accounts } from '../server/store';
import { balance, eloAfter } from '../server/elo';
import { lineup } from '../server/match';
import { seasonId } from '../server/lobby';
import { NetSession } from '../src/networking/session';
import { inputRow, PROTO, readInput, type C2S, type S2C } from '../src/networking/protocol';
import { noInput, type Input } from '../src/movement/flight';
import { finish } from '../src/game/modes';

let s: Awaited<ReturnType<typeof startServer>>;
const look = { char: 'kairo', skin: 'default', trail: 'default', fx: 'default', title: 'rookie' }, wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
class Peer {
  log: S2C[] = []; ws!: WebSocket; net: NetSession | null = null; token = ''; closed = false; delay = 0;
  async open(name: string, token = '', over: Partial<Extract<C2S, { t: 'hello' }>> = {}): Promise<this> { this.ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); this.closed = false; this.ws.on('close', () => { this.closed = true; }); this.ws.on('error', () => {}); this.ws.on('message', d => { const m = JSON.parse(String(d)) as S2C; if (this.delay) setTimeout(() => this.on(m), this.delay); else this.on(m); }); await new Promise(r => this.ws.once('open', r)); this.send({ t: 'hello', v: PROTO, token, name, look, ...over }); return this; }
  private on(m: S2C): void { this.log.push(m); if (m.t === 'welcome') this.token = m.token; if (m.t === 'start') { this.net = new NetSession(m.cfg, m.me, { send: i => { if (this.delay) setTimeout(() => this.send({ t: 'i', i }), this.delay); else this.send({ t: 'i', i }); }, ping: () => this.delay * 2, leave: () => {}, status: () => '' }); this.send({ t: 'loaded' }); } if (m.t === 's') this.net?.snap(m.d); if (m.t === 'end') this.net?.over(m.winner, m.mvp, m.reason, m.stats); }
  send(m: C2S | object): void { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  async get<K extends S2C['t']>(t: K, ok: (m: Extract<S2C, { t: K }>) => boolean = () => true, ms = 8000): Promise<Extract<S2C, { t: K }>> { for (const end = Date.now() + ms; Date.now() < end; await wait(10)) { const m = this.log.find(x => x.t === t && ok(x as never)); if (m) return m as never; } throw new Error(`no ${t}; got ${[...new Set(this.log.map(x => x.t))]}`); }
  /** run the client's own 60Hz loop */ async fly(ms: number, f: (n: number) => Partial<Input> = () => ({})): Promise<void> { const t0 = performance.now(); let n = 0; while (performance.now() - t0 < ms) { while (n < (performance.now() - t0) * 0.06) { this.seq++; this.net!.step({ ...noInput(), ...f(n++), seq: this.seq }); this.net!.drain(); } await wait(4); } } seq = 0;
}
const room = async (a: Peer, b: Peer, mode = 'duel'): Promise<string> => { a.send({ t: 'create', mode, arena: 'isles', boss: 'colossus' }); const r = await a.get('room'); b.send({ t: 'join', code: r.room.code }); await b.get('room'); b.send({ t: 'ready', on: true }); await a.get('room', m => m.room.seats.length === 2 && m.room.seats.every(x => x.ready)); a.send({ t: 'start' }); await Promise.all([a.get('start'), b.get('start')]); return r.room.code; };
const game = (p: Peer) => [...s.lobby.matches].find(m => m.humans.some(h => h.acct === p.log.find(x => x.t === 'welcome' && x.token)!['me' as never]['id' as never]))!;
const live = async (p: Peer): Promise<ReturnType<typeof game>> => { await p.get('s'); const g = game(p); g.world.match.introT = 0.01; await wait(80); return g; };

beforeAll(async () => { s = await startServer({ port: 0, host: '127.0.0.1', accounts: await Accounts.open(seasonId, '', ':memory:'), fillAfter: 1, perIp: 100, newPerHour: 1000 }); });
afterAll(() => s.close());

describe('accounts', () => {
  it('returns the same profile for a token and refuses a forged one', async () => {
    const a = await new Peer().open('Ada'), w = await a.get('welcome'); a.ws.close(); const b = await new Peer().open('Ada', a.token); expect((await b.get('welcome')).me.id).toBe(w.me.id);
    const c = await new Peer().open('Eve', a.token.slice(0, -2) + 'zz'); expect((await c.get('welcome')).me.id).not.toBe(w.me.id); for (const x of [b, c]) x.ws.close();
  });
  it('cleans names and rejects unknown fighters and cosmetics', async () => { const a = await new Peer().open('<b>x</b>\u202e', '', { look: { char: '__proto__', skin: 'zzz', trail: '1', fx: '2', title: 'legendary-admin' } }); expect((await a.get('welcome')).me.name).toBe('bxb'); a.send({ t: 'create', mode: 'elim', arena: 'nowhere', boss: 'x' }); const r = await a.get('room'); expect(r.room.seats[0]!.char).toBe('kairo'); expect(r.room.arena).not.toBe('nowhere'); a.ws.close(); });
  it('never sends account ids or tokens of other players', async () => { const [a, b] = await Promise.all([new Peer().open('A1'), new Peer().open('B1')]); await Promise.all([a.get('welcome'), b.get('welcome')]); await room(a, b); await b.get('s'); const id = (await a.get('welcome')).me.id, seen = JSON.stringify(b.log); expect(seen).not.toContain(id); expect(seen).not.toContain(a.token); a.ws.close(); b.ws.close(); });
});
describe('authority', () => {
  it('clamps inputs to what a controller can do', () => { const i = readInput([5, 99, 99, 9, -9, 9999, 2])!; expect(Math.hypot(i.fx, i.fy)).toBeLessThanOrEqual(1.4001); expect(Math.hypot(i.sx, i.sy)).toBeLessThanOrEqual(1.42); expect(i.btn).toBeLessThan(64); expect(readInput([1, 0, 0, 0, 0, 0])).toBeNull(); expect(readInput([NaN, 0, 0, 0, 0, 0, 0])).not.toBeNull(); expect(readInput(['1', 0, 0, 0, 0, 0, 0])!.seq).toBe(0); });
  it('flooding inputs does not make anyone faster, and clients cannot claim damage', async () => {
    const [a, b] = await Promise.all([new Peer().open('Flood'), new Peer().open('Calm')]); await Promise.all([a.get('welcome'), b.get('welcome')]); await room(a, b); const g = await live(a), r = g.world.runner(1)!, w = g.world, p0 = { ...r.pos }, t0 = w.t; let seq = 0;
    for (let k = 0; k < 40; k++) { a.send({ t: 'i', i: Array.from({ length: 8 }, () => inputRow({ ...noInput(), seq: ++seq })) }); a.send({ t: 'hit', target: 2, dmg: 9999 }); if (k % 4 === 0) await wait(12); }
    const d = Math.hypot(r.pos.x - p0.x, r.pos.y - p0.y, r.pos.z - p0.z); expect(d / Math.max(0.05, w.t - t0)).toBeLessThan(75); expect(w.runner(2)!.hp).toBe(w.runner(2)!.maxHp); a.ws.close(); b.ws.close();
  });
  it('disconnects clients that send garbage', async () => { const a = await new Peer().open('Junk'); await a.get('welcome'); for (let i = 0; i < 20; i++) a.ws.send('{nope'); await wait(200); expect(a.closed).toBe(true); });
  it('hides a cloaked opponent’s real position', async () => { const [a, b] = await Promise.all([new Peer().open('Seer'), new Peer().open('Ghost')]); await Promise.all([a.get('welcome'), b.get('welcome')]); await room(a, b); const g = await live(a), r = g.world.runner(2)!; r.buffs.cloak = { t: 9, mag: 1, src: 2 }; await wait(120); const at = { ...r.pos }; await Promise.all([a.fly(700), b.fly(700)]); const last = [...a.log].reverse().find(m => m.t === 's') as Extract<S2C, { t: 's' }>, row = last.d.r.find(x => x[0] === 2)![1]; expect(Math.hypot(r.pos.x - at.x, r.pos.z - at.z)).toBeGreaterThan(8); expect(Math.hypot(row[1]! - at.x, row[3]! - at.z)).toBeLessThan(6); a.ws.close(); b.ws.close(); });
});
describe('prediction', () => {
  for (const delay of [0, 60]) it(`own flight agrees with the server at ${delay * 2}ms round trip`, async () => {
    const [a, b] = await Promise.all([new Peer().open('Pat'), new Peer().open('Quin')]); await Promise.all([a.get('welcome'), b.get('welcome')]); await room(a, b); const g = await live(a); g.world.runner(2)!.body.pos.y = 90; a.delay = b.delay = delay;
    await Promise.all([a.fly(3000, n => (n % 55 === 10 ? { fx: n % 110 === 10 ? 1 : -1, fy: 0.3 } : n % 90 === 40 ? { btn: 2 } : {})), b.fly(3000)]); const early = a.net!.corrections; expect(early).toBeLessThan(12); const me = a.net!.world.runner(1)!, sv = g.world.runner(1)!; expect(Math.hypot(me.pos.x - sv.pos.x, me.pos.y - sv.pos.y, me.pos.z - sv.pos.z)).toBeLessThan(3 + delay * 0.12); const o = a.net!.world.runner(2)!, so = g.world.runner(2)!; expect(Math.hypot(o.pos.x - so.pos.x, o.pos.y - so.pos.y, o.pos.z - so.pos.z)).toBeLessThan(6 + delay * 0.1); a.ws.close(); b.ws.close();
  }, 15000);
});
describe('match flow', () => {
  it('an AI covers for a dropped player, who gets the same seat back', async () => {
    const [a, b] = await Promise.all([new Peer().open('Stay'), new Peer().open('Drop')]); await Promise.all([a.get('welcome'), b.get('welcome')]); await room(a, b); const g = await live(a); b.ws.terminate(); await wait(120); expect(g.world.runner(2)!.bot).toBe(true); expect(g.world.runner(2)!.dc).toBe(true);
    const c = await new Peer().open('Drop', b.token); expect((await c.get('welcome')).resume).toBe(true); expect((await c.get('start')).me).toBe(2); await c.get('s'); expect(g.world.runner(2)!.bot).toBe(false); a.ws.close(); c.ws.close();
  });
  it('casual fills with labelled AI only once two people are waiting', async () => { const a = await new Peer().open('One'); await a.get('welcome'); a.send({ t: 'queue', kind: 'casual', mode: 'elim' }); await wait(2500); expect(a.log.some(m => m.t === 'start')).toBe(false); const b = await new Peer().open('Two'); await b.get('welcome'); b.send({ t: 'queue', kind: 'casual', mode: 'elim' }); const st = await a.get('start'); expect(st.bots).toBe(6); expect(st.cfg.players.filter(p => p.bot)).toHaveLength(6); expect(st.cfg.players.filter(p => !p.bot).map(p => p.team).sort()).toEqual([0, 1]); expect(st.cfg.seed).toBe(1); a.ws.close(); b.ws.close(); }, 12000);
  it('ranked matches people, updates ratings, and shows them on the leaderboard', async () => {
    const [a, b] = await Promise.all([new Peer().open('RankA'), new Peer().open('RankB')]); await Promise.all([a.get('welcome'), b.get('welcome')]); for (const x of [a, b]) x.send({ t: 'queue', kind: 'ranked', mode: 'duel' }); expect((await a.get('start')).bots).toBe(0); const g = await live(a); finish(g.world, 0, 'Two rounds won'); const [ea, eb] = await Promise.all([a.get('end'), b.get('end')]); expect(ea.elo!.after + eb.elo!.after).toBe(2000); expect(Math.abs(ea.elo!.after - ea.elo!.before)).toBe(24);
    a.send({ t: 'lb' }); const l = await a.get('lb'); expect(l.rows).toHaveLength(2); expect(l.rows.filter(r => r.you)).toHaveLength(1); expect(JSON.stringify(l)).not.toContain((await b.get('welcome')).me.id); a.ws.close(); b.ws.close();
  });
  it('leaving a ranked match forfeits it', async () => { const [a, b] = await Promise.all([new Peer().open('Quit'), new Peer().open('Win')]); await Promise.all([a.get('welcome'), b.get('welcome')]); for (const x of [a, b]) x.send({ t: 'queue', kind: 'ranked', mode: 'duel' }); await a.get('start'); await live(b); a.send({ t: 'leave' }); const e = await b.get('end'); expect(e.elo!.after).toBeGreaterThan(e.elo!.before); expect(e.reason).toMatch(/left/); a.ws.close(); b.ws.close(); });
  it('rooms survive the match and hand over the host', async () => { const [a, b] = await Promise.all([new Peer().open('Host'), new Peer().open('Next')]); await Promise.all([a.get('welcome'), b.get('welcome')]); await room(a, b); const g = await live(a); finish(g.world, 1, 'Two rounds won'); await b.get('end'); await wait(1300); a.ws.close(); await wait(100); const r = [...b.log].reverse().find(m => m.t === 'room') as Extract<S2C, { t: 'room' }>; expect(r.room.seats).toHaveLength(1); expect(r.room.seats[0]!.host).toBe(true); b.ws.close(); });
});
describe('rating maths', () => {
  it('is zero-sum between equals and never rewards leaving', () => { const p = (id: string, team: number, elo: number, left = false) => ({ id, team, elo, games: 20, left }); const m = eloAfter([p('a', 0, 1000), p('b', 1, 1000)], 0); expect(m.get('a')! + m.get('b')!).toBe(2000); expect(eloAfter([p('a', 0, 1000, true), p('b', 1, 1000)], 0).get('a')!).toBeLessThan(1000); expect(eloAfter([p('a', 0, 800), p('b', 1, 1400)], 0).get('a')! - 800).toBeGreaterThan(20); });
  it('balances teams', () => { const [x, y] = balance([1800, 1000, 1000, 1000, 1200, 1100, 900, 1600].map(elo => ({ elo }))); expect(x).toHaveLength(4); expect(Math.abs(x.reduce((q, p) => q + p.elo, 0) - y.reduce((q, p) => q + p.elo, 0))).toBeLessThanOrEqual(200); });
  it('lineup is always full when filling', () => { expect(lineup('elim', [], true, {}).players).toHaveLength(8); expect(lineup('ffa', [], true, {}).players).toHaveLength(8); expect(lineup('boss', [], true, {}).players).toHaveLength(4); });
});
