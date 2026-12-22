import * as THREE from 'three';
import { LAMP_GAP, U } from './common';
import { City } from './city';
import { Ground, Shadow, makeSea, makeTerrain } from './ground';
import { Hero, type Look } from './hero';
import { Kit } from './kit';
import { propGeometry, vehicleGeometry } from './models';
import { Post } from './post';
import { Decals, Particles, makeRain, makeSky } from './sky';
import { setNoise, typeOf } from './terrain';
import { noiseTexture, signAtlas } from './textures';
import { PRESETS, type Preset, type Tier } from '../core/quality';
import { ECHO, type District } from '../sim/config';
import type { Ent } from '../sim/entity';
import type { GameEvent, World } from '../sim/world';

export type Shot = 'race' | 'menu' | 'garage' | 'wreck';
const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt), C = (h: string) => new THREE.Color(h);
const PAINTS = ['#8a1420', '#1c3f7a', '#d8dce0', '#16181b', '#5b6570', '#1d5a4a', '#c46a1a', '#6d2a72', '#b8b2a4', '#0e2a3a'].map(C), TAXI = C('#e8a81a'), LORRY = ['#d5dade', '#27425e', '#7c2430', '#2d5447', '#c99a3a'].map(C), COP = C('#0b0e13'), BOXC = ['#b5452a', '#2a6f8f', '#c98a2a', '#5c6b3a', '#8d8f93'].map(C);
const LAMPS: Record<District, THREE.Color> = { town: C('#ffb072'), cliff: C('#ffc08a'), bridge: C('#ffa45c') }, HOT = new THREE.Color(7, 3, 0.9), ICE = new THREE.Color(1.6, 4, 7), EMBER = new THREE.Color(7, 2, 0.5), SMOKE = new THREE.Color(0.05, 0.055, 0.065), GOLD = new THREE.Color(6, 4, 1), GLASSY = new THREE.Color(1, 1.4, 1.8);

export class View {
  readonly gl: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(62, 1, 0.1, 1200); readonly post: Post; readonly hero = new Hero();
  private ground = new Ground(); private shadow: Shadow; private terrain = makeTerrain(); private sea = makeSea(); private sky = makeSky(); private city!: City; private kits: Record<string, Kit> = {}; private rain: ReturnType<typeof makeRain>; private decals = new Decals(); private dust = new Particles(); private envs: THREE.Texture[] = []; private world!: World;
  private preset: Preset; private pos = new THREE.Vector3(0, 3, 8); private look = new THREE.Vector3(0, 1, -12); private fov = 62; private rollCam = 0; private trauma = 0; private shakeT = 0; private wave = 9999; private shock = 9; private kick = 0; private hurt = 0; private vWas = 0; private blast = { p: new THREE.Vector3(), c: new THREE.Color(), k: 0 }; private flash = 0; private storm = 4; private snap = true;
  wreckT = 0; shake = 1; flashes = 1; orbit = 0; scale = 1; private fliers: { x: number; y: number; s: number; v: number; seed: number }[] = []; private t = 0; private wetGoal = 1; private rainGoal = 0.6; private weatherT = 30;

