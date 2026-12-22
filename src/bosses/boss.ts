import * as THREE from 'three';
import type { World } from '../core/world';
import type { Audio } from '../core/audio';
import type { BossId } from '../core/save';
import type { MoodName } from '../world/env';
import type { Lightning } from '../world/lightning';
import type { Hazards } from './hazards';
import { V, Tendril, clamp01, lerp, skin, smooth } from './parts';

export interface Ctx {
  world: World; audio: Audio; hazards: Hazards; bolts: Lightning; level: number;
  announce(text: string, sub?: string): void; hint(text: string): void;
  damaged(by: 'core' | 'shock'): void; dying(): void; defeated(): void; whirl(x: number, z: number, r?: number): void;
}
export type BossState = 'intro' | 'fight' | 'exposed' | 'stagger' | 'dying' | 'gone';

/** Shared boss brain: intro, attack cycle, exposed core, stagger and death. Subclasses supply the body and attacks. */
export abstract class Boss {
  abstract readonly id: BossId; abstract readonly name: string; abstract readonly title: string;
  abstract readonly mood: MoodName; abstract readonly theme: BossId; pitch = 55;
  maxHp = 5; hp = 5; state: BossState = 'intro'; t = 0; st = 0;
  readonly group = new THREE.Group(); readonly shared = { uHit: { value: 0 }, uPulse: { value: 0.6 } };
  protected wait = 1; protected count = 0; protected cycle = 3; rise = 0; protected flinch = 0;
  readonly core = { x: 0, y: 0, z: -80, k: 0 }; private coreMesh: THREE.Mesh; private beam: THREE.Mesh; private stalk: Tendril; private coreTake = false;
  focus = V(0, 22, -95);

