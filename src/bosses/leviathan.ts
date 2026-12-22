import * as THREE from 'three';
import { Boss, type Ctx } from './boss';
import type { Lane } from './hazards';
import { Tendril, V, clamp01, eye, lerp, skin, smooth } from './parts';

const N = 64, SEG = 2.7;
/** Sea serpent that races alongside, charges head-on and brings its tail down across the lanes. */
export class Leviathan extends Boss {
  readonly id = 'leviathan'; readonly name = 'Leviathan'; readonly title = 'The current that hunts'; readonly mood = 'night'; readonly theme = 'leviathan';
  private body: Tendril; private fins: THREE.InstancedMesh; private head = new THREE.Group(); private jaw = new THREE.Group(); private eyes; private chain = Array.from({ length: N }, () => V());
  private side = 1; private charge: { lane: Lane; x: number } | null = null; private n = 0; private pos = V(40, -20, -160); private vel = V(0, 0, 1); private tail: Tendril; private tailLane: Lane | null = null; private tailMix = 0; private fluke: THREE.Mesh; private open = 0.2;
  constructor(c: Ctx) {
    super(c, '#5affd0'); this.maxHp = this.hp = 6; this.pitch = 70; const env = c.world.env;
    const sc = skin(env, this.shared, { base: '#1d6b5a', belly: '#c7d6a4', glow: '#3dffd0', mode: 'scales', tile: [3, 26], bump: 0.8 }), hide = skin(env, this.shared, { base: '#1c5a4e', belly: '#b9c79a', glow: '#3dffd0', tile: [3, 3], bump: 1 }), bone = skin(env, this.shared, { base: '#e8dfc4', belly: '#ffffff', glow: '#000000', tile: [1, 1], bump: 0.2 });
    this.body = new Tendril(N, 18, s => 5 * Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.2 + s * 0.8)), 0.6) * (1 - s * 0.35), sc);
    const f = new THREE.ConeGeometry(1, 1, 4); f.scale(0.18, 1, 0.9); f.translate(0, 0.5, 0); this.fins = new THREE.InstancedMesh(f, hide, N); this.fins.frustumCulled = false;
    // skull: long, heavy-browed, narrowing to a hooked snout. Faces +Z
    const shape = (top: boolean) => { const g = new THREE.SphereGeometry(1, 40, 28), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f0 = Math.max(0, z), w = lerp(1, 0.4, f0 * f0), brow = top ? Math.exp(-((z - 0.05) ** 2) * 18) * Math.max(0, y) * Math.min(1, Math.abs(x) * 2.2) * 0.6 : 0; const flat = top ? (y < 0 ? 0.25 : 1) : (y > 0 ? 0.2 : 0.75); p.setXYZ(i, x * 5.2 * w, (y * 4.1 * flat * lerp(1, 0.55, f0) + brow * 4) - (top ? f0 * f0 * f0 * 1 : 0), z * (z > 0 ? 12.5 : 6)); } g.computeVertexNormals(); return g; };
    this.head.add(new THREE.Mesh(shape(true), hide)); this.jaw.add(new THREE.Mesh(shape(false), hide)); this.jaw.position.set(0, -1.1, -1); this.head.add(this.jaw);
    const tooth = new THREE.ConeGeometry(0.34, 2.1, 7);
    for (let i = 0; i < 11; i++) for (const s of [-1, 1]) { const z = 1.4 + i * 0.95, w = 5.2 * lerp(1, 0.4, (z / 12.5) ** 2) * Math.sqrt(Math.max(0.03, 1 - (z / 12.5) ** 2)) * 0.9, big = i === 8 ? 1.7 : 1; const a = new THREE.Mesh(tooth, bone), b = new THREE.Mesh(tooth, bone); a.position.set(s * w, -1.1 - (z / 12.5) ** 3, z); a.rotation.x = Math.PI; a.scale.setScalar(big); b.position.set(s * w * 0.9, 0.9, z); b.scale.setScalar(0.85); this.head.add(a); this.jaw.add(b); }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.75 - i * 0.12, 8.5 - i * 1.5, 8), i ? hide : bone); h.position.set(s * (2.2 + i * 1.1), 3.1 - i * 1.3, -4.6); h.rotation.set(-1.15 - i * 0.12, 0, -s * (0.32 + i * 0.22)); this.head.add(h); }
    this.eyes = [-1, 1].map(s => { const e = eye(env, 1.25, '#7dffce', 1); e.mesh.position.set(s * 3.75, 1.75, 2.9); e.mesh.rotation.y = s * 0.75; this.head.add(e.mesh); return e; });
    this.tail = new Tendril(34, 14, s => 3.4 * Math.pow(1 - s, 0.6) + 0.45, sc);
    const fs = new THREE.Shape(); fs.moveTo(0, -2); fs.quadraticCurveTo(5, 1, 11, 8); fs.quadraticCurveTo(4, 5.5, 0, 6); fs.quadraticCurveTo(-4, 5.5, -11, 8); fs.quadraticCurveTo(-5, 1, 0, -2);
    this.fluke = new THREE.Mesh(new THREE.ExtrudeGeometry(fs, { depth: 0.5, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 2, curveSegments: 14 }), hide);
    this.head.scale.setScalar(1.15); this.group.add(this.body.mesh, this.fins, this.head, this.tail.mesh, this.fluke); this.chain.forEach((q, i) => q.set(40, -22, -160 - i * SEG)); this.focus.set(0, 14, -75);
  }
  protected root() { return V(this.side * 24, 2, -70); }
  protected attack() {
    const k = this.n++ % 4, h = this.c.hazards;
    if (k === 0 || (k === 2 && this.rage > 0.4)) { const x = this.lanes(1)[0], l = h.lane(x, lerp(2.1, 1.6, this.rage), { half: 4.6, onFire: () => { this.c.audio.fx('slam'); this.c.world.tsunami.threat = Math.min(0.6, this.c.world.tsunami.threat + 0.05); } }); if (l) { this.charge = { lane: l, x }; this.c.audio.roar(this.pitch, 1.6, 0.8); } return 4.2; }
    if (k === 1) { const xs = this.lanes(2); xs.forEach((x, i) => { const l = h.lane(x, 1.5 + i * 0.7, { half: 4, onFire: () => this.c.audio.fx('slam') }); if (l && !i) this.tailLane = l; }); return 3.3; }
    h.band('jump', { v: 62, wave: true }); if (this.rage > 0.3) h.band('jump', { v: 62, from: -215 }); return 3.2;
  }
  protected onDamage() { this.charge = null; this.tailLane = null; if (this.hp <= 0) this.focus.set(this.side * 9, 17, -84); else this.side *= -1; }
  protected animate(dt: number) {
    const t = this.t, w = this.c.world, S = this.pos, target = V(); let speed = 38;
    if (this.state === 'intro') { // breach across the bow
      const k = clamp01((this.st - 0.5) / 3.4), a = k * Math.PI; S.set(lerp(-62, 46, k), Math.sin(a) * 38 - 14, -92 + Math.sin(a) * 18); this.vel.set(1, Math.cos(a) * 1.1, 0.15);
    } else if (this.state === 'dying') { S.y += dt * (this.st < 1.9 ? Math.max(2, (30 - S.y) * 1.6) : -11 * (this.st - 1.4)); S.x += (this.side * 6 - S.x) * dt * 1.1; S.z += (-84 - S.z) * dt * 1.5; this.vel.set(-this.side * 0.5 + Math.sin(t * 7) * 0.3, this.st < 1.9 ? 0.7 : -0.9, 0.8); }
    else if (this.charge) {
      const L = this.charge.lane, left = L.delay - L.t;
      if (left > 0.75) { target.set(this.charge.x, -26, -150); speed = 150; this.step(target, speed, dt); }
      else { const k = (0.75 - left) / 0.75; S.set(this.charge.x, k < 1 ? lerp(-16, 3.2, smooth(k * 2)) : 3.2 - (k - 1) * 30, lerp(-150, 0, k)); this.vel.set(0, k < 0.5 ? 0.35 : k > 1 ? -0.5 : 0, 1); if (k > 2.2) { this.charge = null; this.side *= -1; this.chain.forEach((q, i) => q.set(this.side * 60, -30, -140 - i)); S.set(this.side * 60, -30, -140); } else w.cam.kick(0.35); }
    } else { target.set(this.side * (23 + Math.sin(t * 0.8) * 4), 13 + Math.sin(t * 1.5) * 6 - this.flinch * 12, -58 + Math.sin(t * 0.55) * 22); this.step(target, speed, dt); }
    this.open += ((this.charge || this.state === 'intro' || this.state === 'dying' ? 0.75 : 0.18 + 0.12 * Math.sin(t * 1.3)) - this.open) * dt * 6; this.jaw.rotation.x = this.open;
    // the body follows the head like a rope, with a vertical undulation layered on top
    const C = this.chain; C[0].copy(S); const drift = this.charge ? 0 : 34; for (let i = 1; i < N; i++) { C[i].z += dt * drift * 0.45; C[i].x += dt * drift * this.side * 0.9; const d = V().subVectors(C[i], C[i - 1]); d.setLength(SEG); C[i].copy(C[i - 1]).add(d); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), tan = V(), rt = V(), up = V();
    this.body.pts.forEach((p, i) => { const k = Math.min(1, i / 9); p.copy(C[i]); p.y += (Math.sin(i * 0.36 - t * 4.2) * 6.5 - i * 0.05) * k * (this.charge ? 0.25 : 1); }); this.body.build(V(1, 0, 0));
    this.body.pts.forEach((p, i) => { tan.subVectors(this.body.pts[Math.min(N - 1, i + 1)], this.body.pts[Math.max(0, i - 1)]).normalize(); rt.crossVectors(tan, V(0, 1, 0)).normalize(); up.crossVectors(rt, tan); const s = i / (N - 1), r = this.body.radius(s); q.setFromRotationMatrix(m.makeBasis(rt, up, tan.clone().negate())); m.compose(p.clone().addScaledVector(up, r * 0.8), q, V(1.6, (4.2 - s * 2.4) * (i % 2 ? 1 : 0.7), 2.6)); this.fins.setMatrixAt(i, m); }); this.fins.instanceMatrix.needsUpdate = true;
    this.head.position.copy(S); const look = S.clone().add(this.vel); this.head.up.set(0, 1, 0); q.copy(this.head.quaternion); this.head.lookAt(look); this.head.quaternion.slerpQuaternions(q, this.head.quaternion.clone(), this.charge ? 0.6 : 1 - Math.exp(-dt * 6));
    for (const e of this.eyes) e.u.uOpen.value = this.state === 'dying' ? 0.15 : 1 - this.flinch * 0.7;
    for (let i = 0; i < N; i += 5) { const p = this.body.pts[i]; if (Math.abs(p.y) < 6 && Math.random() < 0.4 && p.z > -170) w.spray.emit({ x: p.x, y: 0.5, z: p.z, n: 2, vy: 9, spread: 4, size: 2.6, life: 1, box: 3 }); }
    // tail strike
    const L = this.tailLane; if (L && !this.c.hazards.lanes.includes(L)) this.tailLane = null; this.tailMix += ((this.tailLane ? 1 : 0) - this.tailMix) * (1 - Math.exp(-dt * (this.tailLane ? 7 : 2.4)));
    this.tail.mesh.visible = this.fluke.visible = this.tailMix > 0.02;
    if (this.tail.mesh.visible) { const k = L ? L.t / L.delay : 1, d = L ? smooth((k - 0.86) / 0.14) : 1; if (L) this.tail.mesh.userData.x = L.x; this.tail.arm(V(this.tail.mesh.userData.x ?? 0, -6 - (1 - this.tailMix) * 62, -66), 0, lerp(1.8, 0.16, d), 64, s => lerp(0.7, -0.2, d) * s, 0);
      const p = this.tail.pts, e = p[p.length - 1]; tan.subVectors(e, p[p.length - 3]).normalize(); rt.set(1, 0, 0); up.crossVectors(tan, rt).normalize(); this.fluke.quaternion.setFromRotationMatrix(m.makeBasis(rt, tan, up.negate())); this.fluke.position.copy(e); }
  }
  private step(target: THREE.Vector3, speed: number, dt: number) { const d = V().subVectors(target, this.pos), l = d.length(); if (l > 0.01) { d.divideScalar(l); this.vel.lerp(this.charge ? d : V(d.x * 0.5, d.y * 0.7, -0.75), 1 - Math.exp(-dt * 3)); this.pos.addScaledVector(d, Math.min(l * 2.2, speed) * dt); } }
}
