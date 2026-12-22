import * as THREE from 'three';
import { Boss, type Ctx } from './boss';
import type { Band, Lane } from './hazards';
import { Tendril, V, clamp01, eye, lerp, skin, smooth } from './parts';

const TEETH = 90;
/** Final boss. Phase 1: it watches. Phase 2: it puts out the light. Phase 3: it opens. */
export class Abyss extends Boss {
  readonly id = 'abyss'; readonly name = 'The Abyss'; readonly title = 'It was never the water'; readonly mood = 'abyss'; readonly theme = 'abyss';
  private e; private flesh = new THREE.Group(); private maw: THREE.Mesh; private teeth: THREE.InstancedMesh; private lids: THREE.Mesh[]; private arms: { t: Tendril; a: number; lane: Lane | null; band: Band | null; mix: number }[] = [];
  private open = 0; private n = 0; phase = 1; private ray: THREE.Mesh; private gaze: Lane | null = null; private small; private pull = 0;
  constructor(c: Ctx) {
    super(c, '#ff4fa0'); this.maxHp = this.hp = 9; this.pitch = 33; const env = c.world.env;
    const mat = skin(env, this.shared, { base: '#2a1730', belly: '#5c1f3c', glow: '#8c1450', tile: [3, 1], bump: 1.7 }), bone = skin(env, this.shared, { base: '#fff0dc', belly: '#e0a0a0', glow: '#000000', tile: [1, 1], bump: 0.2 });
    // funnel of flesh around the eye: r(s) from throat to outer rim
    const g = new THREE.CylinderGeometry(1, 1, 1, 90, 26, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), s = p.getY(i) + 0.5, r = 13 + s * 25 + Math.sin(a * 11 + s * 5) * 0.9 + Math.sin(a * 23) * 0.4; p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, Math.sin(s * Math.PI) * 10 - s * 9); } g.computeVertexNormals();
    this.maw = new THREE.Mesh(g, mat); this.flesh.add(this.maw);
    const void0 = new THREE.Mesh(new THREE.CircleGeometry(40, 40), new THREE.MeshBasicMaterial({ color: '#050106', fog: false })); void0.position.z = -14; this.flesh.add(void0);
    this.e = eye(env, 15, '#ff2f6a', 0); this.flesh.add(this.e.mesh);
    this.lids = [1, -1].map(s => { const h = new THREE.SphereGeometry(16.4, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), m = new THREE.Mesh(h, mat); if (s < 0) m.rotation.x = Math.PI; const o = new THREE.Group(); o.add(m); this.flesh.add(o); return o as unknown as THREE.Mesh; });
    const tg = new THREE.ConeGeometry(0.9, 9, 6); tg.translate(0, 4.5, 0); this.teeth = new THREE.InstancedMesh(tg, bone, TEETH); this.teeth.frustumCulled = false; this.flesh.add(this.teeth);
    this.small = Array.from({ length: 14 }, (_, i) => { const a = i * 2.4, r = 24 + (i % 4) * 3.4, e = eye(env, 1.5 + (i % 3) * 0.5, i % 2 ? '#ff7a4a' : '#ff2f86', i % 2); e.mesh.position.set(Math.cos(a) * r, Math.sin(a) * r, 8.5); this.flesh.add(e.mesh); return e; });
    const tm = skin(env, this.shared, { base: '#33193c', belly: '#a63d63', glow: '#ff3f90', mode: 'suckers', tile: [2, 8], bump: 1.1 });
    for (let i = 0; i < 10; i++) { const t = new Tendril(42, 12, s => 2.5 * Math.pow(1 - s, 0.8) + 0.12, tm); this.arms.push({ t, a: (i / 10) * Math.PI * 2, lane: null, band: null, mix: 0 }); this.group.add(t.mesh); }
    this.ray = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 18, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.3, 0.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); this.group.add(this.flesh, this.ray); this.focus.set(0, 28, -112);
  }
  protected root() { return V(this.flesh.position.x, this.flesh.position.y + 27, -108); }
  private free(x: number) { return this.arms.filter(a => !a.lane && !a.band && a.a !== 0).sort((a, b) => Math.abs(Math.cos(a.a) * 30 - x) - Math.abs(Math.cos(b.a) * 30 - x))[0]; }
  private slam(xs: number[], d: number) { xs.forEach((x, i) => { const l = this.c.hazards.lane(x, d + i * 0.22, { onFire: () => this.c.audio.fx('slam') }), a = this.free(x); if (l && a) a.lane = l; }); }
  private stare(x: number) { const l = this.c.hazards.lane(x, 1.5, { half: 3, electric: true, hold: 0.7, onFire: () => this.c.audio.fx('zap') }); if (l) this.gaze = l; }
  protected attack() {
    const k = this.n++, h = this.c.hazards, w = this.c.world;
    if (this.phase === 1) { if (k % 3 === 0) { this.stare(this.lanes(1)[0]); return 3; } if (k % 3 === 1) { this.slam(this.lanes(2), 1.5); return 3; } const b = h.band('dive', { v: 56 }), a = this.free(0); if (b && a) a.band = b; return 3; }
    if (this.phase === 2) { if (k % 3 === 0) { this.stare(w.player.x); this.slam(this.lanes(3).slice(1), 2.2); return 3.8; } if (k % 3 === 1) { h.band('jump', { v: 60 }); const b = h.band('dive', { v: 60, from: -205 }), a = this.free(0); if (b && a) a.band = b; return 4.2; } this.slam(this.lanes(4), 1.4); return 3; }
    this.pull = 2.4; if (k % 3 === 0) { this.c.whirl(-8, -200); this.c.whirl(8, -270); this.slam(this.lanes(2), 1.4); return 3.6; } if (k % 3 === 1) { h.band('jump', { v: 58, wave: true }); this.slam(this.lanes(3), 3); return 4.4; } this.stare(this.lanes(1)[0]); h.band('jump', { v: 66, from: -190 }); return 3.6;
  }
  protected onDamage() {
    this.gaze = null; for (const a of this.arms) { a.lane = null; a.band = null; }
    const ph = this.hp > 6 ? 1 : this.hp > 3 ? 2 : 3; if (ph === this.phase || this.hp <= 0) return; this.phase = ph;
    if (ph === 2) { this.c.world.env.setMood('night', 2); this.c.announce('It puts out the light', 'Phase two'); } else { this.c.world.env.setMood('abyss', 2); this.c.announce('It opens', 'Phase three'); }
  }
  protected animate(dt: number) {
    const t = this.t, w = this.c.world, y = this.sink(75), px = w.player.x; this.open += ((this.phase === 3 || this.state === 'dying' ? 1 : this.state === 'exposed' ? 0.35 : 0) - this.open) * dt * 1.4; this.pull = Math.max(0, this.pull - dt);
    if (this.pull > 0 && this.state === 'fight') { w.player.vx -= Math.sign(px) * dt * 9; w.spray.emit({ x: (Math.random() * 2 - 1) * 30, y: 3 + Math.random() * 8, z: -20 - Math.random() * 40, n: 2, vz: -60, spread: 2, size: 0.7, life: 0.8, gravity: 0, color: '#ff80b0', glow: 0.7 }); }
    this.flesh.position.set(Math.sin(t * 0.3) * 4, 21 + y + Math.sin(t * 0.7) * 1.5, -118 - this.flinch * 10); this.flesh.scale.setScalar(1 + this.open * 0.22 + Math.sin(t * 1.6) * 0.012); this.maw.rotation.z = t * 0.05;
    this.e.mesh.position.set(0, 0, -2 - this.open * 7); this.e.mesh.scale.setScalar(1 - this.open * 0.3); this.e.mesh.rotation.set(0.17 + Math.sin(t * 5) * 0.01, px * 0.012, 0); this.e.u.uDil.value = this.gaze ? 1 : 0.2;
    const lid = Math.max(this.state === 'dying' ? 1 : 0, 1 - smooth((this.st + (this.state === 'intro' ? -2 : 9)) / 0.7), this.flinch, Math.sin(t * 0.55) > 0.993 ? 1 : 0); this.lids.forEach((l, i) => { const s = i ? -1 : 1; l.position.copy(this.e.mesh.position); l.scale.setScalar(this.e.mesh.scale.x); l.rotation.x = s * lerp(-1.2, 0.02, clamp01(lid)); });
    for (const [i, s] of this.small.entries()) { s.u.uOpen.value = clamp01(Math.sin(t * 0.8 + i * 1.7) * 3 + 2); s.mesh.rotation.set(0.2, px * 0.02, 0); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = V(); for (let i = 0; i < TEETH; i++) { const ring = i % 3, a = (i / TEETH) * Math.PI * 2 + ring * 0.2 + t * 0.05 * (ring - 1), r = 19 + ring * 7, sr = (r - 13) / 25, seat = Math.sin(sr * Math.PI) * 10 - sr * 9 - 1.2, k = smooth(this.open * 1.3 - ring * 0.12); d.set(-Math.cos(a) * lerp(0.2, 0.75, k), -Math.sin(a) * lerp(0.2, 0.75, k), lerp(-1, 0.75, k)).normalize(); q.setFromUnitVectors(V(0, 1, 0), d); m.compose(V(Math.cos(a) * r, Math.sin(a) * r, seat), q, V(1, 1, 1).multiplyScalar((0.35 + 0.75 * k) * (1.1 - ring * 0.12))); this.teeth.setMatrixAt(i, m); } this.teeth.instanceMatrix.needsUpdate = true;
    const G = this.gaze; if (G && !this.c.hazards.lanes.includes(G)) this.gaze = null; this.ray.visible = !!G && G.t > G.delay * 0.55;
    if (G && this.ray.visible) { const a = this.flesh.position.clone().add(V(0, 0, 14)), b = V(G.x, w.sea.height(G.x, 0), 4), r = G.fired ? 2.2 * G.fade : 0.14; this.ray.position.lerpVectors(a, b, 0.5); this.ray.lookAt(b); this.ray.scale.set(r, r, a.distanceTo(b)); (this.ray.material as THREE.MeshBasicMaterial).opacity = G.fired ? 0.8 : 0.4; }
    for (const a of this.arms) {
      if (a.lane && !this.c.hazards.lanes.includes(a.lane)) a.lane = null; if (a.band && !this.c.hazards.bands.includes(a.band)) a.band = null;
      const on = a.lane || a.band ? 1 : 0; a.mix += (on - a.mix) * (1 - Math.exp(-dt * (on ? 9 : 2.5)));
      if (a.band) { const s = Math.cos(a.a) < 0 ? -1 : 1, B = a.band; a.t.pts.forEach((p, i) => { const k = i / (a.t.n - 1), x = s * lerp(50, -34, k); p.set(x, w.sea.height(x, B.z) + 3.1 + Math.sin(k * 9 - t * 9) * 0.5 + Math.pow(1 - k, 3) * 9 + (1 - a.mix) * 26, B.z - (1 - k) ** 2 * 14); }); a.t.build(V(0, 0, 1)); continue; }
      const c = Math.cos(a.a), sn = Math.sin(a.a), sway = Math.sin(t * 0.8 + a.a * 3), base = V(this.flesh.position.x + c * 33, Math.max(-7, this.flesh.position.y + sn * 30) + Math.min(0, y), -114); let phi = 0.7 + sn * 0.7 + sway * 0.2, yaw = c * 1.2, len = 46, c0 = 0.8 + sway * 0.7, tip = -5 + Math.sin(t * 1.3 + a.a * 5) * 2;
      if (a.lane) { const L = a.lane, k = L.t / L.delay, dn = smooth((k - 0.86) / 0.14), x = a.mix; base.lerp(V(L.x, -5, -74), x); yaw = lerp(yaw, 0, x); phi = lerp(phi, lerp(1.75, 0.12, dn), x); len = lerp(len, 86, x); c0 = lerp(c0, lerp(0.3, -0.2, dn), x); tip = lerp(tip, lerp(1.5, -0.1, dn), x); }
      a.t.arm(base, yaw, phi, len, s => c0 + tip * s * s, a.lane ? 0 : sway * 0.8);
    }
  }
}
