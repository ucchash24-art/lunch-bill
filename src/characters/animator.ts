/**
 * Procedural animation. Every fighter shares the rig but has its own style table, so silhouettes and
 * attack language differ. Poses are joint-angle targets chased by critically damped springs, which
 * keeps transitions fluid whatever the simulation does.
 */
import * as THREE from 'three';
import { BONE as B, BONE_COUNT, PARENT, REST } from './rig';
import { clamp, lerp, wrap } from '../core/math';
import type { ModelLod } from '../engine/model';

type E3 = readonly [number, number, number];
export type Pose = Partial<Record<number, E3>>;
const mir = (p: Pose): Pose => { // swap left/right sides
  const S: Record<number, number> = { 4: 7, 5: 8, 6: 9, 7: 4, 8: 5, 9: 6, 10: 13, 11: 14, 12: 15, 13: 10, 14: 11, 15: 12, 16: 17, 17: 16 }, o: Pose = {};
  for (const k in p) { const [x, y, z] = p[k as unknown as number]!; o[S[+k] ?? +k] = [x, -y, -z]; }
  return o;
};
/** Arm angles: x swings forward(+)/back, y twists across, z raises(+)/lowers for the right side. */
const P = {
  cruise: { [B.armR]: [-0.75, 0.2, -0.55], [B.armL]: [-0.75, -0.2, 0.55], [B.foreR]: [0.25, 0, 0], [B.foreL]: [0.25, 0, 0], [B.thighR]: [-0.05, 0, 0.03], [B.thighL]: [0.35, 0, -0.03], [B.shinR]: [-0.2, 0, 0], [B.shinL]: [-0.75, 0, 0], [B.footR]: [-0.9, 0, 0], [B.footL]: [-0.7, 0, 0], [B.head]: [0.75, 0, 0], [B.chest]: [0.12, 0, 0] } as Pose,
  boost: { [B.armR]: [-1.15, 0.1, -0.75], [B.armL]: [-1.15, -0.1, 0.75], [B.foreR]: [0.05, 0, 0], [B.foreL]: [0.05, 0, 0], [B.thighR]: [-0.05, 0, 0], [B.thighL]: [-0.05, 0, 0], [B.shinR]: [-0.08, 0, 0], [B.shinL]: [-0.08, 0, 0], [B.footR]: [-1.05, 0, 0], [B.footL]: [-1.05, 0, 0], [B.head]: [1.05, 0, 0], [B.chest]: [0.18, 0, 0] } as Pose,
  dive: { [B.armR]: [-1.3, 0.3, -0.85], [B.armL]: [-1.3, -0.3, 0.85], [B.thighL]: [0.15, 0, 0], [B.shinL]: [-0.35, 0, 0], [B.footR]: [-1.1, 0, 0], [B.footL]: [-1.1, 0, 0], [B.head]: [0.7, 0, 0] } as Pose,
  hover: { [B.armR]: [0.1, 0, -0.45], [B.armL]: [0.1, 0, 0.45], [B.foreR]: [0.4, 0, 0], [B.foreL]: [0.4, 0, 0], [B.thighR]: [0.18, 0, 0.06], [B.thighL]: [0.5, 0, -0.06], [B.shinR]: [-0.35, 0, 0], [B.shinL]: [-0.95, 0, 0], [B.footR]: [-0.55, 0, 0], [B.footL]: [-0.5, 0, 0], [B.head]: [0.05, 0, 0] } as Pose,
  evade: { [B.armR]: [0.9, 0.5, -0.4], [B.armL]: [0.9, -0.5, 0.4], [B.foreR]: [1.6, 0, 0], [B.foreL]: [1.6, 0, 0], [B.thighR]: [1.5, 0, 0], [B.thighL]: [1.3, 0, 0], [B.shinR]: [-1.9, 0, 0], [B.shinL]: [-1.8, 0, 0], [B.spine]: [-0.35, 0, 0], [B.chest]: [-0.3, 0, 0], [B.head]: [-0.2, 0, 0] } as Pose,
  guard: { [B.armR]: [1.35, 0.7, 0.05], [B.armL]: [1.35, -0.7, -0.05], [B.foreR]: [1.5, 0.5, 0], [B.foreL]: [1.5, -0.5, 0], [B.thighR]: [0.7, 0, 0], [B.thighL]: [0.3, 0, 0], [B.shinR]: [-0.9, 0, 0], [B.shinL]: [-0.7, 0, 0], [B.head]: [0.1, 0, 0], [B.chest]: [-0.12, 0, 0] } as Pose,
  stagger: { [B.armR]: [-0.5, 0, 0.8], [B.armL]: [-0.2, 0, -0.9], [B.foreR]: [0.5, 0, 0], [B.foreL]: [0.7, 0, 0], [B.thighR]: [0.8, 0, 0.2], [B.thighL]: [0.35, 0, -0.25], [B.shinR]: [-0.7, 0, 0], [B.shinL]: [-0.9, 0, 0], [B.spine]: [0.35, 0, 0], [B.chest]: [0.35, 0, 0], [B.head]: [0.5, 0, 0.2] } as Pose,
  dead: { [B.armR]: [-0.3, 0, 0.9], [B.armL]: [0.4, 0, -1.0], [B.thighR]: [0.9, 0, 0.3], [B.shinR]: [-1.4, 0, 0], [B.thighL]: [0.2, 0, -0.2], [B.shinL]: [-0.5, 0, 0], [B.spine]: [0.3, 0.3, 0], [B.head]: [0.6, 0.3, 0] } as Pose,
  punchW: { [B.chest]: [-0.05, -0.75, 0], [B.spine]: [0, -0.35, 0], [B.armR]: [-0.65, 0, 0.35], [B.foreR]: [2.0, 0, 0], [B.armL]: [1.1, -0.3, 0], [B.foreL]: [0.9, 0, 0], [B.thighR]: [0.0, 0, 0], [B.thighL]: [0.9, 0, 0], [B.shinL]: [-1.2, 0, 0], [B.head]: [0.1, 0.8, 0] } as Pose,
  punchA: { [B.chest]: [-0.1, 0.85, 0], [B.spine]: [0, 0.4, 0], [B.armR]: [1.75, 0.65, 0.35], [B.foreR]: [0.0, 0, 0], [B.armL]: [-0.6, 0, 0.5], [B.foreL]: [1.5, 0, 0], [B.thighR]: [-0.45, 0, 0], [B.thighL]: [0.4, 0, 0], [B.shinL]: [-0.5, 0, 0], [B.head]: [0.1, -0.85, 0] } as Pose,
  heavyW: { [B.chest]: [0.4, -0.5, 0], [B.spine]: [0.3, -0.3, 0], [B.armR]: [2.5, 0, 0.7], [B.armL]: [2.5, 0, -0.7], [B.foreR]: [1.1, 0, 0], [B.foreL]: [1.1, 0, 0], [B.thighR]: [-0.4, 0, 0], [B.thighL]: [-0.3, 0, 0], [B.shinR]: [-1.1, 0, 0], [B.shinL]: [-0.9, 0, 0], [B.head]: [0.2, 0.3, 0] } as Pose,
  heavyA: { [B.chest]: [-0.75, 0, 0], [B.spine]: [-0.5, 0, 0], [B.armR]: [0.9, 0.5, 0], [B.armL]: [0.9, -0.5, 0], [B.foreR]: [0.1, 0, 0], [B.foreL]: [0.1, 0, 0], [B.thighR]: [0.9, 0, 0], [B.thighL]: [0.7, 0, 0], [B.shinR]: [-0.6, 0, 0], [B.shinL]: [-0.6, 0, 0], [B.head]: [0.6, 0, 0] } as Pose,
  kickW: { [B.chest]: [0.1, 0.5, 0], [B.spine]: [0, 0.4, 0], [B.thighR]: [1.5, 0, 0.2], [B.shinR]: [-2.0, 0, 0], [B.armR]: [-0.5, 0, 0.6], [B.armL]: [0.8, 0, -0.3], [B.foreL]: [1.2, 0, 0], [B.foreR]: [0.7, 0, 0], [B.thighL]: [0.1, 0, 0], [B.shinL]: [-0.6, 0, 0], [B.head]: [0.2, -0.6, 0] } as Pose,
  kickA: { [B.chest]: [0.45, -0.6, 0], [B.spine]: [0.35, -0.4, 0], [B.thighR]: [1.75, 0, 0.1], [B.shinR]: [0.0, 0, 0], [B.footR]: [0.2, 0, 0], [B.armR]: [-0.9, 0, 0.3], [B.armL]: [-0.3, 0, -0.9], [B.foreR]: [0.4, 0, 0], [B.foreL]: [0.4, 0, 0], [B.thighL]: [-0.3, 0, 0], [B.shinL]: [-1.0, 0, 0], [B.head]: [-0.3, 0.7, 0] } as Pose,
  slashW: { [B.chest]: [0.1, 0.9, 0], [B.spine]: [0, 0.5, 0], [B.armR]: [1.6, 1.4, 0.2], [B.foreR]: [1.4, 0, 0], [B.armL]: [-0.5, 0, 0.3], [B.thighR]: [0.5, 0, 0], [B.shinR]: [-1, 0, 0], [B.head]: [0.1, -0.8, 0] } as Pose,
  slashA: { [B.chest]: [0.05, -0.9, 0], [B.spine]: [0, -0.5, 0], [B.armR]: [1.1, -0.9, 0.75], [B.foreR]: [0.05, 0, 0], [B.armL]: [0.6, 0, -0.5], [B.thighR]: [-0.4, 0, 0], [B.thighL]: [0.6, 0, 0], [B.shinL]: [-0.9, 0, 0], [B.head]: [0.1, 0.9, 0] } as Pose,
  spreadA: { [B.chest]: [0.35, 0, 0], [B.spine]: [0.25, 0, 0], [B.armR]: [0.4, -0.6, 0.75], [B.armL]: [0.4, 0.6, -0.75], [B.foreR]: [0.1, 0, 0], [B.foreL]: [0.1, 0, 0], [B.thighR]: [-0.3, 0, 0.1], [B.thighL]: [-0.1, 0, -0.1], [B.shinR]: [-0.5, 0, 0], [B.shinL]: [-0.8, 0, 0], [B.head]: [0.1, 0, 0] } as Pose,
  spreadW: { [B.chest]: [-0.4, 0, 0], [B.spine]: [-0.3, 0, 0], [B.armR]: [1.2, 1.2, 0], [B.armL]: [1.2, -1.2, 0], [B.foreR]: [1.6, 0, 0], [B.foreL]: [1.6, 0, 0], [B.thighR]: [1.0, 0, 0], [B.thighL]: [0.8, 0, 0], [B.shinR]: [-1.6, 0, 0], [B.shinL]: [-1.5, 0, 0], [B.head]: [-0.1, 0, 0] } as Pose,
  aimR: { [B.chest]: [0, 0.35, 0], [B.spine]: [0, 0.15, 0], [B.armR]: [1.55, 0.35, 0.55], [B.foreR]: [0.05, 0, 0], [B.armL]: [0.7, -0.3, 0], [B.foreL]: [1.3, 0, 0], [B.head]: [0.1, -0.45, 0] } as Pose,
  aimBoth: { [B.armR]: [1.6, 0.6, 0.35], [B.armL]: [1.6, -0.6, -0.35], [B.foreR]: [0.1, 0, 0], [B.foreL]: [0.1, 0, 0], [B.chest]: [0.1, 0, 0], [B.head]: [0.1, 0, 0] } as Pose,
  charge: { [B.chest]: [0.3, 0, 0], [B.spine]: [0.15, 0, 0], [B.armR]: [-0.7, 0, 0.35], [B.armL]: [-0.7, 0, -0.35], [B.foreR]: [1.5, 0, 0], [B.foreL]: [1.5, 0, 0], [B.thighR]: [0.9, 0, 0.15], [B.thighL]: [0.5, 0, -0.15], [B.shinR]: [-1.5, 0, 0], [B.shinL]: [-1.2, 0, 0], [B.head]: [0.1, 0, 0] } as Pose,
  raise: { [B.chest]: [0.3, 0, 0], [B.spine]: [0.15, 0, 0], [B.armR]: [2.3, 0, 0.9], [B.armL]: [2.3, 0, -0.9], [B.foreR]: [0.2, 0, 0], [B.foreL]: [0.2, 0, 0], [B.thighR]: [0.1, 0, 0], [B.thighL]: [0.5, 0, 0], [B.shinL]: [-1.0, 0, 0], [B.footR]: [-0.8, 0, 0], [B.footL]: [-0.8, 0, 0], [B.head]: [0.35, 0, 0] } as Pose,
  arms: { [B.armR]: [0.75, 0.95, -0.45], [B.armL]: [0.75, -0.95, 0.45], [B.foreR]: [1.75, 0.6, 0], [B.foreL]: [1.75, -0.6, 0], [B.thighL]: [0.35, 0, 0], [B.shinL]: [-0.7, 0, 0], [B.footL]: [-0.5, 0, 0], [B.footR]: [-0.5, 0, 0], [B.head]: [-0.05, 0.1, 0] } as Pose,
  fist: { [B.armR]: [2.7, 0, 0.6], [B.foreR]: [0.2, 0, 0], [B.armL]: [-0.3, 0, 0.35], [B.foreL]: [1.1, 0, 0], [B.chest]: [0.2, 0.2, 0], [B.thighR]: [0.8, 0, 0], [B.shinR]: [-1.5, 0, 0], [B.footL]: [-0.6, 0, 0], [B.head]: [0.3, 0, 0] } as Pose,
};
const L = { punchW: mir(P.punchW), punchA: mir(P.punchA), slashW: mir(P.slashW), slashA: mir(P.slashA) };
type Swing = [Pose, Pose];
interface Style { combo: Swing[]; shoot: Pose; cruise: Pose; idle: Pose; win: Pose; lean: number }
const STYLE: Record<string, Style> = {
  kairo: { combo: [[P.punchW, P.punchA], [L.punchW, L.punchA], [P.kickW, P.kickA], [P.heavyW, P.punchA]], shoot: P.punchA, cruise: {}, idle: { ...P.hover, [B.armR]: [0.5, 0, -0.3], [B.armL]: [0.7, 0, 0.3], [B.foreR]: [1.7, 0, 0], [B.foreL]: [1.6, 0, 0] }, win: P.fist, lean: 1 },
  nyx: { combo: [[P.slashW, P.slashA], [L.slashW, L.slashA], [P.kickW, P.kickA]], shoot: L.slashA, cruise: { [B.armR]: [-1.1, 0.3, -0.2], [B.armL]: [-0.4, -0.2, 0.7] }, idle: { ...P.hover, [B.armR]: [-0.3, 0, -0.3], [B.armL]: [0.9, -0.6, 0.35], [B.foreL]: [1.4, 0, 0] }, win: P.arms, lean: 1.1 },
  bastion: { combo: [[P.punchW, P.punchA], [L.punchW, L.punchA], [P.heavyW, P.heavyA]], shoot: P.aimBoth, cruise: { [B.armR]: [-0.3, 0, -0.25], [B.armL]: [-0.3, 0, 0.25], [B.foreR]: [0.6, 0, 0], [B.foreL]: [0.6, 0, 0] }, idle: { ...P.hover, [B.armR]: [0.2, 0, -0.2], [B.armL]: [0.2, 0, 0.2], [B.foreR]: [0.9, 0, 0], [B.foreL]: [0.9, 0, 0] }, win: P.arms, lean: 0.86 },
  solenne: { combo: [[P.kickW, P.kickA], [P.spreadW, P.kickA]], shoot: P.aimR, cruise: { [B.armR]: [0.3, 0.4, -0.2], [B.foreR]: [0.4, 0, 0] }, idle: { ...P.hover, [B.armR]: [0.8, 0.5, -0.2], [B.foreR]: [0.7, 0, 0] }, win: { ...P.hover, ...P.aimR, [B.armR]: [2.4, 0, 0.7] }, lean: 0.95 },
  tesk: { combo: [[P.punchW, P.punchA], [L.slashW, L.slashA], [P.spreadW, P.spreadA]], shoot: L.punchA, cruise: { [B.armR]: [-0.5, 0, 0.1], [B.armL]: [-0.5, 0, -0.1], [B.foreR]: [0.8, 0, 0], [B.foreL]: [0.8, 0, 0] }, idle: { ...P.hover, [B.armR]: [0.6, 0, 0.1], [B.armL]: [0.6, 0, -0.1], [B.foreR]: [1.2, 0, 0], [B.foreL]: [1.2, 0, 0] }, win: P.raise, lean: 0.95 },
  vesper: { combo: [[P.slashW, P.slashA], [L.slashW, L.slashA], [P.spreadW, P.spreadA]], shoot: P.slashA, cruise: { [B.armR]: [-1.3, 0.2, -0.3], [B.armL]: [-1.3, -0.2, 0.3] }, idle: { ...P.hover, [B.armR]: [-0.2, 0, -0.1], [B.armL]: [-0.2, 0, 0.1], [B.foreR]: [0.2, 0, 0], [B.foreL]: [0.2, 0, 0] }, win: { ...P.hover, ...L.slashA }, lean: 1.12 },
  orrin: { combo: [[P.spreadW, P.spreadA], [P.raise, P.aimBoth]], shoot: P.aimBoth, cruise: { [B.armR]: [-0.2, 0, 0.15], [B.armL]: [-0.2, 0, -0.15], [B.foreR]: [0.3, 0, 0], [B.foreL]: [0.3, 0, 0], [B.thighL]: [0.1, 0, 0], [B.shinL]: [-0.2, 0, 0] }, idle: { ...P.hover, [B.armR]: [0.8, 0, 0.35], [B.foreR]: [0.9, 0, 0], [B.armL]: [-0.4, 0, 0.3] }, win: P.raise, lean: 0.72 },
  ayla: { combo: [[L.slashW, L.slashA], [P.slashW, P.slashA], [P.spreadW, P.spreadA]], shoot: P.aimBoth, cruise: { [B.armR]: [-0.6, 0, 0.1], [B.armL]: [-0.6, 0, -0.1] }, idle: { ...P.hover, [B.armR]: [0.9, 0.5, -0.1], [B.armL]: [0.9, -0.5, 0.1], [B.foreR]: [1.0, 0, 0], [B.foreL]: [1.0, 0, 0] }, win: P.raise, lean: 0.95 },
};

