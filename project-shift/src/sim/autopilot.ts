import { ECHO, LANES, PRESENT, TUNE, inDim, laneX, type Dim } from './config';
import { isPickup, isSurface } from './entity';
import type { World } from './world';

/** Drives like a decent player. Used by the tests to prove the road is fair, and by the menu to keep the city moving. */
export class Autopilot {
  private wait = 0; log: string[] = [];
  /** `reaction` is the delay between decisions, in seconds. */
  constructor(private w: World, private reaction = 0.12, private horizon = 2.1) {}
  /** Seconds until a lane is blocked in a dimension. */
  clear(lane: number, dim: Dim) {
    const { p, ents } = this.w, x = laneX(lane); let best = 9;
    for (const e of ents) {
      if (e.dead || e.hit || isPickup(e.kind) || isSurface(e.kind) || !inDim(e.mask, dim) || (e.kind === 'police' && e.mode === 'chase')) continue;
      if (p.onDeck && e.y + e.h < p.y) continue;
      const end = e.s + e.hl + TUNE.playerHalfLen - p.s; if (end < -1) continue;
      const closing = Math.max(5, p.v - e.v), t = Math.max(0, (e.s - e.hl - TUNE.playerHalfLen - p.s) / closing);
      const ex = e.mode === 'cross' ? e.t : e.mode === 'jack' ? 0 : e.vx || e.blink ? laneX(e.lane + (e.vx ? 0 : e.blink)) : e.x, hw = e.mode === 'jack' ? 9 : e.hw;
      const hit = (q: number) => Math.abs(q - x) < hw + TUNE.playerHalfWid + 0.1; if (hit(ex) || (e.mode !== 'cross' && hit(e.x))) best = Math.min(best, t);
    }
    return best;
  }
  update(dt: number) {
    const { w } = this, { p } = w; if ((this.wait -= dt) > 0 || w.over) return; this.wait = this.reaction;
    const here = Array.from({ length: LANES }, (_, i) => this.clear(i, p.dim)), now = here[p.lane], fork = w.track.forkAhead(p.s);
    // A lane only counts if the lanes on the way to it are open long enough to cross.
    const reach = (i: number) => { let t = here[i]; const d = Math.sign(i - p.lane); for (let l = p.lane + d, n = 1; d && l !== i + d; l += d, n++) if (here[l] < 0.16 * n + 0.1) t = 0; return t - Math.abs(i - p.lane) * 0.06; };
    let best = p.lane, score = reach(p.lane) + 0.1; for (let i = 0; i < LANES; i++) { let r = reach(i); if (fork && fork.s0 - p.s < 160 && i === 2) r -= 2; if (Math.min(r, this.horizon) > Math.min(score, this.horizon) + 0.05) { best = i; score = r; } }
    const other = (1 - p.dim) as Dim, there = this.clear(p.lane, other), tunnel = w.track.at(p.s).tunnel;
    const canShift = p.cool <= 0 && (p.dim === ECHO || p.energy >= TUNE.shiftCost + 4);
    if (canShift && score < 0.75 && there > Math.max(score + 0.35, 0.6)) { w.shift(); return; }
    if (p.dim === ECHO && canShift && !tunnel && there > 1.6 && (p.energy < 45) && !p.onDeck) { w.shift(); return; }
    if (p.dim === PRESENT && w.calm <= 0 && p.energy > p.energyMax * 0.9 && there > 2 && !tunnel) { w.shift(); return; }
    if (best !== p.lane && now < this.horizon) w.steer(best > p.lane ? 1 : -1);
    else if (now > 2 && p.charge >= 2) w.boost();
    if (score < 0.5 && !canShift) w.brake();
  }
}
