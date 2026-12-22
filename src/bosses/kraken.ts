import * as THREE from 'three';
import { Boss, type Ctx } from './boss';
import type { Band, Lane } from './hazards';
import { Tendril, V, eye, lerp, skin, smooth } from './parts';

interface Arm { t: Tendril; base: THREE.Vector3; yaw: number; seed: number; lane: Lane | null; band: Band | null; mix: number }

/** Colossal squid: tentacle slams, low sweeps and whirlpools. */
export class Kraken extends Boss {
  readonly id = 'kraken'; readonly name = 'Kraken'; readonly title = 'The drowned hand'; readonly mood = 'storm'; readonly theme = 'kraken';
  private head = new THREE.Group(); private arms: Arm[] = []; private eyes; private n = 0;
  constructor(c: Ctx) {
    super(c, '#ff7a3c'); this.pitch = 48; const env = c.world.env;
    const mat = skin(env, this.shared, { base: '#8e2f35', belly: '#d9917a', glow: '#a3281a', tile: [3, 2.2], bump: 1.3 });
    // mantle: a swollen, ridged bulb leaning back from the player
    const g = new THREE.SphereGeometry(1, 64, 48), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = Math.max(0, y), a = Math.atan2(z, x);
      const w = 1 + Math.sin(a * 9 + y * 4) * 0.028 + Math.sin(a * 5 + y * 9) * 0.02 - Math.exp(-((y + 0.12) ** 2) * 22) * 0.17, brow = Math.exp(-((y - 0.03) ** 2) * 60) * Math.max(0, z) * 0.16;
      p.setXYZ(i, x * 15.5 * w * (1 + up * 0.12), y * (y > 0 ? 34 : 13) + brow * 10, z * 14 * w + brow * 17 - up * up * 17);
    }
    g.computeVertexNormals(); const body = new THREE.Mesh(g, mat); this.head.add(body);
    this.eyes = [-1, 1].map(s => { const e = eye(env, 3.5, '#ffb21a', 1); e.mesh.position.set(s * 9, -1.2, 10.6); this.head.add(e.mesh);
      const lid = new THREE.Mesh(new THREE.TorusGeometry(3.7, 1.05, 12, 30), mat); lid.position.copy(e.mesh.position); lid.scale.set(1, 0.92, 1); lid.rotation.y = s * 0.5; this.head.add(lid); return e; });
    this.group.add(this.head);
    const tm = skin(env, this.shared, { base: '#7f2a33', belly: '#e0a48c', glow: '#ff6a3a', mode: 'suckers', tile: [2, 9], bump: 1 });
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1, k = Math.floor(i / 2), t = new Tendril(44, 14, x => 2.9 * Math.pow(1 - x, 0.72) + 0.16, tm);
      this.arms.push({ t, base: V(s * (13 + k * 9), -6, -94 + k * 9), yaw: s * (0.45 + k * 0.34), seed: i * 1.7, lane: null, band: null, mix: 0 }); this.group.add(t.mesh);
    }
    this.focus.set(0, 17, -96);
  }
  protected root() { return V(this.core.x * 0.5, 4, -84); }
  private free(x: number) { return this.arms.filter(a => !a.lane && !a.band).sort((a, b) => Math.abs(a.base.x - x) - Math.abs(b.base.x - x))[0]; }
  protected attack() {
    const k = this.n++ % 4, h = this.c.hazards;
    if (k === 1) { const b = h.band('dive', { v: 58, from: -120 }); const a = this.free(0); if (b && a) a.band = b; return 3; }
    if (k === 3) { const w = this.c.world.player; this.c.whirl(w.x > 0 ? -7 : 7, -190, 8); this.c.whirl(w.x > 0 ? 8 : -8, -260, 7); this.slam(this.lanes(1), 1.5); return 3; }
    this.slam(this.lanes(1 + Math.round(this.rage * 2) + (k === 2 ? 1 : 0)), lerp(1.55, 1.15, this.rage)); return 2.7;
  }
  private slam(xs: number[], delay: number) {
    xs.forEach((x, i) => { const l = this.c.hazards.lane(x, delay + i * 0.28, { onFire: () => this.c.audio.fx('slam') }), a = this.free(x); if (l && a) a.lane = l; });
  }
  protected animate(dt: number) {
    const w = this.c.world, y = this.sink(60), px = w.player.x, t = this.t;
    this.head.position.set(Math.sin(t * 0.4) * 3, 13 + y + Math.sin(t * 0.9) * 1.6 - this.flinch * 6, -100 - this.flinch * 9); this.head.rotation.set(0.05 + Math.sin(t * 0.7) * 0.03 - this.flinch * 0.4, px * -0.008, Math.sin(t * 0.5) * 0.05);
    this.head.scale.set(1 + Math.sin(t * 1.8) * 0.018, 1 - Math.sin(t * 1.8) * 0.018, 1);
    for (const e of this.eyes) { e.mesh.rotation.set(0.12, px * 0.012 + (e.mesh.position.x > 0 ? 0.16 : -0.16), 0); e.u.uOpen.value = this.state === 'dying' ? 0.2 : 1 - this.flinch * 0.75; e.u.uDil.value = this.rage; }
    for (const a of this.arms) {
      const l = a.lane, b = a.band;
      if (l && l.fade <= 0 && l.fired) a.lane = null; else if (l && !this.c.hazards.lanes.includes(l)) a.lane = null;
      if (b && !this.c.hazards.bands.includes(b)) a.band = null;
      const act = a.lane || a.band ? 1 : 0; a.mix += (act - a.mix) * (1 - Math.exp(-dt * (act ? 9 : 2.6)));
      if (a.band) { // laid across the water, sweeping towards the player
        const s = Math.sign(a.base.x) || 1; a.t.pts.forEach((q, i) => { const k = i / (a.t.n - 1), x = s * lerp(52, -34, k); q.set(x, w.sea.height(x, a.band!.z) + 3.1 + Math.sin(k * 9 - t * 9) * 0.5 + Math.pow(1 - k, 3) * 9 + (1 - a.mix) * 26, a.band!.z - Math.pow(1 - k, 2) * 14); }); a.t.build(V(0, 0, 1));
        w.spray.emit({ x: (Math.random() * 2 - 1) * 24, y: 2.5, z: a.band.z, n: 2, vy: 2, spread: 3, size: 0.9, life: 0.7 }); continue;
      }
      const sway = Math.sin(t * 0.9 + a.seed), base = a.base.clone(); base.y += y;
      let phi = 1.45 + sway * 0.12, len = 50, c0 = -0.7 + sway * 0.5, tip = -4.6 + Math.sin(t * 1.4 + a.seed * 2) * 1.6, yaw = a.yaw + Math.sin(t * 0.6 + a.seed) * 0.2;
      if (a.lane) {
        const L = a.lane, k = L.t / L.delay, down = smooth((k - 0.86) / 0.14), m = a.mix; base.x = lerp(base.x, L.x, m); base.z = lerp(base.z, -72, m); yaw = lerp(yaw, 0, m);
        phi = lerp(phi, lerp(1.75, 0.13, down), m); len = lerp(len, 84, m); c0 = lerp(c0, lerp(0.3, -0.2, down), m); tip = lerp(tip, lerp(1.5, -0.1, down), m);
      }
      a.t.arm(base, yaw, phi, len, s => c0 + tip * s * s, a.lane ? 0 : sway * 0.6);
    }
  }
}
