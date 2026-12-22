/** Levels, mastery, achievements, challenges, records and the solo ladder. Pure functions over the save. */
import { Rng } from '../core/math';
import { FIGHTERS, FIGHTER } from '../characters/roster';
import { IMPACTS, SKINS, TITLES, TRAILS, WINS } from '../characters/skins';
import { BOSS_IDS } from '../bosses/boss';
import { MODES, type ModeId } from '../game/modes';
import type { Difficulty } from '../ai/brain';
import type { Stats } from '../combat/types';
import type { Challenge, Loadout, Save } from '../storage/save';

export interface Result { mode: ModeId; arena: string; char: string; diff: Difficulty | 'online'; online: boolean; ladder: boolean; won: boolean; rating: number; mvp: boolean; time: number; stats: Stats; boss?: string; place: number }
export const xpFor = (l: number): number => 350 + (l - 1) * 90;
export const levelOf = (xp: number): { level: number; into: number; need: number } => { let l = 1; while (xp >= xpFor(l) && l < 100) { xp -= xpFor(l); l++; } return { level: l, into: xp, need: xpFor(l) }; };
export const masteryFor = (l: number): number => 220 + l * 90;
export const masteryOf = (xp: number): { level: number; into: number; need: number } => { let l = 0; while (xp >= masteryFor(l) && l < 20) { xp -= masteryFor(l); l++; } return { level: l, into: xp, need: masteryFor(l) }; };
export const fighterUnlocked = (s: Save, id: string): boolean => levelOf(s.xp).level >= (FIGHTER[id]?.unlockLevel ?? 1);
export const loadout = (s: Save, id: string): Loadout => (s.loadouts[id] ??= { skin: 'default', trail: 'default', fx: 'default', win: 'signature' });
export const skinUnlocked = (s: Save, id: string, skin: string): boolean => masteryOf(s.mastery[id] ?? 0).level >= (SKINS[id]!.find(k => k.id === skin)?.mastery ?? 0);

// ---------------------------------------------------------------- ladder tiers (shared with online ranked)
export const TIERS = [{ name: 'Ground Crew', at: 0, c: '#8a93ab' }, { name: 'Updraft', at: 200, c: '#5fb58a' }, { name: 'Thermal', at: 500, c: '#e08a3c' }, { name: 'Jetstream', at: 900, c: '#3fa9ff' }, { name: 'Stratos', at: 1400, c: '#7a6bff' }, { name: 'Mesos', at: 2000, c: '#ff5f9e' }, { name: 'Skybreaker', at: 2700, c: '#ffb800' }] as const;
export const tierOf = (rp: number): { i: number; name: string; c: string; div: number; next: number; from: number } => { let i = 0; while (i + 1 < TIERS.length && rp >= TIERS[i + 1]!.at) i++; const t = TIERS[i]!, n = TIERS[i + 1]?.at ?? t.at + 900, d = Math.min(2, Math.floor(((rp - t.at) / (n - t.at)) * 3)); return { i, name: t.name, c: t.c, div: 3 - d, next: n, from: t.at }; };
/** online Elo (1000 = new) mapped onto the same tiers */
export const eloToRp = (e: number): number => Math.max(0, Math.round((e - 850) * 2.4));
export const ladderDiff = (rp: number): Difficulty => { const i = tierOf(rp).i; return i < 1 ? 'easy' : i < 3 ? 'normal' : i < 5 ? 'hard' : 'expert'; };
export const seasonId = (d = new Date()): string => `${d.getUTCFullYear()}-S${Math.floor(d.getUTCMonth() / 3) + 1}`;
export const seasonEnds = (d = new Date()): Date => new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 3, 1));

