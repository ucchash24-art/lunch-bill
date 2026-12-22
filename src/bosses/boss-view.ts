/** Boss rendering: assembles rigid sculpted pieces on the simulation's hitboxes and animates damage, phases and death. */
import * as THREE from 'three';
import type { Boss, BossId, Part } from './boss';
import { loadModel, sculptMaterial, type ModelLod, type Palette } from '../engine/model';
import type { Particles } from '../effects/particles';
import { PK } from '../effects/particles';
import type { Shape, Shapes } from '../effects/shapes';
import { clamp, dirOf, dist, yawOf, pitchOf, sub } from '../core/math';

const MODELS: Record<BossId, string[]> = { colossus: ['colossus_body', 'colossus_fist', 'colossus_reactor'], wyrm: ['wyrm_head', 'wyrm_seg', 'wyrm_gland'], emperor: ['emperor', 'emperor_ward'], archon: ['archon', 'archon_blade'] };
const PAL: Record<BossId, Palette> = {
  colossus: [0x8a5a3a, 0x222222, 0xa8562c, 0x3a4248, 0xb4a898, 0xff8a2a, 0x1b1f22, 0xe8b04a], wyrm: [0x2a1a4a, 0x1a1030, 0x35207a, 0x150c2c, 0x9a86c8, 0xc05cff, 0x0b0718, 0xe8d6a8],
  emperor: [0xcfd9ea, 0x5a6a8a, 0x3a4a86, 0x1b2344, 0xd8c68a, 0xa9b8ff, 0x12162c, 0xf0d890], archon: [0xe9e4da, 0x9a92a6, 0xefe9de, 0x322a40, 0xc9ccd6, 0xffc44d, 0x15111d, 0xd84a6a],
};
export const bossGlow = (k: BossId): number => PAL[k][5];
export const loadBoss = (k: BossId): Promise<Record<string, ModelLod[]>> => Promise.all(MODELS[k].map(async n => [n, await loadModel(n)] as const)).then(Object.fromEntries);

