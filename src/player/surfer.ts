import * as THREE from 'three';
import type { Player } from './player';
import { BONES, FORE, REST, SHIN, THIGH, UPPER, footGeometry, hairGeometry, handGeometry, headGeometry, suitGeometry } from './body';

export interface Look { board: [string, string, string]; suit: string; trim: string }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const X1 = V(1, 0, 0);

const dir = V(), bx = V(), by = V(), bz = V(), M = new THREE.Matrix4(), q = new THREE.Quaternion();
/** Place a bone at `a`, its +y along `up` and its +x as close to `fwd` as possible */
function frame(o: THREE.Object3D, a: THREE.Vector3, up: THREE.Vector3, fwd: THREE.Vector3) {
  by.copy(up).normalize(); bx.copy(fwd).addScaledVector(by, -fwd.dot(by)); if (bx.lengthSq() < 1e-8) bx.copy(X1).addScaledVector(by, -by.x); bx.normalize(); bz.crossVectors(bx, by);
  o.position.copy(a); o.quaternion.setFromRotationMatrix(M.makeBasis(bx, by, bz)); o.updateMatrix();
}
/** Two-bone IK: middle joint position. Pulls the end point in when it is out of reach. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  dir.subVectors(b, a); const far = (l1 + l2) * 0.995; if (dir.length() > far) { dir.setLength(far); b.copy(a).add(dir); }
  const d = Math.max(dir.length(), 0.06); dir.normalize();
  const t = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - t * t));
  return out.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize().multiplyScalar(h).add(a).addScaledVector(dir, t);
}
/** Damped spring; low damping lets the body overshoot and settle like a person does */
class Spring { v = 0; constructor(public x: number, private f: number, private z: number) {} to(target: number, dt: number) { const w = this.f * 6.283, n = Math.ceil(dt / 0.012); for (let i = 0; i < n; i++) { const h = dt / n; this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v) * h; this.x += this.v * h; } return this.x; } }

