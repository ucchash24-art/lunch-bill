/** Everything visible about one fighter: rig, thrusters, trail, guard, shields, buffs and reactions. */
import * as THREE from 'three';
import { RunnerRig, type AnimIn } from './animator';
import { palette, patternOf, SKINS, TRAILS } from './skins';
import { BONE } from './rig';
import { sculptMaterial, type ModelLod } from '../engine/model';
import { wrap, dirOf, type V3 } from '../core/math';
import { CRUISE } from '../core/constants';
import { stepOf } from '../combat/actions';
import type { Runner } from '../combat/types';
import type { Particles } from '../effects/particles';
import { PK } from '../effects/particles';
import type { Shape, Shapes } from '../effects/shapes';
import type { Trail, Trails } from '../effects/trails';

export const ALLY = 0x3fa9ff, FOE = 0xff3d7f, SELF = 0xffe27a;
const tmp = new THREE.Vector3(), rt = new THREE.Vector3();
const lin = (c: number, m = 1): THREE.Color => new THREE.Color(c).multiplyScalar(m);

export class RunnerView {
  rig: RunnerRig; mat: ReturnType<typeof sculptMaterial>; accent: THREE.Color; pos = new THREE.Vector3(); shown = true;
  private trail: Trail | null; private wing: [Trail | null, Trail | null] = [null, null]; private guard: Shape | null = null; private aura: Shape | null = null; private shield: Shape | null = null; private flash = 0; private flashC = new THREE.Color(1, 1, 1); private fade = 0; private jet = 0; private yaw: number; private pitch = 0; private ghost = 0; private hitK = 0; private jd = new THREE.Vector3(); private jk = 0; private jt = 0; private size: number;
  constructor(public r: Runner, lods: ModelLod[], rel: 'self' | 'ally' | 'foe', private fx: { p: Particles; s: Shapes; t: Trails }) {
    const id = r.ch.id, sk = SKINS[id]!.find(k => k.id === r.skin) ?? SKINS[id]![0]!; this.mat = sculptMaterial(palette(id, r.skin), rel === 'foe' ? FOE : rel === 'self' ? 0x9fd4ff : ALLY, patternOf(id, r.skin));
    this.mat.u.uRim.value.multiplyScalar(rel === 'foe' ? 1.5 : 0.8); this.accent = lin(sk.acc); this.rig = new RunnerRig(id, lods, this.mat); this.yaw = r.body.yaw; this.size = this.rig.root.scale.x;
    const t = TRAILS.find(k => k.id === r.trail), own = !t || t.id === 'default', c = own ? lin(rel === 'foe' ? FOE : rel === 'self' ? sk.acc : ALLY, 1.1) : lin(t.color, 1.3), c2 = own ? lin(rel === 'foe' ? 0xff9a5f : 0xffffff, 0.5) : lin(t.color2);
    this.trail = fx.t.add(0.34, c, c2, 0.75, t?.kind === 'rainbow'); this.wing = [fx.t.add(0.08, lin(0xffffff, 0.8), lin(0xcfe6ff, 0.6), 0.45), fx.t.add(0.08, lin(0xffffff, 0.8), lin(0xcfe6ff, 0.6), 0.45)];
  }
  hit(c: THREE.Color, n: number): void { this.flash = Math.max(this.flash, n); this.flashC.copy(c); this.hitK = 1; }
  /** Knocks the visible body back along the blow and squashes it. The simulated body is not touched. */
  recoil(d: V3 | undefined, k: number): void { if (k < this.jk) return; this.jk = k; this.jt = 0; if (d) this.jd.set(d.x, d.y, d.z); else this.jd.set(0, 0, 0); }
  private react(real: number): void {
    const root = this.rig.root; this.jt += real; const T = 0.16 + this.jk * 0.12, k = this.jt / T; if (k >= 1 || !this.jk) { if (this.jk) { this.jk = 0; root.scale.setScalar(this.size); } return; }
    // real time on purpose: the body keeps shuddering while the hit freeze holds everything else still
    const e = (1 - k) * (1 - k), sh = Math.sin(this.jt * 170) * e * this.jk * 0.13, q = Math.min(1, this.jt / 0.03) * e * Math.cos(k * 5.5) * this.jk;
    root.position.addScaledVector(this.jd, e * this.jk * 0.5); root.position.x += sh * (1 - Math.abs(this.jd.x)); root.position.y += sh * 0.6 * (1 - Math.abs(this.jd.y)); root.scale.set(this.size * (1 + q * 0.16), this.size * (1 - q * 0.2), this.size * (1 + q * 0.16));
  }
  update(dt: number, alpha: number, cam: THREE.Vector3, lowTier: boolean, rel: 'self' | 'ally' | 'foe', real = dt, near = 9): void {
    const r = this.r, b = r.body, back = (alpha - 1) / 60, dead = !r.alive;
    this.pos.set(b.pos.x + (b.vel.x + b.kb.x) * back, b.pos.y + (b.vel.y + b.kb.y) * back, b.pos.z + (b.vel.z + b.kb.z) * back);
    this.fade = Math.max(0, Math.min(1.05, this.fade + (dead ? dt * 1.5 : -dt * 3))); const cloak = !!r.buffs.cloak; this.ghost += ((cloak ? (rel === 'foe' ? 1.05 : 0.6) : r.phaseT > 0 ? 0.55 : near < 3.4 ? Math.min(0.8, (3.4 - near) * 0.5) : 0) - this.ghost) * Math.min(1, dt * 10);
    const vis = this.fade < 1; this.shown = vis && !(cloak && rel === 'foe' && this.ghost > 0.95); this.rig.root.visible = this.shown;
    if (!vis) { this.fx.t.reset(this.trail); this.drop(); return; }
    this.rig.root.position.copy(this.pos); this.yaw = wrap(this.yaw + wrap(b.yaw - this.yaw) * Math.min(1, dt * 28)); this.pitch += (b.pitch - this.pitch) * Math.min(1, dt * 28);
    const sp = Math.hypot(b.vel.x, b.vel.y, b.vel.z), s = r.st === 'melee' ? stepOf(r) : null, rx = Math.cos(b.yaw), rz = Math.sin(b.yaw), slip = (b.vel.x * rx + b.vel.z * rz) / 10;
    const a: AnimIn = { st: r.st, stT: r.stT, stD: r.stD, step: r.step, wind: s?.wind ?? 0, act: s?.act ?? 0, speed: sp, cruise: CRUISE * r.ch.speed, boosting: b.boosting, guard: r.guard || r.phaseT > 0, evading: b.evT > 0, evX: b.evDir.x * rx + b.evDir.z * rz, yaw: this.yaw, pitch: this.pitch, slip, cast: r.cast, rushing: r.st === 'rush', near: false };
    const d = this.pos.distanceTo(cam); this.rig.setLod(d > (lowTier ? 14 : 48)); if (d < 160 || (Math.random() < 0.5)) this.rig.update(a, Math.min(dt, 0.05));
    this.react(real);
    // material reactions
    const u = this.mat.u; this.flash = Math.max(0, this.flash - Math.max(dt, real * 0.7) * 8); this.hitK = Math.max(0, this.hitK - dt * 5);
    u.uFlash.value.copy(this.flashC).multiplyScalar(this.flash * 1.4); const chg = r.st === 'cast' ? r.stT / Math.max(0.01, r.stD) : 0;
    u.uGlow.value = 0.75 + b.flow * 0.14 + (b.boosting ? 0.6 : 0) + chg * 2.4 + (r.ult >= 100 ? 0.35 + 0.3 * Math.sin(r.stT * 8) : 0); u.uFade.value = Math.max(this.fade, this.ghost * 0.85); u.uTime.value += dt;
    // trail + wing-tip vapour
    const p = this.fx.p, moving = sp > 9 && !cloak; if (this.trail) { this.trail.on = moving; this.trail.w = 0.24 + (b.boosting ? 0.3 : 0) + b.flow * 0.05 + (r.st === 'rush' ? 0.7 : 0); this.trail.fade = b.boosting || r.st === 'rush' ? 1 : 0.62; this.rig.bone(BONE.chest, tmp); if (moving) this.fx.t.push(this.trail, tmp.x, tmp.y, tmp.z); }
    const turn = b.flickAge < 0.4 || Math.abs(wrap(b.tYaw - b.yaw)) > 0.25 || b.boosting; for (const [i, bone] of [BONE.handR, BONE.handL].entries()) { const w = this.wing[i]; if (!w) continue; w.on = turn && moving && d < 90; if (w.on) { this.rig.bone(bone, tmp); this.fx.t.push(w, tmp.x, tmp.y, tmp.z); } }
    // thrusters
    this.jet += dt * (b.boosting ? 85 : moving ? 26 : 9) * (d < 80 ? 1 : 0.25); const f = dirOf(b.yaw, b.pitch);
    while (this.jet > 1) { this.jet--; if (cloak) continue; this.rig.bone(Math.random() < 0.5 ? BONE.footR : BONE.footL, tmp); p.emit({ x: tmp.x, y: tmp.y, z: tmp.z, vx: b.vel.x * 0.4 - f.x * 9 + (Math.random() - 0.5) * 3, vy: b.vel.y * 0.4 - f.y * 9 + (Math.random() - 0.5) * 3, vz: b.vel.z * 0.4 - f.z * 9 + (Math.random() - 0.5) * 3, life: b.boosting ? 0.3 : 0.2, s0: b.boosting ? 0.5 : 0.24, s1: 0.04, c: this.accent, a: b.boosting ? 0.75 : 0.5, k: PK.glow, drag: 2 }); }
    if (chg > 0 && Math.random() < dt * 90) { const q = Math.random() * 6.283, z = Math.random() * 2 - 1, R = 4.5, k = Math.sqrt(1 - z * z); rt.set(Math.cos(q) * k, z, Math.sin(q) * k); p.emit({ x: this.pos.x + rt.x * R, y: this.pos.y + rt.y * R, z: this.pos.z + rt.z * R, vx: b.vel.x - rt.x * R * 3, vy: b.vel.y - rt.y * R * 3, vz: b.vel.z - rt.z * R * 3, life: 0.32, s0: r.cast === 'f' ? 0.5 : 0.26, s1: 0.05, c: this.accent, a: 1, k: PK.spark, drag: 0.01 }); }
    if (r.hp / r.maxHp < 0.3 && Math.random() < dt * 9) p.emit({ x: this.pos.x, y: this.pos.y, z: this.pos.z, vx: b.vel.x * 0.3, vy: 2, vz: b.vel.z * 0.3, life: 0.9, s0: 0.4, s1: 1.5, c: new THREE.Color(0.12, 0.1, 0.12), a: 0.45, k: PK.smoke });
    // bubbles
    const S = this.fx.s, hold = (cur: Shape | null, want: boolean, kind: 'hex' | 'aura' | 'shell', c: THREE.ColorRepresentation, R: number, al: number): Shape | null => { if (!want) { if (cur) S.free(cur); return null; } cur ??= S.get(kind, c, R, R, 0, al); S.at(cur, this.pos); cur.m.scale.setScalar(R); return cur; };
    this.guard = hold(this.guard, r.guard, 'hex', rel === 'foe' ? 0xff7ba8 : 0x8fd8ff, 2.15 + Math.max(0, 0.18 - r.guardAge) * 5, 0.9); if (this.guard) this.guard.m.material.uniforms.uK!.value = Math.max(this.hitK, Math.max(0, 1 - r.guardAge / r.ch.guard.window));
    this.shield = hold(this.shield, r.shield > 0 && !r.guard, 'aura', 0x9fe6ff, 2.0, Math.min(0.55, 0.15 + r.shield / 300));
    const ac = r.buffs.citadel ? 0xffd166 : r.counterT > 0 ? 0xffd60a : r.buffs.amp ? 0xff8fb1 : r.buffs.silence ? 0x59f0c8 : r.buffs.mark ? 0xff2e63 : r.buffs.spawn ? 0xffffff : 0; this.aura = hold(this.aura, ac !== 0 && !cloak, 'aura', ac || 0xffffff, r.buffs.citadel ? 3 : 2.3, 0.6); if (this.aura) (this.aura.m.material.uniforms.uC!.value as THREE.Color).set(ac || 0xffffff);
  }
  private drop(): void { const s = this.fx.s; s.free(this.guard); s.free(this.aura); s.free(this.shield); this.guard = this.aura = this.shield = null; }
  dispose(): void { this.drop(); this.fx.t.release(this.trail); this.fx.t.release(this.wing[0]); this.fx.t.release(this.wing[1]); this.mat.dispose(); this.rig.mesh.skeleton.dispose(); }
}
