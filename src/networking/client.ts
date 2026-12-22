/** Connection to the game server: sign-in, lobby state, reconnection and message routing. */
import { PROTO, type C2S, type LbRow, type Look, type Me, type RoomInfo, type S2C } from './protocol';
import { NetSession } from './session';
import type { ModeId } from '../game/modes';
export type Phase = 'off' | 'connecting' | 'ready' | 'lost' | 'failed';
type Queued = Extract<S2C, { t: 'queued' }>;
export interface NetHooks { change: () => void; start: (s: NetSession, ranked: boolean, bots: number) => void; error: (m: string) => void; dropped: (m: string) => void }
const KEY = 'skybreak.identity:';
export class Net {
  phase: Phase = 'off'; me: Me | null = null; online = 0; room: RoomInfo | null = null; queued: Queued | null = null; board: { rows: LbRow[]; season: string } | null = null; session: NetSession | null = null; ranked = false; elo: { before: number; after: number } | null = null; why = ''; url = '';
  private ws: WebSocket | null = null; private rtt = 0; private timer = 0; private tries = 0; private lostAt = 0; private who!: { name: string; look: Look }; private beat = 0; private heard = 0;
  constructor(public hooks: NetHooks) {}
  connect(url: string, name: string, look: Look): void { this.close(); this.url = url; this.who = { name, look }; this.tries = 0; this.phase = 'connecting'; this.open(); this.hooks.change(); }
  private open(): void {
    let ws: WebSocket; try { ws = new WebSocket(this.url); } catch { this.fail('That server address is not valid.'); return; } this.ws = ws; const limit = window.setTimeout(() => ws.close(), 8000);
    ws.onopen = () => { clearTimeout(limit); let token = ''; try { token = localStorage.getItem(KEY + this.url) ?? ''; } catch { /* private mode: a fresh profile each visit */ } this.raw({ t: 'hello', v: PROTO, token, ...this.who }); this.heard = performance.now(); clearInterval(this.beat); this.beat = window.setInterval(() => { this.raw({ t: 'p', c: performance.now(), r: 0 }); if (performance.now() - this.heard > 6000) ws.close(); }, 1000); };
    ws.onmessage = e => { if (ws !== this.ws) return; this.heard = performance.now(); let m: S2C; try { m = JSON.parse(String(e.data)) as S2C; } catch { return; } this.on(m); };
    ws.onclose = () => { clearTimeout(limit); if (ws !== this.ws) return; clearInterval(this.beat); this.ws = null; this.gone(); };
  }
  private gone(): void {
    if (this.phase === 'failed' || this.phase === 'off') return; this.room = null; this.queued = null;
    if (this.session && !this.session.ended) { if (!this.lostAt) this.lostAt = performance.now(); if (performance.now() - this.lostAt < 45_000) { this.phase = 'lost'; this.timer = window.setTimeout(() => this.open(), Math.min(4000, 400 * 2 ** this.tries++)); this.hooks.change(); return; } const s = this.session; this.session = null; s.ended = true; this.fail('The connection was lost and could not be restored.'); this.hooks.dropped(this.why); return; }
    this.fail(this.me ? 'The connection to the server was lost.' : 'No game server answered at this address.');
  }
  private fail(why: string): void { this.phase = 'failed'; this.why = why; this.me = null; this.hooks.change(); }
  close(): void { clearTimeout(this.timer); clearInterval(this.beat); const w = this.ws; this.ws = null; w?.close(); this.phase = 'off'; this.me = null; this.room = this.queued = null; this.session = null; this.lostAt = 0; }
  private raw(m: C2S): void { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(m: C2S): void { this.raw(m); }
  look(name: string, look: Look): void { this.who = { name, look }; if (this.me) { this.raw({ t: 'look', look }); if (name && name !== this.me.name) { this.me.name = name; this.raw({ t: 'name', name }); } } }
  loaded(): void { this.raw({ t: 'loaded' }); }
  queue(kind: 'casual' | 'ranked', mode: ModeId): void { this.raw({ t: 'queue', kind, mode }); }

  private on(m: S2C): void {
    switch (m.t) {
      case 'welcome': this.me = m.me; this.online = m.online; this.tries = 0; this.lostAt = 0; this.phase = 'ready'; try { localStorage.setItem(KEY + this.url, m.token); } catch { /* not persisted */ } if (!m.resume && this.session && !this.session.ended) { this.session.ended = true; this.session = null; this.hooks.dropped('The match ended while you were disconnected.'); } this.hooks.change(); break;
      case 'p': { const r = performance.now() - m.c; this.rtt = this.rtt ? this.rtt + (r - this.rtt) * 0.25 : r; break; }
      case 'count': this.online = m.online; this.hooks.change(); break;
      case 'queued': this.queued = m; this.room = null; this.hooks.change(); break;
      case 'idle': this.queued = null; this.room = null; this.hooks.change(); break;
      case 'room': this.room = m.room; this.queued = null; this.hooks.change(); break;
      case 'lb': this.board = { rows: m.rows, season: m.season }; this.hooks.change(); break;
      case 'start': { this.queued = null; this.ranked = m.ranked; this.elo = null; if (this.session && !this.session.ended) { this.session.resume(); this.loaded(); this.hooks.change(); break; } const s: NetSession = new NetSession(m.cfg, m.me, { send: i => this.raw({ t: 'i', i }), ping: () => this.rtt, status: () => (this.phase === 'ready' ? '' : 'Reconnecting'), leave: () => { if (!s.ended) this.raw({ t: 'leave' }); if (this.session === s) this.session = null; } }); this.session = s; this.hooks.start(s, m.ranked, m.bots); break; }
      case 's': this.session?.snap(m.d); break;
      case 'st': this.session?.stats(m.s); break;
      case 'end': this.elo = m.elo; if (m.elo && this.me) { this.me.elo = m.elo.after; this.me.games++; } if (this.session) this.session.over(m.winner, m.mvp, m.reason, m.stats); break;
      case 'err': this.hooks.error(m.msg); if (!this.me) { this.why = m.msg; this.phase = 'failed'; this.hooks.change(); } break;
      case 'bye': { const s = this.session; if (s && !s.ended) { s.ended = true; this.session = null; this.fail(m.msg); this.hooks.dropped(m.msg); } else this.fail(m.msg); break; }
    }
  }
}
/** Same origin when the game server also serves the page; port 8787 beside a dev server. */
export const defaultServer = (): string => { const l = location, sec = l.protocol === 'https:'; if (l.protocol === 'file:') return 'ws://localhost:8787/ws'; return import.meta.env.DEV ? `ws://${l.hostname}:8787/ws` : `${sec ? 'wss' : 'ws'}://${l.host}/ws`; };
