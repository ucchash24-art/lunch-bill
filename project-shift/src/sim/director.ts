import { LANES, TUNE, laneX, type DimMask, type District } from './config';
import { make, type Ent, type Kind } from './entity';
import { Rng } from './rng';
import type { Track } from './track';

type Beat = 'traffic' | 'statics' | 'works' | 'wall' | 'gates' | 'ramp' | 'rift' | 'jack' | 'cross' | 'roadblock' | 'breather';
const ALL = [0, 1, 2, 3, 4];

/**
 * Writes the road ahead as a string of short beats. Fairness rule: each dimension has a safe lane that moves at most
 * one or two lanes between rows, so there is always a line to drive, except at a wall, where the other dimension is open.
 */
export class Director {
  cursor = 170; private safe = [2, 2]; private recent: Beat[] = []; private lastWall = -9999; walls = 0;
  constructor(private rng: Rng, private track: Track, private emit: (e: Ent) => void) {}

  /** Speed the player is expected to have here. Using this, not the real speed, keeps a daily road identical for everyone. */
  static nominal(s: number) { return TUNE.baseSpeed + (TUNE.topSpeed - TUNE.baseSpeed) * (1 - Math.exp(-Math.max(0, s) / TUNE.speedRamp)); }
  static difficulty(s: number) { return 1 - Math.exp(-Math.max(0, s) / 6500); }

  fill(until: number, heat: number) {
    let guard = 0;
    while (this.cursor < Math.min(until, this.track.end) && guard++ < 40) {
      const seg = this.track.at(this.cursor);
      if (seg.tunnel) { this.tunnel(seg.s0, seg.s1); this.cursor = seg.s1 + 60; continue; }
      const room = seg.s1 - this.cursor;
      if (room < 190) { this.approach(seg.s1, seg.s1 - this.cursor); this.cursor = seg.s1; continue; }
      this.beat(this.pickBeat(seg.district, room, heat), seg.district, heat);
    }
  }

  private pickBeat(d: District, room: number, heat: number): Beat {
    const s = this.cursor, D = Director.difficulty(s), wallOk = s - this.lastWall > 620 && s > 420;
    if (s < 330) return 'traffic';
    if (wallOk && this.walls === 0) return 'wall'; // teach the shift early
    const w: Partial<Record<Beat, number>> = {
      traffic: d === 'town' ? 5 : 3.2, statics: d === 'bridge' ? 3 : 1.6, works: d === 'bridge' ? 2 : 1.2, breather: s < 1500 ? 0.6 : 0.3,
      ramp: d === 'cliff' ? 2.6 : 1.1, rift: s > 700 && room > 560 ? 1.5 : 0,
      wall: wallOk ? 2.2 + D : 0, gates: wallOk && s > 1600 ? 1.1 + 2 * D : 0,
      jack: wallOk && s > 1100 ? 1.4 + D : 0, cross: d !== 'cliff' && s > 800 ? 1.4 + D : 0,
      roadblock: heat >= 2 && wallOk ? 4 : 0,
    };
    for (const b of this.recent) if (w[b]) w[b]! *= b === 'traffic' ? 0.7 : 0.22;
    const b = this.rng.weighted<Beat>(w); this.recent.push(b); if (this.recent.length > 2) this.recent.shift(); return b;
  }

  private gap(t: number) { return t * Director.nominal(this.cursor); }
  /** Seconds between rows: generous at first, tight later. */
  private rhythm() { const D = Director.difficulty(this.cursor); return 1.45 - 0.62 * D; }
  private walk(dim: 0 | 1, step = 2) { const n = this.safe[dim] + this.rng.int(-step, step); return (this.safe[dim] = Math.max(0, Math.min(LANES - 1, n))); }
  private put(kind: Kind, s: number, lane: number, mask: DimMask, over: Partial<Ent> = {}) { const e = make(kind, s, laneX(lane), mask, { lane, seed: this.rng.next(), ...over }); this.emit(e); return e; }
  private others(safe: number, n: number, avoid: number[] = []) { const l = ALL.filter(i => i !== safe && !avoid.includes(i)); while (l.length > n) l.splice(this.rng.int(0, l.length - 1), 1); return l; }
  private coins(s: number, lane: number, n: number, mask: DimMask, y = 0, step = 7) { for (let i = 0; i < n; i++) this.put('coin', s + i * step, lane, mask, { y }); }
  /** A sparse row of echo obstacles, so the other side is never simply free. */
  private echoRow(s: number, n: number) {
    const safe = this.walk(1);
    for (const l of this.others(safe, n)) { const k = this.rng.weighted<Kind>({ pod: 5, slab: 2, arc: 2 }); this.put(k, s + this.rng.range(-2, 2), l, 1); }
    if (this.rng.chance(0.35)) this.coins(s - 10, safe, 4, 1);
  }