// ---------------------------------------------------------------- achievements
export interface Ach { id: string; name: string; desc: string; goal: number; get: (s: Save) => number; xp: number }
const A = (id: string, name: string, desc: string, goal: number, get: (s: Save) => number, xp = 150): Ach => ({ id, name, desc, goal, get, xp });
export const ACHIEVEMENTS: Ach[] = [
  A('first', 'Airborne', 'Finish your first match', 1, s => s.totals.matches), A('win1', 'First light', 'Win a match', 1, s => s.totals.wins), A('win25', 'Regular', 'Win 25 matches', 25, s => s.totals.wins, 400), A('win100', 'Household name', 'Win 100 matches', 100, s => s.totals.wins, 1200),
  A('elim50', 'Clear skies', 'Eliminate 50 opponents', 50, s => s.totals.elims), A('elim500', 'Weather system', 'Eliminate 500 opponents', 500, s => s.totals.elims, 1000), A('spree5', 'On a tear', 'Eliminate 5 opponents without falling', 5, s => s.records.bestSpree, 250),
  A('dodge25', 'Not there', 'Land 25 perfect dodges', 25, s => s.totals.dodges), A('dodge100', 'Untouchable', 'Land 100 perfect dodges', 100, s => s.totals.dodges, 500), A('parry15', 'Return to sender', 'Land 15 perfect parries', 15, s => s.totals.parries), A('parry50', 'Mirror', 'Land 50 perfect parries', 50, s => s.totals.parries, 500),
  A('counter20', 'Window shopper', 'Land 20 counter strikes', 20, s => s.totals.counters, 250), A('escape5', 'Last second', 'Escape 5 ultimates', 5, s => s.totals.escapes, 300), A('clash20', 'Immovable', 'Enter 20 clashes', 20, s => s.totals.clashes), A('slam10', 'Interior decorator', 'Slam 10 opponents into walls', 10, s => s.totals.slams, 250),
  A('exec10', 'Closing time', 'Finish 10 executions', 10, s => s.totals.execs), A('exec50', 'Last word', 'Finish 50 executions', 50, s => s.totals.execs, 500), A('breaker10', 'Enough of that', 'Break out of 10 combos', 10, s => s.totals.breakers, 250), A('intercept10', 'Bodyguard', 'Interrupt 10 attacks', 10, s => s.totals.intercepts, 250),
  A('rev100', 'Whiplash', 'Pull 100 full reversals', 100, s => s.totals.reversals, 250), A('kick25', 'Off the wall', 'Do 25 wall kicks', 25, s => s.totals.wallkicks, 250), A('heal10k', 'Good hands', 'Heal 10,000 health', 10000, s => s.totals.heal, 300), A('assist50', 'Wingmate', 'Assist on 50 eliminations', 50, s => s.totals.assists, 250),
  A('srank', 'Textbook', 'Earn an S rating or better', 1, s => s.totals.sRanks, 300), A('all', 'Full hangar', 'Win with every fighter', 8, s => FIGHTERS.filter(f => (s.fighterWins[f.id] ?? 0) > 0).length, 800), A('modes', 'Flexible', 'Win in all six competitive modes', 6, s => (Object.keys(MODES) as ModeId[]).filter(m => m !== 'training' && (s.modeWins[m] ?? 0) > 0).length, 500),
  A('boss1', 'Giant problems', 'Defeat a boss', 1, s => Object.keys(s.bosses).length, 300), A('bosses', 'Giantslayer', 'Defeat all four bosses', 4, s => BOSS_IDS.filter(b => s.bosses[b]).length, 1000), A('mastery10', 'Specialist', 'Reach mastery 10 with a fighter', 10, s => Math.max(0, ...Object.values(s.mastery).map(x => masteryOf(x).level)), 800), A('tutorial', 'Flight certified', 'Complete flight school', 1, s => (s.seen.tutorial ? 1 : 0), 200),
];
export const titleUnlocked = (s: Save, id: string): boolean => { const l = levelOf(s.xp).level; switch (id) { case 'rookie': return true; case 'wing': return l >= 5; case 'ace': return l >= 12; case 'legend': return l >= 25; case 'untouchable': return !!s.ach.dodge100; case 'mirror': return !!s.ach.parry50; case 'giant': return !!s.ach.bosses; case 'reaper': return !!s.ach.exec50; default: return false; } };

