/** Surf physics. Pure logic with no rendering, so it can be unit-tested. */
import type { Sea } from '../world/waves';
import type { Barrel } from '../world/tsunami';

export type Trick = 'spin' | 'flip';
export interface Controls { steer: number; boostHeld: boolean; drag: number | null; jumpHeld?: boolean }
export interface PlayerEvents {
  jump(perfect: boolean): void; land(impact: number, tricks: Trick[], clean: boolean, air: number): void;
  trick(t: Trick): void; dive(): void; boost(): void; surface(): void;
}
export const HALF_WIDTH = 16;
const JUMP = 12.6, TRICK_TIME = 0.46, BUFFER = 0.2, COYOTE = 0.16;
/** Snappy up, a moment of hang at the top, quick down. Letting go early cuts the jump short. */
const gravity = (vy: number, held: boolean) => (Math.abs(vy) < 2.6 ? 17 : vy > 0 ? (held ? 24 : 48) : 34);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Player {
  x = 0; y = 0; vx = 0; vy = 0;
  speed = 30; base = 30;
  grounded = true; airTime = 0; carve = 0;
  boost = 1; boosting = false; private burst = 0;
  dive = 0; private jumpBuffer = 0; private coyote = 0; private launched = false;
  trick: Trick | null = null; trickDir = 1; trickK = 0; done: Trick[] = []; private queued: [Trick, number, number] | null = null;
  slow = 0; invuln = 0; frozen = false;
  surfaceV = 0;
  constructor(private sea: Sea, private barrel: Pick<Barrel, 'inside' | 'wall'>, private ev: Partial<PlayerEvents> = {}) {}

  reset() {
    Object.assign(this, { x: 0, vx: 0, vy: 0, speed: 30, base: 30, grounded: true, airTime: 0, carve: 0, boost: 1, boosting: false, burst: 0,
      dive: 0, jumpBuffer: 0, coyote: 0, launched: false, trick: null, trickK: 0, done: [], queued: null, slow: 0, invuln: 0, frozen: false, surfaceV: 0 });
    this.y = this.surface(0);
  }
  surface(x = this.x) { return this.sea.ride(x) + this.barrel.wall(x); }
  get diving() { return this.dive > 0.1 && this.dive < 0.84; }

  jump() { this.jumpBuffer = BUFFER; }
  duck() {
    if (!this.grounded) { this.vy = Math.min(this.vy, -28); return; }
    if (this.dive <= 0.2) { if (this.dive <= 0) this.ev.dive?.(); this.dive = 0.92; }
  }
  /** Touch boost: a fixed burst instead of a held key */
  boostBurst() { if (this.boost > 0.12) this.burst = 1.2; }
  /** On the water a trick press pops a jump first; mid-trick it queues the next one */
  doTrick(t: Trick, dir = 1) {
    if (this.grounded) this.jump();
    this.queued = [t, dir, 0.3]; this.nextTrick();
  }
  private nextTrick() {
    if (!this.queued || this.trick || this.grounded || this.airTime < 0.04) return;
    [this.trick, this.trickDir] = this.queued; this.queued = null; this.trickK = 0; this.ev.trick?.(this.trick);
  }
  launch(vy: number) { this.vy = Math.max(this.vy, vy); this.grounded = false; this.dive = 0; this.airTime = 0; this.coyote = 0; this.jumpBuffer = 0; this.launched = true; }

  update(dt: number, c: Controls) {
    if (this.frozen) return;
    this.invuln = Math.max(0, this.invuln - dt); this.slow = Math.max(0, this.slow - dt);
    const was = this.boosting; this.burst = Math.max(0, this.burst - dt);
    this.boosting = (c.boostHeld || this.burst > 0) && this.boost > (was ? 0 : 0.06) && this.slow === 0;
    if (this.boosting) { this.boost = Math.max(0, this.boost - dt * 0.3); if (!was) this.ev.boost?.(); } else this.boost = Math.min(1, this.boost + dt * 0.07);
    const want = this.base * (this.boosting ? 1.5 : 1) * (this.slow > 0 ? 0.74 : 1);
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (this.boosting ? 5 : 2.4)));
    // steering: velocity chases the input, quickest when reversing or straightening up
    const lim = this.barrel.inside > 0.3 ? 10.5 : HALF_WIDTH, top = 20 + this.base * 0.1;
    let target: number, grip: number;
    if (c.drag !== null) { target = clamp((c.drag - this.x) * 9, -top * 1.7, top * 1.7); grip = this.grounded ? 22 : 14; }
    else { target = c.steer * top; grip = c.steer === 0 ? 8 : target * this.vx < 0 ? 15 : 10.5; if (!this.grounded) grip *= 0.6; }
    const room = lim - Math.abs(this.x); if (target * this.x > 0) target *= clamp(room / 2.5, 0, 1); // ease into the edge instead of hitting it
    this.vx += (target - this.vx) * (1 - Math.exp(-dt * grip)); this.x += this.vx * dt;
    if (Math.abs(this.x) > lim) this.x += (Math.sign(this.x) * lim - this.x) * (1 - Math.exp(-dt * 10));
    this.carve += ((this.grounded ? clamp(this.vx / top, -1.2, 1.2) : 0) - this.carve) * (1 - Math.exp(-dt * 12));
    // vertical
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt); this.coyote = Math.max(0, this.coyote - dt);
    if (this.dive > 0) { this.dive -= dt; if (this.dive <= 0) { this.dive = 0; this.ev.surface?.(); } }
    if (this.queued && !this.trick && (this.queued[2] -= dt) <= 0) this.queued = null;
    const h = this.surface();
    if (this.grounded) {
      const vs = clamp((h - this.y) / Math.max(dt, 1e-4), -30, 30), fall = this.y + this.vy * dt - 14 * dt * dt;
      this.coyote = COYOTE;
      if (fall > h + 0.02 && this.vy > 6.5 && this.dive === 0) { this.grounded = false; this.launched = true; this.airTime = 0; this.y = fall; }
      else { this.y = h; this.vy += (vs - this.vy) * (1 - Math.exp(-dt * 26)); this.surfaceV = this.vy; }
    } else {
      this.airTime += dt; this.vy -= gravity(this.vy, this.launched || c.jumpHeld !== false) * dt; this.y += this.vy * dt;
      if (this.y <= h && (this.airTime > 0.08 || this.vy < 0)) this.land(h); else this.nextTrick();
    }
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      const lift = Math.max(0, this.surfaceV), perfect = lift > 5;
      this.dive = 0; this.vy = Math.min(9, lift * 0.75) + JUMP; this.grounded = false; this.launched = false; this.airTime = 0; this.jumpBuffer = 0; this.coyote = 0;
      this.y = Math.max(this.y, h) + 0.05; this.ev.jump?.(perfect);
    }
    if (this.trick) { this.trickK += dt / TRICK_TIME; if (this.trickK >= 1) { this.done.push(this.trick); this.trick = null; this.trickK = 0; this.nextTrick(); } }
  }
  private land(h: number) {
    // forgive a trick that is past its midpoint: the pose snaps through the rest
    if (this.trick && this.trickK > 0.58) { this.done.push(this.trick); this.trick = null; }
    const clean = !this.trick, impact = Math.max(0, this.surfaceV * 0.3 - this.vy), tricks = this.done, air = this.airTime;
    this.trick = null; this.trickK = 0; this.done = []; this.queued = null; this.grounded = true; this.y = h; this.vy = 0; this.coyote = COYOTE;
    this.ev.land?.(impact, tricks, clean, air);
  }
}
