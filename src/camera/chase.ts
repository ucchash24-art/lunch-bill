/**
 * Third-person flight camera. The rig is rigidly anchored to the player (no positional rubber-banding,
 * which is what causes most motion sickness) and only its *orientation* is smoothed. Lock-on blends the
 * view toward the target so both fighters stay framed.
 */
import * as THREE from 'three';
import { clamp, damp, wrap, type V3 } from '../core/math';
import type { CollisionField } from '../arenas/sdf';

export interface CamOpts { shake: number; motion: number; fov: number; invert: boolean }
export interface CamSubject { pos: V3; vel: V3; yaw: number; pitch: number; spd: number; boosting: boolean }
export type Cine = (t: number, out: { pos: THREE.Vector3; look: THREE.Vector3; fov: number; roll: number }) => void;

/** the lens never comes closer to a surface than this, or the near plane would cut it open */
const CLEAR = 0.45;
/** fastest the view may swing, radians per second */
const MAX_TURN = 9;
export class ChaseCam {
  cam = new THREE.PerspectiveCamera(70, 1, 0.3, 1400); yaw = 0; pitch = 0; opts: CamOpts = { shake: 0.7, motion: 0.8, fov: 72, invert: false };
  private turn = 0; private trauma = 0; private kick = new THREE.Vector3(); private punch = 0; private roll = 0; private lag = new THREE.Vector3(); private dist = 10; private t = 0; private lookYaw = 0; private lookPitch = 0; private cineT = 0; private cine: Cine | null = null; private cineW = 0; private frame = 0;
  private o = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 60, roll: 0 }; private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private m = new THREE.Matrix4();
  /** how close the camera had to come to the fighter; the view fades them so they never fill the screen */ near = 10; private v = new THREE.Vector3();
  /** hard cut: used on respawn, where easing round would whip the view across the arena */
  snap(yaw: number, pitch = 0): void { this.dist = 6; this.turn = 0; this.kick.set(0, 0, 0); this.yaw = this.lookYaw = yaw; this.pitch = this.lookPitch = pitch; this.lag.set(0, 0, 0); this.roll = 0; }
  shake(n: number): void { this.trauma = Math.min(1, this.trauma + n); }
  /** directional impulse, so hits read as coming from somewhere */
  push(d: V3, n: number): void { this.kick.x += d.x * n; this.kick.y += d.y * n; this.kick.z += d.z * n; }
  zoom(n: number): void { this.punch = clamp(this.punch + n, -14, 14); }
  play(c: Cine | null): void { this.cine = c; this.cineT = 0; if (c) this.cineW = 1; }
  get cinematic(): boolean { return this.cine !== null; }

  update(dt: number, s: CamSubject, lock: V3 | null, big: number, field: CollisionField, aspect: number): void {
    this.t += dt; const c = this.cam, o = this.opts; c.aspect = aspect;
    const portrait = aspect < 0.9 ? 14 : 0, z = clamp((s.spd - 25) / 24, 0, 1);
    // ---- orientation
    let ty = s.yaw, tp = clamp(s.pitch * 0.78, -1.15, 1.05), ld = 0;
    if (lock) { const dx = lock.x - s.pos.x, dy = lock.y - s.pos.y, dz = lock.z - s.pos.z; ld = Math.hypot(dx, dy, dz); const w = clamp((ld - 2 - big) / 7, 0, 1); ty = s.yaw + wrap(Math.atan2(dx, -dz) - s.yaw) * w; tp = clamp(Math.atan2(dy, Math.hypot(dx, dz)) * 0.86, -1.1, 1.0) * w + tp * (1 - w); }
    this.frame += ((lock ? 1 : 0) - this.frame) * damp(4, dt);
    const err = Math.abs(wrap(ty - this.yaw)), rate = lock ? 6.5 : 5.2 + err * 1.4;
    const pr = this.yaw;
    // capped, and eased up to the cap: a target passing at arm's length must not whip the view round
    const goal = clamp(wrap(ty - this.yaw) * damp(rate, dt) / Math.max(dt, 1e-3), -MAX_TURN, MAX_TURN); this.turn += (goal - this.turn) * (Math.abs(goal) > Math.abs(this.turn) || goal * this.turn < 0 ? damp(26, dt) : 1); this.yaw = wrap(this.yaw + this.turn * dt); this.pitch += (tp - this.pitch) * damp(5.5, dt);
    const yr = wrap(this.yaw - pr) / Math.max(dt, 1e-3); this.roll += (clamp(-yr * 0.055, -0.16, 0.16) * o.motion - this.roll) * damp(5, dt);
    // ---- placement
    const cp = Math.cos(this.pitch), dx = Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(this.yaw) * cp;
    const close = lock ? clamp(1 - (ld - big) / 22, 0, 1) : 0, want = (7.9 + z * 2.4 * o.motion + close * 3.2 + (lock ? big * 0.55 : 0) + (portrait ? 2.5 : 0));
    const side = this.frame * (lock ? 1.9 : 0) + 0; const rx = Math.cos(this.yaw), rz = Math.sin(this.yaw);
    const lg = o.motion, lk = damp(5, dt); this.lag.x += (s.vel.x * 0.022 - this.lag.x) * lk; this.lag.y += (s.vel.y * 0.022 - this.lag.y) * lk; this.lag.z += (s.vel.z * 0.022 - this.lag.z) * lk;
    // the lag is part of the boom, so the wall check below covers it
    let bx = -dx * want + rx * side - this.lag.x * lg, by = -dy * want + 2.35 + close * 0.8 - this.lag.y * lg, bz = -dz * want + rz * side - this.lag.z * lg; const bl = Math.hypot(bx, by, bz); bx /= bl; by /= bl; bz /= bl;
    const free = field.ray(s.pos, { x: bx, y: by, z: bz }, bl + 0.8, 0.45) - 0.35;
    // a fat feeler notices a wall before the thin ray does, so the camera eases in instead of popping
    const soft = Math.max(2.4, Math.min(bl, field.ray(s.pos, { x: bx, y: by, z: bz }, bl + 2.2, 1.9) + 0.6)), d = Math.max(1.1, Math.min(bl, free)), want2 = Math.min(d, Math.max(soft, d * 0.5)); this.dist += (want2 - this.dist) * damp(want2 < this.dist ? 11 : 3.5, dt); if (this.dist > d) this.dist = d;
    c.position.set(s.pos.x + bx * this.dist, s.pos.y + by * this.dist, s.pos.z + bz * this.dist);
    // ---- shake: rotational + directional kick, both scaled by the comfort setting
    this.kick.multiplyScalar(Math.exp(-dt * 11)); this.trauma = Math.max(0, this.trauma - dt * 1.7); this.punch *= Math.exp(-dt * 7); const sh = this.trauma * this.trauma * o.shake; c.position.addScaledVector(this.kick, o.shake); field.resolve(c.position, CLEAR); this.near = c.position.distanceTo(this.v.set(s.pos.x, s.pos.y, s.pos.z));
    const n = (k: number): number => Math.sin(this.t * 31 * k + k * 9) * 0.6 + Math.sin(this.t * 53 * k + k * 4) * 0.4;
    this.lookYaw = this.yaw + (lock ? -0.1 * this.frame * (1 - close) : 0); this.lookPitch = this.pitch - 0.075 - close * 0.06;
    this.e.set(this.lookPitch + n(1.1) * sh * 0.045, -this.lookYaw + n(0.9) * sh * 0.045, this.roll + n(1.3) * sh * 0.05); c.quaternion.setFromEuler(this.e);
    let fov = o.fov + portrait + (z * 13 + (s.boosting ? 4 : 0)) * o.motion + this.punch * o.motion;
    if (this.cine) { this.cineT += dt; this.o.fov = 55; this.o.roll = 0; this.cine(this.cineT, this.o); c.position.copy(this.o.pos); this.m.lookAt(this.o.pos, this.o.look, c.up); c.quaternion.setFromRotationMatrix(this.m); if (this.o.roll) c.rotateZ(this.o.roll); fov = this.o.fov + (aspect < 0.9 ? 18 : 0); if (sh) { c.rotateX(n(1.1) * sh * 0.03); c.rotateZ(n(1.3) * sh * 0.03); } }
    else if (this.cineW > 0) { this.cineW = Math.max(0, this.cineW - dt * 1.7); const k = this.cineW * this.cineW * (3 - 2 * this.cineW); this.m.lookAt(this.o.pos, this.o.look, c.up); this.q.setFromRotationMatrix(this.m); c.position.lerp(this.o.pos, k); c.quaternion.slerp(this.q, k); fov += (this.o.fov - fov) * k; }
    c.fov += (clamp(fov, 40, 112) - c.fov) * (this.cine ? 1 : damp(9, dt)); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