// ---------------------------------------------------------------- challenges: deterministic per date, never expire mid-match, no streaks to lose
interface ChDef { id: string; text: string; goal: number; add: (r: Result) => number }
const D: ChDef[] = [
  { id: 'd_dodge', text: 'Land 6 perfect dodges', goal: 6, add: r => r.stats.dodges }, { id: 'd_parry', text: 'Land 4 perfect parries', goal: 4, add: r => r.stats.parries }, { id: 'd_win', text: 'Win 2 matches', goal: 2, add: r => (r.won ? 1 : 0) }, { id: 'd_elim', text: 'Eliminate 12 opponents', goal: 12, add: r => r.stats.elims }, { id: 'd_assist', text: 'Get 8 assists', goal: 8, add: r => r.stats.assists }, { id: 'd_obj', text: 'Earn 40 objective points', goal: 40, add: r => Math.round(r.stats.obj) }, { id: 'd_rev', text: 'Pull 10 reversals', goal: 10, add: r => r.stats.reversals }, { id: 'd_counter', text: 'Land 4 counter strikes', goal: 4, add: r => r.stats.counters }, { id: 'd_ability', text: 'Hit 15 times with specials', goal: 15, add: r => r.stats.abHits }, { id: 'd_play', text: 'Play 3 matches', goal: 3, add: () => 1 }, { id: 'd_a', text: 'Earn an A rating', goal: 1, add: r => (r.rating >= 70 ? 1 : 0) },
];
const W: ChDef[] = [
  { id: 'w_win', text: 'Win 10 matches', goal: 10, add: r => (r.won ? 1 : 0) }, { id: 'w_elim', text: 'Eliminate 80 opponents', goal: 80, add: r => r.stats.elims }, { id: 'w_dmg', text: 'Deal 60,000 damage', goal: 60000, add: r => Math.round(r.stats.dmg) }, { id: 'w_boss', text: 'Defeat 2 bosses', goal: 2, add: r => (r.mode === 'boss' && r.won ? 1 : 0) }, { id: 'w_dodge', text: 'Land 40 perfect dodges', goal: 40, add: r => r.stats.dodges }, { id: 'w_support', text: 'Get 40 assists', goal: 40, add: r => r.stats.assists }, { id: 'w_exec', text: 'Finish 8 executions', goal: 8, add: r => r.stats.execs },
];
export const CH: Record<string, ChDef> = Object.fromEntries([...D, ...W].map(c => [c.id, c]));
export const DAILY_XP = 200, WEEKLY_XP = 700;
const day = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const week = (d: Date): string => { const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return 'w' + day(m); };
const roll = (key: string, pool: ChDef[]): Challenge[] => { let h = 7; for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0; const r = new Rng(h), p = [...pool]; return Array.from({ length: 3 }, () => ({ id: p.splice(Math.floor(r.next() * p.length), 1)[0]!.id, prog: 0, done: false })); };
export const refresh = (s: Save, now = new Date()): void => {
  const d = day(now), w = week(now); if (s.daily.key !== d || s.daily.items.some(i => !CH[i.id])) s.daily = { key: d, items: roll(d, D) }; if (s.weekly.key !== w || s.weekly.items.some(i => !CH[i.id])) s.weekly = { key: w, items: roll(w, W) };
  const se = seasonId(now); if (s.ladder.season !== se) { if (s.ladder.season && s.ladder.rp > 0) s.ladder.past.unshift({ season: s.ladder.season, rp: s.ladder.rp }); s.ladder.past.length = Math.min(12, s.ladder.past.length); s.ladder.rp = Math.round(s.ladder.rp * 0.5); s.ladder.season = se; }
};

// ---------------------------------------------------------------- after a match
export interface Reward { lines: [string, number][]; xp: number; before: number; after: number; unlocks: { kind: string; name: string }[]; ach: Ach[]; done: { text: string; xp: number }[]; mastery: { before: number; after: number }; rp: { before: number; after: number } | null; records: string[] }
const MULT: Record<string, number> = { easy: 0.8, normal: 1, hard: 1.25, expert: 1.5, online: 1.4 };
const grantAch = (s: Save, r: Reward): void => { for (const a of ACHIEVEMENTS) if (!s.ach[a.id] && a.get(s) >= a.goal) { s.ach[a.id] = Date.now(); s.xp += a.xp; r.xp += a.xp; r.ach.push(a); } };
const unlocksBetween = (a: number, b: number): Reward['unlocks'] => { const o: Reward['unlocks'] = [], inR = (l: number): boolean => l > a && l <= b; for (const f of FIGHTERS) if (inR(f.unlockLevel)) o.push({ kind: 'Fighter', name: f.name }); for (const t of TRAILS) if (inR(t.level)) o.push({ kind: 'Trail', name: t.name }); for (const t of IMPACTS) if (inR(t.level)) o.push({ kind: 'Impact effect', name: t.name }); for (const t of WINS) if (inR(t.level)) o.push({ kind: 'Victory pose', name: t.name }); for (const [l, n] of [[5, 'Wingmate'], [12, 'Ace'], [25, 'Skybreaker']] as const) if (inR(l)) o.push({ kind: 'Title', name: n }); return o; };
const blank = (s: Save): Reward => ({ lines: [], xp: 0, before: s.xp, after: s.xp, unlocks: [], ach: [], done: [], mastery: { before: 0, after: 0 }, rp: null, records: [] });

