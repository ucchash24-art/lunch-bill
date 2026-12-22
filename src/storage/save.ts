/**
 * Local persistence. IndexedDB holds two generations of the save, each with a checksum; a torn or
 * corrupted write falls back to the previous generation, then to localStorage, then to a fresh profile.
 * Everything read back is sanitised against the schema, so a hand-edited save cannot crash the game.
 */
import { cleanName } from '../core/names';
import { DEFAULT_BINDINGS, ACTIONS, type Bindings } from '../controls/controls';
import { DEFAULT_PAD, PAD_ACTIONS, type PadBindings } from '../controls/gamepad';
import type { Tier } from '../engine/gfx';
import type { Vols } from '../audio/audio';
import { FIGHTERS } from '../characters/roster';

export interface Settings { tier: Tier | 'auto'; adaptive: boolean; fov: number; shake: number; motion: number; slowmo: boolean; hitstop: boolean; reduceFlash: boolean; vols: Vols; bindings: Bindings; sens: number; invert: boolean; mouseFlight: boolean; autoLock: boolean; buttonScale: number; leftHanded: boolean; numbers: boolean; haptics: boolean; pad: PadBindings }
export interface Loadout { skin: string; trail: string; fx: string; win: string }
export interface Totals { matches: number; wins: number; time: number; elims: number; deaths: number; assists: number; dmg: number; taken: number; dodges: number; parries: number; obj: number; heal: number; execs: number; counters: number; clashes: number; intercepts: number; breakers: number; slams: number; escapes: number; reversals: number; wallkicks: number; mvps: number; sRanks: number }
export interface Records { bestRating: number; bestSpree: number; maxCombo: number; mostElims: number; mostDmg: number; movement: number }
export interface MatchRecord { at: number; mode: string; arena: string; char: string; won: boolean; rating: number; elims: number; deaths: number; assists: number; dmg: number; diff: string; xp: number }
export interface Challenge { id: string; prog: number; done: boolean }
export interface Save {
  v: 1; settings: Settings; name: string; title: string; char: string; loadouts: Record<string, Loadout>; xp: number; mastery: Record<string, number>; ach: Record<string, number>; totals: Totals; records: Records; history: MatchRecord[]; bosses: Record<string, number>;
  daily: { key: string; items: Challenge[] }; weekly: { key: string; items: Challenge[] }; ladder: { season: string; rp: number; best: number; past: { season: string; rp: number }[] }; seen: { tutorial: boolean; intro: boolean; level: number }; modeWins: Record<string, number>; fighterWins: Record<string, number>; token: string;
}
const zero = <T extends string>(k: readonly T[]): Record<T, number> => Object.fromEntries(k.map(x => [x, 0])) as Record<T, number>;
const TOT = ['matches', 'wins', 'time', 'elims', 'deaths', 'assists', 'dmg', 'taken', 'dodges', 'parries', 'obj', 'heal', 'execs', 'counters', 'clashes', 'intercepts', 'breakers', 'slams', 'escapes', 'reversals', 'wallkicks', 'mvps', 'sRanks'] as const;
const REC = ['bestRating', 'bestSpree', 'maxCombo', 'mostElims', 'mostDmg', 'movement'] as const;
export const defaultSettings = (): Settings => ({ tier: 'auto', adaptive: true, fov: 72, shake: 0.7, motion: 0.8, slowmo: true, hitstop: true, reduceFlash: false, vols: { master: 0.8, music: 0.55, effects: 0.85, voice: 0.8 }, bindings: structuredClone(DEFAULT_BINDINGS), sens: 1, invert: false, mouseFlight: false, autoLock: true, buttonScale: 1, leftHanded: false, numbers: true, haptics: true, pad: { ...DEFAULT_PAD } });
export const freshSave = (): Save => ({ v: 1, settings: defaultSettings(), name: '', title: 'rookie', char: 'kairo', loadouts: {}, xp: 0, mastery: {}, ach: {}, totals: zero(TOT), records: zero(REC), history: [], bosses: {}, daily: { key: '', items: [] }, weekly: { key: '', items: [] }, ladder: { season: '', rp: 0, best: 0, past: [] }, seen: { tutorial: false, intro: false, level: 1 }, modeWins: {}, fighterWins: {}, token: '' });