export class BossView {
  group = new THREE.Group(); mat: ReturnType<typeof sculptMaterial>; private own: ReturnType<typeof sculptMaterial>; private body: THREE.Mesh | null = null; private bits = new Map<Part, THREE.Mesh>(); private flash = 0; private t = 0; private stunRing: Shape | null = null; private ward: Shape | null = null; private smoke = 0; private lastDead = new Set<Part>(); private fade = 0; glow: THREE.PointLight;
  constructor(public b: Boss, m: Record<string, ModelLod[]>, private fx: { p: Particles; s: Shapes }, low: boolean) {
    const k = b.kind; this.mat = sculptMaterial(PAL[k], k === 'colossus' ? 0xffa860 : k === 'wyrm' ? 0xb070ff : k === 'emperor' ? 0x9ab8ff : 0xffd98a); this.own = sculptMaterial(PAL[k], 0xffffff); for (const q of [this.mat, this.own]) { q.u.uRim.value.multiplyScalar(0.42); q.u.uDetail.value = k === 'colossus' ? 1.5 : k === 'wyrm' ? 3.2 : 2.2; }
    const mk = (n: string, s: number, mat = this.mat): THREE.Mesh => { const l = m[n]!, me = new THREE.Mesh(l[low ? l.length - 1 : 0]!.geo, mat); me.scale.setScalar(s); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; me.rotation.order = 'YXZ'; this.group.add(me); return me; };
    if (k === 'colossus') { this.body = mk('colossus_body', 4); for (const p of b.parts) if (p.key.startsWith('fist')) { const f = mk('colossus_fist', 3.3); f.scale.x *= p.key === 'fistL' ? -1 : 1; this.bits.set(p, f); } else if (p.key.startsWith('reactor')) this.bits.set(p, mk('colossus_reactor', 3.6, this.own)); }
    else if (k === 'wyrm') b.parts.forEach((p, i) => this.bits.set(p, i === 0 ? mk('wyrm_head', 3.4) : p.key.startsWith('gland') ? mk('wyrm_gland', 3.15 - i * 0.07, this.own) : mk('wyrm_seg', 3.2 - i * 0.13)));
    else { this.body = mk(k, k === 'emperor' ? 2.5 : 2.35); for (const p of b.parts) if (p.key.startsWith('ward')) this.bits.set(p, mk('emperor_ward', 1.8, this.own)); else if (p.key.startsWith('blade')) this.bits.set(p, mk('archon_blade', 2.3)); }
    this.glow = new THREE.PointLight(PAL[k][5], 420, 80, 1.8); this.group.add(this.glow);
  }
  hit(): void { this.flash = Math.min(1, this.flash + 0.5); }
  update(dt: number, time: number): void {
    const b = this.b, k = b.kind; this.t += dt; this.flash = Math.max(0, this.flash - dt * 9); const p = b.anim === 'idle' ? 0 : clamp(b.animT / Math.max(0.01, b.animD), 0, 1);
    for (const m of [this.mat, this.own]) { const u = m.u; u.uTime.value = time; u.uFlash.value.setRGB(1, 0.8, 0.7).multiplyScalar(this.flash * 0.1); u.uGlow.value = b.stun > 0 ? 0.35 + 0.3 * Math.sin(this.t * 22) : (b.inv > 0 ? 3 : 1.1) + b.phase * 0.35 + (b.anim !== 'idle' ? 0.9 : 0) + Math.sin(this.t * 2) * 0.2; }
    this.own.u.uGlow.value *= 1.7; if (b.dead) { this.fade = Math.min(1, this.fade + dt / 4.2); const f = Math.max(0, this.fade * 1.5 - 0.5); this.mat.u.uFade.value = this.own.u.uFade.value = f; }
    this.group.visible = !(b.hidden > 0 && b.hidden < 1.05) && this.fade < 1;
    const bob = Math.sin(this.t * 1.3) * 0.5; this.glow.position.set(b.pos.x, b.pos.y + 4, b.pos.z);
    if (this.body) {
      this.body.position.set(b.pos.x, b.pos.y + (b.stun > 0 ? -2 : bob), b.pos.z); this.body.rotation.set(0, -b.yaw, 0);
      if (k === 'colossus') { const raise = b.anim === 'slam' ? Math.sin(p * Math.PI) : 0; this.body.rotation.x = (b.stun > 0 ? -0.28 : 0) + raise * -0.16; if (b.anim === 'roar') this.body.rotation.z = Math.sin(this.t * 26) * 0.02; }
      else { const wind = b.anim !== 'idle' ? Math.sin(Math.min(1, p * 1.6) * Math.PI) : 0; this.body.rotation.x = (b.stun > 0 ? -0.5 + Math.sin(this.t * 5) * 0.06 : 0) - wind * 0.22; this.body.rotation.z = Math.sin(this.t * 0.9) * 0.05 + (b.anim === 'gale' ? Math.sin(this.t * 8) * 0.06 : 0); this.body.scale.setScalar((k === 'emperor' ? 2.5 : 2.35) * (1 + (b.anim === 'roar' ? Math.sin(p * Math.PI) * 0.12 : 0))); }
      if (b.dead) { this.body.rotation.x -= this.fade * 0.7; this.body.rotation.z += this.fade * 0.35; }
    }
    b.parts.forEach((q, i) => {
      const m = this.bits.get(q); if (!m) return; m.position.set(q.pos.x, q.pos.y, q.pos.z);
      if (k === 'wyrm') { const n = i === 0 ? null : b.parts[i - 1]!, d = n ? sub(n.pos, q.pos) : dirOf(b.yaw, b.pitch); if (n && dist(n.pos, q.pos) < 0.3) { m.visible = false; return; } m.visible = true; m.rotation.set(pitchOf(d), -yawOf(d), Math.sin(this.t * 1.5 - i * 0.5) * 0.35); }
      else if (q.key.startsWith('blade')) { m.rotation.set(0, -b.yaw, Math.atan2(q.pos.y - b.pos.y, 1) * 0.25 + (i - 2) * 1.571 + (b.anim === 'cleave' ? this.t * 9 : Math.sin(this.t + i) * 0.2)); }
      else if (q.key.startsWith('ward')) m.rotation.set(0, this.t * 1.6 + i, Math.sin(this.t + i) * 0.3);
      else if (q.key.startsWith('fist')) m.rotation.set(b.anim === 'slam' ? -1.2 * Math.sin(p * Math.PI) : Math.sin(this.t * 1.2 + i) * 0.12, -b.yaw, 0);
      else { m.rotation.set(0, -b.yaw, 0); }
      const off = q.own > 0 && !q.alive && !b.dead; if (off && k !== 'wyrm') m.visible = false; else if (k !== 'wyrm') m.visible = true;
      if (off && !this.lastDead.has(q)) { this.lastDead.add(q); this.fx.p.burst(26, { x: q.pos.x, y: q.pos.y, z: q.pos.z, life: 1.4, s0: 0.5, s1: 0.2, c: new THREE.Color(PAL[k][2]), k: PK.flake, g: -20, drag: 0.6 }, 22, 2); } else if (q.alive) this.lastDead.delete(q);
    });
    // ambience: smoke from destroyed parts, sparks when stunned
    if ((this.smoke -= dt) < 0) { this.smoke = 0.07; const dead = b.parts.filter(q => q.own && !q.alive), q = dead[Math.floor(Math.random() * dead.length)]; if (q && !b.dead) this.fx.p.emit({ x: q.pos.x, y: q.pos.y, z: q.pos.z, vy: 5, life: 1.6, s0: 1.2, s1: 4.5, c: new THREE.Color(0.1, 0.09, 0.1), a: 0.5, k: PK.smoke }); if (b.stun > 0) this.fx.p.burst(3, { x: b.pos.x, y: b.pos.y + 4, z: b.pos.z, life: 0.5, s0: 0.35, c: new THREE.Color(PAL[k][5]).multiplyScalar(2), k: PK.spark }, 24, 6); if (b.dead && b.dying > 0) { const v = b.parts[Math.floor(Math.random() * b.parts.length)]!.pos; this.fx.p.burst(5, { x: v.x, y: v.y, z: v.z, life: 0.7, s0: 2.2, s1: 4, c: new THREE.Color(1, 0.6, 0.3), k: PK.glow }, 12, 4); this.fx.s.at(this.fx.s.get('shell', PAL[k][5], 1, 7, 0.4, 0.9), v); } }
    const want = b.stun > 0; if (want && !this.stunRing) this.stunRing = this.fx.s.get('aura', 0xffd60a, 13, 13, 0, 0.55); if (!want && this.stunRing) { this.fx.s.free(this.stunRing); this.stunRing = null; } if (this.stunRing) this.fx.s.at(this.stunRing, b.pos);
    const sh = b.shielded() && !b.dead && b.hidden <= 0; if (sh && !this.ward) this.ward = this.fx.s.get('hex', 0x9ab8ff, 11, 11, 0, 0.4); if (!sh && this.ward) { this.fx.s.free(this.ward); this.ward = null; } if (this.ward) { this.fx.s.at(this.ward, b.pos); this.ward.m.material.uniforms.uK!.value = this.flash * 0.4; }
  }
  dispose(): void { this.fx.s.free(this.stunRing); this.fx.s.free(this.ward); this.mat.dispose(); this.own.dispose(); }
}