function boardGeometry() {
  const nz = 40, nx = 10, L = 1.02, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const top of [1, -1]) for (let j = 0; j <= nz; j++) {
    const t = j / nz, z = L - t * 2 * L; // tail at +z, nose at -z
    const w = 0.265 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(0.07 + t * 0.93, 0.82))), 0.55) * (t > 0.995 ? 0.15 : 1);
    const rock = 0.26 * Math.pow(Math.max(0, t - 0.5) * 2, 2.6) + 0.05 * Math.pow(Math.max(0, 0.3 - t) / 0.3, 2);
    for (let i = 0; i <= nx; i++) {
      const s = (i / nx) * 2 - 1, th = 0.036 * Math.sqrt(Math.max(0, 1 - s * s * s * s));
      pos.push(s * w, rock + top * th, z); uv.push(i / nx, (t + (top < 0 ? 1 : 0)) / 2);
    }
  }
  const row = nx + 1, off = (nz + 1) * row;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * row + i; idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    const b = off + a; idx.push(b, b + row, b + 1, b + 1, b + row, b + row + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function paintBoard(cv: HTMLCanvasElement, [a, b, c]: [string, string, string]) {
  const x = cv.getContext('2d')!; const w = cv.width, h = cv.height / 2;
  for (const o of [0, h]) { // canvas is flipped: first half is the underside
    x.save(); x.beginPath(); x.rect(0, o, w, h); x.clip(); x.translate(0, o);
    x.fillStyle = a; x.fillRect(0, 0, w, h);
    x.fillStyle = b; x.beginPath(); x.moveTo(0, h * 0.1); x.lineTo(w, h * 0.34); x.lineTo(w, h * 0.5); x.lineTo(0, h * 0.26); x.fill();
    x.fillStyle = c; x.beginPath(); x.moveTo(0, h * 0.31); x.lineTo(w, h * 0.55); x.lineTo(w, h * 0.6); x.lineTo(0, h * 0.36); x.fill();
    x.fillStyle = b; x.fillRect(0, h * 0.86, w, h * 0.14); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(w / 2 - 1.5, 0, 3, h);
    if (o > 0) { x.fillStyle = 'rgba(15,18,24,.85)'; x.fillRect(w * 0.2, h * 0.74, w * 0.6, h * 0.1); }
    x.restore();
  }
}

/** Rubber wetsuit: panels, seams and piping are drawn from the neutral-pose position so they stay crisp and move with the body */
function suitMaterial(suit: THREE.Color, trim: THREE.Color) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.32 });
  m.onBeforeCompile = s => {
    s.uniforms.uSuit = { value: suit }; s.uniforms.uTrim = { value: trim };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest; uniform vec3 uSuit, uTrim;
float edge(float d){ float w = fwidth(d)+.0004; return smoothstep(-w,w,d); }
float seam(float d){ float w = fwidth(d)*.7+.0016; return 1.-smoothstep(w*.6,w*1.5,abs(d)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 p = vRest; float az = abs(p.z), arm = dot(vec2(1.255-p.y, az-.175),vec2(.7071)), leg = .83-p.y;
  bool isArm = az>.2 && arm>.0 && p.y>.8; float line = 0.; vec3 c = uSuit;
  if(isArm){ float across = p.x; float st = edge(.012-abs(across+.004))*edge(arm-.05)*edge(.5-arm)*step(p.y+az,2.); 
    float up = dot(vec2(p.y-1.255, az-.175),vec2(.7071)); c = mix(c, uTrim, edge(up-.006)*edge(.017-abs(p.x))*edge(.49-arm)); c = mix(c, uTrim, edge(arm-.548)); line += seam(arm-.3)*.6+seam(arm-.546); line += seam(p.x+.03)*edge(-up); }
  else if(p.y<.80){ float mid = az-(.085+leg*.175); c = mix(c, uTrim, edge(mid-.012)*edge(.016-abs(p.x+.002-leg*.03))*edge(.80-leg)); c = mix(c, uSuit*1.7+.02, edge(.074-abs(leg-.45))*edge(p.x-.012)); c = mix(c, uTrim, edge(leg-.835)); line += seam(abs(leg-.45)-.074)*edge(p.x-.012)+seam(leg-.833)+seam(p.x+.028)*edge(leg-.08); }
  else { float yoke = p.y-(1.185+az*.42+p.x*.25); c = mix(c, uTrim, edge(yoke)*edge(1.352-p.y)); c = mix(c, uTrim, edge(.011-abs(az-.118-.10*pow(abs(p.y-1.02)*2.6,2.)))*edge(1.17-p.y)*edge(p.y-.84)); line += seam(yoke)+seam(p.y-1.352)+seam(p.y-.985-.12*p.x)*.8; line += step(p.x,0.)*seam(p.z)*edge(p.y-.98)*1.2; }
  diffuseColor.rgb = mix(c, c*.18, clamp(line,0.,1.));`)
      .replace('#include <opaque_fragment>', `float rim = pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.); outgoingLight += rim*vec3(.10,.17,.24);
#include <opaque_fragment>`);
  };
  return m;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAIL = 7, RING = 7;

/** Sculpted, skinned surfer. Feet are glued to the board, limbs are solved with IK and the body's weight rides on springs. */
export class Surfer {
  readonly root = new THREE.Group(); readonly board: THREE.Mesh; visibleLook: Look | null = null;
  /** 0..1: arms up in front of the face, set as a breaker closes in */
  brace = 0;
  private pivot = new THREE.Group(); private rig = new THREE.Group();
  private suitC = new THREE.Color(); private trimC = new THREE.Color();
  private trim = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  private skin = new THREE.MeshPhysicalMaterial({ color: '#a9764f', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.4, sheenColor: new THREE.Color('#d98a68'), sheenRoughness: 0.5 });
  private hair = new THREE.MeshPhysicalMaterial({ color: '#6b4424', roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  private canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 1024 }); private tex = new THREE.CanvasTexture(this.canvas);
  private bones = BONES.map(() => new THREE.Bone()); private head = new THREE.Group(); private neck: THREE.Mesh; private hands: THREE.Mesh[]; private feet: THREE.Mesh[];
  private tail: THREE.Mesh; private tailP = Array.from({ length: TAIL }, () => V()); private tailV = Array.from({ length: TAIL }, () => V());
  private crouch = new Spring(0.35, 2.6, 0.55); private lean = new Spring(0, 2.4, 0.72); private twist = new Spring(0, 1.8, 0.6);
  private tuck = 0; private reach = 0; private br = 0; private t = 0; private pitch = 0; private roll = 0; private yaw = 0; private stumble = 0; private prevVx = 0;
  private armP = [V(0.2, 1.2, -0.6), V(0.2, 1.2, 0.6)]; private s = Array.from({ length: 8 }, () => V());

  constructor() {
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.board = new THREE.Mesh(boardGeometry(), new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.22, side: THREE.DoubleSide }));
    for (const x of [-0.1, 0, 0.1]) {
      const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.05, -0.12, 0.16, -0.17); s.quadraticCurveTo(0.12, -0.06, 0.14, 0);
      const f = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), this.trim);
      f.rotation.y = -Math.PI / 2; f.position.set(x, -0.02, x === 0 ? 0.78 : 0.62); this.board.add(f);
    }
    const body = new THREE.SkinnedMesh(suitGeometry(0.0125), suitMaterial(this.suitC, this.trimC)); body.frustumCulled = false;
    this.rig.add(...this.bones); this.restPose(); this.pivot.add(this.board, this.rig, body); this.root.add(this.pivot); this.root.updateMatrixWorld(true); body.bind(new THREE.Skeleton(this.bones));
    const mk = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, this.skin); this.rig.add(m); return m; };
    this.hands = [-1, 1].map(s => mk(handGeometry(s))); this.feet = [-1, 1].map(s => mk(footGeometry(s)));
    this.head.add(new THREE.Mesh(headGeometry(), this.skin), new THREE.Mesh(hairGeometry(), this.hair)); this.rig.add(this.head); this.neck = mk(new THREE.CylinderGeometry(0.043, 0.052, 1, 20, 1, true).translate(0, 0.5, 0));
    const white = new THREE.MeshPhysicalMaterial({ color: '#e9e6e0', roughness: 0.2, clearcoat: 1 }), dark = new THREE.MeshPhysicalMaterial({ color: '#1c120c', roughness: 0.15, clearcoat: 1 });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.0118, 14, 10), white), i = new THREE.Mesh(new THREE.SphereGeometry(0.0078, 12, 10), dark); e.position.set(s * 0.03, 0.0035, -0.0722); i.position.z = -0.0052; e.add(i);
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.0036, 0.022, 3, 6), this.hair); b.position.set(s * 0.032, 0.026, -0.0875); b.rotation.set(0, s * 0.25, Math.PI / 2 - s * 0.14); this.head.add(e, b);
    }
    const tg = new THREE.BufferGeometry(), idx: number[] = []; tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * RING * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < TAIL - 1; i++) for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + ((j + 1) % RING); idx.push(a, a + RING, b, b, a + RING, b + RING); }
    tg.setIndex(idx); this.tail = new THREE.Mesh(tg, new THREE.MeshPhysicalMaterial().copy(this.hair)); (this.tail.material as THREE.Material).side = THREE.DoubleSide; this.tail.frustumCulled = false; this.rig.add(this.tail);
    this.root.scale.setScalar(1.22);
  }
  private restPose() {
    const v = (p: readonly number[]) => V(p[0], p[1], p[2]), B = this.bones; frame(B[0], v(REST.pelvis), V(0, 1, 0), X1); frame(B[1], v(REST.chest), V(0, 1, 0), X1);
    REST.side.forEach((r, i) => { const o = 2 + i * 4, ld = v(r.ld), ad = v(r.ad); frame(B[o], v(r.hip), ld, X1); frame(B[o + 1], v(r.knee), ld, X1); frame(B[o + 2], v(r.sh), ad, X1); frame(B[o + 3], v(r.elbow), ad, X1); });
  }
  setLook(l: Look) { this.visibleLook = l; paintBoard(this.canvas, l.board); this.tex.needsUpdate = true; this.suitC.set(l.suit); this.trimC.set(l.trim); this.trim.color.set(l.trim); }
  hit() { this.stumble = 1; this.crouch.v += 5; }
  /** Knees absorb a landing or a wave: the harder the hit, the deeper the squat */
  absorb(impact: number) { this.crouch.v += Math.min(11, impact * 0.42); }

  update(dt: number, p: Player, slopeX: number, slopeZ: number, threat: number) {
    this.t += dt; const t = this.t, ease = (r: number) => 1 - Math.exp(-dt * r), clamp = THREE.MathUtils.clamp, air = !p.grounded, diving = p.dive > 0.1;
    this.stumble = Math.max(0, this.stumble - dt * 1.5); this.br += (this.brace - this.br) * ease(14);
    const ax = dt > 0 ? (p.vx - this.prevVx) / dt : 0; this.prevVx = p.vx; // weight shifts against sideways acceleration
    const pump = p.grounded ? clamp(p.vy * 0.022, -0.16, 0.16) : 0;
    const want = diving ? 1.02 : air ? (p.trick ? 0.8 : p.vy > 5 ? 0.08 : p.vy < -5 ? 0.3 : 0.5) : (p.boosting ? 0.62 : 0.46) + Math.abs(p.carve) * 0.26 + pump + this.br * 0.3;
    const cr = clamp(this.crouch.to(want, dt), -0.05, 1.12), lean = clamp(this.lean.to(p.carve * 0.8 + clamp(ax * 0.0035, -0.35, 0.35), dt), -1.3, 1.3), tw = this.twist.to(-p.carve * 0.5 + (air && !p.trick ? -p.vx * 0.018 : 0), dt);
    this.tuck += ((p.trick === 'flip' ? 1 : p.trick === 'spin' ? 0.35 : 0) - this.tuck) * ease(16); this.reach += ((air ? 1 : 0) - this.reach) * ease(7);
    // board
    const wantPitch = air ? clamp(p.vy * 0.03, -0.42, 0.5) : clamp(-slopeZ * 0.9, -0.55, 0.55) + 0.06 + (p.boosting ? 0.1 : 0) - (p.dive > 0.5 ? 0.5 : p.dive > 0 ? -0.4 : 0);
    this.pitch += (wantPitch - this.pitch) * ease(13); this.roll += ((air ? -p.vx * 0.022 : -lean * 0.66 + clamp(slopeX, -1.2, 1.2) * 0.75) - this.roll) * ease(14); this.yaw += (-p.vx * 0.03 - this.yaw) * ease(13);
    const e = (k: number) => k * k * (3 - 2 * k), spin = p.trick === 'spin' ? e(p.trickK) * Math.PI * 2 * p.trickDir : 0, flip = p.trick === 'flip' ? e(p.trickK) * Math.PI * 2 : 0, wob = this.stumble * Math.sin(t * 28) * 0.3;
    this.root.position.set(p.x, p.y + 0.06 - (p.dive > 0 ? Math.sin(Math.min(1, (0.92 - p.dive) / 0.92) * Math.PI) * 1.75 : 0), 0);
    this.pivot.rotation.set(0, 0, 0); this.pivot.position.set(0, 0, 0); this.pivot.rotateY(this.yaw + spin); this.pivot.rotateX(this.pitch + flip); this.pivot.rotateZ(this.roll + wob);
    if (flip) { const c = V(0, 0.75, 0).applyQuaternion(this.pivot.quaternion); this.pivot.position.set(0, 0.75, 0).sub(c); } // rotate about the hips
    // body, in board space: side-on, facing +x, travelling towards -z
    const c = Math.max(cr, this.tuck * 0.95), breath = Math.sin(t * 2.3) * 0.007, [hip, chest, up, fwd, hj, sh, tmp] = this.s, B = this.bones;
    hip.set(-0.1 + lean * 0.17 - c * 0.07, 0.91 - c * 0.39 + breath, 0.06 - c * 0.03);
    up.set(0.17 + c * 0.5 + lean * 0.24, 1, -0.13 - c * 0.13 - this.br * 0.12 + this.reach * 0.05).normalize();
    // the pelvis lags the bend of the spine; chest twists towards the nose, hips stay square to the board
    fwd.set(1, 0, -0.22 + tw * 0.4); tmp.copy(up); tmp.x *= 0.55; tmp.z *= 0.5; frame(B[0], hip, tmp, fwd);
    chest.copy(hip).addScaledVector(up, 0.32).addScaledVector(tmp.normalize(), 0.15); const turn = 0.62 + tw - this.br * -0.35; fwd.set(Math.cos(turn), 0, -Math.sin(turn)); frame(B[1], chest, up, fwd);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, o = 2 + i * 4, foot = this.s[7], knee = tmp, pole = fwd;
      foot.set(i ? -0.015 : 0.0, i ? 0.114 : 0.13, s * 0.37); hj.set(0, -0.03, s * 0.085).applyQuaternion(B[0].quaternion).add(hip);
      pole.set(1, 0.2, i ? -0.42 - c * 0.2 : -0.5 + c * 0.15); joint(hj, foot, THIGH, SHIN, pole, knee);
      frame(B[o], hj, dir.subVectors(knee, hj).clone(), pole); frame(B[o + 1], knee, dir.subVectors(foot, knee).clone(), pole);
      const f = this.feet[i], a = i ? 0.12 : 0.5; f.position.copy(foot); f.rotation.set(0, a, 0);
      // arms: leading hand reaches over the nose, trailing hand rides high for balance
      sh.set(0, -0.075, s * 0.175).applyQuaternion(B[1].quaternion).add(chest);
      const sway = Math.sin(t * 2.6 + i * 1.7) * 0.03, w = tmp, boostTuck = p.boosting && p.grounded ? 1 : 0;
      const h = V(sh.x + (i ? 0.03 : 0.2) - lean * 0.2 * s, sh.y - (i ? -0.02 : 0.13) + sway - s * lean * 0.2 + this.reach * (0.2 + clamp(-p.vy * 0.012, -0.1, 0.22)) - Math.abs(cr - want) * 0.1, sh.z + s * (i ? 0.43 : 0.45));
      if (boostTuck) h.lerp(V(sh.x - (i ? 0.16 : -0.24), sh.y - (i ? 0.2 : 0.2), sh.z + (i ? 0.38 : -0.36)), 0.8);
      if (this.stumble > 0) { h.y += this.stumble * (0.18 + Math.sin(t * 21 + i * 2) * 0.28); h.x += this.stumble * Math.cos(t * 17 + i) * 0.2; }
      if (this.br > 0.01) h.lerp(V(chest.x + 0.16 + i * 0.03, chest.y + 0.12 - i * 0.07, chest.z - 0.3 + i * 0.05), this.br * 0.95);
      if (diving) h.lerp(V(0.2 * s * -1, 0.12, -0.34), smooth(0, 0.3, p.dive) * 0.9);
      if (this.tuck > 0.01) h.lerp(i ? V(sh.x - 0.1, sh.y + 0.2, sh.z + 0.42) : V(0.24, 0.1, -0.06), this.tuck); // grab the rail
      this.armP[i].lerp(h, ease(15)); const hand = this.armP[i].clone(), elbow = w; pole.set(-0.45, -1, s * 0.25); joint(sh, hand, UPPER, FORE, pole, elbow);
      pole.negate(); frame(B[o + 2], sh, dir.subVectors(elbow, sh).clone(), pole); frame(B[o + 3], elbow, dir.subVectors(hand, elbow).clone(), pole);
      const m = this.hands[i], along = elbow.clone().sub(hand); along.y += i ? -0.06 : -0.03; frame(m, hand, along, V(0.6, 0.15, -0.5));
    }
    this.head.position.copy(chest).addScaledVector(up, 0.17).add(V(0.015, 0.045, -0.02)); const glance = threat > 0.55 && p.grounded ? Math.max(0, Math.sin(t * 0.9)) ** 8 * 1.5 : 0;
    this.head.quaternion.slerp(q.setFromEuler(new THREE.Euler(-this.pitch * 0.6 - this.br * 0.35 - (diving ? 0.5 : 0), -p.vx * 0.022 - glance, lean * 0.22)), ease(11));
    const nape = V(0, -0.055, 0.02).applyQuaternion(this.head.quaternion).add(this.head.position); tmp.copy(chest).addScaledVector(up, 0.005); dir.subVectors(nape, tmp); const nl = dir.length(); frame(this.neck, tmp, dir.clone(), X1); this.neck.scale.y = nl;
    this.hairTail(dt, p);
  }
  /** Ponytail: a chain of points dragged by the wind, skinned as a tapering tube */
  private hairTail(dt: number, p: Player) {
    const P = this.tailP, A = V(0, 0.026, 0.135).applyQuaternion(this.head.quaternion).add(this.head.position), h = Math.min(dt, 0.033), pos = this.tail.geometry.getAttribute('position') as THREE.BufferAttribute, L = 0.042;
    P[0].copy(A); const back = V(0, 0, 1).applyQuaternion(this.head.quaternion), wind = p.speed * 0.55;
    for (let i = 1; i < TAIL; i++) {
      const v = this.tailV[i], old = P[i].clone(); v.z += wind * h; v.y += (-9 - p.vy * 0.5 + Math.sin(this.t * 13 - i * 0.9) * 7) * h; v.x += (-p.vx * 0.6 + Math.sin(this.t * 9.5 - i * 0.8) * 5) * h; v.multiplyScalar(Math.exp(-h * 5)); P[i].addScaledVector(v, h);
      if (i === 1) P[i].lerp(dir.copy(A).addScaledVector(back, L), 0.4); dir.subVectors(P[i], P[i - 1]); if (dir.lengthSq() < 1e-9) dir.copy(back); P[i].copy(P[i - 1]).add(dir.setLength(L)); if (h > 0) v.subVectors(P[i], old).divideScalar(h).clampLength(0, 6);
    }
    for (let i = 0; i < TAIL; i++) {
      dir.subVectors(P[Math.min(TAIL - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); bx.set(0, 1, 0).cross(dir).normalize(); by.crossVectors(dir, bx); const r = 0.003 + 0.0235 * Math.pow(Math.sin(Math.PI * (0.24 + (0.74 * i) / (TAIL - 1))), 0.9);
      for (let j = 0; j < RING; j++) { const a = (j / RING) * 6.283, x = Math.cos(a) * r * 1.15, y = Math.sin(a) * r; pos.setXYZ(i * RING + j, P[i].x + bx.x * x + by.x * y, P[i].y + bx.y * x + by.y * y, P[i].z + bx.z * x + by.z * y); }
    }
    pos.needsUpdate = true; this.tail.geometry.computeVertexNormals();
  }
}
