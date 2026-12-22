import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { Accounts } from './store';
import { Client } from './client';
import { Lobby, seasonId, type LobbyOpts } from './lobby';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.skb': 'application/octet-stream', '.ico': 'image/x-icon' };
export interface Opts extends LobbyOpts { port: number; host?: string; root?: string; accounts?: Accounts; origins?: string[]; perIp?: number }
export const startServer = async (o: Opts): Promise<{ port: number; storage: string; lobby: Lobby; close: () => Promise<void> }> => {
  const db = o.accounts ?? (await Accounts.open(seasonId)), lobby = new Lobby(db, o), root = resolve(o.root ?? 'dist'), origins = o.origins ?? (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean), proxied = process.env.TRUST_PROXY === '1', perIp = o.perIp ?? 24, ips = new Map<string, number>();
  const serve = async (q: IncomingMessage, r: ServerResponse): Promise<void> => {
    r.setHeader('X-Content-Type-Options', 'nosniff'); r.setHeader('Referrer-Policy', 'no-referrer');
    if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405).end(); return; }
    let path: string; try { path = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
    if (path === '/health') { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ ok: true, players: lobby.online(), matches: lobby.matches.size })); return; }
    const f = normalize(join(root, path === '/' ? 'index.html' : path)); if (!f.startsWith(root + sep) || path.includes('\0')) { r.writeHead(404).end('Not found'); return; }
    try { const b = await readFile(f); r.setHeader('Content-Type', TYPES[extname(f)] ?? 'application/octet-stream'); r.setHeader('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'); r.end(q.method === 'HEAD' ? undefined : b); } catch { r.writeHead(404).end('Not found'); }
  };
  const http = createServer((q, r) => void serve(q, r)), wss = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 1 }, concurrencyLimit: 8 } });
  http.on('upgrade', (q, sock, head) => {
    const ip = (proxied && String(q.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim()) || q.socket.remoteAddress || '?', no = (c: string): void => { sock.end(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`); }; sock.on('error', () => {});
    if ((q.url ?? '').split('?')[0] !== '/ws') { no('404 Not Found'); return; } if (origins.length && !origins.includes(q.headers.origin ?? '')) { no('403 Forbidden'); return; } if ((ips.get(ip) ?? 0) >= perIp) { no('429 Too Many Requests'); return; }
    wss.handleUpgrade(q, sock, head, ws => { ips.set(ip, (ips.get(ip) ?? 0) + 1); const c = new Client(ws, ip, lobby.on, x => { const n = (ips.get(ip) ?? 1) - 1; if (n > 0) ips.set(ip, n); else ips.delete(ip); lobby.off(x); }); lobby.clients.add(c); setTimeout(() => { if (!c.me) ws.terminate(); }, 10_000).unref(); c.ping(); });
  });
  let last = performance.now(), beat = 0; const loop = setInterval(() => { const n = performance.now(); lobby.step((n - last) / 1000); last = n; }, 8);
  const slow = setInterval(() => { lobby.matchmake(); beat++; for (const c of lobby.clients) { if (beat % 15 === 0) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; } if (beat % 2 === 0) c.ping(); } }, 1000);
  await new Promise<void>((ok, bad) => { http.once('error', bad); http.listen(o.port, o.host, ok); });
  return { port: (http.address() as AddressInfo).port, storage: db.kind, lobby, close: async () => { clearInterval(loop); clearInterval(slow); for (const c of lobby.clients) { c.send({ t: 'bye', msg: 'The server is restarting. Try again in a minute.' }); c.ws.terminate(); } wss.close(); await new Promise(r => { http.close(r); http.closeAllConnections(); }); await db.close(); } };
};