  private beat(b: Beat, d: District, heat: number) {
    const rng = this.rng, D = Director.difficulty(this.cursor), s = this.cursor, r = this.rhythm();
    switch (b) {
      case 'breather': { const l = this.walk(0); this.coins(s, l, 8, 2); if (rng.chance(0.4)) this.put(rng.chance(0.5) ? 'cell' : 'repair', s + 70, this.walk(0), 2); this.cursor += this.gap(1.7); break; }
      case 'traffic': {
        const rows = rng.int(3, 5), v = rng.range(15, 23), closing = 1 - v / Director.nominal(s);
        for (let i = 0; i < rows; i++) {
          const safe = this.walk(0), n = rng.weighted<'1' | '2' | '3'>({ 1: 2 - 1.2 * D, 2: 2.4, 3: 0.4 + 2 * D });
          for (const l of this.others(safe, +n)) {
            const k = rng.weighted<Kind>(d === 'bridge' ? { truck: 3, van: 3, sedan: 3, taxi: 0.5, sport: 1 } : d === 'cliff' ? { sedan: 3, sport: 3, truck: 1.6, bus: 0.8, van: 1.5 } : { sedan: 4, taxi: 2.6, sport: 2, van: 1.6, bus: 1.2, truck: 0.8 });
            this.put(k, this.cursor + rng.range(-3, 3), l, 0, { v, mode: 'cruise' });
          }
          if (rng.chance(0.4)) this.coins(this.cursor - 12, safe, 5, 0);
          if (i % 2 === 0) this.echoRow(this.cursor + 8, rng.int(1, D > 0.4 ? 3 : 2));
          this.cursor += this.gap(r) * closing + 6;
        }
        break;
      }
      case 'statics': {
        for (let i = 0, n = rng.int(3, 4); i < n; i++) {
          const safe = this.walk(0), k = rng.pick<Kind>(d === 'bridge' ? ['container', 'block', 'barrier'] : ['barrier', 'block', 'cones', 'rubble']);
          for (const l of this.others(safe, rng.int(2, D > 0.3 ? 4 : 3))) this.put(k, this.cursor, l, 0);
          if (rng.chance(0.5)) this.coins(this.cursor - 14, safe, 5, 0);
          this.echoRow(this.cursor + this.gap(r) * 0.5, rng.int(1, 3)); this.cursor += this.gap(r);
        }
        break;
      }
      case 'works': { // lanes close from one side until a narrow passage is left
        const left = rng.chance(0.5), len = this.gap(2.6), open = D > 0.45 ? 1 : 2, edge = left ? LANES - 1 : 0;
        for (let q = 0; q < len; q += 13) { const shut = Math.min(LANES - open, 1 + Math.floor(q / 22)); for (let i = 0; i < shut; i++) if (i === shut - 1 || q === 0 || rng.chance(0.25)) this.put(i === shut - 1 ? (q % 26 ? 'cones' : 'barrier') : rng.pick<Kind>(['block', 'rubble', 'cones']), s + q, left ? i : LANES - 1 - i, 0); }
        this.safe[0] = edge; this.coins(s + 45, edge, 9, 0); this.echoRow(s + len * 0.35, 2); this.echoRow(s + len * 0.8, 2); this.cursor += len + this.gap(0.7); break;
      }
      case 'wall': { this.lead(); this.wall(rng.pick(['container', 'rubble', 'bus'] as const)); break; }
      case 'gates': { // present closed, echo closed, present closed
        this.lead(); const beat = this.gap(1.25 - 0.3 * D); this.wall('container', false); this.cursor += beat; for (const l of ALL) this.put('slab', this.cursor, l, 1); this.coins(this.cursor - 6, 2, 3, 0); this.safe[0] = 2;
        if (D > 0.35) { this.cursor += beat; this.wall('rubble', false); } this.lastWall = this.cursor; this.cursor += this.gap(1.2); break;
      }
      case 'ramp': {
        const l = this.walk(0, 1); this.put('ramp', s + 20, l, 0); this.coins(s, l, 3, 0);
        const air = s + 40; for (let i = 0; i < 6; i++) this.put('coin', air + i * 8, l, 0, { y: 2.4 + Math.sin((i + 0.5) / 6 * Math.PI) * 2 });
        const row = s + 20 + this.gap(0.62); for (const q of this.others(l, 4)) if (Math.abs(q - l) > 1 || rng.chance(0.7)) this.put(rng.pick<Kind>(['block', 'barrier']), row, q, 0); this.put('block', row, l, 0);
        this.safe[0] = l; this.echoRow(row, 2); this.cursor = row + this.gap(1.25); break;
      }
      case 'rift': { // a hidden road over the city that exists only in the echo
        this.put('cell', s, 2, 2); const a = s + 85, len = rng.range(270, 330); this.put('rift', a, 2, 1); this.put('deck', a + 16 + len / 2, 2, 1, { hl: len / 2 });
        this.coins(a - 36, 2, 4, 1); let l = 2; for (let q = 24; q < len - 20; q += 8.5) { if (rng.chance(0.2)) l = Math.max(1, Math.min(3, l + rng.pick([-1, 1]))); this.put('coin', a + 16 + q, l, 1, { y: 8 }); }
        // The street below stays busy, at a gentler pace.
        this.cursor = s + 40; while (this.cursor < a + len) { const safe = this.walk(0); for (const q of this.others(safe, rng.int(1, 2))) this.put(rng.pick<Kind>(['block', 'barrier', 'cones']), this.cursor, q, 0); this.cursor += this.gap(r + 0.2); }
        this.cursor = a + 16 + len + this.gap(1.5); this.safe = [2, 2]; break;
      }
      case 'jack': { this.lead(); this.put('tanker', this.cursor + 30, rng.int(1, 3), 0, { v: 24, mode: 'cruise' }); this.lastWall = this.cursor; this.walls++; this.cursor += this.gap(3.4); this.safe[0] = 2; break; }
      case 'cross': { this.crossing(s + 40, rng.chance(0.5) ? 1 : -1); this.echoRow(s + 40, 2); this.cursor += 40 + this.gap(1.4); break; }
      case 'roadblock': {
        this.lead(); const c = this.cursor, full = heat >= 3 || D > 0.5; const open = this.walk(0);
        for (const x of full ? [-6.8, -1.7, 3.4, 7.6] : [-6.8, -3.4, 0, 3.4, 6.8].filter(x => Math.abs(x - laneX(open)) > 1)) this.emit(make('suv', c, x, 0, { hw: full ? 2.45 : 1.6, seed: rng.next(), t: 1 }));
        for (const l of ALL) if (full || l !== open) this.put('spikes', c - 16, l, 0); this.coins(c - 8, 2, 5, 1); this.lastWall = c; this.walls++; this.cursor += this.gap(1.8); this.safe[1] = 2; break;
      }
    }
  }
  /** An energy cell and clear road ahead of anything that demands a shift. */
  private lead() { this.put('cell', this.cursor, this.safe[0], 2); this.cursor += this.gap(1.5); }
  private wall(kind: 'container' | 'rubble' | 'bus', rest = true) {
    const c = this.cursor; if (kind === 'bus') { for (const x of [-5.2, 5.2]) this.emit(make('bus', c, x, 0, { yaw: Math.PI / 2 + this.rng.range(-0.1, 0.1), hl: 1.5, hw: 5, seed: this.rng.next() })); this.emit(make('rubble', c, 0, 0, { hw: 1 })); }
    else for (const l of ALL) this.put(kind, c + this.rng.range(-0.6, 0.6), l, 0, kind === 'container' ? { yaw: this.rng.range(-0.2, 0.2) } : {});
    this.coins(c - 14, 2, 6, 1); this.safe = [2, 2]; this.lastWall = c; this.walls++; if (rest) this.cursor += this.gap(1.7);
  }
  /** A truck that runs the junction. It reaches the road exactly when the player does, leaving one side open. */
  private crossing(s: number, dir: 1 | -1) { this.emit(make(this.rng.chance(0.5) ? 'bus' : 'truck', s, -dir * 40, 0, { yaw: dir * Math.PI / 2, mode: 'cross', hl: 1.4, hw: 5.7, seed: this.rng.next(), vx: 0, t: -dir * 5.4 })); this.safe[0] = dir > 0 ? 4 : 0; this.coins(s - 20, this.safe[0], 4, 0); }
  /** Clear run-up to the fork, with something in each bore to choose between. */
  private approach(fork: number, room: number) { if (room > 110) this.coins(fork - room + 30, this.walk(0), 6, 2); }
  private tunnel(s0: number, s1: number) {
    this.emit(make('divider', (s0 + s1) / 2 - 15, 0, 2, { hl: (s1 - s0) / 2 - 15, lane: 2 }));
    for (const [a, b] of [[0, 1], [3, 4]]) { let l = this.rng.chance(0.5) ? a : b; for (let q = 70; q < s1 - s0 - 50; q += this.gap(1.15)) { this.put(this.rng.pick<Kind>(['cones', 'barrier', 'block']), s0 + q, l === a ? b : a, 0); this.put('pod', s0 + q + this.gap(0.5), this.rng.chance(0.5) ? a : b, 1); this.coins(s0 + q - 14, l, 4, 2); if (this.rng.chance(0.6)) l = l === a ? b : a; } }
    this.safe = [2, 2];
  }
}
