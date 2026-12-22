/**
 * Persistence for online accounts. PostgreSQL when DATABASE_URL is set, otherwise a local SQLite file.
 * An account is a random id plus a 256-bit secret held only by the player's browser; the server keeps
 * a SHA-256 digest of it, so a leaked database cannot be used to sign in as anyone.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Account { id: string; name: string; elo: number; games: number; wins: number; season: string }
export interface MatchRow { mode: string; ranked: boolean; winner: number; seconds: number; players: { id: string; team: number; before: number; after: number; rating: number; won: boolean }[] }
type Row = Record<string, unknown>;
interface Db { run(sql: string, p?: unknown[]): Promise<void>; all(sql: string, p?: unknown[]): Promise<Row[]>; tx(f: (d: Db) => Promise<void>): Promise<void>; close(): Promise<void> }

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, secret TEXT NOT NULL, name TEXT NOT NULL, elo INTEGER NOT NULL DEFAULT 1000, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, season TEXT NOT NULL, created BIGINT NOT NULL, seen BIGINT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS accounts_board ON accounts (season, elo DESC)`,
  `CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY, at BIGINT NOT NULL, mode TEXT NOT NULL, ranked INTEGER NOT NULL, winner INTEGER NOT NULL, seconds INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS match_players (match_id TEXT NOT NULL, account_id TEXT NOT NULL, team INTEGER NOT NULL, elo_before INTEGER NOT NULL, elo_after INTEGER NOT NULL, rating INTEGER NOT NULL, PRIMARY KEY (match_id, account_id))`,
];

const openPg = async (url: string): Promise<Db> => {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 8 });
  pool.on('error', e => console.error('database connection lost:', e.message));
  const wrap = (q: { query: (s: string, p?: unknown[]) => Promise<{ rows: Row[] }> }): Db => ({
    run: async (s, p) => { await q.query(num(s), p); }, all: async (s, p) => (await q.query(num(s), p)).rows,
    tx: async f => { const c = await pool.connect(); try { await c.query('BEGIN'); await f(wrap(c)); await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } },
    close: () => pool.end(),
  });
  return wrap(pool);
};
const num = (s: string): string => { let i = 0; return s.replace(/\?/g, () => `$${++i}`); };

const openLite = async (file: string): Promise<Db> => {
  const { DatabaseSync } = await import('node:sqlite');
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode = WAL');
  // one connection: queue transactions so awaited statements from two of them never interleave
  let lock: Promise<unknown> = Promise.resolve();
  const raw: Db = {
    run: async (s, p = []) => { db.prepare(s).run(...(p as string[])); }, all: async (s, p = []) => db.prepare(s).all(...(p as string[])) as Row[],
    tx: f => { const go = async (): Promise<void> => { db.exec('BEGIN'); try { await f(raw); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } }; const r = lock.then(go, go); lock = r.catch(() => {}); return r; },
    close: async () => { db.close(); },
  };
  return { ...raw, run: (s, p) => lock.then(() => raw.run(s, p)), all: (s, p) => lock.then(() => raw.all(s, p)) };
};

const digest = (s: string): Buffer => createHash('sha256').update(s).digest();
const acct = (r: Row): Account => ({ id: String(r.id), name: String(r.name), elo: Number(r.elo), games: Number(r.games), wins: Number(r.wins), season: String(r.season) });

export class Accounts {
  private constructor(private db: Db, public kind: string, private season: () => string) {}
  static async open(season: () => string, url = process.env.DATABASE_URL, file = process.env.SQLITE_FILE ?? 'data/skybreak.db'): Promise<Accounts> {
    const db = url ? await openPg(url) : await openLite(file);
    for (const s of SCHEMA) await db.run(s);
    return new Accounts(db, url ? 'postgres' : 'sqlite', season);
  }
  async create(name: string): Promise<{ me: Account; token: string }> {
    const id = randomBytes(9).toString('base64url'), secret = randomBytes(32).toString('base64url'), now = Date.now(), season = this.season();
    await this.db.run('INSERT INTO accounts (id, secret, name, season, created, seen) VALUES (?, ?, ?, ?, ?, ?)', [id, digest(secret).toString('hex'), name, season, now, now]);
    return { me: { id, name, elo: 1000, games: 0, wins: 0, season }, token: `${id}.${secret}` };
  }
  async auth(token: string): Promise<Account | null> {
    const m = /^([\w-]{12})\.([\w-]{43})$/.exec(token); if (!m) return null;
    const r = (await this.db.all('SELECT * FROM accounts WHERE id = ?', [m[1]]))[0];
    if (!r || !timingSafeEqual(digest(m[2]!), Buffer.from(String(r.secret), 'hex'))) return null;
    const a = acct(r), season = this.season();
    if (a.season !== season) { // new season: ratings drift halfway back to the middle
      a.elo = Math.round(1000 + (a.elo - 1000) / 2); a.games = a.wins = 0; a.season = season;
      await this.db.run('UPDATE accounts SET elo = ?, games = 0, wins = 0, season = ? WHERE id = ?', [a.elo, season, a.id]);
    }
    await this.db.run('UPDATE accounts SET seen = ? WHERE id = ?', [Date.now(), a.id]);
    return a;
  }
  async rename(id: string, name: string): Promise<void> { await this.db.run('UPDATE accounts SET name = ? WHERE id = ?', [name, id]); }
  async record(m: MatchRow): Promise<void> {
    const id = randomBytes(9).toString('base64url');
    await this.db.tx(async d => {
      await d.run('INSERT INTO matches (id, at, mode, ranked, winner, seconds) VALUES (?, ?, ?, ?, ?, ?)', [id, Date.now(), m.mode, m.ranked ? 1 : 0, m.winner, Math.round(m.seconds)]);
      for (const p of m.players) {
        await d.run('INSERT INTO match_players (match_id, account_id, team, elo_before, elo_after, rating) VALUES (?, ?, ?, ?, ?, ?)', [id, p.id, p.team, p.before, p.after, Math.round(p.rating)]);
        if (m.ranked) await d.run('UPDATE accounts SET elo = elo + ?, games = games + 1, wins = wins + ? WHERE id = ?', [p.after - p.before, p.won ? 1 : 0, p.id]);
      }
    });
  }
  /** Ranked leaderboard. Account ids are used to mark the viewer's own row and never leave the server. */
  async top(n = 50): Promise<Account[]> { return (await this.db.all('SELECT * FROM accounts WHERE season = ? AND games > 0 ORDER BY elo DESC, wins DESC, id LIMIT ?', [this.season(), n])).map(acct); }
  close(): Promise<void> { return this.db.close(); }
}