type Any = Record<string, unknown>;
const obj = (x: unknown): Any => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Any) : {});
const num = (x: unknown, d: number, a = 0, b = 1e12): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d);
const str = (x: unknown, d: string, n = 40): string => (typeof x === 'string' ? x.slice(0, n) : d);
const bool = (x: unknown, d: boolean): boolean => (typeof x === 'boolean' ? x : d);
const nums = (x: unknown): Record<string, number> => Object.fromEntries(Object.entries(obj(x)).filter(([k, v]) => k.length < 40 && typeof v === 'number' && Number.isFinite(v)).map(([k, v]) => [k, Math.max(0, v as number)]));
export { cleanName };

/** every action on its own button, or the defaults */
const padOf = (x: unknown): PadBindings => { const o = obj(x), v = PAD_ACTIONS.map(a => o[a]); return v.every(n => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 12) && new Set(v).size === v.length ? (Object.fromEntries(PAD_ACTIONS.map((a, i) => [a, v[i]])) as PadBindings) : { ...DEFAULT_PAD }; };

export const sanitize = (raw: unknown): Save => {
  const r = obj(raw), s = freshSave(), rs = obj(r.settings), d = s.settings, rv = obj(rs.vols), rb = obj(rs.bindings);
  s.settings = { tier: ['auto', 'low', 'medium', 'high', 'ultra'].includes(rs.tier as string) ? (rs.tier as Tier) : 'auto', adaptive: bool(rs.adaptive, true), fov: num(rs.fov, 72, 55, 100), shake: num(rs.shake, d.shake, 0, 1), motion: num(rs.motion, d.motion, 0, 1), slowmo: bool(rs.slowmo, true), hitstop: bool(rs.hitstop, true), reduceFlash: bool(rs.reduceFlash, false), vols: { master: num(rv.master, 0.8, 0, 1), music: num(rv.music, 0.55, 0, 1), effects: num(rv.effects, 0.85, 0, 1), voice: num(rv.voice, 0.8, 0, 1) }, bindings: Object.fromEntries(ACTIONS.map(a => { const v = rb[a.id]; return [a.id, Array.isArray(v) && v.every(k => typeof k === 'string') ? (v as string[]).slice(0, 2).map(k => k.slice(0, 20)) : [...DEFAULT_BINDINGS[a.id]]]; })) as Bindings, sens: num(rs.sens, 1, 0.4, 2.5), invert: bool(rs.invert, false), mouseFlight: bool(rs.mouseFlight, false), autoLock: bool(rs.autoLock, true), buttonScale: num(rs.buttonScale, 1, 0.75, 1.4), leftHanded: bool(rs.leftHanded, false), numbers: bool(rs.numbers, true), haptics: bool(rs.haptics, true), pad: padOf(rs.pad) };
  s.name = cleanName(str(r.name, '', 32)); s.title = str(r.title, 'rookie'); s.char = FIGHTERS.some(f => f.id === r.char) ? (r.char as string) : 'kairo'; s.xp = num(r.xp, 0, 0, 1e9); s.mastery = nums(r.mastery); s.ach = nums(r.ach); s.bosses = nums(r.bosses); s.modeWins = nums(r.modeWins); s.fighterWins = nums(r.fighterWins); s.token = str(r.token, '', 200);
  for (const [k, v] of Object.entries(obj(r.loadouts))) if (FIGHTERS.some(f => f.id === k)) { const o = obj(v); s.loadouts[k] = { skin: str(o.skin, 'default'), trail: str(o.trail, 'default'), fx: str(o.fx, 'default'), win: str(o.win, 'signature') }; }
  const t = obj(r.totals), rec = obj(r.records); for (const k of TOT) s.totals[k] = num(t[k], 0); for (const k of REC) s.records[k] = num(rec[k], 0);
  if (Array.isArray(r.history)) s.history = r.history.slice(0, 50).map(h => { const o = obj(h); return { at: num(o.at, 0), mode: str(o.mode, 'elim'), arena: str(o.arena, 'isles'), char: str(o.char, 'kairo'), won: bool(o.won, false), rating: num(o.rating, 0, 0, 100), elims: num(o.elims, 0), deaths: num(o.deaths, 0), assists: num(o.assists, 0), dmg: num(o.dmg, 0), diff: str(o.diff, ''), xp: num(o.xp, 0) }; });
  for (const k of ['daily', 'weekly'] as const) { const o = obj(r[k]); s[k] = { key: str(o.key, ''), items: Array.isArray(o.items) ? o.items.slice(0, 4).map(i => { const q = obj(i); return { id: str(q.id, ''), prog: num(q.prog, 0), done: bool(q.done, false) }; }) : [] }; }
  const l = obj(r.ladder); s.ladder = { season: str(l.season, ''), rp: num(l.rp, 0, 0, 1e5), best: num(l.best, 0, 0, 1e5), past: Array.isArray(l.past) ? l.past.slice(0, 12).map(p => ({ season: str(obj(p).season, ''), rp: num(obj(p).rp, 0) })) : [] };
  const q = obj(r.seen); s.seen = { tutorial: bool(q.tutorial, false), intro: bool(q.intro, false), level: num(q.level, 1, 1, 999) }; return s;
};

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const pack = (s: Save): string => { const b = JSON.stringify(s); return hash(b) + '|' + b; };
export const unpack = (t: unknown): Save | null => { if (typeof t !== 'string') return null; const i = t.indexOf('|'); if (i < 0) return null; const b = t.slice(i + 1); if (Number(t.slice(0, i)) !== hash(b)) return null; try { return sanitize(JSON.parse(b)); } catch { return null; } };
export type Health = 'ok' | 'recovered' | 'fallback' | 'memory' | 'new';

