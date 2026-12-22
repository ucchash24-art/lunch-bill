import type { Look } from '../render/hero';
import type { Spec } from '../sim/world';

export interface Car { id: string; name: string; note: string; price: number; spec: Spec; look: Look }
/** Stats are multipliers on the base car, except armour, which is hits. */
export const CARS: Car[] = [
  { id: 'vesper', name: 'Vesper 88', note: 'Balanced. Forgiving. Yours.', price: 0, spec: { speed: 1, steer: 1, boost: 1, core: 1, armor: 3 }, look: { shell: 'wedge', paint: '#0d6670', trim: '#0b0d10', caliper: '#ffb01a', glow: '#36d6ff', flake: 0.72, wing: 1, rim: '#8d8f92' } },
  { id: 'lancet', name: 'Lancet R', note: 'Quickest hands, thinnest skin.', price: 900, spec: { speed: 1.04, steer: 1.25, boost: 1, core: 1, armor: 2 }, look: { shell: 'concept', paint: '#c4102a', trim: '#0b0d10', caliper: '#ffb01a', glow: '#ff5a3a', flake: 0.6 } },
  { id: 'meridian', name: 'Meridian', note: 'Stays in the Echo far longer.', price: 2200, spec: { speed: 1, steer: 1.05, boost: 1, core: 1.5, armor: 3 }, look: { shell: 'wedge', paint: '#d9d4c8', trim: '#1a1512', caliper: '#c4102a', glow: '#9a7bff', flake: 0.35, wing: 2, rim: '#c9a45a' } },
  { id: 'blackout', name: 'Blackout', note: 'Fastest and longest boost.', price: 4800, spec: { speed: 1.1, steer: 1.1, boost: 1.4, core: 1.15, armor: 4 }, look: { shell: 'concept', paint: '#101216', trim: '#050607', caliper: '#ff2f6e', glow: '#ff2f6e', flake: 0.85, wing: 2 } },
];
export type UpgradeId = 'engine' | 'boost' | 'core' | 'armor';
export const MAX_LEVEL = 5;
export const UPGRADES: { id: UpgradeId; name: string; note: string }[] = [
  { id: 'engine', name: 'Engine', note: '+2% top speed a level' }, { id: 'boost', name: 'Boost', note: '+10% boost time a level' },
  { id: 'core', name: 'Shift core', note: '+10% Echo energy a level' }, { id: 'armor', name: 'Armour', note: '+1 hit at levels 2 and 4' },
];
export const upgradeCost = (level: number) => [120, 260, 480, 820, 1300][level] ?? Infinity;
export interface Run { score: number; dist: number; date: string; car: string; daily?: boolean }
export interface Settings { music: number; sfx: number; shake: boolean; flashes: boolean; quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra'; invert: boolean }
interface Data { v: 1; coins: number; owned: string[]; car: string; up: Record<UpgradeId, number>; runs: Run[]; bestDist: number; bestScore: number; daily: { day: string; score: number; tries: number }; dailyBest: Record<string, number>; seenHelp: boolean; set: Settings }
const KEY = 'project-shift.v1';
const fresh = (): Data => ({ v: 1, coins: 0, owned: ['vesper'], car: 'vesper', up: { engine: 0, boost: 0, core: 0, armor: 0 }, runs: [], bestDist: 0, bestScore: 0, daily: { day: '', score: 0, tries: 0 }, dailyBest: {}, seenHelp: false, set: { music: 0.7, sfx: 0.9, shake: true, flashes: true, quality: 'auto', invert: false } });

export class Save {
  d: Data;
  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.d = fresh(); try { const raw = store?.getItem(KEY); if (raw) { const o = JSON.parse(raw) as Partial<Data>; this.d = { ...this.d, ...o, up: { ...this.d.up, ...o.up }, set: { ...this.d.set, ...o.set }, daily: { ...this.d.daily, ...o.daily } }; } } catch { /* a damaged save starts again */ }
    if (!CARS.some(c => c.id === this.d.car && this.d.owned.includes(c.id))) this.d.car = 'vesper';
  }
  write() { try { this.store?.setItem(KEY, JSON.stringify(this.d)); } catch { /* private mode: play on without saving */ } }
  get car() { return CARS.find(c => c.id === this.d.car)!; }
  spec(id = this.d.car): Spec { const s = CARS.find(c => c.id === id)!.spec, u = this.d.up; return { speed: s.speed * (1 + 0.02 * u.engine), steer: s.steer, boost: s.boost * (1 + 0.1 * u.boost), core: s.core * (1 + 0.1 * u.core), armor: s.armor + (u.armor >= 2 ? 1 : 0) + (u.armor >= 4 ? 1 : 0) }; }
  buyCar(id: string) { const c = CARS.find(q => q.id === id)!; if (this.d.owned.includes(id) || this.d.coins < c.price) return false; this.d.coins -= c.price; this.d.owned.push(id); this.d.car = id; this.write(); return true; }
  upgrade(id: UpgradeId) { const l = this.d.up[id], c = upgradeCost(l); if (l >= MAX_LEVEL || this.d.coins < c) return false; this.d.coins -= c; this.d.up[id]++; this.write(); return true; }
  /** Books a finished run and says what was beaten. */
  finish(r: Run, coins: number) {
    const d = this.d, record = { score: r.score > d.bestScore && d.runs.length > 0, dist: r.dist > d.bestDist && d.runs.length > 0, daily: false }; d.coins += coins; d.bestScore = Math.max(d.bestScore, r.score); d.bestDist = Math.max(d.bestDist, r.dist);
    if (r.daily) { if (d.daily.day !== r.date) d.daily = { day: r.date, score: 0, tries: 0 }; record.daily = r.score > d.daily.score && d.daily.tries > 0; d.daily.tries++; d.daily.score = Math.max(d.daily.score, r.score); }
    d.runs = [...d.runs, r].sort((a, b) => b.score - a.score).slice(0, 10); this.write(); return record;
  }
}
/** Local calendar day: everyone on the same date drives the same road. */
export const today = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
export const daySeed = (day: string) => { let h = 2166136261; for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const TWISTS = [{ name: 'Rush hour', note: 'Police heat builds twice as fast.', rules: { heatRate: 2 } }, { name: 'Gold run', note: 'Every coin is worth two.', rules: { coinRate: 2 } }, { name: 'Open road', note: 'Police are slow to react.', rules: { heatRate: 0.5 } }];
export const twist = (day: string) => TWISTS[daySeed(day) % TWISTS.length];
