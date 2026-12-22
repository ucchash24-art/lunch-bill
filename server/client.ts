/** One socket. Parses, rate-limits and validates everything before the lobby sees it. */
import type { WebSocket } from 'ws';
import type { C2S, Look, S2C } from '../src/networking/protocol';
import type { Account } from './store';
import type { GameMatch } from './match';
import type { Room } from './lobby';
export class Client {
  me: Account | null = null; look: Look = { char: 'kairo', skin: 'default', trail: 'default', fx: 'default', title: 'rookie' }; match: GameMatch | null = null; room: Room | null = null; rtt = 80; alive = true; busy = false;
  private tokens = 120; private at = Date.now(); private strikes = 0; private pingAt = 0;
  constructor(public ws: WebSocket, public ip: string, on: (c: Client, m: C2S) => void, off: (c: Client) => void) {
    ws.on('message', (d, bin) => {
      const now = Date.now(); this.tokens = Math.min(120, this.tokens + ((now - this.at) / 1000) * 70); this.at = now;
      if (--this.tokens < 0) { if (this.tokens < -200) this.bye('Too many messages.'); return; }
      if (bin) { this.strike(); return; }
      let m: unknown; try { m = JSON.parse(String(d)); } catch { this.strike(); return; }
      if (!m || typeof m !== 'object' || typeof (m as { t?: unknown }).t !== 'string') { this.strike(); return; }
      try { on(this, m as C2S); } catch (e) { console.error('message failed:', (e as Error).message); this.strike(); }
    });
    // latency is measured by the server with protocol pings, never taken from the client's word
    ws.on('pong', () => { this.alive = true; if (this.pingAt) { this.rtt += (Math.min(400, now() - this.pingAt) - this.rtt) * 0.3; this.pingAt = 0; } });
    ws.on('close', () => off(this)); ws.on('error', () => {});
  }
  ping(): void { this.pingAt = now(); this.ws.ping(); }
  /** `lossy` messages are skipped when the player's connection is backed up; the next one supersedes them */
  send(m: S2C, lossy = false): void { if (this.ws.readyState !== 1 || (lossy && this.ws.bufferedAmount > 60_000)) return; this.ws.send(JSON.stringify(m)); }
  err(code: string, msg: string): void { this.send({ t: 'err', code, msg }); }
  strike(): void { if (++this.strikes > 12) this.bye('Malformed messages.'); }
  bye(msg: string): void { this.send({ t: 'bye', msg }); this.ws.close(1008); }
}
const now = (): number => performance.now();
