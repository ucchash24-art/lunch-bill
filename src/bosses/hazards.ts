import * as THREE from 'three';
import type { World } from '../core/world';
import type { Audio } from '../core/audio';
import { LANES } from '../world/ocean';

export interface Lane { x: number; half: number; t: number; delay: number; electric: boolean; fired: boolean; fade: number; onFire?: (l: Lane) => void; hold: number }
export interface Band { z: number; v: number; kind: 'jump' | 'dive'; done: boolean; wave: boolean; warned: boolean }
/** Telegraphed attacks. Lanes: get out of the strip. Bands: jump over or dive under. */
export class Hazards {
  lanes: Lane[] = []; bands: Band[] = [];
  constructor(private w: World, private audio: Audio, private hurt: (why: string, lethal: boolean) => boolean, private dodged: (kind: string) => void, private hint: (k: 'jump' | 'dive') => void) {}
  lane(x: number, delay: number, o: { half?: number; electric?: boolean; hold?: number; onFire?: (l: Lane) => void } = {}) {
    if (this.lanes.length >= LANES) return null;
    const l: Lane = { x, half: o.half ?? 3.4, t: 0, delay, electric: o.electric ?? false, fired: false, fade: 1, onFire: o.onFire, hold: o.hold ?? 0 };
    this.lanes.push(l); this.audio.fx('warn'); return l;
  }
  band(kind: 'jump' | 'dive', o: { from?: number; v?: number; wave?: boolean } = {}) {
    if (this.bands.length >= 2) return null;
    const b: Band = { z: o.from ?? -130, v: o.v ?? 52, kind, done: false, wave: o.wave ?? false, warned: false }; if (b.wave) this.w.breakers.spawn(b.z, 7.5, { v: b.v, fixed: true }); this.bands.push(b); this.audio.fx('warn'); return b;
  }
  clear() { this.lanes = []; this.bands = []; this.push(); this.w.breakers.clear(true); }
  get busy() { return this.lanes.length > 0 || this.bands.length > 0; }
  update(dt: number) {
    const p = this.w.player, S = this.w.spray, up = p.y - p.surface();
    for (const l of this.lanes) {
      l.t += dt;
      if (!l.fired && l.t >= l.delay) {
        l.fired = true; l.onFire?.(l); this.w.cam.kick(0.7);
        for (let z = -70; z < 6; z += 7) S.emit({ x: l.x, y: this.w.sea.height(l.x, z), z, n: 9, vy: 15, spread: 5, size: 2, life: 1, box: l.half * 0.7 });
        const near = Math.abs(p.x - l.x);
        if (near < l.half + 0.25) this.hurt(l.electric ? 'lightning' : 'slam', false); else if (near < l.half + 6) this.dodged('slam');
      }
      if (l.fired) {
        if (l.t < l.delay + l.hold) { if (Math.abs(p.x - l.x) < l.half) this.hurt('slam', false); if (Math.random() < 0.6) S.emit({ x: l.x, y: this.w.sea.height(l.x, -4), z: -4 - Math.random() * 60, n: 2, vy: 8, spread: 3, size: 1.2, box: l.half * 0.6 }); }
        else l.fade -= dt * 3.2;
      }
    }
    this.lanes = this.lanes.filter(l => l.fade > 0);
    for (const b of this.bands) {
      const before = b.z; b.z += b.v * dt;
      
      if (!b.warned && b.z > -b.v * 1.05) { b.warned = true; this.hint(b.kind); }
      if (b.kind === 'jump') for (let i = 0; i < 3; i++) { const x = (Math.random() * 2 - 1) * 28; S.emit({ x, y: this.w.sea.height(x, b.z), z: b.z, n: 1, vy: 5, vz: b.v * 0.5, spread: 1.5, size: 0.8, life: 0.45, box: 0.4, color: b.wave ? '#ffffff' : '#8fd4ff', glow: b.wave ? 0 : 0.8 }); }
      if (!b.done && before < 0 && b.z >= 0) {
        b.done = true; const safe = b.kind === 'jump' ? up > 0.75 || (!p.grounded && p.vy > 0) : p.diving || up > 4;
        if (safe) this.dodged(b.kind); else this.hurt(b.kind === 'jump' ? 'wave' : 'sweep', false);
      }
    }
    this.bands = this.bands.filter(b => { const live = b.z < 30; return live; });
    this.push();
  }
  private push() {
    const L = this.w.ocean.u.uLane.value as THREE.Vector4[], B = this.w.ocean.u.uBand.value as THREE.Vector4[];
    this.w.ocean.u.uTele.value = this.lanes.length + this.bands.length > 0 ? 1 : 0;
    L.forEach((v, i) => { const l = this.lanes[i]; if (!l) v.set(0, 1, 0, 0); else { const k = l.t / l.delay; v.set(l.x, l.half, l.fired ? l.fade * 1.6 : 0.3 + 0.7 * k * (0.75 + 0.25 * Math.sin(l.t * (10 + k * 20))), l.electric ? 1 : 0); } });
    B.forEach((v, i) => { const b = this.bands[i]; if (!b) v.set(0, 1, 0, 0); else v.set(b.z, 2.6, b.kind === 'dive' ? 0.9 : 1.1, b.kind === 'dive' ? 0 : b.wave ? 0 : 1); });
  }
}
