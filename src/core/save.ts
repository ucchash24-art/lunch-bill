import type { Tier } from './quality';
export const BOARDS = [
  { id: 'dawn', name: 'First Light', colors: ['#f4f1e8', '#ff4d2e', '#12b5b0'], cost: 0 },
  { id: 'kelp', name: 'Kelp Runner', colors: ['#0f3d3a', '#b9e04a', '#f4f1e8'], cost: 60 },
  { id: 'wasp', name: 'Sea Wasp', colors: ['#f6c21c', '#15181d', '#f4f1e8'], cost: 150 },
  { id: 'coral', name: 'Coral Bite', colors: ['#ff8f7a', '#8a1238', '#ffe3c9'], cost: 300 },
  { id: 'kraken', name: 'Inkblood', colors: ['#2b0f2e', '#e5243f', '#f7b7a3'], cost: 0, boss: 'kraken' },
  { id: 'storm', name: 'Thunderhead', colors: ['#1b2733', '#7fd4ff', '#ffffff'], cost: 0, boss: 'stormking' },
  { id: 'abyss', name: 'Event Horizon', colors: ['#050308', '#ff2f86', '#6a1bff'], cost: 0, boss: 'abyss' },
] as const;
export const SUITS = [
  { id: 'classic', name: 'Deepwater', suit: '#14303d', trim: '#ff4d2e', cost: 0 },
  { id: 'lagoon', name: 'Lagoon', suit: '#0c8f8c', trim: '#f4f1e8', cost: 80 },
  { id: 'signal', name: 'Signal', suit: '#e8482a', trim: '#1a1f26', cost: 160 },
  { id: 'ghost', name: 'Whitecap', suit: '#e4ebea', trim: '#1c5f73', cost: 260 },
  { id: 'scale', name: 'Leviathan Scale', suit: '#1f5a3c', trim: '#d9c04a', cost: 0, boss: 'leviathan' },
] as const;
export type BossId = 'kraken' | 'leviathan' | 'stormking' | 'abyss';

export interface SaveData {
  best: number; bestDist: number; rushBest: number; pearls: number; runs: number; chapter: number; finished: boolean;
  slain: BossId[]; owned: string[]; board: string; suit: string;
  settings: { quality: Tier | 'auto'; music: number; sfx: number; shake: boolean; sensitivity: number };
}
const KEY = 'tsunami-save-v1';
export const fresh = (): SaveData => ({
  best: 0, bestDist: 0, rushBest: 0, pearls: 0, runs: 0, chapter: 0, finished: false, slain: [], owned: ['dawn', 'classic'], board: 'dawn', suit: 'classic',
  settings: { quality: 'auto', music: 0.7, sfx: 0.9, shake: true, sensitivity: 1 },
});
/** Merge stored JSON over defaults, dropping anything of the wrong type. */
export function parse(raw: string | null): SaveData {
  const d = fresh(); if (!raw) return d;
  try {
    const s = JSON.parse(raw) as Record<string, unknown>; if (!s || typeof s !== 'object') return d;
    const into = (t: Record<string, any>, f: Record<string, any>) => { for (const k in t) { if (!(k in f)) continue; const v = f[k];
      if (Array.isArray(t[k])) { if (Array.isArray(v)) t[k] = v.filter(x => typeof x === 'string'); } else if (typeof t[k] === 'object') { if (v && typeof v === 'object') into(t[k], v); }
      else if (typeof v === typeof t[k] && (typeof v !== 'number' || Number.isFinite(v))) t[k] = v; } };
    into(d, s);
    if (!['auto', 'low', 'medium', 'high', 'ultra'].includes(d.settings.quality)) d.settings.quality = 'auto';
    if (!BOARDS.some(b => b.id === d.board)) d.board = 'dawn'; if (!SUITS.some(b => b.id === d.suit)) d.suit = 'classic';
  } catch { /* corrupt save: start fresh */ }
  return d;
}
export class Save {
  data = fresh();
  constructor() { try { this.data = parse(localStorage.getItem(KEY)); } catch { /* storage blocked */ } }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage blocked: play on without saving */ } }
  reset() { const s = this.data.settings; this.data = { ...fresh(), settings: s }; this.write(); }
}
