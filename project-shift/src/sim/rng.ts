/** Small seeded generator, so a daily run is the same road for everyone. */
export class Rng {
  constructor(private a: number) {}
  next() { this.a = (this.a + 0x6d2b79f5) | 0; let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]; }
  weighted<T extends string>(w: Partial<Record<T, number>>): T {
    const e = Object.entries(w) as [T, number][]; let r = this.next() * e.reduce((s, [, v]) => s + Math.max(0, v), 0);
    for (const [k, v] of e) { if (v <= 0) continue; r -= v; if (r <= 0) return k; }
    return e[0][0];
  }
}
export const hash = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
