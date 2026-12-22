import * as THREE from 'three';
import { GLSL, U, mat } from './common';
import { loadHero } from './models';
import { AXLES, buildWedge, buildWing } from './wedge';

/** `wedge` is modelled in code; `concept` is the Khronos sample car (see CREDITS.md). */
export type Shell = 'wedge' | 'concept';
export interface Look { shell: Shell; paint: string; trim: string; caliper: string; glow: string; flake: number; clear?: number; scale?: [number, number, number]; wing?: 0 | 1 | 2; rim?: string }
const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);

/** The player's car: a real model with clear-coat paint, lit by the same city as everything else. */
export class Hero {
  readonly root = new THREE.Group(); readonly body = new THREE.Group(); private tilt = new THREE.Group(); private mats: Record<string, THREE.MeshPhysicalMaterial> = {}; private shells: Record<Shell, THREE.Group> = { wedge: new THREE.Group(), concept: new THREE.Group() }; private wheels: { shell: Shell; spin: THREE.Object3D; pivot: THREE.Object3D; front: boolean }[] = [];
  private flames: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []; private wing = new THREE.Group(); private spin = 0; roll = 0; pitch = 0; yaw = 0; private trail: Trail; ready: Promise<void>; private ghost = { value: 0 };
  constructor() { this.root.add(this.tilt); this.tilt.add(this.body); this.trail = new Trail(); this.root.rotation.order = 'YXZ'; this.ready = this.load(); }
  get trailMesh() { return this.trail.mesh; }
  private async load() {
    const gl = await loadHero(), src = gl.scene; src.updateWorldMatrix(true, true);
    const D: Record<string, THREE.MeshPhysicalMaterialParameters> = {
      paint: { roughness: 0.34, metalness: 0.65, clearcoat: 0.8, clearcoatRoughness: 0.035 }, trim: { color: '#0b0d10', roughness: 0.3, metalness: 0.6, clearcoat: 0.6, clearcoatRoughness: 0.12 }, glass: { color: '#020304', roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 },
      chrome: { color: '#c8d0d8', roughness: 0.12, metalness: 1 }, rim: { color: '#16181c', roughness: 0.28, metalness: 0.9 }, caliper: { color: '#ff9a1a', roughness: 0.35, metalness: 0.2 }, disc: { color: '#8b9096', roughness: 0.35, metalness: 1 }, tire: { color: '#070708', roughness: 0.85 }, seat: { color: '#3a0d10', roughness: 0.6 }, dark: { color: '#050506', roughness: 0.6 },
      brake: { color: '#200', emissive: '#ff1408', emissiveIntensity: 2 }, head: { color: '#222', emissive: '#dcecff', emissiveIntensity: 5 }, signal: { color: '#210', emissive: '#ff7a10', emissiveIntensity: 0.4 },
    };
    for (const k in D) this.mats[k] = this.patch(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...D[k] }));
    this.body.add(this.shells.wedge, this.shells.concept); this.shells.concept.rotation.y = Math.PI; // the sample looks along +z, the road runs along -z
    this.wedge();
    for (const node of [...src.children]) { const wheel = node.name.startsWith('Wheel'); node.traverse(o => { if (o instanceof THREE.Mesh) { const key = (o.material as THREE.Material).name.split(':')[0]; o.material = this.mats[key] ?? this.mats.dark; o.frustumCulled = false; } }); if (wheel) { const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.copy(node.position); node.position.set(0, 0, 0); spin.add(node); if (node.name.includes('Front')) node.rotation.y = Math.PI / 6; /* the sample is posed mid-turn */ pivot.add(spin); this.shells.concept.add(pivot); this.wheels.push({ shell: 'concept', spin, pivot, front: node.name.includes('Front') }); } else this.shells.concept.add(node); }
    // Exhaust flames and a rear wing for the models that wear one.
    for (const x of [-0.135, 0.135]) { const g = new THREE.ConeGeometry(0.1, 1.5, 12, 6, true).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.75); const f = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uF: { value: 0 } }, vertexShader: `uniform float uF;varying float t;void main(){t=position.z/1.5;vec3 p=position;p.z*=uF*(.8+.25*sin(uTime*70.));p.xy*=1.+.25*sin(uTime*90.+t*9.)*t;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`, fragmentShader: `uniform float uF;varying float t;void main(){vec3 c=mix(vec3(2.5,4.,8.),mix(vec3(6.,1.6,.4),vec3(8.,3.,.6),uDayNow),smoothstep(.05,.7,t));gl_FragColor=vec4(c*(1.-t)*uF,1.);}` })); f.position.set(x, 0.43, 2.32); f.visible = false; this.flames.push(f); this.body.add(f); }
    this.body.add(this.wing); this.setLook(LOOKS_DEFAULT);
  }
  private wedge() {
    const g = buildWedge(), put = (m: string, q: THREE.BufferGeometry, to: THREE.Object3D) => { const o = new THREE.Mesh(q, this.mats[m]); o.frustumCulled = false; to.add(o); };
    for (const k in g) if (!k.startsWith('wheel:')) put(k, g[k], this.shells.wedge);
    for (const front of [true, false]) for (const s of [-1, 1]) { const pivot = new THREE.Group(), side = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(s * (front ? 0.835 : 0.875), AXLES.r, front ? AXLES.front : AXLES.rear); side.rotation.y = s < 0 ? Math.PI : 0; for (const k in g) if (k.startsWith('wheel:')) put(k.slice(6), g[k], side); if (!front) side.scale.x = 1.12; spin.add(side); pivot.add(spin); this.shells.wedge.add(pivot); this.wheels.push({ shell: 'wedge', spin, pivot, front }); }
  }
  /** Adds what a static environment map cannot: street lamps streaming over the paint, and the shift wave. */
  private patch(m: THREE.MeshPhysicalMaterial) {
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U, { uGhost: this.ghost }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;varying vec3 vWN;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + '\nuniform float uGhost;varying vec3 vWP;varying vec3 vWN;').replace('#include <opaque_fragment>', `
        {float day=dayAt(vWP);vec3 v=normalize(cameraPosition-vWP),n=normalize(vWN);if(dot(n,v)<0.)n=-n;float fr=.05+.95*pow(1.-max(dot(n,v),0.),4.);float gloss=1.-roughnessFactor;
        vec3 q=envAt(vWP,reflect(-v,n),.08,day);outgoingLight+=q*mix(fr,fr*.7+.22,metalnessFactor)*gloss*gloss*mix(vec3(1.),diffuseColor.rgb*2.4+.05,metalnessFactor);
        outgoingLight+=cityLight(vWP,n,v,diffuseColor.rgb*.8,max(roughnessFactor,.3),metalnessFactor,day)*.85;
        float rim=pow(1.-max(dot(n,v),0.),3.);outgoingLight+=waveCol()*(rim*.7+step(.86,fract(vWP.y*7.-uTime*6.))*.10)*uGhost;}
        #include <opaque_fragment>`); };
    return m;
  }
  setLook(l: Look) {
    const p = this.mats.paint; if (!p) { LOOKS_DEFAULT = l; return; } p.color.set(l.paint); p.metalness = l.flake; p.clearcoatRoughness = l.clear ?? 0.035; this.mats.trim.color.set(l.trim); this.mats.caliper.color.set(l.caliper); this.glow.set(l.glow); this.body.scale.set(...(l.scale ?? [1, 1, 1]));
    this.shells.wedge.visible = l.shell === 'wedge'; this.shells.concept.visible = l.shell === 'concept'; this.mats.rim.color.set(l.rim ?? '#16181c');
    this.wing.clear(); if (l.wing) { const g = buildWing(l.wing); for (const k in g) { const o = new THREE.Mesh(g[k], this.mats[k]); o.frustumCulled = false; this.wing.add(o); } }
  }
  readonly glow = new THREE.Color('#36d6ff');
  setEnv(t: THREE.Texture, k: number) { for (const m of Object.values(this.mats)) { m.envMap = t; m.envMapIntensity = k; } }
  reset() { this.trail.reset(); this.roll = this.pitch = this.yaw = 0; this.tilt.rotation.set(0, 0, 0); this.tilt.position.set(0, 0, 0); }
  update(dt: number, o: { x: number; y: number; vx: number; v: number; s: number; accel: number; brake: boolean; boost: number; drift: number; driftDir: number; air: boolean; vy: number; ghost: number; wreck: number }) {
    this.root.position.set(o.x, o.y, 0); const drift = o.drift > 0 ? o.driftDir * Math.min(1, o.drift * 3) : 0;
    this.yaw = damp(this.yaw, -o.vx * 0.0155 - drift * 0.42, 15, dt); this.roll = damp(this.roll, o.vx * 0.0072, 11, dt); this.pitch = damp(this.pitch, o.air ? Math.max(-0.12, Math.min(0.16, o.vy * 0.016)) : -o.accel * 0.0022, 9, dt);
    this.root.rotation.y = this.yaw; if (o.wreck > 0) { const t = o.wreck; this.tilt.rotation.set(Math.sin(t * 2.2) * 0.25 * Math.exp(-t), t * 3.4 * Math.exp(-t * 0.55), Math.sin(Math.min(1, t * 0.9) * Math.PI) * 0.8); this.tilt.position.y = Math.sin(Math.min(1, t * 0.9) * Math.PI) * 1.3; } else { this.tilt.rotation.z = this.roll; this.tilt.rotation.x = this.pitch; this.tilt.position.y = 0.0; }
    this.spin += o.v * dt / 0.37; for (const w of this.wheels) { w.spin.rotation.x = w.shell === 'wedge' ? -this.spin : this.spin; if (w.front) w.pivot.rotation.y = Math.max(-0.5, Math.min(0.5, -o.vx * 0.016 + drift * 0.45)); }
    if (this.mats.brake) { this.mats.brake.emissiveIntensity = damp(this.mats.brake.emissiveIntensity, o.brake ? 11 : 2.6, 20, dt); this.mats.head.emissiveIntensity = 7; }
    this.ghost.value = damp(this.ghost.value, o.ghost, 14, dt); for (const f of this.flames) { const u = f.material.uniforms.uF; u.value = damp(u.value as number, o.boost, 14, dt); f.visible = (u.value as number) > 0.02; } this.trail.update(o.x, o.y, o.s, this.yaw, Math.min(1, o.boost + (o.drift > 0 ? 0.6 : 0) + Math.max(0, Math.abs(o.vx) - 6) * 0.02), dt);
  }
}
let LOOKS_DEFAULT: Look = { shell: 'wedge', paint: '#0d6670', trim: '#0b0d10', caliper: '#ffb01a', glow: '#36d6ff', flake: 0.72, wing: 1, rim: '#8d8f92' };

