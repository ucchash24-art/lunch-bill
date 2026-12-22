import * as THREE from 'three';
import type { Player } from '../player/player';
import type { Sea } from '../world/waves';

export type Shot = 'chase' | 'hero' | 'menu' | 'boss' | 'wipeout';
const pos = new THREE.Vector3(), look = new THREE.Vector3();

/** Chase camera with spring follow, plus the cinematic shots. */
export class CameraRig {
  shot: Shot = 'chase'; private blend = 1; private fromPos = new THREE.Vector3(); private fromLook = new THREE.Vector3();
  private p = new THREE.Vector3(0, 4, 9); private l = new THREE.Vector3(0, 1, -14);
  private y = 0; private x = 0; private roll = 0; private fov = 68; private shake = 0; private t = 0; private rate = 1;
  private px = 0; private pv = 0; private wide = 0; private lookX = 0;
  shakeScale = 1; target = new THREE.Vector3(0, 20, -90); orbit = 0;
  constructor(readonly cam: THREE.PerspectiveCamera) {}
  kick(a: number) { this.shake = Math.min(1.6, Math.max(this.shake, a)); }
  /** Impulse: knocks the camera back (m/s) and snaps the lens in (negative) or out, then both spring home */
  punch(back: number, lens: number) { this.pv += back * 9 * this.shakeScale; this.wide += lens * this.shakeScale; }
  to(shot: Shot, seconds = 1) {
    if (shot === this.shot) return;
    this.fromPos.copy(this.p); this.fromLook.copy(this.l); this.shot = shot; this.blend = seconds > 0 ? 0 : 1; this.rate = 1 / Math.max(seconds, 1e-3);
  }
  update(dt: number, pl: Player, sea: Sea, barrel: number) {
    this.t += dt; const t = this.t, e = (r: number) => 1 - Math.exp(-dt * r);
    // height follows loosely so swells roll under the camera; sideways it stays tight so steering reads instantly
    const gap = pl.y - this.y; this.y += gap * e(pl.grounded ? 4.5 + Math.min(6, Math.abs(gap) * 1.6) : 5); this.x += (pl.x - this.x) * e(11); this.lookX += (pl.vx - this.lookX) * e(5);
    for (let i = 0; i < 3; i++) { const h = Math.min(dt, 0.05) / 3; this.pv += (-150 * this.px - 17 * this.pv) * h; this.px += this.pv * h; } this.wide *= Math.exp(-dt * 6);
    const b = pl.boosting ? 1 : 0, portrait = this.cam.aspect < 1 ? 1.5 : 1;
    let fov = 68 + (pl.speed - 30) * 0.4 + this.wide, roll = -pl.carve * 0.095;
    if (this.shot === 'chase') {
      pos.set(this.x * 0.88, this.y + 2.45 - barrel * 0.5, (6.5 + b * 0.7 - barrel * 0.5) * portrait + this.px);
      look.set(this.x * 0.94 + this.lookX * 0.13, this.y * 0.78 + 1.75 + barrel, -16); fov += barrel * 12;
    } else if (this.shot === 'hero') { // in front of the surfer, wave towering behind
      pos.set(this.x + 4.6, this.y * 0.8 + 0.5, -7.2); look.set(this.x - 0.5, this.y + 2.6, 4); fov = 62; roll = 0.07;
    } else if (this.shot === 'menu') {
      const a = Math.sin(t * 0.11) * 0.22 + 0.5; pos.set(Math.sin(a) * 4.6 + 0.9, this.y + 1.15, -Math.cos(a) * 4.6); look.set(-1.5, this.y + 1.95, 3); fov = 56; roll = 0.03;
    } else if (this.shot === 'boss') {
      const a = this.orbit + t * 0.12; pos.set(Math.sin(a) * 26, 7 + this.y, this.target.z + 62); look.copy(this.target); fov = 60;
    } else { pos.set(this.x * 0.6, this.y + 5.5, 12); look.set(this.x, this.y + 0.4, -3); fov = 74; }
    const floor = sea.height(pos.x, pos.z) + 1.05; if (pos.y < floor) pos.y = floor;
    this.blend = Math.min(1, this.blend + dt * this.rate); const k = this.blend * this.blend * (3 - 2 * this.blend);
    if (k < 1) {
      // swing around the surfer instead of cutting through them
      this.p.lerpVectors(this.fromPos, pos, k); this.l.lerpVectors(this.fromLook, look, k);
      const side = Math.sin(k * Math.PI) * 6 * (this.fromPos.z * pos.z < 0 ? 1 : 0); this.p.x += side; this.p.y = Math.max(this.p.y, sea.height(this.p.x, this.p.z) + 1.05);
    } else { this.p.copy(pos); this.l.copy(look); }
    this.shake *= Math.exp(-dt * 3.6);
    const s = this.shake * this.shakeScale + (b * 0.014 + barrel * 0.02) * this.shakeScale, n = (f: number) => Math.sin(t * f) * 0.6 + Math.sin(t * f * 1.73 + 1) * 0.4;
    this.cam.position.set(this.p.x + n(31) * s * 0.45, this.p.y + n(37) * s * 0.4, this.p.z);
    this.cam.up.set(0, 1, 0); this.cam.lookAt(this.l.x + n(23) * s * 0.5, this.l.y + n(29) * s * 0.5, this.l.z);
    this.roll += (roll - this.roll) * e(5); this.cam.rotateZ(this.roll + n(19) * s * 0.03);
    this.fov += (fov - this.fov) * e(7);
    const want = this.cam.aspect < 1 ? this.fov * 1.25 : this.fov;
    if (Math.abs(this.cam.fov - want) > 0.01) { this.cam.fov = want; this.cam.updateProjectionMatrix(); }
  }
}