/** Everything the animator needs to know about a fighter this frame. */
export interface AnimIn {
  st: string; stT: number; stD: number; step: number; wind: number; act: number; speed: number; cruise: number; boosting: boolean; guard: boolean; evading: boolean; evX: number;
  yaw: number; pitch: number; slip: number; cast: string; rushing: boolean; near: boolean; preview?: 'idle' | 'win' | 'flight' | 'q' | 'e' | 'f' | 'atk';
}
export const SCALE = 1.62;
const e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion();

export class RunnerRig {
  root = new THREE.Group(); lean = new THREE.Group(); mesh: THREE.SkinnedMesh; lod: THREE.SkinnedMesh; bones: THREE.Bone[] = [];
  private cur: Float32Array = new Float32Array(BONE_COUNT * 3); private vel: Float32Array = new Float32Array(BONE_COUNT * 3); private tgt: Float32Array = new Float32Array(BONE_COUNT * 3);
  private roll = 0; private leanX = 0; private spin = 0; private lastYaw = 0; private lastPitch = 0; private t = Math.random() * 9; private style: Style; private yawRate = 0;
  constructor(public id: string, lods: ModelLod[], public mat: THREE.Material) {
    this.style = STYLE[id] ?? STYLE.kairo!;
    for (let i = 0; i < BONE_COUNT; i++) { const b = new THREE.Bone(), r = REST[i]!, p = PARENT[i]!, pr = p >= 0 ? REST[p]! : [0, 0, 0]; b.position.set(r[0] - pr[0]!, r[1] - pr[1]!, r[2] - pr[2]!); this.bones.push(b); if (p >= 0) this.bones[p]!.add(b); }
    const mk = (l: ModelLod): THREE.SkinnedMesh => { const m = new THREE.SkinnedMesh(l.geo, mat); m.frustumCulled = false; m.castShadow = true; return m; };
    this.mesh = mk(lods[0]!); this.lod = mk(lods[lods.length - 1]!); this.lod.visible = false;
    this.mesh.add(this.bones[0]!); this.mesh.updateMatrixWorld(true); const sk = new THREE.Skeleton(this.bones); this.mesh.bind(sk); this.lod.bind(sk, this.mesh.bindMatrix);
    const pivot = new THREE.Group(); pivot.position.y = -1.12; pivot.add(this.mesh, this.lod); this.lean.add(pivot); this.root.add(this.lean); this.root.scale.setScalar(SCALE); this.root.rotation.order = 'YXZ';
  }
  setLod(far: boolean): void { this.mesh.visible = true; this.mesh.layers.set(far ? 31 : 0); this.lod.visible = far; }
  private pose(p: Pose, w = 1): void { for (const k in p) { const v = p[k as unknown as number]!, i = +k * 3; for (let a = 0; a < 3; a++) this.tgt[i + a] = lerp(this.tgt[i + a]!, v[a]!, w); } }

