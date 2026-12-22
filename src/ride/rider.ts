import * as THREE from 'three';
import { HEIGHT, makeFrame, ss, type Sea } from '../sea/sea';

export interface Controls { steer: number; stall: number }
export type Event = { k: 'launch' | 'land' | 'barrelIn' | 'barrelOut' | 'wave' | 'open'; v: number };
const clamp = THREE.MathUtils.clamp, ease = (r: number, dt: number) => 1 - Math.exp(-r * dt);
const F = new THREE.Vector3(), R = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);

/**
 * The surfer's motion. Position is held on the skin of the sea (`u` across, z = 0), so the same rules work on open swell,
 * on a vertical face and inside the barrel. Heading 0 points along the wave; negative climbs the face, positive drops down it.
 */
export class Rider {
  u = 0; heading = 0; speed = 9.5; steer = 0; turn = 0; stall = 0;
  air = false; y = 0; vy = 0; airTime = 0; spin = 0; private landU = 0; private spinTo = 0;
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion(); readonly fwd = new THREE.Vector3(0, 0, -1); readonly frame = makeFrame();
  barrel = 0; barrelTime = 0; private inside = false; private hopAt = -9; private was = false; private since = 9;
  /** 0..1: rises with linked turns, barrels and airs, ebbs slowly */
  flow = 0;
  events: Event[] = [];
  constructor(readonly sea: Sea) { this.reset(); }
  /** Settles the board on the water at once */
  reset() { this.place(0); this.quat.copy(Q); }
  /** Position on the wave in wave heights: -0.25 is the lip, 0.5 mid-face, 2 the flats */
  get q() { return (this.u - this.sea.offset) / HEIGHT; }
  shift(d: number) { this.u += d; this.landU += d; this.pos.x += d; }
  hop() { this.hopAt = this.sea.time; }
  step(dt: number, c: Controls) {
    const sea = this.sea, w = sea.amp, st = sea.stage(0) * w, deep = ss(1.35, 2, st), low = ss(1.05, 1.5, st);
    // hands are smoothed so taps become curves, never jerks
    this.steer += (clamp(c.steer, -1, 1) - this.steer) * ease(5.5, dt); this.stall += (c.stall - this.stall) * ease(4, dt);
    const s = this.steer, hold = Math.min(1, Math.abs(s) * 1.35), q = this.q;
    const line = THREE.MathUtils.lerp(0.66, 0.84, deep), trim = clamp((line - q) * 0.95, -0.5, 0.6) * ss(0.15, 0.8, w), reach = THREE.MathUtils.lerp(0.75, 1.18, w) * (1 - 0.5 * deep);
    if (!this.air) {
      const was = this.heading; this.heading += (THREE.MathUtils.lerp(trim, s * reach, hold) - this.heading) * ease(2.5, dt); this.turn += ((this.heading - was) / Math.max(dt, 1e-4) - this.turn) * ease(12, dt);
      const f = sea.frame(this.u, 0, this.frame), sin = Math.sin(this.heading), cos = Math.cos(this.heading), rise = f.across.y * sin - f.along.y * cos;
      const cruise = THREE.MathUtils.lerp(10, 12.2, w) + this.flow * 1.8 - this.stall * 3.6;
      this.speed = clamp(this.speed + (-9.8 * THREE.MathUtils.lerp(0.85, 0.5, w) * rise + (cruise - this.speed) * 0.42 + Math.min(1.6, Math.abs(this.turn)) * 0.9) * dt, 6, 19);
      let du = (this.speed * sin) / f.stretch;
      if (w > 0.5) { // the lip and the flats are soft walls
        const top = THREE.MathUtils.lerp(-0.14, 0.36, low); if (du < 0) { if (this.canLaunch(st, q)) { this.launch(this.speed * -sin * 0.6, 0.38); this.advance(dt, cos); return; } du *= ss(top - 0.06, top + 0.14, q); if (q < top) du = (top - q) * HEIGHT * 1.4; } else du *= 1 - ss(THREE.MathUtils.lerp(1.9, 0.95, deep), THREE.MathUtils.lerp(2.9, 1.3, deep), q);
        if (deep > 0 && q > 1.05) du -= (q - 1.05) * HEIGHT * 1.6 * deep;
      }
      this.u += du * dt;
      if (sea.time - this.hopAt < 0.18 && deep < 0.4) { this.hopAt = -9; const lift = Math.max(0, this.speed * rise * 0.7); this.launch(3.9 + lift, null); }
      this.advance(dt, cos);
    } else {
      this.airTime += dt; this.vy -= 7.4 * dt; this.y += this.vy * dt; this.u += (this.landU - this.u) * ease(1.25, dt);
      if (Math.abs(c.steer) > 0.45 && this.airTime < 0.7 && this.airTime > 0.12 && !this.spinTo && this.vy > 2.4) this.spinTo = Math.sign(c.steer) * Math.PI * 2;
      this.spin += (this.spinTo - this.spin) * ease(3.1, dt); this.heading += (0.25 - this.heading) * ease(1.5, dt); this.turn *= Math.exp(-3 * dt); this.advance(dt, 0.95);
      const g = sea.frame(this.u, 0, this.frame).p.y; if (this.y <= g && this.vy < 0) { this.events.push({ k: 'land', v: -this.vy }); this.flow = Math.min(1, this.flow + Math.min(0.25, this.airTime * 0.12)); this.air = false; this.spin = this.spinTo = 0; }
    }
    const inB = !this.air && st > 1.72 && w > 0.8; this.barrel += ((inB ? 1 : 0) - this.barrel) * ease(2.5, dt);
    if (inB) this.barrelTime += dt; if (inB && !this.inside) { this.inside = true; this.barrelTime = 0; this.events.push({ k: 'barrelIn', v: 0 }); } else if (!inB && this.inside && st < 1.55) { this.inside = false; this.events.push({ k: 'barrelOut', v: this.barrelTime }); }
    this.flow = clamp(this.flow + ((inB ? 0.055 : 0) + Math.min(1.2, Math.abs(this.turn)) * 0.035 - 0.012) * dt, 0, 1);
    this.place(dt);
  }
  private canLaunch(st: number, q: number) { return st < 1.2 && q < -0.02 && this.heading < -0.45 && this.speed > 8.5 && this.steer < -0.4; }
  private launch(vy: number, landQ: number | null) { const p = this.sea.point(this.u, 0, this.pos); this.air = true; this.airTime = 0; this.y = p.y + 0.05; this.vy = Math.max(3.4, vy); this.landU = landQ === null ? this.u : this.sea.offset + landQ * HEIGHT; this.spin = this.spinTo = 0; this.events.push({ k: 'launch', v: this.vy }); }
  private advance(dt: number, cos: number) { this.sea.dist += this.speed * cos * dt; }
  /** Metres per second along the wave */
  get along() { return this.speed * Math.cos(this.heading); }
  place(dt: number) {
    const f = this.sea.frame(this.u, 0, this.frame); this.pos.copy(f.p); if (this.air) this.pos.y = Math.max(this.y, f.p.y);
    const n = this.air ? R.copy(f.n).lerp(Y, 0.65).normalize().clone() : f.n, a = this.heading;
    F.copy(f.along).multiplyScalar(-Math.cos(a)).addScaledVector(f.across, Math.sin(a)); if (this.air) F.y = clamp(this.vy * 0.055, -0.4, 0.5); F.addScaledVector(n, -F.dot(n)).normalize(); this.fwd.copy(F);
    R.crossVectors(F, n); Q.setFromRotationMatrix(M.makeBasis(R, n, F.clone().negate())); if (!dt) return; if (this.air !== this.was) { this.was = this.air; this.since = 0; } this.since += dt; const rate = THREE.MathUtils.lerp(2, this.air ? 5 : 11, ss(0, 0.6, this.since)), gap = this.quat.angleTo(Q); this.quat.rotateTowards(Q, Math.min(gap * ease(rate, dt), 4.2 * dt));
  }
}
