/** The live 3D backdrop behind every menu: the chosen fighter circling the academy at dawn. */
import * as THREE from 'three';
import type { Gfx } from '../engine/gfx';
import { buildArena, type ArenaView } from '../engine/arena-view';
import { getArena } from '../arenas/arenas';
import { loadModel, sculptMaterial } from '../engine/model';
import { RunnerRig, type AnimIn } from '../characters/animator';
import { palette, patternOf } from '../characters/skins';
import { BONE } from '../characters/rig';
import { Trails, type Trail } from '../effects/trails';
import { damp } from '../core/math';
type Pose = NonNullable<AnimIn['preview']>;
export interface Shot { pos: [number, number, number]; look: [number, number, number]; fov: number; roll: number; shift: number }
export const SHOTS: Record<string, Shot> = {
  menu: { pos: [-3.4, 1.0, 7.4], look: [0, 0.1, -0.5], fov: 42, roll: -0.12, shift: 0.17 }, roster: { pos: [-1.6, 0.35, 8.4], look: [0, -0.25, 0], fov: 38, roll: 0, shift: -0.17 },
  side: { pos: [-6.5, 2.4, 9.5], look: [0, 0.5, 0], fov: 46, roll: -0.05, shift: 0.24 }, far: { pos: [-9, 5, 17], look: [0, 2, 0], fov: 50, roll: -0.06, shift: 0.2 }, result: { pos: [2.6, 0.2, 7.2], look: [0, 0.2, 0], fov: 38, roll: 0.05, shift: 0.24 },
};
export class Stage {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(42, 1, 0.3, 1400); private view: ArenaView | null = null; private env: THREE.Texture | null = null; private rig: RunnerRig | null = null; private mat: ReturnType<typeof sculptMaterial> | null = null; private key = ''; private pose: Pose = 'flight'; private shot = SHOTS.menu!; private cur: Shot = structuredClone(SHOTS.menu!); private a = 0.6; private t = 0; private spin = 0; private spinV = 0; private pop = 0; private trails: Trails | null = null; private wing: (Trail | null)[] = []; private token = 0; ready = false; still = false;
  constructor(private g: Gfx) {}
  async build(): Promise<void> { if (this.view) return; this.view = buildArena(getArena('training'), { detail: 0, shadow: this.g.q.shadow ? 1024 : 0, bump: this.g.q.bump }); this.scene.add(this.view.group); const k = this.view.look; this.scene.fog = new THREE.FogExp2(new THREE.Color(k.fog), k.fogD); this.env = this.g.envFrom(this.view.sky); this.scene.environment = this.env; this.scene.environmentIntensity = 0.8; this.trails = new Trails(); this.scene.add(this.trails.mesh); this.wing = [0, 1].map(() => this.trails!.add(0.05, new THREE.Color(1, 1, 1), new THREE.Color(0.8, 0.9, 1), 0.5)); this.ready = true; }
  async hero(id: string, skin: string): Promise<void> { const k = id + skin; if (k === this.key) return; this.key = k; const n = ++this.token, m = await loadModel(id); if (n !== this.token) return; this.drop(); this.mat = sculptMaterial(palette(id, skin), 0xbfe0ff, patternOf(id, skin)); this.mat.u.uGlow.value = 1; this.mat.u.uRim.value.multiplyScalar(0.7); this.rig = new RunnerRig(id, m, this.mat); this.scene.add(this.rig.root); this.pop = 1; }
  private drop(): void { if (this.rig) { this.scene.remove(this.rig.root); this.rig.mesh.skeleton.dispose(); this.mat?.dispose(); this.rig = null; } }
  look(s: keyof typeof SHOTS, p: Pose): void { this.shot = SHOTS[s]!; this.pose = p; }
  act(p: Pose): void { this.pose = p; }
  drag(dx: number): void { this.spinV = dx * 0.5; this.spin += dx * 0.01; }
  resetSpin(): void { this.spin = 0; this.spinV = 0; }
  frame(dt: number): void {
    if (!this.view) return; const g = this.g; this.t += dt; const fly = this.pose === 'flight' && !this.still; if (!this.still) this.a += dt * (fly ? 0.12 : 0.012); const R = 92, x = Math.cos(this.a) * R, z = Math.sin(this.a) * R, y = 66 + Math.sin(this.t * 0.4) * 1.2, fx = -Math.sin(this.a), fz = Math.cos(this.a), rx = -fz, rz = fx, yaw = Math.atan2(fx, -fz);
    const c = this.cur, s = this.shot, k = damp(4.5, dt); for (let i = 0; i < 3; i++) { c.pos[i]! += (s.pos[i]! - c.pos[i]!) * k; c.look[i]! += (s.look[i]! - c.look[i]!) * k; } c.fov += (s.fov - c.fov) * k; c.roll += (s.roll - c.roll) * k; c.shift += (s.shift - c.shift) * k;
    const at = (v: [number, number, number], o: THREE.Vector3): THREE.Vector3 => o.set(x + rx * v[0] + fx * v[2], y + v[1], z + rz * v[0] + fz * v[2]); const asp = g.w / g.h, narrow = asp < 1.5 ? 1.5 / asp : 1; at([c.pos[0] * narrow, c.pos[1], c.pos[2] * narrow], this.cam.position); this.cam.up.set(0, 1, 0); this.cam.lookAt(at(c.look, new THREE.Vector3())); this.cam.rotateZ(c.roll); this.cam.fov = c.fov; this.cam.aspect = asp; this.cam.setViewOffset(g.w, g.h, -c.shift * g.w, 0, g.w, g.h); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    if (this.rig) { this.spin += this.spinV * dt; this.spinV *= Math.exp(-dt * 3); this.pop = Math.max(0, this.pop - dt * 2.6); const r = this.rig; r.root.position.set(x, y - (this.pose === 'flight' ? 0 : 0.2), z); r.update({ st: 'fly', stT: 0, stD: 0, step: 0, wind: 0, act: 0, speed: 0, cruise: 25, boosting: false, guard: false, evading: false, evX: 0, yaw: yaw + (this.pose === 'flight' ? 0 : this.spin), pitch: 0, slip: 0, cast: '', rushing: false, near: false, preview: this.pose }, Math.min(dt, 0.05)); this.mat!.u.uFade.value = this.pop * 1.05; this.mat!.u.uTime.value = this.t; r.root.updateMatrixWorld(true); for (const [i, b] of [BONE.handR, BONE.handL].entries()) { const w = this.wing[i]; if (!w) continue; w.on = fly; if (fly) { const v = r.bone(b, new THREE.Vector3()); this.trails!.push(w, v.x, v.y, v.z); } } }
    this.trails?.update(dt); this.view.update(this.t, dt, new THREE.Vector3(x, y, z)); const kk = this.view.look; g.exposure = kk.exposure; g.bloom = kk.bloom; g.render(this.scene, this.cam, this.t);
  }
  dispose(): void { this.drop(); this.key = ''; this.token++; this.view?.dispose(); this.env?.dispose(); this.scene.clear(); this.view = null; this.trails = null; this.wing = []; this.ready = false; }
}
