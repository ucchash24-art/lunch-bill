import { Rng } from './rng';
import type { District } from './config';

export interface Segment { s0: number; s1: number; tunnel: boolean; district: District; /** choice offered by the fork at the mouth of a tunnel */ left?: District; right?: District }
export const TUNNEL = 340;

/** The city is a small graph: each district leads through a forked tunnel to either of the other two. */
export class Track {
  segments: Segment[] = [];
  private p: number[];
  constructor(private rng: Rng, first: District = 'cliff') {
    this.p = Array.from({ length: 6 }, () => rng.range(0, 6.28));
    this.open(0, first, 1500);
  }
  private open(s0: number, district: District, len: number) {
    const others = (['town', 'cliff', 'bridge'] as District[]).filter(d => d !== district);
    if (this.rng.chance(0.5)) others.reverse();
    const s1 = s0 + len;
    this.segments.push({ s0, s1, tunnel: false, district }, { s0: s1, s1: s1 + TUNNEL, tunnel: true, district, left: others[0], right: others[1] });
  }
  /** Commit to a bore: the road beyond the tunnel now exists. */
  choose(tunnel: Segment, side: 'left' | 'right'): District {
    const d = tunnel[side]!; tunnel.left = tunnel.right = undefined;
    this.open(tunnel.s1, d, 1500 + 100 * this.rng.int(0, 5)); return d;
  }
  /** How far the road is known. */
  get end() { return this.segments[this.segments.length - 1].s1; }
  at(s: number): Segment { for (let i = this.segments.length - 1; i >= 0; i--) if (s >= this.segments[i].s0) return this.segments[i]; return this.segments[0]; }
  forkAhead(s: number) { return this.segments.find(g => g.tunnel && g.left && g.s0 > s); }
  trim(s: number) { while (this.segments[0].s1 < s) this.segments.shift(); }
  /** Curvature of the road, positive to the right. Purely visual, with a gentle pull on the car. */
  curve(s: number) { const p = this.p, e = Math.min(1, s / 300); return e * (Math.sin(s / 310 + p[0]) * 0.55 + Math.sin(s / 173 + p[1]) * 0.45) * (0.55 + 0.45 * Math.sin(s / 900 + p[2])); }
  hill(s: number) { const p = this.p, e = Math.min(1, s / 300); return e * (Math.sin(s / 260 + p[3]) * 0.6 + Math.sin(s / 141 + p[4]) * 0.4); }
}
