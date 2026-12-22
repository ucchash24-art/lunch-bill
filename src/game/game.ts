import * as THREE from 'three';
import { Audio } from '../core/audio';
import { Input } from '../core/input';
import { PRESETS, type Tier } from '../core/quality';
import { Save } from '../core/save';
import { View } from '../core/view';
import { Surfer, type Pose } from '../player/surfer';
import { RideCamera } from '../ride/camera';
import { Rider } from '../ride/rider';
import { Session } from '../ride/session';
import { Ripples } from '../sea/ripples';
import { HEIGHT, Sea, ss } from '../sea/sea';
import { Sky } from '../sea/sky';
import { Spray } from '../sea/spray';
import { Quad, foamTexture } from '../sea/textures';
import { Trail } from '../sea/trail';
import { Water } from '../sea/water';
import type { UI } from '../ui/ui';

/** elevation, azimuth, cloud cover, seed: one sky per wave */
const SKIES = [[23, -28, 0.55, 0.13], [38, -46, 0.55, 0.37], [15, -20, 0.56, 0.61], [7.5, -17, 0.46, 0.82], [30, -60, 0.62, 0.29], [19, 24, 0.4, 0.48]];
const v = new THREE.Vector3(), side = new THREE.Vector3();

export class Game {
  readonly scene = new THREE.Scene(); readonly view: View; readonly sea = new Sea(); readonly rider = new Rider(this.sea); readonly session = new Session(this.sea, this.rider); readonly cam: RideCamera;
  readonly audio = new Audio(); readonly save = new Save(); readonly input: Input; readonly surfer = new Surfer(matchMedia("(pointer: coarse)").matches ? 0.75 : 1); readonly sky: Sky; readonly spray: Spray; private rip: Ripples; private trail = new Trail(); readonly water: Water; private foam: THREE.Texture; private hemi = new THREE.HemisphereLight('#bfe0ff', '#1277b8', 0);
  private quad = new Quad(); private sun = 0; private wet = 0; private taught = 0; private rideFrom = 0; private idle = 0; private t = 0; private foamSize = 0;
  constructor(canvas: HTMLCanvasElement, private ui: UI) {
    const vw = this.view = new View(canvas, this.scene), r = vw.renderer, q = this.save.data.settings.quality, tier = q === 'auto' ? vw.auto : q, p = PRESETS[tier]; this.cam = new RideCamera(vw.camera, this.sea);
    this.foam = foamTexture(r, this.quad, this.foamSize = p.foam); this.rip = new Ripples(p.ripple, p.waves); this.sky = new Sky(r, this.scene, p.sky); const s = SKIES[0]; this.sky.set(Sky.direction(s[0], s[1]), s[2], s[3]);
    this.water = new Water(this.sea, this.sky, this.rip, this.trail, this.foam); this.spray = new Spray(this.sky, this.foam); this.scene.add(this.water.mesh, this.spray.points, this.surfer.root, this.hemi);
    this.surfer.setLook({ board: ['#f3f1ea', '#0d4f8b', '#ff6a3d'], suit: '#10202e', trim: '#1c74b8' }); const l = this.sky.light, c = l.shadow.camera; l.castShadow = true; c.left = c.bottom = -2.4; c.right = c.top = 2.4; c.near = 1; c.far = 40; l.shadow.bias = -0.0008; l.shadow.normalBias = 0.012; l.shadow.radius = 3;
    vw.onTier = t => this.build(t); vw.setTier(tier); this.input = new Input(canvas); this.input.onGesture = () => { if (ui.screen === 'ride') this.audio.unlock(); }; this.input.onHop = () => this.rider.hop(); this.input.onPause = () => (ui.screen === 'ride' ? this.pause() : ui.screen === 'pause' && this.resume());
    this.session.onShift = d => { this.cam.shift(-d); this.spray.shift(d); };
    this.session.onPhase = ph => { if (ph === 'rise') this.audio.fx('wave'); if (ph === 'wave') this.rideFrom = this.sea.dist; if (ph === 'fade') { const d = this.sea.dist - this.rideFrom, b = this.save.data; if (this.playing) { b.waves++; const best = d > b.ride && b.ride > 0; b.ride = Math.max(b.ride, d); this.save.write(); ui.say(`${Math.round(d).toLocaleString('en-US')} metres`, best ? 'Your longest wave' : 'on one wave'); if (best) this.audio.fx('best'); } this.sun = (this.sun + 1) % SKIES.length; const n = SKIES[this.sun]; this.sky.begin(Sky.direction(n[0], n[1]), n[2], n[3]); } };
    // the title plays over a wave already being ridden
    this.sea.amp = 1; this.sea.offset = -6; this.sea.peel = 13; Object.assign(this.session, { phase: 'wave', length: 95 }); this.rider.reset(); this.applySettings(false); this.cam.snap(); this.cam.cine = true; this.cam.shot = 1; addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); this.audio.suspend(document.hidden); });
  }
  get playing() { return this.ui.screen === 'ride'; }
  private build(t: Tier) {
    const p = PRESETS[t], l = this.sky.light; if (p.foam !== this.foamSize) { this.foam.dispose(); this.foam = foamTexture(this.view.renderer, this.quad, this.foamSize = p.foam); this.water.u.tFoam.value = this.spray.u.tFoam.value = this.foam; }
    this.sky.resize(p.sky); const o = this.rip; this.rip = new Ripples(p.ripple, p.waves); this.water.setRipples(this.rip); o.dispose(); this.water.setDetail(p.detail); this.spray.density = p.spray; if (p.shadow) { l.shadow.mapSize.set(p.shadow, p.shadow); l.shadow.map?.dispose(); l.shadow.map = null; }
  }
  applySettings(quality: boolean) { const s = this.save.data.settings; this.audio.setVolumes(s.music, s.sfx); this.input.sensitivity = s.sensitivity; this.view.allowAdaptive = s.quality === 'auto'; if (quality) this.view.setTier(s.quality === 'auto' ? this.view.auto : s.quality); }
  start() { this.audio.unlock(); this.audio.fx('ui'); this.input.clear(); this.input.enabled = true; this.ui.show('ride'); this.rideFrom = this.sea.dist; this.session.t = Math.min(this.session.t, 25); this.taught = 0; this.idle = -2.5; this.cam.cine = false; }
  pause() { if (!this.playing) return; this.input.enabled = false; this.input.clear(); this.ui.show('pause'); }
  resume() { this.audio.unlock(); this.input.enabled = true; this.ui.show('ride'); }
  private coach(dt: number) {
    const i = this.input, st = i.steer, say = (n: number, a: string) => { this.taught = n; this.idle = 0; this.ui.say(a, '', 4); }; this.idle += dt;
    if (this.taught === 0 && this.idle > 1) say(1, i.touch ? 'Drag left to climb the wave, right to drop down' : 'A to climb the wave, D to drop down'); else if (this.taught === 1 && this.idle > 9 && Math.abs(st) < 0.1 && this.session.phase === 'wave') say(2, i.touch ? 'Drag back to steer up to the lip and fly' : 'Hold A all the way to the lip to fly'); else if (this.taught === 2 && this.idle > 12 && this.session.phase === 'wave') say(3, i.touch ? 'Pull down to slow into the barrel' : 'Hold S to slow into the barrel');
  }
  /** Hands-free surfing for the title screen: slow, linked turns */
  private pilot() { const t = this.t, b = this.rider.barrel; return { steer: Math.sin(t * 0.62) * 0.6 * (1 - b) + 0.08, stall: 0 }; }
  update(dt: number, draw = true) {
    const { sea, rider: r, ui } = this, frozen = ui.screen === 'pause'; this.input.poll(); ui.update(dt);
    if (!frozen) {
      this.t += dt; const from = sea.dist; this.session.step(dt); r.step(dt, this.playing ? this.input : this.pilot()); if (this.playing) this.coach(dt); this.effects(dt); this.spray.update(dt, sea.dist - from); this.sky.update(dt); this.cam.portrait = Math.max(0, 1 - innerWidth / innerHeight); this.cam.update(dt, r);
      const pose: Pose = { pos: r.pos, quat: r.quat, air: r.air, vy: r.vy, carve: Math.max(-1, Math.min(1, r.turn * 0.75)), speed: r.speed, stall: r.stall, barrel: r.barrel, spin: r.spin }; this.surfer.update(dt, pose);
      if (draw) { const k = r.air ? 0 : 1, tw = Math.min(1, Math.abs(r.turn) / 1.2); this.trail.update(this.view.renderer, dt, r.u + sea.flow + sea.origin, -sea.dist, 0.2 + 0.42 * tw, k * (0.55 + 0.4 * tw), k * (0.5 + 0.4 * tw)); }
    }
    this.audio.update({ speed: r.speed, turn: r.turn, air: r.air, barrel: r.barrel, wave: sea.amp, near: ss(24, -6, sea.peel), flow: r.flow, quiet: !this.playing }); if (draw) this.draw();
  }
  private effects(dt: number) {
    const { sea, rider: r, spray } = this, per = (n: number) => n * dt;
    for (const e of r.events) {
      if (e.k === 'launch') { this.audio.fx('launch'); spray.emit({ x: r.pos.x, y: r.pos.y, z: 0.6, n: 420, vx: -1, vy: 5, vz: -3, spread: 2.6, size: 0.02, life: 1.2 }); }
      if (e.k === 'land') { const k = Math.min(1, e.v / 9); this.audio.fx('land', k); this.surfer.absorb(e.v * 1.6); this.cam.bump(0.16 + 0.3 * k); this.input.rumble(0.3 + 0.5 * k, 160); spray.emit({ x: r.pos.x, y: r.pos.y + 0.1, z: 0.3, n: 400 + 700 * k, vy: 3.4, vz: -4, spread: 3.4, size: 0.021, life: 1 }); spray.emit({ x: r.pos.x, y: r.pos.y + 0.3, z: 0.6, n: 34, vy: 1.6, vz: -4, spread: 1.6, size: 0.6, life: 1.4, gravity: 1.5, mist: 1, alpha: 0.35 }); const d = this.save.data; if (this.playing && r.airTime > 1.2) { const best = r.airTime > d.air; d.air = Math.max(d.air, r.airTime); this.save.write(); this.ui.say(`${r.airTime.toFixed(1)} seconds of air`, best && d.waves ? 'Your longest yet' : '', 2); } }
      if (e.k === 'barrelOut') { this.audio.fx('spit'); this.wet = 1; this.input.rumble(0.5, 420); const h = sea.height(9); for (let i = 0; i < 4; i++) spray.emit({ x: sea.offset + 0.35 * h, y: 0.36 * h, z: 7 + i * 1.5, n: 26, vx: 0.8, vy: 0.4, vz: -r.along - 9, spread: 1.9, box: 1.3, size: 1.1, life: 1.9, gravity: 0.6, mist: 1, alpha: 0.4 }); const d = this.save.data; if (this.playing && e.v > 1.5) { const best = e.v > d.barrel; if (best) { d.barrel = e.v; this.save.write(); this.audio.fx('best'); } this.ui.say(`${e.v.toFixed(1)} seconds in the barrel`, best ? 'Your longest yet' : ''); } }
    } r.events.length = 0; this.wet = Math.max(0, this.wet - dt * 0.35);
    if (sea.amp > 0.35) { // wind lifting spray off the lip, and the lip landing
      for (let i = 0; i < 3; i++) { const z = sea.peel - 16 + Math.random() * 34, st = sea.stage(z); if (st < 1.02) continue; const h = sea.height(z); sea.point(sea.offset + (-0.42 + 0.12 * Math.random()) * HEIGHT, z, v); spray.emit({ x: v.x, y: v.y + 0.1, z, n: per(1100) * sea.amp, vx: -3.4, vy: 3.1, spread: 1.3, box: 0.7, size: 0.028, life: 1.5, gravity: 4 }); spray.emit({ x: v.x - 0.4, y: v.y + 0.3, z, n: per(17) * sea.amp, vx: -4.4, vy: 1.7, spread: 0.9, box: 0.8, size: 0.09 * h, life: 2, gravity: 0.8, mist: 1, alpha: 0.24 }); }
      for (let i = 0; i < 3; i++) { const z = sea.peel + 11 + Math.random() ** 1.5 * 60, h = sea.height(z); sea.point(sea.offset + (0.45 + Math.random() * 0.7) * HEIGHT, z, v); spray.emit({ x: v.x + 0.6, y: v.y + 0.2, z, n: per(900) * sea.amp, vx: 3.4, vy: 6, spread: 3.2, box: 1.4, size: 0.04, life: 1.3, gravity: 8 }); spray.emit({ x: v.x + 0.5, y: v.y + 0.6, z, n: per(20) * sea.amp, vx: 1.6, vy: 2.6, spread: 1.6, box: 1.7, size: 0.17 * h, life: 2.4, gravity: 1.3, mist: 1, alpha: 0.34 }); }
    }
    if (!r.air) { // the rail throws a sheet of water off the outside of every turn
      const k = Math.min(1.3, Math.abs(r.turn) * 1.5), s = Math.sign(r.turn), sp = r.speed / 13; side.set(1, 0, 0).applyQuaternion(r.quat); v.copy(r.pos).addScaledVector(r.fwd, -0.75).addScaledVector(side, -s * 0.2); const n = r.frame.n, out = -s * (2.2 + 4.5 * k) * sp, lift = 1.3 + 4.2 * k;
      spray.emit({ x: v.x, y: v.y + 0.08, z: v.z, n: per(200 + 15000 * k * k) * sp, vx: side.x * out + n.x * lift, vy: side.y * out + n.y * lift + 0.6, vz: side.z * out + n.z * lift - r.along * 0.35, spread: 0.5 + 0.9 * k, box: 0.12, size: 0.008 + 0.005 * k, life: 0.55 + 0.6 * k });
      if (k > 0.2) spray.emit({ x: v.x, y: v.y + 0.25, z: v.z, n: per(260 * k), vx: side.x * out * 0.7 + n.x * lift * 0.6, vy: side.y * out * 0.7 + n.y * lift * 0.6, vz: -r.along * 0.3, spread: 0.5, box: 0.2, size: 0.26, life: 0.75, gravity: 5, mist: 1, alpha: 0.34 });
    }
  }
  private draw() {
    const { sea, rider: r, view, water } = this, u = view.u, l = this.sky.light, sun = this.sky.u.uSun.value as THREE.Vector3; sea.sync(); this.rip.update(view.renderer, this.quad, sea.time);
    const lit = 1 - 0.8 * r.barrel; l.target.position.copy(r.pos); l.target.position.y += 0.8; l.position.copy(l.target.position).addScaledVector(sun, 20); l.intensity = 21 * lit; this.hemi.intensity = 0.5 + 0.7 * sea.amp;
    const alt = r.air ? r.pos.y - r.frame.p.y : 0; (water.u.uRider.value as THREE.Vector4).set(r.pos.x, r.pos.y, 0, lit * Math.max(0, 1 - alt * 0.25)); this.spray.u.uPx.value = view.pointScale;
    v.copy(sun).multiplyScalar(100).add(view.camera.position).project(view.camera); const on = sun.dot(view.camera.getWorldDirection(side)) > 0.2 ? ss(1.7, 0.8, Math.hypot(v.x, v.y)) : 0; (u.uSunUv.value as THREE.Vector2).set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); u.uShaft.value = view.tier === 'low' ? 0 : on; u.uTime.value = sea.time; u.uWet.value = this.wet; u.uRush.value = Math.min(1, Math.max(0, (r.speed - 12) / 8)) * 0.35; u.uExp.value += (1 + 0.5 * r.barrel - u.uExp.value) * 0.05; view.render();
  }
}