  constructor(protected c: Ctx, coreColor: string) {
    const env = c.world.env, col = new THREE.Color(coreColor);
    this.coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.8), fog: false }));
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 60, 20, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.stalk = new Tendril(30, 9, s => 1.5 - s * 0.95, skin(env, this.shared, { base: '#3a2630', belly: '#8a5560', glow: coreColor, tile: [1, 5] }));
    this.group.add(this.coreMesh, this.beam, this.stalk.mesh); c.world.scene.add(this.group); this.hideCore();
  }
  private hideCore() { this.coreMesh.visible = this.beam.visible = this.stalk.mesh.visible = false; }
  /** 0 fresh, 1 nearly dead */
  protected get rage() { return 1 - this.hp / this.maxHp; }
  protected abstract attack(): number;
  protected abstract animate(dt: number, moved: number): void;
  /** Where the exposed core's stalk grows from */
  protected abstract root(): THREE.Vector3;
  protected onDamage() {}

  protected go(s: BossState) { this.state = s; this.st = 0; }
  protected lanes(n: number) { // distinct lanes, one always on the player
    const px = Math.max(-13, Math.min(13, this.c.world.player.x)), out = [px], all = [-13, -8, -3, 3, 8, 13].sort(() => Math.random() - 0.5);
    for (const a of all) if (out.length < n && out.every(o => Math.abs(o - a) > 5.5)) out.push(a); return out;
  }
  shock(): boolean { if (this.state === 'fight' || this.state === 'exposed') { this.damage('shock'); return true; } return false; }
  private damage(by: 'core' | 'shock') {
    this.hp--; this.shared.uHit.value = 1; this.flinch = 1; this.c.hazards.clear(); this.c.audio.fx('hit'); this.c.audio.roar(this.pitch * 1.25, 1.3, 0.8); this.c.world.cam.kick(1);
    this.c.world.spray.emit({ x: this.core.x, y: this.core.y, z: this.core.z, n: 80, vy: 5, spread: 13, size: 1, life: 0.9, color: '#ffb050', glow: 1 });
    this.onDamage(); this.c.damaged(by);
    if (this.hp <= 0) { this.go('dying'); this.c.audio.roar(this.pitch * 0.8, 4, 1.1); this.c.dying(); } else this.go('stagger');
  }
  update(dt: number, moved: number) {
    this.t += dt; this.st += dt; const w = this.c.world, p = w.player;
    this.shared.uHit.value *= Math.exp(-dt * 3.5); this.flinch *= Math.exp(-dt * 1.7);
    this.shared.uPulse.value = 0.45 + 0.3 * Math.sin(this.t * 2.4) + this.rage * 0.9;
    let open = 0;
    switch (this.state) {
      case 'intro': this.rise = smooth(this.st / 3.4); if (this.st > 4.4) { this.go('fight'); this.wait = 0.6; this.rise = 1; }
        if (this.st < 3.2) for (let i = 0; i < 4; i++) w.spray.emit({ x: this.focus.x + (Math.random() * 2 - 1) * 34, y: 2, z: this.focus.z + (Math.random() * 2 - 1) * 14, n: 1, vy: 26, spread: 7, size: 9, life: 2, box: 3 });
        break;
      case 'fight': this.wait -= dt;
        if (this.wait <= 0) { if (this.count >= this.cycle && !this.c.hazards.busy) { this.count = 0; this.expose(); } else if (this.count < this.cycle) { this.count++; this.wait = this.attack() * lerp(1, 0.72, this.rage) / (1 + 0.08 * this.c.level); } else this.wait = 0.1; }
        break;
      case 'exposed': open = 1; {
        const k = smooth(this.st / 1.7); this.core.z = lerp(-75, -0.6, k); this.core.x += (Math.sin(this.st * 0.9 + 1) * 7 - this.core.x) * dt * 0.5;
        this.core.y = w.sea.height(this.core.x, 0) + 3.7 + Math.sin(this.t * 3) * 0.25 + (1 - k) * 14;
        const up = p.y - p.surface();
        if (k > 0.96 && !this.coreTake && up > 0.7 && Math.abs(p.x - this.core.x) < 3) { this.coreTake = true; p.launch(13); this.damage('core'); }
        else if (this.st > 6.2) { this.go('fight'); this.wait = 0.8; } } break;
      case 'stagger': if (this.st > 1.9) { this.go('fight'); this.wait = 0.3; } break;
      case 'dying': this.rise = 1 - smooth((this.st - 0.8) / 3.6); this.shared.uHit.value = 0.06 + 0.28 * Math.abs(Math.sin(this.st * 14));
        if (Math.random() < dt * 14) { const x = this.focus.x + (Math.random() * 2 - 1) * 26, y = Math.random() * 38 * this.rise + 3; w.spray.emit({ x, y, z: this.focus.z + 12, n: 46, vy: 5, spread: 15, size: 5, life: 1.1, color: '#ff9a40', glow: 0.9 }); w.spray.emit({ x, y: 2, z: this.focus.z + 14, n: 24, vy: 26, spread: 8, size: 8, life: 1.7 }); this.c.audio.fx('slam', 0.6); w.cam.kick(0.6); }
        if (this.st > 4.8) { this.go('gone'); this.c.defeated(); } break;
    }
    // core rig
    this.core.k += (open - this.core.k) * (1 - Math.exp(-dt * 6)); const on = this.core.k > 0.03;
    this.coreMesh.visible = this.beam.visible = this.stalk.mesh.visible = on;
    if (on) {
      if (!open) this.core.z -= dt * 90;
      const c = this.core, r = this.root(), s = this.stalk; this.coreMesh.position.set(c.x, c.y, c.z); this.coreMesh.scale.setScalar(this.core.k * (1 + 0.12 * Math.sin(this.t * 9))); this.coreMesh.rotation.y = this.t;
      this.beam.position.set(c.x, c.y + 26, c.z); this.beam.scale.set(this.core.k, 1, this.core.k);
      s.pts.forEach((q, i) => { const k = i / (s.n - 1); q.set(lerp(r.x, c.x, k) + Math.sin(k * 5 + this.t * 2) * 2.2 * Math.sin(k * Math.PI), lerp(r.y, c.y, k) + Math.sin(k * Math.PI) * 17 + 0.6 * k, lerp(r.z, c.z - 0.6, k)); }); s.build(V(1, 0, 0));
      if (Math.random() < 0.5) w.spray.emit({ x: c.x, y: c.y, z: c.z, n: 1, spread: 2.5, size: 0.35, life: 0.6, gravity: -2, color: '#ffe0a0', glow: 1, box: 0.8 });
    }
    this.animate(dt, moved);
  }
  private expose() {
    this.go('exposed'); this.coreTake = false; this.core.z = -75; this.core.x = Math.max(-9, Math.min(9, this.c.world.player.x * 0.4 + (Math.random() * 2 - 1) * 5)); this.core.y = 20;
    this.c.audio.roar(this.pitch * 0.9, 1.6, 0.5); this.c.hint('Core exposed: jump into the light');
  }
  /** Distance fade-in from below the surface */
  protected sink(depth: number) { return -depth * (1 - clamp01(this.rise)); }
  dispose() {
    this.c.world.scene.remove(this.group);
    this.group.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => x.dispose()); } });
  }
}