export const applyMatch = (s: Save, m: Result): Reward => {
  refresh(s); const r = blank(s), q = m.stats, k = MULT[m.diff] ?? 1, add = (n: string, v: number): void => { v = Math.round(v); if (v > 0) { r.lines.push([n, v]); r.xp += v; } };
  add('Match complete', Math.min(120, 40 + m.time * 0.3) * k); if (m.won) add(m.mode === 'boss' ? 'Boss defeated' : m.mode === 'ffa' ? 'First place' : 'Victory', (m.mode === 'boss' ? 220 : 110) * k); add('Performance', m.rating * 1.5 * k); add('Eliminations and assists', Math.min(120, q.elims * 6 + q.assists * 5)); add('Objectives', Math.min(90, q.obj * 1.2)); add('Dodges, parries and clashes', Math.min(90, q.dodges * 5 + q.parries * 6 + q.clashes * 3)); if (m.mvp) add('Top performer', 60);
  const firstBoss = m.mode === 'boss' && m.won && m.boss && !s.bosses[m.boss]; if (firstBoss) add('First time defeating this boss', 500);
  const t = s.totals; t.matches++; if (m.won) t.wins++; t.time += m.time; for (const f of ['elims', 'deaths', 'assists', 'dmg', 'taken', 'dodges', 'parries', 'obj', 'heal', 'execs', 'counters', 'clashes', 'intercepts', 'breakers', 'slams', 'escapes', 'reversals', 'wallkicks'] as const) t[f] += Math.round(q[f]); if (m.online) t.online++; if (m.mvp) t.mvps++; if (m.rating >= 82) t.sRanks++;
  if (m.won) { s.modeWins[m.mode] = (s.modeWins[m.mode] ?? 0) + 1; s.fighterWins[m.char] = (s.fighterWins[m.char] ?? 0) + 1; if (m.boss && (!s.bosses[m.boss] || m.time < s.bosses[m.boss]!)) { if (s.bosses[m.boss]) r.records.push('Fastest clear'); s.bosses[m.boss] = Math.round(m.time * 10) / 10; } }
  const rec = s.records, best = (f: keyof typeof rec, v: number, n: string): void => { if (v > rec[f]) { if (rec[f] > 0) r.records.push(n); rec[f] = Math.round(v); } }; best('bestRating', m.rating, 'Best rating'); best('bestSpree', q.bestSpree, 'Longest streak'); best('maxCombo', q.maxCombo, 'Longest combo'); best('mostElims', q.elims, 'Most eliminations'); best('mostDmg', q.dmg, 'Most damage');
  for (const [g, x] of [[s.daily, DAILY_XP], [s.weekly, WEEKLY_XP]] as const) for (const c of g.items) { const d = CH[c.id]; if (!d || c.done) continue; c.prog = Math.min(d.goal, c.prog + d.add(m)); if (c.prog >= d.goal) { c.done = true; r.done.push({ text: d.text, xp: x }); r.xp += x; } }
  s.xp += r.xp; const mb = masteryOf(s.mastery[m.char] ?? 0).level; s.mastery[m.char] = (s.mastery[m.char] ?? 0) + Math.round(r.lines.reduce((a, l) => a + l[1], 0) * 0.8); r.mastery = { before: mb, after: masteryOf(s.mastery[m.char]!).level };
  if (m.ladder) { const b = s.ladder.rp, ti = tierOf(b).i, d = m.won ? 26 + Math.round((m.rating - 50) * 0.24) : -(6 + ti * 3) + Math.round(Math.max(0, m.rating - 60) * 0.15); s.ladder.rp = Math.max(0, b + (m.won ? Math.max(12, d) : Math.min(-2, d))); s.ladder.best = Math.max(s.ladder.best, s.ladder.rp); r.rp = { before: b, after: s.ladder.rp }; }
  s.history.unshift({ at: Date.now(), mode: m.mode, arena: m.arena, char: m.char, won: m.won, rating: m.rating, elims: q.elims, deaths: q.deaths, assists: q.assists, dmg: Math.round(q.dmg), online: m.online, diff: m.diff, xp: r.xp }); s.history.length = Math.min(50, s.history.length);
  grantAch(s, r); r.after = s.xp; r.unlocks = unlocksBetween(levelOf(r.before).level, levelOf(r.after).level); for (const k2 of SKINS[m.char]!) if (k2.mastery && k2.mastery > mb && k2.mastery <= r.mastery.after) r.unlocks.push({ kind: `${FIGHTER[m.char]!.name} skin`, name: k2.name }); return r;
};
/** XP outside matches (tutorial). */
export const grant = (s: Save, name: string, xp: number): Reward => { const r = blank(s); r.lines.push([name, xp]); r.xp = xp; s.xp += xp; grantAch(s, r); r.after = s.xp; r.unlocks = unlocksBetween(levelOf(r.before).level, levelOf(r.after).level); return r; };
export { TITLES };