export class Store {
  data: Save = freshSave(); health: Health = 'new'; onError: (m: string) => void = () => {};
  private db: IDBDatabase | null = null; private timer = 0; private chain: Promise<void> = Promise.resolve();
  async open(): Promise<Save> {
    try { this.db = await new Promise<IDBDatabase>((ok, bad) => { const q = indexedDB.open('skybreak', 1), to = setTimeout(() => bad(new Error('IndexedDB timed out')), 3000); q.onupgradeneeded = () => { q.result.createObjectStore('kv'); }; q.onsuccess = () => { clearTimeout(to); ok(q.result); }; q.onerror = () => { clearTimeout(to); bad(q.error ?? new Error('IndexedDB unavailable')); }; }); } catch { this.db = null; }
    const a = await this.get('save'), b = await this.get('save.prev'), l = this.ls('get'); const s = unpack(a); let any = s;
    if (s) this.health = 'ok'; else if ((any = unpack(b))) this.health = 'recovered'; else if ((any = unpack(l))) this.health = this.db ? 'recovered' : 'fallback'; else this.health = a || b || l ? 'recovered' : this.db ? 'new' : 'fallback';
    this.data = any ?? freshSave(); addEventListener('pagehide', () => this.flushSync()); document.addEventListener('visibilitychange', () => { if (document.hidden) { this.flushSync(); void this.flush(); } }); return this.data;
  }
  private ls(op: 'get' | 'set', v = ''): string | null { try { if (op === 'get') return localStorage.getItem('skybreak.save'); localStorage.setItem('skybreak.save', v); return v; } catch { return null; } }
  private get(k: string): Promise<unknown> { return new Promise(ok => { if (!this.db) return ok(undefined); try { const q = this.db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined); } catch { ok(undefined); } }); }
  /** Debounced write. */
  save(): void { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.flush(), 400); }
  private flushSync(): void { this.ls('set', pack(this.data)); }
  flush(): Promise<void> {
    clearTimeout(this.timer); const text = pack(this.data);
    this.chain = this.chain.then(() => new Promise<void>(ok => {
      const local = this.ls('set', text); if (!this.db) { if (!local) { this.health = 'memory'; this.onError('This browser is blocking storage. Progress will be lost when the tab closes.'); } return ok(); }
      try { const tx = this.db.transaction('kv', 'readwrite'), st = tx.objectStore('kv'), q = st.get('save'); q.onsuccess = () => { if (unpack(q.result)) st.put(q.result, 'save.prev'); st.put(text, 'save'); }; tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => { this.onError('Could not write the save. The last good copy is still intact.'); ok(); }; } catch { ok(); }
    })); return this.chain;
  }
  export(): string { return pack(this.data); }
  import(t: string): boolean { const s = unpack(t.trim()); if (!s) return false; this.data = s; void this.flush(); return true; }
  async reset(): Promise<void> { const k = this.data.settings; this.data = freshSave(); this.data.settings = k; await this.flush(); await this.flush(); }
}
