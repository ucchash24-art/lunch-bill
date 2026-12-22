import * as THREE from 'three';
import { Sea } from '../world/waves';
import { Env } from '../world/env';
import { makeSky } from '../world/sky';
import { Ocean } from '../world/ocean';
import { Barrel, Tsunami } from '../world/tsunami';
import { Breakers, type Breaker } from '../world/breakers';
import { Crowns } from '../world/crown';
import { Spray, makeRain } from '../world/spray';
import { Player, type Controls, type PlayerEvents } from '../player/player';
import { Surfer } from '../player/surfer';
import { CameraRig } from './camera';
import { View } from './view';
import { PRESETS } from './quality';

export type Meet = 'over' | 'under' | 'lip' | 'smash' | 'boost';
/** Everything physical: sea, sky, wave, surfer, camera and particles. Knows nothing about rules or score. */
export class World {
  readonly scene = new THREE.Scene();
  readonly sea = new Sea(); readonly env = new Env(this.sea); readonly view: View;
  readonly ocean = new Ocean(this.env); readonly tsunami = new Tsunami(this.env); readonly barrel = new Barrel(this.env);
  readonly spray = new Spray(this.env, 10000); readonly crowns = new Crowns(this.env); readonly breakers = new Breakers(this.env, this.sea, this.spray); private rain = makeRain(this.env);
  readonly player: Player; readonly surfer = new Surfer(); readonly cam: CameraRig;
  /** Hooks for the rules layer; called after the world has made its own splash */
  events: Partial<PlayerEvents & { meet(how: Meet, b: Breaker): void }> = {};
  /** 0..1 closeness of the next breaker, for sound and body language */
  looming = 0;
  time = 0; dist = 0; seaState = 1; rainTarget = 0;
  private emitAcc = 0; private expo = 1; private fwd = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.view = new View(canvas, this.scene); this.cam = new CameraRig(this.view.camera);
    this.env.addTo(this.scene);
    this.scene.add(makeSky(this.env), this.ocean.mesh, this.tsunami.mesh, this.barrel.mesh, this.breakers.group, this.crowns.group, this.spray.points, this.rain.mesh, this.surfer.root);
    this.player = new Player(this.sea, this.barrel, {
      jump: p => { this.splash(this.player.x, 26, 5, 0.3); this.events.jump?.(p); },
      land: (i, t, c, a) => { if (i > 9) this.crowns.burst(this.player.x, this.player.y - 0.3, -0.2, { reach: 1.2 + i * 0.13, height: 1 + i * 0.13, up: true, life: 0.75, drift: 0.55 }); this.splash(this.player.x, Math.min(150, i * 6), 3 + i * 0.3, 0.17); this.cam.kick(Math.min(0.6, i * 0.022)); this.cam.punch(i * 0.012, -i * 0.05); this.surfer.absorb(i); this.events.land?.(i, t, c, a); },
      dive: () => { this.crowns.burst(this.player.x, this.player.y - 0.2, -0.6, { reach: 2.4, height: 2.4, up: true, life: 0.7, drift: 0.5 }); this.splash(this.player.x, 45, 5, 0.4); this.events.dive?.(); },
      surface: () => { this.crowns.burst(this.player.x, this.player.y - 0.2, 0, { reach: 2.6, height: 3.2, up: true, life: 0.8, drift: 0.6 }); this.splash(this.player.x, 60, 7, 0.4); this.events.surface?.(); },
      trick: t => this.events.trick?.(t), boost: () => { this.splash(this.player.x, 30, 4, 0.35); this.events.boost?.(); },
    });
    this.view.onTier = t => { const p = PRESETS[t]; this.ocean.setDetail(...p.grid); this.spray.density = p.density; };
    this.view.setTier(this.view.auto); this.sea.update(0, 0); this.player.reset();
  }
  reset() { this.dist = 0; this.breakers.clear(); this.crowns.clear(); this.looming = 0; this.barrel.stop(); this.sea.ridge.y = 0; this.sea.ring.w = 0; for (const d of this.sea.dents) d.set(0, 9999, 1, 0); this.ocean.clearWake(); this.sea.update(0, this.time); this.player.reset(); this.tsunami.snap(); }

  splash(x: number, n: number, power: number, size = 0.35, z = 0, y?: number) {
    const s = z === 0 ? this.player.speed : 0;
    this.spray.emit({ x, y: y ?? this.sea.height(x, z) + 0.1, z: z + 0.2, n, vy: power, vz: -s * 0.55, spread: power * 0.55, size, life: 0.75, box: 0.5 });
  }

  step(dt: number, c: Controls) {
    this.time += dt; const p = this.player, moved = p.frozen ? 0 : p.speed * dt;
    this.dist += moved;
    const calm = 1 - 0.7 * this.barrel.inside; this.sea.state += (this.seaState * calm - this.sea.state) * (1 - Math.exp(-dt * 1.2));
    this.sea.update(this.dist, this.time); this.sea.ridge.x += moved; this.sea.ring.y += moved * 0;
    this.barrel.update(moved); this.tsunami.update(dt); this.breakers.update(dt, moved); this.crowns.update(dt, moved);
    p.update(dt, c); if (!p.frozen) this.meet();
    this.ocean.wake(p.x, p.grounded && p.dive === 0 ? 1 : 0, Math.abs(p.carve), moved);
    this.trail(dt);
    this.env.update(dt, this.time, this.dist); this.spray.update(dt, moved);
    this.present(dt);
  }
  /** The player and a breaker arrive at the same place */
  private meet() {
    const p = this.player; let near = 0;
    for (const b of this.breakers.list) {
      if (!b.live || b.met) continue; const eta = -b.z / (b.v + (b.fixed ? 0 : p.speed)); if (eta > 0 && eta < 1.6) near = Math.max(near, 1 - eta / 1.6);
      if (b.z < -b.H * 0.1) continue; b.met = true;
      const top = this.breakers.top(b, p.x), up = p.y - this.sea.height(p.x, 0) , how: Meet = p.diving ? 'under' : !p.grounded && up > top * 0.95 ? 'over' : !p.grounded && up > top * 0.42 ? 'lip' : p.boosting ? 'boost' : 'smash';
      if (how !== 'over') this.breakers.tear(b, p.x, p.y + (how === 'under' ? 0 : 1.1));
      const k = how === 'boost' ? 1 : how === 'smash' ? 0.8 : how === 'lip' ? 0.6 : how === 'under' ? 0.3 : 0.1;
      if (k > 0.2) { this.crowns.burst(p.x, p.y + 1, -0.6, { reach: 5 + 6 * k, height: 5 + 4 * k, hole: 0.9, life: 0.75 + k * 0.4, drift: 0.72 }); this.crowns.burst(p.x, p.y + 0.9, 0.4, { reach: 9 + 9 * k, height: 2 + 3 * k, hole: 1.3, life: 0.9 + k * 0.4, drift: 0.5 }); this.crowns.burst(p.x, p.y - 0.4, -1, { reach: 4 + 4 * k, height: 4 + 5 * k, hole: 0.8, up: true, life: 1, drift: 0.66 }); }
      // a sheet of water bursting past on every side, plus heavy chunks thrown forward with the surfer
      for (const s of [-1, 1]) this.spray.emit({ x: p.x + s, y: p.y + 1, z: 0, n: 46 * k, vx: s * 15, vy: 10, vz: -p.speed * 0.35, spread: 6, size: 0.8, life: 1, box: 1.2, gravity: 17 });
      this.spray.emit({ x: p.x, y: p.y + 2, z: -1, n: 60 * k, vy: 15, vz: -p.speed * 0.75, spread: 8, size: 0.55, life: 1.1, box: 1.8, gravity: 20 });
      this.spray.emit({ x: p.x, y: p.y + 1, z: 1, n: 170 * k, vy: 7, vz: -p.speed * 0.6, spread: 11, size: 0.13, life: 1, box: 2, gravity: 16 });
      this.cam.kick(0.25 + k * 0.85); this.cam.punch(k * 2.1, -k * 10); this.surfer.absorb(26 * k); this.lens = Math.max(this.lens, k); this.view.grade.uniforms.uFade.value = Math.max(this.view.grade.uniforms.uFade.value, k * 0.1);
      this.events.meet?.(how, b);
    }
    this.looming = near; this.surfer.brace = p.grounded && p.dive === 0 && near > 0.72 ? 1 : 0;
  }
  private lens = 0;
  /** Camera and visuals only. Also used while menus are open. */
  present(dt: number) {
    const p = this.player, s = { ...this.sea.sample(p.x, 0) }, a = this.sea.height(p.x, -1.4), b = this.sea.height(p.x, 1.4), dx = s.dx, dz = (b - a) / 2.8;
    this.surfer.update(dt, p, dx, dz, this.tsunami.threat);
    this.cam.update(dt, p, this.sea, this.barrel.inside);
    this.spray.uScale.value = this.view.pointScale;
    // eye adaptation: the sun is always ahead, so shots looking back need more light
    const back = this.view.camera.getWorldDirection(this.fwd).z; this.expo += (1 + Math.max(0, back) * 0.9 - this.expo) * (1 - Math.exp(-dt * 4)); this.view.exposure = this.expo;
    const g = this.view.grade.uniforms, e = 1 - Math.exp(-dt * 5);
    g.uTime.value = this.time % 100; g.uRush.value += ((p.boosting ? 1 : 0) + this.barrel.inside * 0.25 - g.uRush.value) * e;
    g.uHurt.value *= Math.exp(-dt * 1.8); g.uFade.value *= Math.exp(-dt * 2.6);
    const rain = Math.max(this.rainTarget, this.env.storm > 0.4 ? this.env.storm : 0);
    this.rain.u.uAmount.value += (rain - this.rain.u.uAmount.value) * e * 0.3; this.rain.u.uSlant.value = 0.5 + p.speed * 0.03; this.rain.mesh.visible = this.rain.u.uAmount.value > 0.02;
    this.lens *= Math.exp(-dt * 0.9); g.uWet.value = Math.min(1, this.rain.u.uAmount.value * 0.7 + this.barrel.inside * 0.5 + this.lens);
    (this.ocean.u.uShadow.value as THREE.Vector3).set(p.x, Math.max(0, p.y - s.h), this.surfer.root.visible && p.dive <= 0 ? 1 / (1 + Math.max(0, p.y - s.h) * 0.12) : 0);
    this.ocean.u.uShade.value = this.tsunami.threat;
  }
  /** Continuous spray from the board, the wave's lip and its base */
  private trail(dt: number) {
    const p = this.player, S = this.spray; this.emitAcc += dt; const tick = 1 / 60;
    while (this.emitAcc > tick) {
      this.emitAcc -= tick;
      if (p.grounded && p.dive === 0 && !p.frozen) {
        const c = p.carve, k = Math.abs(c), v = p.speed;
        if (Math.random() < 0.7) S.emit({ x: p.x, y: p.y + 0.05, z: 0.85, n: 1, vy: 1.6 + v * 0.02, vz: -v * 0.45, spread: 0.8, box: 0.18, size: 0.17, life: 0.55 });
        if (k > 0.22) S.emit({ x: p.x - Math.sign(c) * 0.3, y: p.y + 0.05, z: 0.4, n: 1 + k * 4, vx: -Math.sign(c) * (2 + k * 7), vy: 2 + k * 5, vz: -v * 0.6, spread: 1 + k, box: 0.35, size: 0.15 + k * 0.17, life: 0.75 });
        if (p.boosting) for (const s of [-1, 1]) S.emit({ x: p.x + s * 0.25, y: p.y + 0.1, z: 0.7, n: 2, vx: s * 4.5, vy: 4.6, vz: -v * 0.5, spread: 0.9, box: 0.2, size: 0.26, life: 0.7 });
      }
      // mist thrown off the flanks and lip of the tsunami
      if (Math.random() < 0.75) {
        const H = this.tsunami.height, s = Math.random() < 0.5 ? -1 : 1, z = -30 - Math.random() * 190, half = this.tsunami.u.uHalf.value;
        const lip = Math.random() < 0.55, f = 1 - (-z / 460) * 0.55;
        S.emit({ x: s * (half * (lip ? 0.75 : 0.72) + -z * 0.16), y: lip ? H * f * 0.86 : 2, z, n: 1, vx: -s * 9, vy: lip ? 3 : 9, spread: 3, box: 5, size: lip ? 5 : 8, life: 2, gravity: lip ? 9 : 5 });
      }
    }
  }
}
