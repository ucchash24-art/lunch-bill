/** Surf physics. Pure logic with no rendering, so it can be unit-tested. */
import type { Sea } from '../world/waves';
import type { Barrel } from '../world/tsunami';

export type Trick = 'spin' | 'flip';
export interface Controls { steer: number; boostHeld: boolean; drag: number | null }
export interface PlayerEvents {
  jump(perfect: boolean): void; land(impact: number, tricks: Trick[], clean: boolean, air: number): void;
  trick(t: Trick): void; dive(): void; boost(): void; surface(): void;
}
export const HALF_WIDTH = 16;
const G = 25, JUMP = 11.5, TRICK_TIME = 0.52;

export class Player {
  x = 0; y = 0; vx = 0; vy = 0;
  speed = 30; base = 30;
  grounded = true; airTime = 0; carve = 0;
  boost = 1; boosting = false; private burst = 0;
  dive = 0; private jumpBuffer = 0; private coyote = 0;
  trick: Trick | null = null; trickDir = 1; trickK = 0; done: Trick[] = [];
  slow = 0; invuln = 0; frozen = false;
  surfaceV = 0;
  constructor(private sea: Sea, private barrel: Pick<Barrel, 'inside' | 'wall'>, private ev: Partial<PlayerEvents> = {}) {}

  reset() {
    Object.assign(this, { x: 0, vx: 0, vy: 0, speed: 30, base: 30, grounded: true, airTime: 0, carve: 0, boost: 1, boosting: false, burst: 0,
      dive: 0, jumpBuffer: 0, coyote: 0, trick: null, trickK: 0, done: [], slow: 0, invuln: 0, frozen: false, surfaceV: 0 });
    this.y = this.surface(0);
  }
  surface(x = this.x) { return this.sea.height(x, 0) + this.barrel.wall(x); }
  get diving() { return this.dive > 0.12 && this.dive < 0.85; }

  jump() { this.jumpBuffer = 0.14; }
  duck() {
    if (!this.grounded) { this.vy = Math.min(this.vy, -26); return; }
    if (this.dive <= 0) { this.dive = 0.95; this.ev.dive?.(); }
  }
  /** Touch boost: a fixed burst instead of a held key */
  boostBurst() { if (this.boost > 0.18) this.burst = 1.1; }
  doTrick(t: Trick, dir = 1) {
    if (this.grounded || this.trick || this.airTime < 0.06) return;
    this.trick = t; this.trickDir = dir; this.trickK = 0; this.ev.trick?.(t);
  }
  launch(vy: number) { this.vy = Math.max(this.vy, vy); this.grounded = false; this.dive = 0; this.airTime = 0; this.coyote = 0; this.jumpBuffer = 0; }

  update(dt: number, c: Controls) {
    if (this.frozen) return;
    this.invuln = Math.max(0, this.invuln - dt); this.slow = Math.max(0, this.slow - dt);
    // boost and speed
    const was = this.boosting; this.burst = Math.max(0, this.burst - dt);
    this.boosting = (c.boostHeld || this.burst > 0) && this.boost > 0 && this.slow === 0;
    if (this.boosting) { this.boost = Math.max(0, this.boost - dt * 0.34); if (!was) this.ev.boost?.(); } else this.boost = Math.min(1, this.boost + dt * 0.045);
    const want = this.base * (this.boosting ? 1.5 : 1) * (this.slow > 0 ? 0.72 : 1);
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (this.boosting ? 4.5 : 2)));
    // steering
    let steer = c.steer;
    const lim = this.barrel.inside > 0.3 ? 10.5 : HALF_WIDTH;
    if (c.drag !== null) steer = Math.max(-1, Math.min(1, (c.drag - this.x) / 2.6));
    const top = 17 + this.base * 0.12, grip = this.grounded ? 6.5 : 3.6;
    this.vx += (steer * top - this.vx) * (1 - Math.exp(-dt * grip));
    this.x += this.vx * dt;
    if (Math.abs(this.x) > lim) { const over = Math.abs(this.x) - lim; this.x -= Math.sign(this.x) * over * Math.min(1, dt * 12); if (this.x * this.vx > 0) this.vx *= Math.exp(-dt * 14); }
    this.carve += ((this.grounded ? this.vx / top : 0) - this.carve) * (1 - Math.exp(-dt * 9));
    // vertical
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt); this.coyote = Math.max(0, this.coyote - dt);
    if (this.dive > 0) { this.dive -= dt; if (this.dive <= 0) { this.dive = 0; this.ev.surface?.(); } }
    const h = this.surface();
    if (this.grounded) {
      const vs = Math.max(-30, Math.min(30, (h - this.y) / Math.max(dt, 1e-4))), fall = this.y + this.vy * dt - 0.5 * G * dt * dt;
      this.coyote = 0.12;
      if (fall > h + 0.015 && this.vy > 5.2 && this.dive === 0) { this.grounded = false; this.airTime = 0; this.y = fall; this.vy -= G * dt; }
      else { this.y = h; this.vy += (vs - this.vy) * Math.min(1, dt * 30); this.surfaceV = this.vy; }
    } else {
      this.airTime += dt; this.vy -= G * dt; this.y += this.vy * dt;
      if (this.y <= h && this.airTime > 0.05) this.land(h);
    }
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      const lift = Math.max(0, this.surfaceV), perfect = lift > 4.6;
      this.dive = 0; this.vy = lift * 0.85 + JUMP; this.grounded = false; this.airTime = 0; this.jumpBuffer = 0; this.coyote = 0;
      this.y = Math.max(this.y, h) + 0.05; this.ev.jump?.(perfect);
    }
    if (this.trick) { this.trickK += dt / TRICK_TIME; if (this.trickK >= 1) { this.done.push(this.trick); this.trick = null; this.trickK = 0; } }
  }
  private land(h: number) {
    // forgive a trick that is nearly finished
    if (this.trick && this.trickK > 0.72) { this.done.push(this.trick); this.trick = null; }
    const clean = !this.trick, impact = this.surfaceV - this.vy, tricks = this.done, air = this.airTime;
    this.trick = null; this.trickK = 0; this.done = []; this.grounded = true; this.y = h; this.vy = 0; this.coyote = 0.12;
    this.ev.land?.(impact, tricks, clean, air);
  }
}
