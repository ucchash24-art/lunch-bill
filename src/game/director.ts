import type { World } from '../core/world';
import type { Items } from '../world/items';
import type { BossId } from '../core/save';
import { Barrel } from '../world/tsunami';
import { CHAPTERS, ENDLESS, RUSH, type Mode, type Segment } from './script';

export interface DirectorHooks { swellComing(): void; launch(): void; barrelIn(): void; barrelOut(): void; boss(id: BossId, level: number): void; finished(): void }
const FAR = -310, rnd = (a: number, b: number) => a + Math.random() * (b - a), pick = <T>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];

/** Walks the mode's segment list, spawning obstacle patterns and set pieces. */
export class Director {
  private list: Segment[] = ENDLESS; private i = 0; private loop = false; private start = 0; private next = 0; private t = 0; private stage = 0; private last = ''; private sinceWave = 1;
  level = 0; bossActive = false; diff = 0; private floor = 0;
  constructor(private w: World, private items: Items, private on: DirectorHooks) {}
  begin(mode: Mode, chapter = 0) {
    this.list = mode === 'endless' ? ENDLESS : mode === 'rush' ? RUSH : CHAPTERS[chapter].segments; this.loop = mode === 'endless';
    this.i = 0; this.level = 0; this.bossActive = false; this.diff = 0; this.floor = mode === 'rush' ? 0.3 : 0; this.last = ''; this.sinceWave = 2; this.enter(0);
    this.next = this.w.dist + 60;
  }
  private enter(seconds = 7) {
    const s = this.list[this.i]; this.start = this.w.dist; this.t = 0; this.stage = 0;
    if (s.type === 'run') { if (s.mood) this.w.env.setMood(s.mood, seconds); if (s.sea) this.w.seaState = s.sea; if (s.hard !== undefined) this.floor = s.hard; this.next = Math.max(this.next, this.w.dist); }
  }
  bossDone() { this.bossActive = false; this.advance(); }
  private advance() {
    this.i++; if (this.i >= this.list.length) { if (!this.loop) { this.i = this.list.length - 1; this.stage = 99; this.on.finished(); return; } this.i = 0; this.level++; }
    this.enter();
  }
  update(dt: number) {
    if (this.stage === 99) return; const s = this.list[this.i], w = this.w; this.t += dt;
    this.diff = Math.min(1, this.floor + (this.loop ? 1 - Math.exp(-w.dist / 7500) + this.level * 0.12 : 0));
    w.player.base = 30 + 20 * this.diff;
    if (s.type === 'run') { if (w.dist >= this.next) this.spawn(); if (w.dist - this.start > s.len) this.advance(); }
    else if (s.type === 'swell') {
      const r = w.sea.ridge;
      if (this.stage === 0 && this.t > 1.4) { this.stage = 1; r.set(-330, 0, 1 / 21, 0); w.breakers.spawn(-330, 15, { v: 0, peak: w.player.x * 0.5 }); this.on.swellComing(); }
      if (this.stage === 1) { for (const b of w.breakers.list) if (b.live && b.H === 15) { b.z = r.x; b.met = r.x > -2; } r.y = 9.5 * Math.min(1, (r.x + 330) / 130); this.items.clearRange(r.x - 60, r.x + 25); if (r.x > -5) { this.stage = 2; this.t = 0; this.on.launch(); } }
      if (this.stage === 2 && r.x > 90) { r.y = 0; this.next = w.dist; this.advance(); }
    } else if (s.type === 'barrel') {
      if (this.stage === 0 && this.t > 1.2) { this.stage = 1; w.barrel.start(-340, pick([-1, 1])); for (let i = 0; i < 26; i++) { const a = i * 0.42; this.items.add('pearl', Math.sin(a) * 5.5, -400 - i * 12.5); } if (this.diff > 0.25) for (let i = 0; i < 4; i++) this.items.add('debris', rnd(-6, 6), -430 - i * 82); }
      if (this.stage === 1 && w.barrel.inside > 0.4) { this.stage = 2; this.on.barrelIn(); }
      if (this.stage === 2 && w.barrel.mouth > Barrel.LEN - 30) { this.stage = 3; this.on.barrelOut(); this.next = w.dist; this.advance(); }
    } else if (!this.bossActive && this.t > 4) { this.bossActive = true; this.on.boss(s.id, this.level); }
  }
  /** One obstacle pattern, always with a survivable line */
  private spawn() {
    const w = this.w, d = this.diff, I = this.items, speed = w.player.base, px = w.player.x, z = FAR;
    // a breaker rolls towards the player, so it starts further out and meets them in the gap left here
    if ((this.sinceWave >= 2 || (this.sinceWave === 1 && Math.random() < 0.5)) && !w.breakers.list.some(b => b.live && b.z < -260)) {
      const v = 11 + d * 7, T = -FAR / speed, many = d > 0.3 && Math.random() < 0.45, H = rnd(7, 9.5) + d * 3.5; this.sinceWave = 0;
      w.breakers.spawn(FAR - v * T, H, { v, peak: px * 0.6 + rnd(-6, 6) }); if (many) w.breakers.spawn(FAR - v * T - speed * 1.7, H * 1.2, { v, peak: rnd(-8, 8) });
      this.next = w.dist + speed * ((many ? 3.4 : 1.7) + lerp(0.5, 0.15, d)); return;
    }
    this.sinceWave++;
    const pool = ['rocks', 'rocks', 'log', 'arch', 'debris', ...(d > 0.08 ? ['slalom', 'fins', 'spires'] : []), ...(d > 0.16 ? ['mines', 'wreck', 'whirl', 'combo'] : [])].filter(p => p !== this.last), p = pick(pool); this.last = p; let len = 0;
    const pearls = (x: number, z0: number, n = 6, lift = 0) => { for (let i = 0; i < n; i++) this.items.add('pearl', x, z0 - i * 4.2, { lift: lift * Math.sin(((i + 0.5) / n) * Math.PI) }); };
    if (p === 'rocks') { const gap = Math.max(-11, Math.min(11, px + rnd(-9, 9))), n = 2 + Math.round(d * 2); let k = 0; for (const x of [-14, -8.5, -3, 3, 8.5, 14].sort(() => Math.random() - 0.5)) if (k < n && Math.abs(x - gap) > 5) { I.add('rock', x + rnd(-1, 1), z - rnd(0, 9), { s: rnd(0.8, 1.15) }); k++; } if (Math.random() < 0.7) pearls(gap, z + 6); }
    else if (p === 'log') { I.add('log', rnd(-7, 7), z); if (d > 0.35) I.add('rock', pick([-13, 13]), z - 4); pearls(px * 0.5, z + 10, 6, 2.6); }
    else if (p === 'arch') { const x = Math.max(-7, Math.min(7, px + rnd(-3, 3))); I.add('arch', x, z); I.add('rock', x > 0 ? -11 : 11, z - 3); pearls(x, z + 10, 6); }
    else if (p === 'debris') { for (let i = 0; i < 4 + d * 5; i++) I.add('debris', rnd(-15, 15), z - i * 7); len = 28; }
    else if (p === 'slalom') { const s = pick([-1, 1]), step = speed * lerp(0.75, 0.52, d); for (let i = 0; i < 4; i++) { const x = s * (i % 2 ? 5 : -5); I.add(i % 2 ? 'rock' : 'spire', x, z - i * step); I.add('rock', x + Math.sign(x) * 7, z - i * step - 2); pearls(-x, z - i * step + 6, 3); } len = step * 3; }
    else if (p === 'spires') { const gap = rnd(-10, 10); for (const x of [-14, 14, gap > 0 ? -5 : 5]) I.add('spire', x + rnd(-1.5, 1.5), z - rnd(0, 22), { s: rnd(0.8, 1.3) }); pearls(gap, z, 5); len = 16; }
    else if (p === 'fins') { for (let i = 0; i < 2 + d * 3; i++) I.add('fin', rnd(-12, 12), z - i * 14, { vx: pick([-1, 1]) * rnd(5, 9) }); len = 34; }
    else if (p === 'mines') { const gap = rnd(-9, 9); for (let r = 0; r < 2; r++) for (let x = -14; x <= 14; x += 5.6) if (Math.abs(x - gap - r * 3) > 4) I.add('mine', x + rnd(-0.6, 0.6), z - r * 26); pearls(gap, z + 5, 5); len = 26; }
    else if (p === 'wreck') { const x = pick([-8.5, 8.5, 0]); I.add('wreck', x, z - 10); I.add('debris', x + (x > 0 ? -9 : 9), z + 14); I.add('debris', x + (x > 0 ? -7 : 7), z - 26); pearls(x === 0 ? pick([-10, 10]) : -x * 0.7, z, 7); len = 30; }
    else if (p === 'whirl') { const x = rnd(-9, 9); I.whirl(x, z, 8); I.add('rock', x > 0 ? -12 : 12, z - 6); pearls(x + (x > 0 ? -11 : 11), z + 4, 5); len = 14; }
    else { const s = speed * 0.95, x = rnd(-6, 6); I.add('log', x, z); I.add('arch', Math.max(-7, Math.min(7, x + rnd(-3, 3))), z - s); I.add('log', x, z - s * 2); len = s * 2; }
    this.next = w.dist + len + speed * lerp(1.85, 1.0, d);
  }
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