  update(i: AnimIn, dt: number): void {
    this.t += dt; const s = this.style; this.tgt.fill(0);
    const fast = clamp((i.speed - 8) / 16, 0, 1), zoom = clamp((i.speed - i.cruise * 1.2) / (i.cruise * 0.5), 0, 1);
    const yr = wrap(i.yaw - this.lastYaw) / Math.max(dt, 1e-3), pr = (i.pitch - this.lastPitch) / Math.max(dt, 1e-3); this.lastYaw = i.yaw; this.lastPitch = i.pitch; this.yawRate += (yr - this.yawRate) * Math.min(1, dt * 12);
    let lean = -(0.35 + 0.85 * fast * s.lean + 0.28 * zoom), rollT = clamp(-this.yawRate * 0.24 - i.slip * 0.03, -1.35, 1.35), k = 15;
    this.pose(s.idle, 1 - fast); if (fast > 0) { this.pose(P.cruise, fast); this.pose(s.cruise, fast); }
    if (zoom > 0) this.pose(P.boost, zoom); if (i.pitch < -0.5) this.pose(P.dive, clamp((-i.pitch - 0.5) * 1.6, 0, 1) * fast);
    this.tgt[B.head * 3 + 1] = clamp(this.yawRate * -0.1, -0.5, 0.5); this.tgt[B.spine * 3 + 1] = clamp(this.yawRate * -0.06, -0.3, 0.3); this.tgt[B.chest * 3]! += clamp(pr * 0.1, -0.35, 0.35);
    // secondary motion on wings, coat tails and gear
    const fl = Math.sin(this.t * (5 + zoom * 16)) * (0.05 + 0.08 * fast), sw = clamp(this.yawRate * 0.08, -0.5, 0.5);
    this.tgt[B.gearR * 3 + 1] = -0.1 - fast * 0.22 - zoom * 0.35 + fl + sw; this.tgt[B.gearL * 3 + 1] = 0.1 + fast * 0.22 + zoom * 0.35 - fl + sw; this.tgt[B.tail * 3] = 0.1 + fast * 0.35 - zoom * 0.25 + fl; this.tgt[B.tail * 3 + 1] = sw;
    if (this.id === 'orrin') { this.tgt[B.gearR * 3 + 1] = 0; }
    this.tgt[B.chest * 3]! += Math.sin(this.t * 2.1) * 0.03;
    if (i.near && fast > 0) lean *= 0.62;
    if (i.guard) { this.pose(P.guard, 0.95); lean *= 0.35; k = 30; }
    if (i.evading) { this.pose(P.evade, 0.9); this.spin += dt * 21 * (i.evX < 0 ? 1 : -1); k = 28; } else this.spin += (Math.round(this.spin / 6.2832) * 6.2832 - this.spin) * Math.min(1, dt * 10);
    switch (i.st) {
      case 'melee': { const sw2 = i.step === 99 ? s.combo[s.combo.length - 1]! : s.combo[i.step % s.combo.length]!, h = i.stT > i.wind * 0.82; const rec = i.stT > i.wind + i.act + 0.05; this.pose(h ? sw2[1] : sw2[0], rec ? 0.55 : 1); lean = h ? -0.85 : -0.45; k = h ? 44 : 26; break; }
      case 'shoot': this.pose(s.shoot, 0.95); lean *= 0.6; k = 30; break;
      case 'cast': this.pose(i.cast === 'f' ? P.raise : i.cast === 'q' ? P.charge : P.spreadW, 1); lean = -0.2; k = 22; break;
      case 'beam': this.pose(P.aimBoth, 1); this.pose(P.aimR, 0.6); lean = -0.35; k = 26; break;
      case 'rush': this.pose(this.id === 'bastion' ? P.punchA : s.combo[0]![1], 1); this.pose({ [B.thighR]: [-0.2, 0, 0], [B.thighL]: [-0.1, 0, 0] }); lean = -1.35; k = 34; this.spin += this.id === 'vesper' || this.id === 'nyx' ? -dt * 16 : 0; break;
      case 'exec': this.pose(s.combo[s.combo.length - 1]![i.stT > i.stD * 0.7 ? 1 : 0], 1); lean = -1.2; k = 34; break;
      case 'clash': this.pose(P.guard, 0.5); this.pose(s.combo[0]![1], 0.65); lean = -0.9; k = 30; break;
      case 'stagger': this.pose(P.stagger, 1); lean = 0.6; k = 26; rollT += Math.sin(this.t * 14) * 0.25; break;
      case 'dead': this.pose(P.dead, 1); lean = 0.9; rollT = this.t * 5; k = 12; break;
    }
    if (i.preview) {
      lean = 0; k = 11; rollT = 0;
      if (i.preview === 'flight') { this.tgt.fill(0); this.pose(P.cruise); this.pose(s.cruise); lean = -1.1; rollT = Math.sin(this.t * 0.9) * 0.25; }
      else if (i.preview === 'win') this.pose(s.win); else if (i.preview === 'atk') { const c = s.combo[Math.floor(this.t / 0.55) % s.combo.length]!; this.pose(this.t % 0.55 < 0.24 ? c[0] : c[1]); k = 30; lean = -0.25; }
      else if (i.preview !== 'idle') { this.pose(i.preview === 'f' ? P.raise : i.preview === 'q' ? P.charge : P.spreadW, 1); if (this.t % 1.8 > 0.9) this.pose(i.preview === 'q' ? s.shoot : P.spreadA, 1); k = 18; }
    }
    // springs
    const c = 2 * Math.sqrt(k * k) * 0.82, sub = Math.max(1, Math.ceil(dt / 0.012)), h = dt / sub;
    for (let n = 0; n < sub; n++) for (let j = 0; j < this.cur.length; j++) { const a = (this.tgt[j]! - this.cur[j]!) * k * k - this.vel[j]! * c; this.vel[j]! += a * h; this.cur[j]! += this.vel[j]! * h; }
    for (let b = 0; b < BONE_COUNT; b++) { e.set(this.cur[b * 3]!, this.cur[b * 3 + 1]!, this.cur[b * 3 + 2]!, 'YXZ'); q.setFromEuler(e); this.bones[b]!.quaternion.copy(q); }
    if (this.id === 'orrin') this.bones[B.gearR]!.rotation.z = this.t * 0.6;
    this.leanX += (lean - this.leanX) * Math.min(1, dt * (k * 0.7)); this.roll += (rollT - this.roll) * Math.min(1, dt * 9);
    this.root.rotation.set(i.pitch * (i.preview ? 0 : 0.9), -i.yaw, 0, 'YXZ'); this.lean.rotation.set(this.leanX, 0, 0); this.root.rotateZ(this.roll + this.spin);
  }
  bone(n: number, out: THREE.Vector3): THREE.Vector3 { return this.bones[n]!.getWorldPosition(out); }
}
