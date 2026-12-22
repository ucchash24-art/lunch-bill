import * as THREE from 'three';
import { ss, type Sea } from '../sea/sea';
import { profile } from '../sea/profile';
import type { Rider } from './rider';

const V = () => new THREE.Vector3(), up = V(), want = V(), aim = V(), p = V(), eye = V();
/** Critically damped spring: starts and stops gently, never overshoots, never jerks */
class Glide {
  readonly x = V(); readonly v = V();
  to(t: THREE.Vector3, f: number, fy: number, dt: number) { for (const [k, w] of [['x', f], ['y', fy], ['z', f]] as const) { const e = Math.exp(-w * dt), d = this.x[k] - t[k], c = (this.v[k] + w * d) * dt; this.v[k] = (this.v[k] - w * c) * e; this.x[k] = t[k] + (d + c) * e; } return this.x; }
  set(t: THREE.Vector3) { this.x.copy(t); this.v.set(0, 0, 0); }
}
/** A patient camera operator: heavy, damped, always leaving room for the horizon. */
export class RideCamera {
  /** true while the title is up: filmed from ahead, looking back into the wave */
  cine = false; shot = 0; portrait = 0; fov = 56; private body = new Glide(); private look = new Glide(); private tube = 0; private goal = V(); private px = 0; private vx = 0; private roll = 0; private kick = 0; private ready = false; private t = 0;
  /** People who ask their device for less motion get a level, steady horizon */
  private steady = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
  constructor(private cam: THREE.PerspectiveCamera, private sea: Sea) {}
  shift(d: number) { this.body.x.x += d; this.look.x.x += d; this.goal.x += d; this.px += d; }
  snap() { this.ready = false; } bump(v: number) { this.kick = Math.min(0.4, this.kick + v); }
  /** Height of the water under a point, ignoring anything hanging overhead */
  private floor(x: number, y: number, z: number) {
    const s = this.sea; let best = -9, ax = 0, ay = 0;
    for (let i = -24; i <= 24; i++) { s.point(x + i * 0.6, z, p); if (i > -24 && (ax - x) * (p.x - x) <= 0 && ax !== p.x) { const h = ay + ((p.y - ay) * (x - ax)) / (p.x - ax); if (h < y + 1.6) best = Math.max(best, h); } ax = p.x; ay = p.y; } return best;
  }
  update(dt: number, r: Rider) {
    this.t += dt; const s = this.sea, w = s.amp, e = (k: number) => (this.ready ? 1 - Math.exp(-k * dt) : 1), at = this.body.x;
    this.shot += ((this.cine ? 1 : 0) - this.shot) * (1 - Math.exp(-dt * 0.9));
    // slip under the lip before it comes down, and stay there until it has cleared
    const under = w > 0.8 && !r.air ? Math.max(r.barrel, ss(1.12, 1.5, s.stage(6.9))) : 0; this.tube += (under - this.tube) * e(3.2); const b = this.tube;
    const back = 6.9 - 2.5 * b + this.portrait * 3.4, h = s.height(back);
    // open sea: behind and above. On the wave: out over the trough, looking along the wall. In the barrel: down its middle
    want.set(r.pos.x + w * (2.7 - 0.6 * r.steer) - Math.sin(r.heading) * 2.4 * (1 - w), r.pos.y + 2.15 - 0.35 * w, back);
    if (b > 0.01) { const st = Math.min(3, s.stage(back)), wall = profile(0.6, st)[0] + 0.6, lip = profile(-0.25, st)[0] - 0.25; aim.set(s.offset + (wall + Math.max(wall + 0.5, lip)) * 0.5 * h, 0.36 * h, back); want.lerp(aim, ss(0, 0.9, b)); }
    want.y = Math.max(want.y, this.floor(want.x, Math.max(want.y, at.y), back) + 0.7);
    aim.set(r.pos.x + w * (0.7 - r.heading * 1.1) * (1 - 0.6 * b), r.pos.y + 1.15 + 0.25 * w * (1 - b) - 0.25 * b, -7); if (r.air) aim.y -= Math.min(1.4, (r.pos.y - r.frame.p.y) * 0.3);
    // lead the surfer by the distance the springs trail behind, so fast drops stay framed
    if (!this.ready) this.px = r.pos.x; if (dt > 0) this.vx += ((r.pos.x - this.px) / dt - this.vx) * e(5); this.px = r.pos.x; const tight = 0.62 + 0.3 * Math.min(1, this.portrait * 2); want.x += this.vx * 0.3 * (1 - b); aim.x += this.vx * 0.32 * tight; aim.x += (r.pos.x - aim.x) * 0.55 * Math.min(1, this.portrait * 2);
    if (this.ready) { this.body.to(this.goal.lerp(want, e(6.5)), 4.8, 5.6, dt); this.look.to(aim, 6.5, 6.5, dt); } else { this.goal.copy(want); this.body.set(want); this.look.set(aim); }
    this.kick *= Math.exp(-dt * 4); this.roll += (-r.turn * 0.05 - r.heading * 0.035 - this.roll) * e(1.8);
    const c = this.cam, k = 0.012 * this.steady, sway = this.steady * this.kick * Math.sin(this.t * 17) * 0.12, m = this.shot * this.shot * (3 - 2 * this.shot); eye.copy(at); eye.x += Math.sin(this.t * 1.3) * k; eye.y += Math.sin(this.t * 1.9 + 1) * k + sway; aim.copy(this.look.x);
    if (this.shot > 0.002) {
      const a = this.t * 0.11; want.set(r.pos.x + 9.5 + Math.sin(a) * 1.6, 2.6 + 0.5 * Math.sin(a * 1.7), -12.5 - this.portrait * 5); want.y = Math.max(want.y, s.point(want.x, want.z, p).y + 1.1); eye.lerp(want, m);
      up.set(r.pos.x - 0.6 + this.portrait * 1.5, r.pos.y + 1.5 - this.portrait * 2, 3).lerp(p.copy(r.pos).setY(r.pos.y + 0.9), 1 - Math.abs(2 * m - 1)); aim.lerp(up, ss(0, 0.45, m));
    }
    // whatever happens, turn far enough to keep the surfer in frame (matters most on an upright phone)
    const yaw = Math.atan2(aim.x - eye.x, eye.z - aim.z), to = Math.atan2(r.pos.x - eye.x, eye.z - r.pos.z), lim = Math.atan(Math.tan((c.fov * Math.PI) / 360) * c.aspect) * 0.6, off = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)), over = Math.sign(off) * Math.max(0, Math.abs(off) - lim);
    if (over && m < 0.01) { const l = Math.hypot(aim.x - eye.x, aim.z - eye.z), n = yaw + over; aim.x = eye.x + Math.sin(n) * l; aim.z = eye.z - Math.cos(n) * l; }
    const roll = this.roll * (1 - m) * this.steady; c.position.copy(eye); c.up.set(Math.sin(roll), Math.cos(roll), 0); c.lookAt(aim);
    this.fov += (56 + (r.speed - 9) * 0.75 + b * 9 + this.portrait * 24 - this.fov) * e(1.4); if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); } this.ready = true;
  }
}
