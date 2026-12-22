import * as THREE from 'three';
import { Boss, type Ctx } from './boss';
import { Tendril, V, clamp01, eye, lerp, skin, smooth } from './parts';

/** A giant of thunderhead and seawater: lightning, electrified swells and rogue waves. */
export class StormKing extends Boss {
  readonly id = 'stormking'; readonly name = 'Storm King'; readonly title = 'Lord of the breaking sky'; readonly mood = 'storm'; readonly theme = 'stormking';
  private torso = new THREE.Group(); private skull = new THREE.Group(); private eyes; private armL: Tendril; private armR: Tendril; private fists: THREE.Mesh[]; private trident = new THREE.Group(); private beard: Tendril[] = []; private n = 0; private raise = 0; private raiseTo = 0; private halo = 0;
  constructor(c: Ctx) {
    super(c, '#8fdcff'); this.maxHp = this.hp = 6; this.pitch = 40; const env = c.world.env;
    const mat = skin(env, this.shared, { base: '#3d5468', belly: '#6f8fa3', glow: '#4a9ad0', mode: 'cracks', tile: [1.3, 0.9], bump: 1.5 }), metal = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 3.2, 5), fog: false });
    const blob = (r: THREE.Vector3Tuple, p: THREE.Vector3Tuple, seed: number, to: THREE.Group) => { const g = new THREE.SphereGeometry(1, 44, 32), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 1 + Math.sin(x * 5 + seed) * Math.sin(y * 6 + seed) * 0.05 + Math.sin(z * 9 + x * 4 + seed) * 0.03; a.setXYZ(i, x * r[0] * k, y * r[1] * k, z * r[2] * k); } g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.position.set(...p); to.add(m); return m; };
    blob([17, 24, 12], [0, 4, 0], 1, this.torso); // waist rising from the sea
    blob([13, 9.5, 8.5], [-9.5, 29, 4.5], 2, this.torso).rotation.z = 0.2; blob([13, 9.5, 8.5], [9.5, 29, 4.5], 3, this.torso).rotation.z = -0.2; // chest
    blob([10.5, 10, 9.5], [-24, 34, 0], 4, this.torso); blob([10.5, 10, 9.5], [24, 34, 0], 5, this.torso); blob([8, 10, 8], [0, 41, 0], 6, this.torso);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) blob([4.6, 3.4, 3], [s * 5.4, 17.5 - i * 6.2, 10.2 - i * 0.5], 7 + i, this.torso);
    blob([7.4, 9.4, 8.2], [0, 0, 0], 11, this.skull); blob([6.4, 3.8, 5.4], [0, -6.2, 2.6], 12, this.skull); blob([7.6, 1.9, 3.4], [0, 3.1, 6], 13, this.skull); blob([1.5, 3.2, 2], [0, -0.6, 8], 14, this.skull);
    this.eyes = [-1, 1].map(s => { const e = eye(env, 1.35, '#c4f0ff', 0); e.mesh.position.set(s * 3.1, 0.9, 6.9); this.skull.add(e.mesh); return e; });
    for (let i = 0; i < 9; i++) { const a = -Math.PI * 0.05 - (i / 8) * Math.PI * 0.9, h = i % 2 ? 8 : 13.5; const m = new THREE.Mesh(new THREE.ConeGeometry(1.05, h, 5), i % 2 ? mat : metal); m.position.set(Math.cos(a) * 7.4, 6.6 + h * 0.4, Math.sin(-a) * -4 + 1.5); m.rotation.z = -Math.cos(a) * 0.34; this.skull.add(m); }
    const band = new THREE.Mesh(new THREE.TorusGeometry(7.5, 1, 8, 40), mat); band.rotation.x = Math.PI / 2; band.position.y = 6; this.skull.add(band); this.skull.position.set(0, 55, 3); this.skull.scale.setScalar(1.15); this.torso.add(this.skull);
    const water = skin(env, this.shared, { base: '#56808f', belly: '#bfe0e6', glow: '#7fd0ff', mode: 'cracks', tile: [1, 3], bump: 1 });
    for (let i = 0; i < 9; i++) { const t = new Tendril(16, 8, s => 1.7 * (1 - s) + 0.1, water); this.beard.push(t); this.torso.add(t.mesh); }
    const ar = (s: number) => 6.4 - 3 * s + Math.sin(s * Math.PI * 2) * 0.9; this.armL = new Tendril(30, 16, ar, mat); this.armR = new Tendril(30, 16, ar, mat); this.group.add(this.torso, this.armL.mesh, this.armR.mesh);
    this.fists = [0, 1].map(i => { const h = new THREE.Group(); const m = blob([5.2, 5.4, 4.8], [0, 0, 0], 20 + i, h); this.group.add(m); return m; });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 74, 10), mat); this.trident.add(shaft); for (const x of [-5, 0, 5]) { const p = new THREE.Mesh(new THREE.ConeGeometry(1.2, x ? 12 : 17, 6), metal); p.position.set(x, 37 + (x ? 6 : 9), 0); this.trident.add(p); } const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 11, 8), metal); bar.rotation.z = Math.PI / 2; bar.position.y = 37; this.trident.add(bar); this.group.add(this.trident); this.focus.set(0, 40, -118);
  }
  protected root() { return V(-26, 12, -100); }
  private bolt(x: number, z = 0) { const y = this.c.world.sea.height(x, z); this.c.bolts.strike(V(x + (Math.random() * 2 - 1) * 12, 90, z - 26), V(x, y, z), 0.42, 0.42); this.c.world.env.flash = 0.7; }
  protected attack() {
    const k = this.n++ % 4, h = this.c.hazards; this.raiseTo = 1; this.halo = 1.6;
    if (k === 0 || k === 2) { const xs = this.lanes(2 + Math.round(this.rage * 2)); xs.forEach((x, i) => h.lane(x, 1.35 + i * lerp(0.4, 0.22, this.rage), { half: 2.9, electric: true, onFire: l => { this.bolt(l.x, -1); this.bolt(l.x, -34); this.c.audio.fx('zap'); } })); return 3; }
    if (k === 1) { this.bolt(0, -110); this.c.audio.fx('zap'); h.band('jump', { v: 56 }); if (this.rage > 0.3) h.band('jump', { v: 56, from: -205 }); return this.rage > 0.3 ? 4 : 3; }
    h.band('jump', { v: 46, wave: true, from: -140 }); this.c.audio.fx('slam'); const xs = this.lanes(2); xs.forEach((x, i) => h.lane(x, 3.2 + i * 0.3, { half: 2.9, electric: true, onFire: l => { this.bolt(l.x, -1); this.c.audio.fx('zap'); } })); return 4.8;
  }
  protected animate(dt: number) {
    const t = this.t, y = this.sink(110), px = this.c.world.player.x; this.halo -= dt; if (this.halo < 0) this.raiseTo = 0; this.raise += (this.raiseTo - this.raise) * (1 - Math.exp(-dt * 4));
    const b = Math.sin(t * 0.8) * 1.2, z = -122 - this.flinch * 10; this.torso.position.set(Math.sin(t * 0.35) * 4, y + b, z); this.torso.rotation.set(0.1 + this.flinch * -0.25 + this.raise * -0.06, px * -0.004, Math.sin(t * 0.4) * 0.03);
    this.skull.rotation.set(0.24 - this.raise * 0.2 + this.flinch * 0.4, px * 0.012, Math.sin(t * 0.7) * 0.05);
    for (const e of this.eyes) { e.u.uDil.value = 1; e.u.uOpen.value = this.state === 'dying' ? 0.15 : 1 - this.flinch * 0.6; }
    this.beard.forEach((q, i) => { const s = i / 8 - 0.5; q.arm(V(s * 11, 47.5 - Math.abs(s) * -2, 8.5 - Math.abs(s) * 4), s * 1.1, -0.8, 13 - Math.abs(s) * 7, u => -1.4 + Math.sin(t * 2.2 + i * 1.3 + u * 4) * 1.5, Math.sin(t + i) * 0.4); });
    const T = this.torso.position; // arms are laid out by shoulder, elbow and hand
    const arm = (a: Tendril, s: number, hand: THREE.Vector3) => { const sh = V(T.x + s * 27, T.y + 34, T.z), el = V(lerp(sh.x, hand.x, 0.5) + s * 9, lerp(sh.y, hand.y, 0.5) - 7, lerp(sh.z, hand.z, 0.5) - 4); a.pts.forEach((p, i) => { const k = i / (a.n - 1), m = 1 - k; p.set(m * m * sh.x + 2 * m * k * el.x + k * k * hand.x, m * m * sh.y + 2 * m * k * el.y + k * k * hand.y, m * m * sh.z + 2 * m * k * el.z + k * k * hand.z); }); a.build(V(0, 0, 1)); };
    const R = V(T.x + 38 - this.raise * 3, T.y + 28 + this.raise * 26, T.z + 17), L = V(T.x - 38 + this.core.k * 8, T.y + 17 + b * 2 - this.core.k * 6 + Math.sin(t) * 2, T.z + 20); arm(this.armR, 1, R); arm(this.armL, -1, L);
    this.fists[0].position.copy(L); this.fists[1].position.copy(R); this.trident.position.set(R.x, R.y + 8, R.z + 1); this.trident.rotation.set(0.12 + this.raise * 0.1, 0, -0.1);
    if (this.rise > 0.5 && Math.random() < dt * (0.7 + this.raise * 7)) { const p = V(R.x, R.y + 58, R.z); this.c.bolts.strike(p.clone().add(V((Math.random() * 2 - 1) * 50, 60, -20)), p, 0.55, 0.3); this.c.world.env.flash = Math.max(this.c.world.env.flash, 0.45); }
    if (clamp01(this.rise) > 0.05) for (let i = 0; i < 2; i++) this.c.world.spray.emit({ x: T.x + (Math.random() * 2 - 1) * 26, y: 2, z: z + 13, n: 1, vy: 12, spread: 5, size: 7, life: 1.7 });
  }
  protected onDamage() { this.raiseTo = 0; this.raise = smooth(0.2); }
}