  constructor(readonly canvas: HTMLCanvasElement, tier: Tier) {
    this.preset = PRESETS[tier]; this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.info.autoReset = false;
    this.post = new Post(this.preset.msaa); this.post.u.uTaps.value = this.preset.taps; { const n = noiseTexture(); U.uNoise.value = n; setNoise(n.image.data as Uint8Array, n.image.width); } this.shadow = new Shadow(this.preset.shadow); this.rain = makeRain(this.preset.rain); this.ground.enabled = this.preset.mirror > 0;
    this.scene.add(this.sky, this.sea, this.terrain, this.ground.mesh, this.hero.root, this.hero.trailMesh, this.rain.mesh, this.decals.mesh, this.dust.mesh); this.envs = [this.env(true), this.env(false)];
    for (let i = 0; i < 46; i++) { const back = i % 2; this.fliers.push({ x: (back ? -1 : 1) * (5 + (i % 5) * 9), y: 38 + (i % 4) * 9, s: Math.random() * 600, v: back ? -26 : 30 + (i % 3) * 8, seed: Math.random() }); }
  }
  /** Soft ambient reflections for the car, one set per dimension. The lively ones are added in its shader. */
  private env(day: boolean) {
    const s = new THREE.Scene(), sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { sun: U.uSun }, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: day ? 'uniform vec3 sun;varying vec3 p;void main(){float h=p.y;vec3 c=h>0.?mix(vec3(.95,.60,.38),vec3(.16,.30,.52),pow(h,.5)):vec3(.17,.13,.10);c=mix(c,vec3(.22,.15,.10),smoothstep(.0,.35,p.x)*smoothstep(.42,.25,h)*step(0.,h));c+=vec3(9.,5.,2.2)*pow(max(dot(p,sun),0.),60.)+vec3(.9,.45,.18)*pow(max(dot(p,sun),0.),6.);gl_FragColor=vec4(c,1.);}' : 'varying vec3 p;void main(){float h=p.y;vec3 c=h>0.?mix(vec3(.13,.19,.36),vec3(.018,.04,.13),pow(h,.4)):vec3(.02,.022,.03);c+=vec3(.9,.16,.38)*pow(max(dot(p,normalize(vec3(-1.,.12,-.2))),0.),18.)+vec3(.12,.55,.85)*pow(max(dot(p,normalize(vec3(1.,.12,-.3))),0.),18.);gl_FragColor=vec4(c,1.);}' })); s.add(sky);
    if (!day) for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 5, 3.4) })); b.position.set(i % 2 ? 6 : -6, 9, -14 + Math.floor(i / 2) * 14); s.add(b); }
    const g = new THREE.PMREMGenerator(this.gl), t = g.fromScene(s, 0.02).texture; g.dispose(); return t;
  }
  async load(progress: (k: number) => void) {
    await Promise.all([document.fonts.load('800 80px "Anybody Variable"'), document.fonts.load('900 80px "Anybody Variable"')]).catch(() => {}); progress(0.2);
    const props = propGeometry(); progress(0.4); const vehicles = await vehicleGeometry(); progress(0.7); await this.hero.ready; progress(0.85);
    this.city = new City(props, signAtlas(), this.preset.reach); this.scene.add(this.city.group);
    for (const [k, g] of Object.entries(vehicles)) this.add(k, g, k === 'police' ? 12 : 26); for (const k of ['barrier', 'cones', 'block', 'container', 'spikes', 'rubble', 'pod', 'slab', 'arc']) this.add(k, props[k], 70); for (const k of ['divider', 'ramp', 'rift', 'deck', 'heli']) this.add(k, props[k], 8); this.add('coin', props.coin, 160); this.add('cell', props.cell, 12); this.add('repair', props.repair, 12); this.add('flier', props.flier, 60);
  }
  private add(k: string, g: THREE.BufferGeometry, cap: number) { this.kits[k] = new Kit(g, cap); this.scene.add(this.kits[k].mesh); }
  attach(w: World) { this.world = w; this.city.reset(); this.hero.reset(); this.wreckT = 0; this.wave = 9999; U.uDayNow.value = U.uDayPrev.value = 1 - w.p.dim; this.trauma = 0; this.snap = true; this.vWas = w.p.v; this.blast.k = 0; }
  setLook(l: Look) { this.hero.setLook(l); }
  resize(w: number, h: number) { const r = Math.min(window.devicePixelRatio || 1, 2) * this.preset.pixelRatio / Math.max(1, Math.min(window.devicePixelRatio || 1, 2) / 1.5) * this.scale, W = Math.max(2, Math.round(w * r)), H = Math.max(2, Math.round(h * r)); this.gl.setPixelRatio(1); this.gl.setSize(W, H, false); this.post.resize(W, H); if (this.preset.mirror) this.ground.resize(W * this.preset.mirror, H * this.preset.mirror); this.cam.aspect = w / h; }

  // --- Reactions ---------------------------------------------------------------------------------------------------
  private jolt(n: number) { this.trauma = Math.min(1, this.trauma + n); }
  private boom(x: number, y: number, s: number, c: THREE.Color, k: number) { this.blast.p.set(x, y, s); this.blast.c.copy(c); this.blast.k = k; }
  private debris(e: Ent, big: number) { const v = this.world.p.v * 0.8; this.dust.burst(26 * big, e.x, 0.9, e.s, v, 13, 0.035, 0.8, HOT); this.dust.burst(12 * big, e.x, 1, e.s, v, 9, 0.06, 1.1, GLASSY); this.dust.burst(7 * big, e.x, 0.8, e.s, v * 0.7, 4, 0.8, 1.1, SMOKE, 0.5, -1); this.boom(e.x, 1.5, e.s, HOT, 1); }
  react(e: GameEvent) {
    const p = this.world.p, d = this.dust;
    switch (e.type) {
      case 'shift': U.uDayPrev.value = e.dim; U.uDayNow.value = 1 - e.dim; U.uWaveAt.value.set(p.x, p.y + 0.8, -1); this.wave = 2.5; this.shock = 0; this.kick = 1; this.jolt(0.28); d.burst(26, p.x, p.y + 0.8, p.s, p.v, 9, 0.03, 0.7, e.dim ? ICE : EMBER, 0, 2); this.boom(p.x, 2, p.s + 3, e.dim ? ICE : EMBER, 0.9); break;
      case 'near': this.jolt(e.insane ? 0.3 : 0.16); d.burst(e.insane ? 18 : 8, p.x + e.x * 1.3, p.y + 0.7, p.s, p.v * 0.9, 7, 0.022, 0.4, e.insane ? GOLD : GLASSY); break;
      case 'hit': this.jolt(0.85); this.hurt = 1; this.debris(e.ent, 1); break;
      case 'smash': this.jolt(0.35); this.debris(e.ent, 0.7); break;
      case 'takedown': this.jolt(0.5); this.debris(e.ent, 1.3); break;
      case 'dead': this.jolt(1); this.hurt = 1; this.wreckT = 0.001; if (e.ent) this.debris(e.ent, 2.2); break;
      case 'boost': this.jolt(0.3); this.kick = 0.7; d.burst(14, p.x, p.y + 0.35, p.s - 2.2, p.v * 0.6, 5, 0.05, 0.4, ICE); break;
      case 'land': if (e.force > 3) { this.jolt(Math.min(0.5, e.force * 0.035)); d.burst(Math.round(e.force * 1.6), p.x, p.y + 0.1, p.s - 1, p.v * 0.75, 6, 0.028, 0.5, HOT); this.pos.y -= Math.min(0.5, e.force * 0.03); } break;
      case 'scrape': this.jolt(0.15); d.burst(12, p.x + e.side, 0.5, p.s, p.v * 0.7, 6, 0.028, 0.5, HOT); break;
      case 'coin': d.burst(4, e.ent.x, e.ent.y + 0.9, p.s + 1, p.v, 4, 0.025, 0.35, GOLD); break;
      case 'cell': d.burst(20, e.ent.x, 1.1, p.s + 1, p.v, 7, 0.03, 0.6, ICE); break;
      case 'repair': d.burst(16, e.ent.x, 1.1, p.s + 1, p.v, 6, 0.03, 0.6, new THREE.Color(1, 5, 2)); break;
      case 'district': break;
    }
  }

  frame(real: number, dt: number, shot: Shot) {
    const w = this.world, p = w.p, u = this.post.u; this.t += dt; U.uTime.value = this.t % 3600; U.uS.value = p.s;
    // Road shape, averaged ahead of the car so bends arrive smoothly.
    let bx = 0, by = 0; for (let i = 0; i < 5; i++) { bx += w.track.curve(p.s + 30 + i * 45); by += w.track.hill(p.s + 30 + i * 45); } const seg = w.track.at(p.s), sky = seg.district === 'cliff' && !seg.tunnel; U.uBend.value.set(bx / 5 * 8.5e-4, by / 5 * (sky ? 1.7e-4 : 1.3e-4)); U.uHead.value -= bx / 5 * 1.7e-3 * p.v * dt; U.uSun.value.set(-0.95, 0.30, -0.80).applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.sin(U.uHead.value * 0.5) * 0.22).normalize(); w.track.segments.slice(-4).forEach((g, i) => U.uSeg.value[i].set(g.s0 <= 0 ? -900 : g.s0, g.s1, typeOf(g), 0));
    // Light and weather.
    U.uLamp.value.lerp(LAMPS[seg.district], 1 - Math.exp(-1.5 * dt)); const inT = seg.tunnel && p.s > seg.s0 - 8 && p.s < seg.s1 - 25 ? 1 : 0; U.uTunnel.value = damp(U.uTunnel.value, inT, 5, dt);
    if ((this.weatherT -= dt) < 0) { this.weatherT = 25 + Math.random() * 25; this.rainGoal = [0.12, 0.5, 0.9, 1][Math.floor(Math.random() * 4)]; this.wetGoal = 0.72 + this.rainGoal * 0.28; } U.uRain.value = damp(U.uRain.value, this.rainGoal, 0.25, dt); U.uWet.value = damp(U.uWet.value, this.wetGoal, 0.15, dt);
    if (this.rainGoal > 0.85 && (this.storm -= dt) < 0) { this.storm = 5 + Math.random() * 9; this.flash = 0.7 * this.flashes; this.onThunder?.(); } this.flash = damp(this.flash, 0, 5, real); U.uFlash.value = this.flash;
    // The shift wave runs on real time: it must feel instant even in slow motion.
    this.wave = this.wave > 1500 ? 9999 : this.wave * Math.exp(real * 15) + real * 40; U.uWave.value = this.wave; U.uWaveOn.value = this.wave < 1500 ? 1 : 0; this.shock += real * 2.6; u.uShock.value = this.shock; u.uShockOn.value = Math.max(0, 1 - this.shock / 1.7); this.kick = damp(this.kick, 0, 5, real); this.hurt = damp(this.hurt, 0, 3, real);
    if (this.wreckT > 0) this.wreckT += dt;
    const accel = dt > 0 ? (p.v - this.vWas) / dt : 0; this.vWas = p.v; const ghost = p.phase > 0 ? 1 : p.inv > 0 ? 0.35 + 0.35 * Math.sin(this.t * 24) : 0; this.hero.setEnv(this.envs[p.dim], p.dim ? 1.25 : 0.95);
    this.hero.update(dt, { x: p.x, y: p.y, vx: p.vx, v: p.v, s: p.s, accel: Math.max(-40, Math.min(30, accel)), brake: p.brake > 0, boost: p.boost > 0 ? 1 : 0, drift: p.drift, driftDir: p.driftDir, air: p.air > 0, vy: p.vy, ghost, wreck: this.wreckT }); U.uCarX.value.set(p.x, p.y); U.uHeadlight.value = this.wreckT > 0 ? 0.2 : 1;
    if (dt > 0) this.emitters(dt); this.entities(); const day = p.dim === 0 || U.uWaveOn.value > 0, night = p.dim === 1 || U.uWaveOn.value > 0; this.city.update(p.s, w.track, day, night); this.dust.update(dt, p.v); this.camera(real, dt, shot);
    this.rain.uV.value = p.v; this.rain.uAmount.value = p.onDeck ? 1.2 : 1;
    // Screen effects follow speed.
    const fast = Math.max(0, Math.min(1, (p.v - 38) / 70)), race = shot === 'race' ? 1 : 0; u.uBlur.value = damp(u.uBlur.value, race * (0.03 + fast * 0.17 + (p.boost > 0 ? 0.24 : 0)) + this.kick * 0.3, 8, real); u.uChroma.value = race * (0.12 + fast * 0.35 + (p.boost > 0 ? 0.5 : 0)) + this.kick * 1.2 + this.hurt; u.uHurt.value = this.hurt * this.flashes; u.uDay.value = damp(u.uDay.value, 1 - p.dim, 14, real); u.uTime.value = this.t % 100; u.uExposure.value = damp(u.uExposure.value, (p.dim === ECHO ? 1.55 : 1.0) * (1 + 0.12 * U.uTunnel.value * (1 - p.dim)), 6, real); u.uBloom.value = p.dim === ECHO ? 0.55 : 0.32;
    u.uDull.value = damp(u.uDull.value, shot === 'wreck' ? 0.7 : 0, 3, real); const near = shot === 'race' && w.calm <= 0 ? (p.dim === ECHO ? 0.25 : 0.55) * this.flashes : 0, bl = Math.sin(this.t * 13) > 0 ? 1 : 0; u.uCops.value.set(near * bl, near * (1 - bl)).multiplyScalar(w.ents.some(e => e.kind === 'police' && !e.hit) ? 0.5 : 0);
    const c = new THREE.Vector3(0, 1.0, -60).project(this.cam); u.uCentre.value.set(c.x * 0.5 + 0.5, c.y * 0.5 + 0.5); const q = new THREE.Vector3(p.x, p.y + 0.5, 0).project(this.cam); u.uCar.value.set(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5);
    this.gl.info.reset(); const soft = [this.rain.mesh, this.decals.mesh, this.dust.mesh, this.hero.trailMesh]; this.shadow.render(this.gl, this.scene, [...soft, this.sky, this.sea, this.ground.mesh], day); this.ground.render(this.gl, this.scene, this.cam, [...soft, this.sea], night); this.gl.setRenderTarget(this.post.scene); this.gl.clear(); this.gl.render(this.scene, this.cam); this.post.render(this.gl);
  }
  onThunder: (() => void) | null = null;

  private emitters(dt: number) {
    const w = this.world, p = w.p, d = this.dust; if (this.wreckT > 0) { if (Math.random() < dt * 40) d.emit(p.x, 0.9, p.s, 0, 2.5, p.v * 0.6, 0.6, 1.6, SMOKE, 0.6, -2); if (Math.random() < dt * 50 && p.v > 4) d.burst(2, p.x, 0.15, p.s, p.v * 0.5, 5, 0.03, 0.5, HOT); return; }
    const ground = p.air === 0; if (ground && U.uWet.value > 0.4 && p.dim === 1 && U.uTunnel.value < 0.5) { const n = dt * 70; for (let i = 0; i < n; i++) if (Math.random() < 0.8) d.emit(p.x + (Math.random() < 0.5 ? -0.9 : 0.9), p.y + 0.15, p.s - 1.7, (Math.random() - 0.5) * 2.4, 1.2 + Math.random() * 1.6, p.v * 0.78, 0.22, 0.42, new THREE.Color(0.06, 0.075, 0.1), 0.12, 3); }
    if (p.drift > 0 && ground) for (const s of [-0.9, 0.9]) { d.emit(p.x + s, 0.2, p.s - 1.4, -p.driftDir * 4 + Math.random() * 2, 1, p.v * 0.7, 0.5, 0.8, new THREE.Color(0.16, 0.17, 0.2), 0.45, -1); if (Math.random() < 0.6) d.emit(p.x + s, 0.1, p.s - 1.4, -p.driftDir * 7 * Math.random(), 2 + Math.random() * 2, p.v * 0.75, 0.025, 0.45, HOT); }
    if (p.boost > 0) d.emit(p.x + (Math.random() < 0.5 ? -0.135 : 0.135), p.y + 0.43, p.s - 2.6, (Math.random() - 0.5) * 2, Math.random(), p.v * 0.6, 0.04, 0.35, ICE, 0, 0);
    if (ground && p.dim === 0 && U.uTunnel.value < 0.5 && Math.random() < dt * 26) d.emit(p.x + (Math.random() < 0.5 ? -0.9 : 0.9), 0.15, p.s - 1.9, (Math.random() - 0.5) * 1.6, 0.6, p.v * 0.72, 0.35, 0.7, new THREE.Color(0.20, 0.15, 0.10), 0.10, 0);
    for (const e of w.ents) if (e.mode === 'jack' && e.t < 2.4 && Math.random() < dt * 60) { d.burst(3, e.x + (Math.random() - 0.5) * 12, 0.2, e.s - 1, e.v, 6, 0.035, 0.6, HOT); d.emit(e.x + (Math.random() - 0.5) * 10, 0.4, e.s - 1, 0, 1, e.v, 0.9, 1, SMOKE, 0.5, -1); }
  }

  /** Every entity becomes an instance. Shadows and light pools go down as decals. */
  private entities() {
    const w = this.world, p = w.p, k = this.kits, D = this.decals; for (const n in k) k[n].begin(); D.begin(); const h = Math.max(0, 1 - p.y / 5);
    if (this.wreckT < 1.2) { D.put(p.x, p.s, 1.3, 2.7, 0, 0, 0, 0.85 * h, p.onDeck ? p.y + 0.03 : 0.035); const g = this.hero.glow, a = p.dim ? 0.30 * h : 0; D.put(p.x, p.s, 2.5, 4, g.r * a, g.g * a, g.b * a, 0, p.onDeck ? p.y + 0.04 : 0.04); const b = (p.brake > 0 ? 1.1 : 0.34) * (p.dim ? 1 : 0.25); D.put(p.x, p.s - 4, 1.8, 3, b, b * 0.07, b * 0.04, 0, 0.045); }
    let pt = 0; const cops: Ent[] = [];
    for (const e of w.ents) {
      if (e.dead) continue; const z = e.s - p.s; if (z > this.preset.reach) continue; let y = e.y, yaw = e.yaw, sz = 1, sx = 1, color: THREE.Color | undefined, roll = e.roll; const veh = e.kind === 'sedan' || e.kind === 'sport' || e.kind === 'taxi' || e.kind === 'van' || e.kind === 'truck' || e.kind === 'bus' || e.kind === 'tanker' || e.kind === 'police' || e.kind === 'suv';
      if (e.kind === 'coin' || e.kind === 'cell' || e.kind === 'repair') { yaw = this.t * 3.4 + e.s * 0.15; y += Math.sin(this.t * 3 + e.s * 0.2) * 0.12; }
      else if (e.kind === 'divider' || e.kind === 'deck') sz = e.hl * 2; else if (e.kind === 'suv') { yaw = Math.PI / 2 + (e.seed - 0.5) * 0.5; if (e.hw < 2) sx = 0.8; }
      else if (e.kind === 'container') color = BOXC[Math.floor(e.seed * 5)]; else if (e.kind === 'taxi') color = TAXI; else if (e.kind === 'police') color = COP; else if (e.kind === 'truck' || e.kind === 'tanker') color = LORRY[Math.floor(e.seed * 5)]; else if (e.kind === 'bus') color = e.seed > 0.5 ? LORRY[1] : PAINTS[6]; else if (veh) color = PAINTS[Math.floor(e.seed * 10)]; else if (e.kind === 'rubble') yaw += e.seed * 6.28;
      k[e.kind]?.put({ x: e.x, y, s: e.s, yaw, roll, sx, sz, color, seed: e.seed, mask: e.mask, brake: e.brake ? 1 : 0, blink: e.blink });
      if (veh && z < 170 && p.dim === 0 && !e.hit) { const across = Math.abs(Math.sin(e.yaw)) > 0.7 && e.kind !== 'suv', L = e.kind === 'suv' ? 1.2 : across ? 1.4 : e.hl * 1.15, W = e.kind === 'suv' ? 2.6 : across ? 6 : e.hw * 1.35; D.put(e.x, e.s, W, L, 0, 0, 0, 0.85); if (!across && e.kind !== 'suv') { const r = e.brake ? 0.4 : 0; D.put(e.x, e.s - e.hl - 2.2, 1.7, 3.2, r, r * 0.05, r * 0.03); } }
      if ((e.kind === 'police' || e.kind === 'suv') && z > -30 && z < 140) { cops.push(e); } else if (e.kind === 'cell' && z < 80) D.put(e.x, e.s, 2.6, 2.6, 0.1, 0.5, 0.7); else if (e.kind === 'arc' && p.dim === 1 && z < 120) D.put(e.x, e.s, 3, 6, 0.9, 0.06, 0.16); else if (e.kind === 'pod' && p.dim === 1 && z < 120) { D.put(e.x, e.s, 1.9, 1.7, 0.01, 0.14, 0.22); D.put(e.x, e.s - 2.4, 1.8, 2.6, 0.24, 0.012, 0.03); } else if (e.kind === 'slab' && p.dim === 1 && z < 120) D.put(e.x, e.s - 3, 2.6, 5, 0.9, 0.06, 0.14);
    }
    cops.sort((a, b) => Math.abs(a.s - p.s) - Math.abs(b.s - p.s)); const on = p.dim === 0 ? 1 : 0.0; for (const e of cops.slice(0, 3)) { const blue = Math.floor(this.t * 4.6 + e.seed * 2) % 2 === 0; U.uPt.value[pt].set(e.x, 2.1, -(e.s - p.s), 26); U.uPc.value[pt].setRGB(blue ? 0.3 : 5, blue ? 0.9 : 0.15, blue ? 7 : 0.25).multiplyScalar(on * this.flashes); D.put(e.x, e.s, 6, 7, blue ? 0.04 : 0.8 * on, 0.04 * on, blue ? 1.0 * on : 0.05); pt++; }
    for (; pt < 3; pt++) U.uPc.value[pt].setRGB(0, 0, 0); this.blast.k *= 0.9; U.uPt.value[3].set(this.blast.p.x, this.blast.p.y, -(this.blast.p.z - p.s), 34); U.uPc.value[3].copy(this.blast.c).multiplyScalar(this.blast.k * 1.2 * this.flashes);
    if (w.level >= 4 && w.calm <= 0) { const hx = Math.sin(this.t * 0.7) * 5; k.heli.put({ x: hx, y: 17 + Math.sin(this.t), s: p.s + 34, roll: Math.cos(this.t * 0.7) * -0.15, mask: 0 }); const lx = p.x + Math.sin(this.t * 1.3) * 4; D.put(lx, p.s + 16, 4.2, 6, 0.9, 1.0, 1.15); }
    for (const f of this.fliers) { const s = p.s - 60 + ((((f.s + f.v * this.t) - p.s) % 640) + 640) % 640; k.flier.put({ x: f.x, y: f.y, s, yaw: f.v < 0 ? Math.PI : 0, seed: f.seed, mask: 4 }); }
    for (const n in k) k[n].end(); D.end();
  }

  private camera(real: number, dt: number, shot: Shot) {
    const w = this.world, p = w.p, a = this.cam.aspect, tall = a < 1, goal = new THREE.Vector3(), at = new THREE.Vector3(), fast = Math.max(0, Math.min(1, (p.v - 40) / 60)); let fov = 60, k = 9;
    if (shot === 'race') { const boost = p.boost > 0 ? 1 : 0, back = tall ? 7.2 : 5.9; goal.set(p.x * (tall ? 0.94 : 0.86), p.y * 0.94 + (tall ? 2.9 : 1.78) - fast * 0.10, back + fast * 0.25 + boost * 0.8 - (p.brake > 0 ? 0.7 : 0)); at.set(p.x * (tall ? 0.90 : 0.74) + p.vx * 0.05, p.y * 0.86 + 0.92, -13); fov = 55 + fast * 13 + boost * 11 + this.kick * 9; k = 11; }
    else if (shot === 'wreck') { const t = this.wreckT * 0.5; goal.set(p.x + Math.sin(t) * 6.5, 1.5 + t * 0.7, Math.cos(t) * 7); at.set(p.x, 0.7, -0.5); fov = 48; k = 3; }
    else if (shot === 'garage') { const t = this.orbit; goal.set(p.x + Math.sin(t) * 5.6, p.y + 1.25, Math.cos(t) * 5.6); at.set(p.x, p.y + 0.62, 0); fov = tall ? 66 : 44; k = 5; }
    else { const t = this.t * 0.09; goal.set(p.x + 3.1 + Math.sin(t) * 0.7, p.y + 0.95 + Math.sin(t * 1.7) * 0.25, 5.6 + Math.sin(t * 0.8) * 0.8); at.set(p.x - (tall ? 0 : 1.5), p.y + 1.35, -4); fov = tall ? 70 : 52; k = 3; }
    if (this.snap) { this.pos.copy(goal); this.look.copy(at); this.snap = false; } const t = shot === 'race' ? dt : real; this.pos.set(damp(this.pos.x, goal.x, k, t), damp(this.pos.y, goal.y, 8, t), damp(this.pos.z, goal.z, 5, t)); this.look.set(damp(this.look.x, at.x, k * 1.2, t), damp(this.look.y, at.y, 9, t), damp(this.look.z, at.z, 6, t));
    this.fov = damp(this.fov, fov, 6, real); this.rollCam = damp(this.rollCam, shot === 'race' ? -p.vx * 0.0021 - U.uBend.value.x * 55 - (p.drift > 0 ? p.driftDir * 0.03 : 0) : 0, 8, real);
    this.trauma = Math.max(0, this.trauma - real * 1.7); this.shakeT += real * 30; const sh = this.trauma ** 2 * this.shake + (shot === 'race' ? (0.0035 + 0.01 * fast + (p.boost > 0 ? 0.02 : 0)) * this.shake : 0), T = this.shakeT;
    this.cam.position.set(this.pos.x + Math.sin(T * 1.7) * sh * 0.32, Math.max(0.35, this.pos.y + Math.sin(T * 2.3) * sh * 0.26), this.pos.z); this.cam.up.set(0, 1, 0); this.cam.lookAt(this.look.x + Math.sin(T * 1.3 + 1) * sh * 0.8, this.look.y + Math.sin(T * 1.9) * sh * 0.6, this.look.z); this.cam.rotateZ(this.rollCam + sh * 0.05 * Math.sin(T * 1.1));
    if (tall && shot === 'race') { const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.fov * 0.5)) * 1.0); this.cam.fov = Math.min(96, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) * Math.max(1, 0.62 / a)))); } else this.cam.fov = this.fov; if (shot === 'menu' || shot === 'garage') { if (tall && shot === 'menu') this.cam.clearViewOffset(); else { const W = 1000, H = 1000 / a; this.cam.setViewOffset(W, H, shot === 'garage' && !tall ? -W * 0.19 : 0, tall ? H * 0.27 : 0, W, H); } } else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
}
export { LAMP_GAP };
