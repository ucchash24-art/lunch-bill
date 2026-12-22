import type { Tier } from './quality';
export interface SaveData { barrel: number; ride: number; air: number; waves: number; settings: { quality: Tier | 'auto'; music: number; sfx: number; sensitivity: number } }
const KEY = 'tsunami-surf-v1';
export const fresh = (): SaveData => ({ barrel: 0, ride: 0, air: 0, waves: 0, settings: { quality: 'auto', music: 0.6, sfx: 0.9, sensitivity: 1 } });
/** Merge stored JSON over defaults, dropping anything of the wrong type */
export function parse(raw: string | null): SaveData {
  const d = fresh(); if (!raw) return d;
  try {
    const s = JSON.parse(raw); const into = (t: Record<string, any>, f: any) => { if (!f || typeof f !== 'object') return; for (const k in t) { const v = f[k]; if (typeof t[k] === 'object') into(t[k], v); else if (typeof v === typeof t[k] && (typeof v !== 'number' || (Number.isFinite(v) && v >= 0))) t[k] = v; } }; into(d, s);
    if (!['auto', 'low', 'medium', 'high', 'ultra'].includes(d.settings.quality)) d.settings.quality = 'auto';
  } catch { /* corrupt save: start fresh */ }
  return d;
}
export class Save {
  data = fresh();
  constructor() { try { this.data = parse(localStorage.getItem(KEY)); } catch { /* storage blocked */ } }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage blocked: play on without saving */ } }
}
