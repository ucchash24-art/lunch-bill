/** Visuals for projectiles, zones, pickups, cores and capture points, plus the event → effect director. */
import * as THREE from 'three';
import { Particles, PK } from './particles';
import { Bolts, Shapes, type Shape } from './shapes';
import { Trails, type Trail } from './trails';
import { ALLY, FOE } from '../characters/runner-view';
import type { RunnerView } from '../characters/runner-view';
import type { ChaseCam } from '../camera/chase';
import type { BossView } from '../bosses/boss-view';
import type { Look } from '../engine/looks';
import type { World } from '../game/world';
import { impactOf } from './impact';
import type { Ev, Pickup, Projectile, Runner, Zone } from '../combat/types';
import { IMPACTS, SKINS } from '../characters/skins';
import { dirOf, dist, norm, sub, type V3 } from '../core/math';

const col = (c: number, m = 1): THREE.Color => new THREE.Color(c).multiplyScalar(m);
const lathe = (p: [number, number][], n = 10): THREE.BufferGeometry => { const g = new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), n); g.rotateX(-Math.PI / 2); return g; }; // tip toward -Z
const extrude = (pts: [number, number][], d: number): THREE.BufferGeometry => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 }); g.translate(0, 0, -d / 2); return g; };
const PROJ: Record<string, { c?: number; w: number; geo: 'dart' | 'blade' | 'spear' | 'missile' | 'orb' | 'none'; s: number }> = {
  spark: { w: 0.32, geo: 'dart', s: 1 }, shard: { w: 0.2, geo: 'blade', s: 0.8 }, slug: { w: 0.5, geo: 'missile', s: 0.8 }, bolt: { w: 0.24, geo: 'dart', s: 1.5 }, arc: { w: 0.3, geo: 'orb', s: 0.55 }, knife: { w: 0.14, geo: 'blade', s: 1 }, orb: { w: 0.55, geo: 'orb', s: 0.95 }, note: { w: 0.34, geo: 'orb', s: 0.6 },
  seeker: { w: 0.22, geo: 'dart', s: 1 }, snare: { w: 0.5, geo: 'orb', s: 1.1 }, mark: { w: 0.3, geo: 'spear', s: 0.5 }, wellseed: { w: 0.6, geo: 'orb', s: 1 }, missile: { c: 0xff8a2a, w: 0.55, geo: 'missile', s: 1.7 }, voidspit: { c: 0xb45cff, w: 0.8, geo: 'orb', s: 1.4 }, spear: { c: 0xb8c8ff, w: 0.7, geo: 'spear', s: 2 }, halo: { c: 0xffc44d, w: 0.4, geo: 'orb', s: 1 },
};
interface PView { m: THREE.Mesh | null; orb: Shape | null; trail: Trail | null; k: string; c: THREE.Color; refl: boolean }
export interface FxHost { world: World; me: () => number; view: (id: number) => RunnerView | undefined; boss: () => BossView | null; cam: ChaseCam; flash: (n: number, c?: number) => void; stop: (s: number) => void; slow: (scale: number, dur: number) => void; lightning: (n: number) => void; buzz: (ms: number, strength: number) => void; look: Look; reduced: () => boolean }