/** Two ribbons of tail light that hang in the air behind the car. */
class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private h: number[][] = []; private pos: THREE.BufferAttribute; private N = 26; private k = { value: 0 };
  constructor() { const g = new THREE.BufferGeometry(), n = this.N; this.pos = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3); g.setAttribute('position', this.pos); const a = new Float32Array(n * 4), idx: number[] = []; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const o = (r * n + i) * 2; a[o] = a[o + 1] = i / (n - 1); if (i < n - 1) idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } g.setAttribute('t', new THREE.BufferAttribute(a, 1)); g.setIndex(idx); this.mesh = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: this.k }, vertexShader: `attribute float t;varying float vT;void main(){vT=t;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, fragmentShader: `uniform float uK;varying float vT;void main(){float f=(1.-vT)*smoothstep(0.,.05,vT);gl_FragColor=vec4(vec3(3.,.18,.10)*f*f*uK*(.55-.37*uDayNow),1.);}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 17; }
  reset() { this.h = []; }
  update(x: number, y: number, s: number, yaw: number, k: number, dt: number) { this.k.value = damp(this.k.value, k, 8, dt); const last = this.h[0]; if (!last || s - last[2] > 0.32 || s < last[2]) { this.h.unshift([x, y, s, yaw]); if (this.h.length > this.N) this.h.pop(); } const n = this.N; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const q = i === 0 ? [x, y, s, yaw] : this.h[Math.min(i, this.h.length - 1)], side = (r ? 0.72 : -0.72), o = (r * n + i) * 2, px = q[0] + side * Math.cos(q[3]) + 1.9 * Math.sin(q[3]), z = -(q[2] - s) + 1.92 * Math.cos(q[3]); this.pos.setXYZ(o, px - 0.07 * (1 - i / n * 0.6), q[1] + 0.71, z); this.pos.setXYZ(o + 1, px + 0.07 * (1 - i / n * 0.6), q[1] + 0.69, z); } this.pos.needsUpdate = true; }
}