export class WorldFx {
  group = new THREE.Group(); p = new Particles(); s = new Shapes(); t = new Trails(); b = new Bolts();
  private pv = new Map<number, PView>(); private zv = new Map<number, Shape[]>(); private pk = new Map<number, THREE.Group>(); private cores: { g: THREE.Group; ring: THREE.Object3D[]; crystal: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; hp: number }[] = []; private zones: { ring: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; dome: Shape }[] = []; private follow: { s: Shape; id: number }[] = []; private beams = new Map<number, { a: Shape; b: Shape }>();
  private geo = { dart: lathe([[0, -1], [0.09, -0.8], [0.2, -0.1], [0.12, 0.35], [0, 1.1]], 6), blade: extrude([[0, 1], [0.16, 0.2], [0.1, -0.5], [0.26, -0.55], [0.07, -0.7], [0.07, -1], [-0.07, -1], [-0.07, -0.7], [-0.1, -0.5]], 0.05), spear: lathe([[0, -2.4], [0.09, -2.2], [0.08, 0.3], [0.36, 0.6], [0.2, 1.3], [0, 2.2]], 8), missile: lathe([[0.3, -1], [0.42, -0.9], [0.34, -0.5], [0.34, 0.4], [0.24, 0.8], [0, 1.1]], 12) };
  private pickGeo = { heal: extrude([[-0.32, 1], [0.32, 1], [0.32, 0.32], [1, 0.32], [1, -0.32], [0.32, -0.32], [0.32, -1], [-0.32, -1], [-0.32, -0.32], [-1, -0.32], [-1, 0.32], [-0.32, 0.32]], 0.35), energy: extrude([[0.25, 1.2], [-0.75, -0.15], [-0.08, -0.15], [-0.3, -1.2], [0.75, 0.2], [0.08, 0.2]], 0.32), ult: extrude(Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * 6.283, r = i % 2 ? 0.55 : i % 4 ? 1 : 1.45; return [Math.sin(a) * r, Math.cos(a) * r] as [number, number]; }), 0.3) };
  private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private q = new THREE.Quaternion(); private time = 0; private amb = 0; private bv = false;
  constructor(private h: FxHost) {
    this.group.add(this.p.mesh, this.s.group, this.t.mesh, this.b.mesh); const w = h.world, k = h.look;
    if (w.match.mode === 'core') w.cores.forEach((c, t) => { if (c) this.cores.push(this.makeCore(c.pos, this.teamCol(t), k)); });
    if (w.match.mode === 'zone') for (const z of w.match.zones) this.makeZone(z.pos, z.r);
  }
  teamCol(t: number): number { const me = this.h.world.runner(this.h.me()); return me && me.team === t ? ALLY : FOE; }
  private accent(id: number): THREE.Color { const r = this.h.world.runner(id); if (!r) return col(0xffffff); const f = IMPACTS.find(i => i.id === r.fx); if (f && f.id !== 'default') return col(f.color, 1.3); const s = SKINS[r.ch.id]!.find(k => k.id === r.skin) ?? SKINS[r.ch.id]![0]!; return col(s.acc, 1.3); }

  // ---------------------------------------------------------------- persistent objects
  private makeCore(p: V3, c: number, k: Look): (typeof this.cores)[0] {
    const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); const metal = new THREE.MeshStandardMaterial({ color: k.a, metalness: 0.75, roughness: 0.35 }), trim = new THREE.MeshStandardMaterial({ color: k.c, metalness: 0.6, roughness: 0.5 }), glow = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 2.6 }), ring: THREE.Object3D[] = [];
    for (let j = 0; j < 3; j++) { const R = 5.6 + j * 1.25, o = new THREE.Group(), n = 6 - j; for (let i = 0; i < n; i++) { const arc = (6.283 / n) * 0.74, pr = new THREE.Shape([[-0.5, -0.8], [0.3, -0.8], [0.6, -0.4], [0.6, 0.4], [0.3, 0.8], [-0.5, 0.8], [-0.3, 0]].map(q => new THREE.Vector2(q[0]!, q[1]!))), pts = Array.from({ length: 13 }, (_, m) => { const a = (i / n) * 6.283 + (m / 12) * arc; return new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R); }); const me = new THREE.Mesh(new THREE.ExtrudeGeometry(pr, { steps: 12, extrudePath: new THREE.CatmullRomCurve3(pts), bevelEnabled: false }), i % 2 ? trim : metal); me.castShadow = true; o.add(me); const li = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => q.clone().multiplyScalar(0.93))), 12, 0.11, 6), glow); o.add(li); } o.rotation.set(j * 1.05, 0, j * 0.7); g.add(o); ring.push(o); }
    const crystal = new THREE.Mesh(new THREE.IcosahedronGeometry(3.4, 3), new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uC: { value: col(c) }, uD: { value: 0 }, uF: { value: 0 } }, vertexShader: 'uniform float uT,uD;varying vec3 vN,vP,vL;void main(){vec3 p=position;float k=sin(p.x*2.3+uT*2.)*sin(p.y*2.7-uT)*sin(p.z*2.1+uT*1.4);p*=1.+k*(.06+uD*.16);vL=p;vec4 m=modelViewMatrix*vec4(p,1.);vP=m.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform vec3 uC;uniform float uT,uD,uF;varying vec3 vN,vP,vL;void main(){vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));float f=pow(1.-abs(dot(n,normalize(-vP))),2.);float s=.5+.5*sin(vL.y*4.+uT*3.+vL.x*2.);float cr=smoothstep(.08,.0,abs(sin(vL.x*2.1+vL.y*1.3)*sin(vL.z*2.4-vL.y)-.2))*uD;gl_FragColor=vec4(uC*(.35+s*.4+f*2.2)+vec3(1.,.8,.6)*(cr*3.+uF),1.);}' })); g.add(crystal);
    const lt = new THREE.PointLight(c, 500, 60, 1.8); g.add(lt); this.group.add(g); return { g, ring, crystal, hp: 1 };
  }
  private makeZone(p: V3, r: number): void {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: { value: 0 }, uA: { value: col(ALLY) }, uB: { value: col(FOE) }, uP: { value: 0 }, uX: { value: 0 } }, vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 uA,uB;uniform float uT,uP,uX;varying vec2 vU;void main(){float y=abs(vU.y-.5)*2.;float on=step(vU.x,abs(uP));vec3 c=mix(vec3(.85,.9,1.),uP>0.?uA:uB,on);float ch=step(.5,fract(vU.x*48.-uT*.6+y*.6));float e=smoothstep(.72,1.,y)+.22*ch*(1.-y);float a=e*(on>.5?1.5:.55);a*=1.-uX*.5*step(.5,fract(uT*3.));gl_FragColor=vec4(c*a,a*.25);}' });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2.6, 96, 1, true), m); ring.position.set(p.x, p.y, p.z); ring.renderOrder = 8; this.group.add(ring); const dome = this.s.get('aura', 0xffffff, r, r, 0, 0.13); this.s.at(dome, p); this.zones.push({ ring, dome });
  }
  private syncProj(dt: number, alpha: number): void {
    const w = this.h.world, back = (alpha - 1) / 60, seen = new Set<number>();
    for (const p of w.projs) {
      seen.add(p.id); let v = this.pv.get(p.id); const d = PROJ[p.kind] ?? PROJ.orb!;
      if (!v) { const own = w.runner(p.owner), c = d.c ? col(d.c, 1.5) : this.accent(p.owner); const hostile = this.teamCol(p.team) === FOE; if (hostile && own) c.lerp(col(FOE, 1.5), 0.55); v = { m: null, orb: null, trail: this.t.add(d.w, c, c.clone().multiplyScalar(0.5), 0.9), k: p.kind, c, refl: p.reflected };
        if (d.geo === 'orb') { v.orb = this.s.get(p.kind === 'wellseed' || p.kind === 'voidspit' ? 'well' : 'shell', c, d.s, d.s, 0, 1.3); } else if (d.geo !== 'none') { v.m = new THREE.Mesh(this.geo[d.geo], new THREE.MeshStandardMaterial({ color: 0x22242c, emissive: c, emissiveIntensity: 1.7, metalness: 0.6, roughness: 0.3 })); v.m.scale.setScalar(d.s); this.group.add(v.m); } this.pv.set(p.id, v); }
      if (p.reflected && !v.refl) { v.refl = true; v.c.set(0xffe27a).multiplyScalar(1.6); }
      this.v.set(p.pos.x + p.vel.x * back, p.pos.y + p.vel.y * back, p.pos.z + p.vel.z * back); if (v.trail) this.t.push(v.trail, this.v.x, this.v.y, this.v.z);
      if (v.m) { v.m.position.copy(this.v); this.v2.set(p.vel.x, p.vel.y, p.vel.z).normalize(); v.m.quaternion.setFromUnitVectors(FWD, this.v2); if (p.kind === 'knife' || p.kind === 'shard') v.m.rotateX(this.time * 24); if (p.kind === 'spark') v.m.rotateZ(this.time * 14); } if (v.orb) this.s.at(v.orb, this.v);
      if (Math.random() < dt * 60) this.p.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5, vz: (Math.random() - 0.5) * 5, life: 0.28, s0: d.w * 2.4, s1: 0.05, c: v.c, a: 0.6, k: p.kind === 'missile' && Math.random() < 0.5 ? PK.smoke : PK.glow });
    }
    for (const [id, v] of this.pv) if (!seen.has(id)) { this.t.release(v.trail); this.s.free(v.orb); if (v.m) { this.group.remove(v.m); (v.m.material as THREE.Material).dispose(); } this.pv.delete(id); }
  }
  private zoneShapes(z: Zone): Shape[] {
    const own = this.h.world.runner(z.owner), hostile = this.teamCol(z.team) === FOE, ac = own ? this.accent(z.owner) : col(0xffffff), S = this.s, danger = hostile ? 0xff2b4e : 0x4fc3ff, warn = z.team === -9 ? 0xffb02e : danger;
    switch (z.kind) {
      case 'dome': return [S.get('dome', hostile ? FOE : 0xffd166, z.r, z.r, 0, 0.9)];
      case 'well': return [S.get('well', ac, z.r, z.r, 0, 0.55), S.get('well', ac, 2.6, 2.6, 0, 1.4)];
      case 'horizon': return [S.get('well', hostile ? 0xff5fa8 : 0xb58cff, z.r, z.r, 0, 0.7), S.get('well', 0xffffff, 5, 5, 0, 1.6)];
      case 'mine': return [S.get('hex', hostile ? FOE : ac, 1.1, 1.1, 0, 1.4), S.get('aura', hostile ? FOE : ac, 6.5, 6.5, 0, 0.18)];
      case 'blackout': return [S.get('storm', 0x59f0c8, z.r, z.r, 0, 0.6)];
      case 'chorus': return [S.get('aura', 0xffb3c8, z.r, z.r, 0, 0.42), S.get('dome', 0xfff0b8, z.r * 0.98, z.r, 0, 0.16)];
      case 'citadel': return [S.get('aura', 0xffd166, z.r, z.r, 0, 0.28)];
      case 'tele': case 'bolt': return [S.get('warn', warn, z.r, z.r, 0, 0.85)];
      case 'teleline': return [S.get('warnbeam', warn, 1, 1, 0, 0.8)];
      case 'ring': return [S.get('warn', warn, z.r, z.r, 0, 0.75)];
      case 'portal': return [S.get('portal', 0xb45cff, z.r, z.r, 0, 1)];
      case 'hazard': return [S.get('warn', 0xff7a1f, z.r, z.r, 0, 0.5)];
      default: return [];
    }
  }
  private syncZones(): void {
    const w = this.h.world, seen = new Set<number>();
    for (const z of w.zones) {
      seen.add(z.id); let v = this.zv.get(z.id); if (!v) this.zv.set(z.id, (v = this.zoneShapes(z)));
      const grow = Math.min(1, z.age * 5), k = Math.min(1, z.age / Math.max(0.01, z.age + z.ttl)), end = Math.min(1, z.ttl * 5);
      v.forEach((s, i) => {
        if (z.kind === 'teleline') { this.v.set(z.pos.x, z.pos.y, z.pos.z); this.v2.set(z.pos.x + z.dir.x * z.len, z.pos.y + z.dir.y * z.len, z.pos.z + z.dir.z * z.len); this.s.span(s, this.v, this.v2, z.r * (0.25 + 0.75 * k)); s.m.material.uniforms.uK!.value = k; return; }
        this.s.at(s, z.pos); const R = z.kind === 'ring' ? z.r : (s.r1 * (z.kind === 'tele' || z.kind === 'bolt' ? 1 : grow * (i ? 1 : 0.6 + 0.4 * end))); s.m.scale.setScalar(R * (z.kind === 'portal' ? Math.min(1, z.ttl * 4) : 1)); s.m.material.uniforms.uK!.value = z.kind === 'ring' ? 0.4 : z.kind === 'mine' ? 0.4 + 0.4 * Math.sin(z.age * 9) : k;
        if (z.kind === 'chorus' && i) s.m.rotation.y = z.age * 0.5;
      });
      if ((z.kind === 'well' || z.kind === 'horizon') && Math.random() < 0.7) for (let i = 0; i < (z.kind === 'horizon' ? 3 : 1); i++) { const a = Math.random() * 6.283, y = Math.random() * 2 - 1, q = Math.sqrt(1 - y * y), R = z.r; this.p.emit({ x: z.pos.x + Math.cos(a) * q * R, y: z.pos.y + y * R, z: z.pos.z + Math.sin(a) * q * R, vx: -Math.cos(a) * q * R * 1.5 - Math.sin(a) * 9, vy: -y * R * 1.5, vz: -Math.sin(a) * q * R * 1.5 + Math.cos(a) * 9, life: 0.65, s0: 0.3, s1: 0.08, c: col(0xc9a8ff, 1.4), k: PK.spark, drag: 0.01 }); }
      if (z.kind === 'chorus' && Math.random() < 0.5) this.p.burst(1, { x: z.pos.x, y: z.pos.y, z: z.pos.z, vy: 4, life: 1, s0: 0.4, c: col(0xffc9d8), k: PK.star }, 2, z.r * 0.8 * Math.random());
    }
    for (const [id, v] of this.zv) if (!seen.has(id)) { for (const s of v) this.s.free(s); this.zv.delete(id); }
  }
  private pickCol(k: Pickup['kind']): number { return k === 'heal' ? 0x5dff9b : k === 'energy' ? 0xffe14d : 0xff8fe0; }
  private syncPickups(): void {
    const seen = new Set<number>();
    for (const p of this.h.world.pickups) {
      seen.add(p.id); let g = this.pk.get(p.id);
      if (!g) { g = new THREE.Group(); const c = this.pickCol(p.kind), m = new THREE.Mesh(this.pickGeo[p.kind], new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.1, metalness: 0.3, roughness: 0.25 })); m.scale.setScalar(p.kind === 'ult' ? 1.8 : 1.25); g.add(m); this.group.add(g); const s = this.s.get('aura', c, 2.6, 2.6, 0, 0.5); g.userData.s = s; this.pk.set(p.id, g); }
      const s = g.userData.s as Shape; g.visible = s.m.visible = p.active; g.position.set(p.pos.x, p.pos.y + Math.sin(this.time * 2 + p.id) * 0.4, p.pos.z); g.rotation.y = this.time * 1.6; this.s.at(s, g.position);
    }
    for (const [id, g] of this.pk) if (!seen.has(id)) { this.s.free(g.userData.s as Shape); this.group.remove(g); this.pk.delete(id); }
  }

  // ---------------------------------------------------------------- events
  private boom(p: V3, r: number, c: THREE.Color, heavy = true): void {
    const S = this.s; S.at(S.get('shell', c, r * 0.25, r, 0.42, 0.95), p); S.at(S.get('ring', c, r * 0.3, r * 1.45, 0.5, 0.8), p);
    this.p.emit({ x: p.x, y: p.y, z: p.z, life: 0.16, s0: r * 0.6, s1: r * 1.05, c: c.clone().multiplyScalar(1.3), k: PK.glow }); this.p.burst(heavy ? 26 : 12, { x: p.x, y: p.y, z: p.z, life: 0.65, s0: 0.42, s1: 0.05, c, k: PK.spark, drag: 2.4 }, r * 4.2, 0.5);
    if (heavy) this.p.burst(9, { x: p.x, y: p.y, z: p.z, life: 1.1, s0: r * 0.2, s1: r * 0.55, c: new THREE.Color(0.16, 0.14, 0.17).lerp(c, 0.1), a: 0.42, k: PK.smoke, drag: 3 }, r * 1.6, r * 0.2);
  }
  private slash(r: Runner, c: THREE.Color, size: number, roll: number, life = 0.24): void { const s = this.s.get('slash', c, size, size * 1.12, life, 1.1); s.m.rotation.order = 'YXZ'; const f = dirOf(r.body.yaw, r.body.pitch); s.m.rotation.set(r.body.pitch, -r.body.yaw, roll); this.s.at(s, { x: r.pos.x + f.x, y: r.pos.y + f.y, z: r.pos.z + f.z }); this.follow.push({ s, id: r.id }); }
  /** Sparks start around the body, not inside it: during a freeze they would pile into a white blob over the fighter. */
  private impact(p: V3, c: THREE.Color, n: number, dir?: V3): void { const k = Math.min(1.6, 0.5 + n / 110); this.p.emit({ x: p.x, y: p.y, z: p.z, life: 0.14, s0: 1.7 * k, s1: 3.2 * k, c: c.clone().lerp(new THREE.Color(1.7, 1.6, 1.4), 0.75), k: PK.star }); this.p.emit({ x: p.x, y: p.y, z: p.z, life: 0.22, s0: 1 * k, s1: 3.6 * k, c, k: PK.ring }); this.p.burst(7 + 9 * k, { x: p.x, y: p.y, z: p.z, vx: (dir?.x ?? 0) * 16, vy: (dir?.y ?? 0) * 16, vz: (dir?.z ?? 0) * 16, life: 0.42, s0: 0.24, s1: 0.04, c, k: PK.spark, drag: 3 }, 17 * k, 1.5 * k); }

  /** heavy hits only: a shock ring that stands across the blow, and streaks thrown out of the far side */
  private heavy(p: V3, c: THREE.Color, dir?: V3): void {
    const s = this.s.get('ring', 0xffffff, 0.8, 8.5, 0.3, 1.2); this.s.at(s, p); if (!dir) return; this.p.burst(12, { x: p.x, y: p.y, z: p.z, vx: dir.x * 46, vy: dir.y * 46, vz: dir.z * 46, life: 0.34, s0: 0.34, s1: 0.04, c: c.clone().lerp(new THREE.Color(1.3, 1.3, 1.3), 0.3), k: PK.spark, drag: 4 }, 12, 1.6);
  }
  handle(evs: readonly Ev[]): void {
    const w = this.h.world, me = this.h.me(), H = this.h, S = this.s, P = this.p;
    for (const e of evs) {
      const a = w.runner(e.a), b = w.runner(e.b), mine = e.a === me, onMe = e.b === me, ca = this.accent(e.a), va = H.view(e.a), vb = H.view(e.b);
      const near = dist(e.p, H.cam.cam.position) < 70;
      switch (e.t) {
        case 'flick': if (a && near) { S.at(S.get('ring', 0xffffff, 0.6, 2.6 + e.n * 0.25, 0.26, 0.5), a.pos); if (mine) H.cam.zoom(1.2); } break;
        case 'reversal': case 'plunge': if (a) { S.at(S.get('ring', ca, 1, 6, 0.4, 1), a.pos); P.burst(14, { ...a.pos, life: 0.5, s0: 0.35, c: ca, k: PK.spark }, 20); if (mine) { H.cam.zoom(5); H.cam.shake(0.12); } } break;
        case 'wallkick': S.at(S.get('ring', 0xffd60a, 1, 7, 0.4, 1), e.p); P.burst(16, { ...e.p, life: 0.8, s0: 0.7, s1: 1.6, c: new THREE.Color(0.7, 0.68, 0.65), a: 0.4, k: PK.smoke }, 9); if (mine) H.cam.zoom(6); break;
        case 'evade': if (a) { S.at(S.get('shell', ca, 1.2, 3.4, 0.28, 0.8), a.pos); P.burst(10, { ...a.pos, life: 0.35, s0: 0.3, c: ca, k: PK.spark }, 14); if (mine) H.cam.zoom(3.5); } break;
        case 'boost': if (a) { S.at(S.get('ring', ca, 0.8, 5, 0.35, 0.9), a.pos); if (mine) H.cam.zoom(4); } break;
        case 'bump': P.burst(8, { ...e.p, life: 0.7, s0: 0.5, s1: 1.4, c: new THREE.Color(0.55, 0.52, 0.5), a: 0.4, k: PK.smoke }, 7); if (mine) H.cam.shake(0.2); break;
        case 'swing': if (a) { const fin = e.n >= a.ch.melee.length - 1; this.slash(a, ca, (fin ? 4.4 : 3.3) * (a.ch.id === 'bastion' ? 1.2 : 1), (e.n % 2 ? -1 : 1) * (0.35 + Math.random() * 0.5) + (fin ? 1.3 : 0), a.ch.melee[Math.min(e.n, a.ch.melee.length - 1)]!.wind + 0.16); } break;
        case 'counter': if (a) { S.at(S.get('ring', 0xffd60a, 1, 8, 0.4, 1.2), a.pos); if (mine) { H.slow(0.45, 0.16); H.cam.zoom(-6); } } break;
        case 'shot': P.burst(6, { ...e.p, life: 0.16, s0: 0.7, s1: 0.1, c: ca, k: PK.glow }, 7); break;
        case 'cast': if (a) S.at(S.get('ring', ca, 3.4, 0.6, Math.max(0.15, e.n), 0.9), a.pos); break;
        case 'ult': if (a) { S.at(S.get('ring', ca, 14, 1, Math.max(0.3, e.n), 1.3), a.pos); this.boom(a.pos, 5, ca, false); if (mine) { H.cam.zoom(-9); H.slow(0.55, 0.3); H.flash(0.35, ca.getHex()); } else if (onMe) { H.flash(0.25, FOE); H.cam.shake(0.25); } } break;
        case 'fire': this.fire(e, ca); break;
        case 'hit': {
          const d = a ? norm(sub(e.p, a.pos)) : undefined, core = e.s === 'core' || e.s === 'boss', im = impactOf(e.n); vb?.recoil(d, im.jolt); this.impact(e.p, ca, e.n, d); vb?.hit(new THREE.Color(1, 0.92, 0.85), 0.4 + Math.min(0.45, e.n / 200)); if (e.s === 'boss') H.boss()?.hit();
          if (mine) { const q = core ? 0.6 : 1; if (!core || im.tier === 2) H.stop(im.stop * q); H.cam.shake(im.shake * q * 0.8); if (im.zoom) H.cam.zoom(im.zoom * q); if (d) H.cam.push(d, im.kick * q); H.buzz(im.buzz, im.tier * 0.4); if (im.tier === 2) this.heavy(e.p, ca, d); }
          if (onMe) { H.cam.shake(0.12 + im.shake * 0.8); if (d) H.cam.push(d, 0.3 + im.kick * 0.6); H.buzz(18 + im.buzz, 0.4 + im.tier * 0.3); }
          break; }
        case 'block': if (b || a) { S.at(S.get('hex', 0x9fdcff, 1.7, 2.5, 0.2, 1), e.p); P.burst(9, { ...e.p, life: 0.35, s0: 0.25, c: col(0x9fdcff, 1.4), k: PK.spark }, 14); if (mine) H.cam.shake(0.1); } break;
        case 'parry': S.at(S.get('ring', 0xffffff, 0.8, 7, 0.34, 1.5), e.p); S.at(S.get('shell', 0xffe27a, 1, 4, 0.3, 1.2), e.p); P.emit({ ...e.p, life: 0.2, s0: 4, s1: 7, c: new THREE.Color(2.4, 2.1, 1.2), k: PK.star }); P.burst(22, { ...e.p, life: 0.5, s0: 0.3, c: col(0xffe27a, 1.8), k: PK.spark }, 24); if (mine) { H.stop(0.12); H.buzz(30, 0.7); H.slow(0.4, 0.22); H.flash(0.3, 0xffe9a8); H.cam.zoom(-6); H.cam.shake(0.2); } else if (onMe) { H.stop(0.05); H.cam.shake(0.3); } break;
        case 'dodge': case 'escape': if (a) { S.at(S.get('shell', e.t === 'escape' ? 0xffd60a : 0x8ff0ff, 1.5, 6.5, 0.5, 1.1), a.pos); S.at(S.get('ring', 0xffffff, 1, 9, 0.45, 0.9), a.pos); if (mine) { H.slow(e.t === 'escape' ? 0.25 : 0.32, e.t === 'escape' ? 0.42 : 0.3); H.flash(0.22, 0x9feaff); H.cam.zoom(7); H.buzz(24, 0.5); } } break;
        case 'reflect': S.at(S.get('ring', 0xffe27a, 0.8, 4.5, 0.3, 1.2), e.p); break;
        case 'clash': { const c = col(0xfff2c0, 1.3), R = e.n ? 14 : 6; S.at(S.get('shell', c, 1, R, 0.5, 1.2), e.p); S.at(S.get('ring', c, 1, R * 1.7, 0.6, 1.2), e.p); P.burst(34, { ...e.p, life: 0.7, s0: 0.36, c, k: PK.spark }, 34); if (mine || onMe) { H.stop(0.1); H.buzz(40, 0.8); H.cam.shake(0.5); H.cam.zoom(-5); } break; }
        case 'clashwin': this.boom(e.p, e.n ? 14 : 7, e.a ? ca : col(0xffffff)); if (mine || onMe) { H.cam.shake(0.5); H.stop(0.07); } break;
        case 'intercept': S.at(S.get('ring', 0xffd60a, 1, 6, 0.4, 1.1), e.p); if (mine) H.slow(0.5, 0.12); break;
        case 'breaker': if (a) { S.at(S.get('shell', 0x9fdcff, 1, 11, 0.45, 1.3), a.pos); S.at(S.get('ring', 0xffffff, 1, 14, 0.5, 1), a.pos); P.burst(24, { ...a.pos, life: 0.6, s0: 0.35, c: col(0x9fdcff, 1.6), k: PK.spark }, 30); if (mine) { H.cam.shake(0.3); H.cam.zoom(6); } } break;
        case 'exec': if (mine || onMe) { H.slow(0.45, 0.3); H.cam.zoom(-11); } if (a) this.slash(a, ca, 5, 0, 0.5); break;
        case 'stagger': if (a && near) P.burst(4, { ...e.p, life: 0.5, s0: 0.3, c: col(0xffe27a), k: PK.star }, 6); break;
        case 'guardbreak': S.at(S.get('hex', 0xff6b6b, 2, 4, 0.4, 1.3), e.p); P.burst(24, { ...e.p, life: 0.9, s0: 0.45, c: col(0x9fdcff), k: PK.flake, g: -20 }, 14); if (mine) { H.cam.shake(0.45); H.flash(0.25, 0xff5a6a); } break;
        case 'interrupt': S.at(S.get('ring', 0xff6b6b, 3, 0.6, 0.25, 1), e.p); break;
        case 'slam': this.boom(e.p, 7, col(0xffd9a0)); P.burst(18, { ...e.p, life: 1.3, s0: 0.5, c: col(H.look.a), k: PK.flake, g: -26, drag: 0.5 }, 18); if (mine || onMe) { H.cam.shake(0.55); H.stop(0.11); H.buzz(40, 0.9); } break;
        case 'ram': this.boom(e.p, 4, col(0xffffff), false); if (mine || onMe) H.cam.shake(0.3); break;
        case 'heal': if (b) P.burst(5, { ...b.pos, vy: 5, life: 0.8, s0: 0.4, c: col(0x6dffab, 1.2), k: PK.star }, 3, 1.4); break;
        case 'elim': { const c = b ? this.accent(e.b) : ca; this.boom(e.p, 9, c); S.at(S.get('ring', 0xffffff, 1, 18, 0.7, 0.9), e.p); P.burst(34, { ...e.p, life: 1.6, s0: 0.42, c, k: PK.flake, g: -14, drag: 0.9 }, 20); if (mine) { H.slow(0.35, 0.34); H.stop(0.14); H.buzz(60, 1); H.cam.zoom(-6); H.cam.shake(0.45); H.flash(0.2, 0xffffff); } if (onMe) { H.cam.shake(0.8); H.flash(0.4, FOE); H.buzz(120, 1); } break; }
        case 'boom': { const c = e.s === 'wall' ? ca : e.s === 'mend' ? col(0x7dffb0) : e.s === 'part' ? col(0xffb060, 1.4) : e.a ? (a ? ca : col(0xffa050, 1.2)) : col(0xffa040, 1.2); if (e.s === 'wall') { P.burst(7, { ...e.p, life: 0.4, s0: 0.3, c, k: PK.spark }, 12); break; } if (e.s === 'mend') { S.at(S.get('aura', c, 2, e.n, 0.7, 0.9), e.p); P.burst(26, { ...e.p, vy: 4, life: 1, s0: 0.45, c, k: PK.star }, 14, 3); break; } if (e.s === 'dash') { S.at(S.get('ring', 0xb45cff, 2, 16, 0.5, 1.2), e.p); break; } this.boom(e.p, Math.max(3, e.n), c); const dm = dist(e.p, H.cam.cam.position); H.cam.shake(Math.max(0, 0.5 - dm / 130) * Math.min(1, e.n / 12)); break; }
        case 'lightning': { this.v.set(e.p.x + (Math.random() - 0.5) * 20, e.p.y + 90, e.p.z + (Math.random() - 0.5) * 20); this.v2.set(e.p.x, e.p.y, e.p.z); const c = e.s === 'blackout' ? col(0x59f0c8, 1.5) : col(0xcfd8ff, 1.6); if (e.s === 'blackout') this.v.y = e.p.y + 26; this.b.spawn(this.v, this.v2, c, e.s === 'blackout' ? 2 : 4); this.boom(e.p, Math.max(4, e.n || 4), c, e.s !== 'blackout'); if (e.s === 'bolt') { H.lightning(0.8); H.cam.shake(Math.max(0, 0.45 - dist(e.p, H.cam.cam.position) / 140)); } break; }
        case 'blink': { const c = e.a >= 900 ? col(0xb45cff, 1.4) : ca, R = e.a >= 900 ? 9 : 2.4; S.at(S.get('shell', c, R, R * 0.2, 0.3, 1.2), e.p); P.burst(20, { ...e.p, life: 0.5, s0: 0.35, c, k: PK.spark }, 14, 1); break; }
        case 'pickup': { const c = col(this.pickCol(e.s as Pickup['kind']), 1.4); S.at(S.get('ring', c, 1, 6, 0.4, 1.1), e.p); P.burst(18, { ...e.p, life: 0.8, s0: 0.4, c, k: PK.star }, 10); break; }
        case 'spawn': S.at(S.get('beam', this.teamCol(a?.team ?? 0), 1, 1, 0.8, 0.8), e.p); { const s = S.get('shell', this.teamCol(a?.team ?? 0), 5, 1, 0.5, 1); S.at(s, e.p); } break;
        case 'capture': { const c = col(this.teamCol(e.a), 1.3); S.at(S.get('shell', c, 6, 24, 0.9, 1), e.p); S.at(S.get('ring', c, 6, 34, 1, 1), e.p); break; }
        case 'corehit': { const c = this.cores[e.b === w.cores[0]?.id ? 0 : 1]; if (c) c.crystal.material.uniforms.uF!.value = 1; break; }
        case 'coredown': this.boom(e.p, 34, col(this.teamCol(e.a), 1.5)); this.boom(e.p, 20, col(0xffffff, 1.5)); H.slow(0.3, 0.9); H.cam.shake(1); H.flash(0.6, 0xffffff); break;
        case 'phase': if (e.b >= 0) { this.boom(e.p, 26, col(0xffb060, 1.3)); H.cam.shake(0.7); H.flash(0.35, 0xffc890); H.slow(0.4, 0.4); } break;
        case 'bossbreak': this.boom(e.p, 20, col(0xffd60a, 1.4)); H.cam.shake(0.6); H.slow(0.35, 0.5); H.flash(0.35, 0xffe27a); break;
        case 'bossdown': this.boom(e.p, 30, col(0xffffff, 1.6)); H.cam.shake(1); H.slow(0.25, 1.1); H.flash(0.7, 0xffffff); break;
      }
      void va; void this.bv;
    }
  }
  private fire(e: Ev, c: THREE.Color): void {
    const w = this.h.world, a = w.runner(e.a), S = this.s; if (!a) return; const f = dirOf(a.body.yaw, a.body.pitch);
    if (e.s === 'rail' && e.n > 0) { this.v.set(a.pos.x + a.beamDir.x * 1.5, a.pos.y + a.beamDir.y * 1.5, a.pos.z + a.beamDir.z * 1.5); this.v2.set(e.p.x, e.p.y, e.p.z); S.span(S.get('beam', c, 1, 1, 0.4, 1.7), this.v, this.v2, 0.7); S.span(S.get('beam', 0xffffff, 1, 1, 0.2, 1.4), this.v, this.v2, 0.32); for (let d = 0; d < Math.min(110, e.n); d += 4) this.p.burst(1, { x: this.v.x + a.beamDir.x * d, y: this.v.y + a.beamDir.y * d, z: this.v.z + a.beamDir.z * d, life: 0.6, s0: 0.3, c, k: PK.spark }, 6); if (e.a === this.h.me()) { this.h.cam.shake(0.35); this.h.cam.zoom(7); } return; }
    if (['comet', 'shadow', 'sentence', 'meteor', 'thousand'].includes(e.s)) { S.at(S.get('ring', c, 1, 8, 0.4, 1.2), a.pos); this.p.burst(18, { ...a.pos, vx: -f.x * 14, vy: -f.y * 14, vz: -f.z * 14, life: 0.5, s0: 0.45, c, k: PK.glow }, 9); if (e.a === this.h.me()) this.h.cam.zoom(8); }
    if (e.s === 'overdrive') { const o = w.runner(e.b); if (o) { S.at(S.get('aura', c, 1, 5, 0.6, 1.1), o.pos); this.p.burst(12, { ...o.pos, life: 0.8, s0: 0.4, c, k: PK.star }, 10); if (o !== a) this.b.spawn(this.v.set(a.pos.x, a.pos.y, a.pos.z), this.v2.set(o.pos.x, o.pos.y, o.pos.z), c, 0.8, 2); } }
    if (e.s === 'emp') { S.at(S.get('storm', c, 3, 18, 0.55, 1), a.pos); for (let i = 0; i < 6; i++) { const q = new THREE.Vector3().randomDirection().multiplyScalar(17).add(this.v.set(a.pos.x, a.pos.y, a.pos.z)); this.b.spawn(this.v, q, c, 1.6, 1); } }
    if (e.s === 'gravslam') S.at(S.get('well', c, 23, 2, 0.5, 1), a.pos);
  }

  update(dt: number, time: number, alpha: number, cam: THREE.Camera): void {
    this.time = time; const w = this.h.world; this.syncProj(dt, alpha); this.syncZones(); this.syncPickups();
    for (let i = this.follow.length - 1; i >= 0; i--) { const f = this.follow[i]!, v = this.h.view(f.id); if (!f.s.used || !v) { this.follow.splice(i, 1); continue; } this.s.at(f.s, v.pos); }
    // held beams: Sunlance, plus the rail's aiming line
    for (const r of w.runners) {
      const aim = r.alive && r.st === 'cast' && r.cast === 'q' && r.ch.q.id === 'rail', on = r.alive && r.st === 'beam'; let bm = this.beams.get(r.id);
      if (!aim && !on) { if (bm) { this.s.free(bm.a); this.s.free(bm.b); this.beams.delete(r.id); } continue; }
      const c = this.accent(r.id); if (!bm) this.beams.set(r.id, (bm = { a: this.s.get('beam', on ? c : this.teamCol(r.team) === FOE ? 0xff2b4e : 0x8fd8ff, 1, 1, 0, on ? 1.6 : 0.7), b: this.s.get('beam', 0xffffff, 1, 1, 0, on ? 1.2 : 0.3) }));
      const v = this.h.view(r.id), d = r.beamDir, L = w.arena.field.ray(r.pos, d, on ? 125 : 170, 0.2), o = v?.pos ?? this.v.set(r.pos.x, r.pos.y, r.pos.z); this.v.set(o.x + d.x * 1.6, o.y + d.y * 1.6, o.z + d.z * 1.6); this.v2.set(o.x + d.x * L, o.y + d.y * L, o.z + d.z * L); const R = on ? 1.5 + Math.sin(time * 40) * 0.15 : 0.1 + 0.16 * (r.stT / Math.max(0.01, r.stD));
      this.s.span(bm.a, this.v, this.v2, R); this.s.span(bm.b, this.v, this.v2, R * 0.5); if (on) this.p.burst(3, { ...this.v2, life: 0.4, s0: 0.5, c, k: PK.spark }, 18);
    }
    this.cores.forEach((c, i) => { const u = w.cores[i]; if (!u) return; const k = u.hp / u.maxHp; c.ring.forEach((o, j) => o.rotateY(dt * (0.3 + j * 0.25) * (1 + (1 - k) * 2) * (j % 2 ? -1 : 1))); const m = c.crystal.material.uniforms; m.uT!.value = time; m.uD!.value = 1 - k; m.uF!.value *= Math.exp(-dt * 8); c.g.visible = k > 0; if (k < 0.5 && Math.random() < dt * 14 * (1 - k)) this.p.burst(2, { ...u.pos, life: 0.9, s0: 0.5, s1: 2, c: new THREE.Color(0.15, 0.13, 0.15), a: 0.5, k: PK.smoke }, 6, 5); });
    this.zones.forEach((z, i) => { const m = w.match.zones[i]; if (!m) return; const s = this.teamCol(0) === ALLY ? 1 : -1, u = z.ring.material.uniforms; u.uT!.value = time; u.uP!.value = m.prog * s; u.uX!.value = m.contested ? 1 : 0; (z.dome.m.material.uniforms.uC!.value as THREE.Color).set(m.owner < 0 ? 0xdfe8ff : this.teamCol(m.owner)); });
    this.ambient(dt, cam); this.p.update(time); this.s.update(dt, cam); this.t.update(dt); this.b.update(dt);
  }
  /** weather and wind streaks around the camera */
  private ambient(dt: number, cam: THREE.Camera): void {
    const k = this.h.look.weather; if (k === 'none') return; const c = cam.position, rate = { rain: 170, embers: 26, petals: 16, dust: 12, motes: 18 }[k]; this.amb += dt * rate * this.p.amount;
    while (this.amb > 1) { this.amb--; const R = k === 'rain' ? 26 : 38, x = c.x + (Math.random() - 0.5) * 2 * R, y = c.y + (Math.random() - 0.5) * 2 * R * 0.7 + (k === 'rain' ? 9 : 0), z = c.z + (Math.random() - 0.5) * 2 * R;
      if (k === 'rain') this.p.emit({ x, y, z, vx: 9, vy: -62, vz: 5, life: 0.4, s0: 0.12, c: col(0xa9c4dc, 0.7), a: 0.4, k: PK.spark, drag: 0.01 });
      else if (k === 'embers') this.p.emit({ x, y, z, vx: 3, vy: 5 + Math.random() * 4, vz: 2, life: 2.6, s0: 0.13, s1: 0.03, c: col(0xff8a3a, 1.8), k: PK.glow, drag: 0.2 });
      else if (k === 'petals') this.p.emit({ x, y, z, vx: 5, vy: -1.5, vz: 3, life: 4, s0: 0.15, c: col(Math.random() < 0.6 ? 0xffd1e0 : 0xeaffd0), a: 0.9, k: PK.flake, drag: 0.05 });
      else this.p.emit({ x, y, z, vx: 1.5, vy: 0.6, vz: 1, life: 3.2, s0: 0.1, c: col(k === 'dust' ? 0xaebfdc : 0xffe0b8), a: 0.7, k: PK.glow, drag: 0.1 }); }
  }
  dispose(): void { this.p.dispose(); this.t.dispose(); this.s.dispose(); }
}
const FWD = new THREE.Vector3(0, 0, -1);
export type { Projectile };
