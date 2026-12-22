import * as THREE from 'three';
import { BONES, EYE, FORE, REST, SHIN, THIGH, UPPER, eyeGeometry, flyaways, footGeometry, hairGeometry, handGeometry, headGeometry, suitGeometry } from './body';
import { hairMaterial, skinMaterial, suitMaterial } from './materials';

/** What the body needs to know about the ride */
export interface Pose { pos: THREE.Vector3; quat: THREE.Quaternion; air: boolean; vy: number; carve: number; speed: number; stall: number; barrel: number; spin: number }
export interface Look { board: [string, string, string]; suit: string; trim: string }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const X1 = V(1, 0, 0), up0 = V(), qi = new THREE.Quaternion();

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
  const nz = 72, nx = 14, L = 1.02, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const top of [1, -1]) for (let j = 0; j <= nz; j++) {
    const t = 0.5 - 0.5 * Math.cos(Math.PI * (j / nz)), z = L - t * 2 * L; // tail at +z, nose at -z
    const w = 0.265 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(0.07 + t * 0.93, 0.82))), 0.55) * Math.sqrt(1 - Math.max(0, 1 - t / 0.035) ** 2);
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
  const x = cv.getContext('2d')!; const w = cv.width, h = cv.height / 2, r = (i: number) => { const v = Math.sin(i * 78.23) * 43758.5; return v - Math.floor(v); };
  for (const o of [0, h]) { // canvas is flipped: first half is the underside
    x.save(); x.beginPath(); x.rect(0, o, w, h); x.clip(); x.translate(0, o);
    x.fillStyle = a; x.fillRect(0, 0, w, h);
    const band = (y: number, d: number, col: string) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, h * y); x.quadraticCurveTo(w * 0.5, h * (y + 0.05), w, h * (y + 0.2)); x.lineTo(w, h * (y + 0.2 + d)); x.quadraticCurveTo(w * 0.5, h * (y + 0.05 + d), 0, h * (y + d)); x.fill(); };
    band(0.08, 0.13, b); band(0.225, 0.008, b); band(0.245, 0.03, c); x.fillStyle = b; x.fillRect(0, h * 0.93, w, h * 0.07); x.fillStyle = c; x.fillRect(0, h * 0.922, w, h * 0.004);
    x.fillStyle = 'rgba(74,52,30,.55)'; x.fillRect(w / 2 - 1.5, 0, 3, h); // wooden stringer
    if (o > 0) {
      for (let i = 0; i < 900; i++) { const y = h * (0.3 + 0.42 * r(i)), s = 2 + 5 * r(i + 0.3); x.fillStyle = `rgba(${r(i + 0.7) > 0.5 ? '255,255,252' : '150,146,132'},${0.05 + 0.1 * r(i + 0.5)})`; x.beginPath(); x.ellipse(w * (0.12 + 0.76 * r(i + 0.1)), y, s, s * 0.7, 0, 0, 7); x.fill(); } // wax
      for (let k = 0; k < 3; k++) { const px = w * (0.17 + 0.225 * k), pw = w * 0.21; x.fillStyle = '#15181d'; x.beginPath(); x.roundRect(px, h * 0.775, pw, h * 0.135, 8); x.fill(); for (let y = 0; y < 26; y++) { x.fillStyle = y % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.45)'; x.fillRect(px + 5, h * (0.779 + y * 0.0049), pw - 10, 3); } x.fillStyle = 'rgba(255,255,255,.07)'; for (let d = 1; d < 9; d++) x.fillRect(px + (pw * d) / 9, h * 0.779, 1.5, h * 0.127); } // three-piece traction pad
    }
    x.restore();
  }
}
const TAIL = 9, RING = 5, LOCKS = 9, CORD = 18;

/** Sculpted, skinned surfer. Feet are glued to the board, limbs are solved with IK and the body's weight rides on springs. */
export class Surfer {
  readonly root = new THREE.Group(); readonly board: THREE.Mesh; visibleLook: Look | null = null;
  private pivot = new THREE.Group(); private rig = new THREE.Group();
  private suitC = new THREE.Color(); private trimC = new THREE.Color();
  private trim = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  private hairC = new THREE.Color('#33211a'); private skin = skinMaterial(false, this.hairC);
  private canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 2048 }); private tex = new THREE.CanvasTexture(this.canvas);
  private bones = BONES.map(() => new THREE.Bone()); private head = new THREE.Group(); private neck: THREE.Mesh; private hands: THREE.Mesh[]; private feet: THREE.Mesh[];
  private tail: THREE.Mesh; private cord: THREE.Mesh; private tailP = Array.from({ length: TAIL }, () => V()); private tailV = Array.from({ length: TAIL }, () => V());
  private crouch = new Spring(0.35, 2.6, 0.55); private lean = new Spring(0, 2.4, 0.72); private twist = new Spring(0, 1.8, 0.6);
  private stall = 0; private wu = V(0, 1, 0); private reach = 0; private br = 0; private t = 0; private pitch = 0; private roll = 0;
  private armP = [V(0.2, 1.2, -0.6), V(0.2, 1.2, 0.6)]; private s = Array.from({ length: 8 }, () => V());

  /** `detail` below 1 gives phones a lighter mesh */
  constructor(detail = 1) {
    const k = 1 / detail;
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.board = new THREE.Mesh(boardGeometry(), new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.16 }));
    for (const x of [-0.1, 0, 0.1]) {
      const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.05, -0.12, 0.16, -0.17); s.quadraticCurveTo(0.12, -0.06, 0.14, 0);
      const f = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), this.trim);
      f.rotation.y = -Math.PI / 2; f.position.set(x, -0.02, x === 0 ? 0.78 : 0.62); this.board.add(f);
    }
    const body = new THREE.SkinnedMesh(suitGeometry(0.0105 * k), suitMaterial(this.suitC, this.trimC)); body.frustumCulled = false;
    this.rig.add(...this.bones); this.restPose(); this.pivot.add(this.board, this.rig, body); this.root.add(this.pivot); this.root.updateMatrixWorld(true); body.bind(new THREE.Skeleton(this.bones));
    const mk = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, this.skin); this.rig.add(m); return m; };
    this.hands = [-1, 1].map(s => mk(handGeometry(s, 0.0042 * k))); this.feet = [-1, 1].map(s => mk(footGeometry(s, 0.0052 * k)));
    const cap = hairMaterial(this.hairC, false), eye = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, specularIntensity: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.05 });
    this.head.add(new THREE.Mesh(headGeometry(0.0033 * k), skinMaterial(true, this.hairC)), new THREE.Mesh(hairGeometry(0.0042 * k), cap), new THREE.Mesh(flyaways(), cap)); this.rig.add(this.head); this.neck = mk(new THREE.CylinderGeometry(0.043, 0.05, 1, 24, 6, true).translate(0, 0.5, 0));
    for (const s of [-1, 1]) { const e = new THREE.Mesh(eyeGeometry(), eye); e.position.set(s * EYE.x, EYE.y, EYE.z); e.rotation.set(-0.06, 0, 0); this.head.add(e); }
    const tg = new THREE.BufferGeometry(), idx: number[] = [], uv: number[] = []; tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LOCKS * TAIL * RING * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let l = 0; l < LOCKS; l++) for (let i = 0; i < TAIL; i++) for (let j = 0; j < RING; j++) { uv.push(l * 0.7 + (Math.abs(j - RING / 2) / RING) * 1.1, i / (TAIL - 1)); if (i < TAIL - 1) { const o = l * TAIL * RING, a = o + i * RING + j, b = o + i * RING + ((j + 1) % RING); idx.push(a, a + RING, b, b, a + RING, b + RING); } }
    tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); this.tail = new THREE.Mesh(tg, hairMaterial(this.hairC, true)); this.tail.frustumCulled = false; this.rig.add(this.tail);
    // leash: a cuff on the trailing ankle and a cord to the tail of the board
    const rubber = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.6 }), cg = new THREE.BufferGeometry(), ci: number[] = []; for (let i = 0; i < CORD - 1; i++) for (let j = 0; j < 5; j++) { const a = i * 5 + j, b = i * 5 + ((j + 1) % 5); ci.push(a, b, a + 5, b, b + 5, a + 5); }
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CORD * 15), 3).setUsage(THREE.DynamicDrawUsage)); cg.setIndex(ci); this.cord = new THREE.Mesh(cg, rubber); this.cord.frustumCulled = false; this.rig.add(this.cord);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0425, 0.0415, 0.034, 24), rubber); cuff.position.set(-0.002, 0.018, 0); this.feet[1].add(cuff);
    this.root.scale.setScalar(1.12); this.root.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
  }
  private restPose() {
    const v = (p: readonly number[]) => V(p[0], p[1], p[2]), B = this.bones; frame(B[0], v(REST.pelvis), V(0, 1, 0), X1); frame(B[1], v(REST.chest), V(0, 1, 0), X1);
    REST.side.forEach((r, i) => { const o = 2 + i * 4, ld = v(r.ld), ad = v(r.ad); frame(B[o], v(r.hip), ld, X1); frame(B[o + 1], v(r.knee), ld, X1); frame(B[o + 2], v(r.sh), ad, X1); frame(B[o + 3], v(r.elbow), ad, X1); });
  }
  setLook(l: Look) { this.visibleLook = l; paintBoard(this.canvas, l.board); this.tex.needsUpdate = true; this.suitC.set(l.suit); this.trimC.set(l.trim); this.trim.color.set(l.trim); }
  /** Knees absorb a landing or a wave: the harder the hit, the deeper the squat */
  absorb(impact: number) { this.crouch.v += Math.min(11, impact * 0.42); }

  update(dt: number, p: Pose) {
    this.t += dt; const t = this.t, ease = (r: number) => 1 - Math.exp(-dt * r), clamp = THREE.MathUtils.clamp, air = p.air;
    this.root.position.copy(p.pos).addScaledVector(up0.set(0, 1, 0).applyQuaternion(p.quat), 0.055); this.root.quaternion.copy(p.quat); const wu = this.wu.set(0, 1, 0).applyQuaternion(qi.copy(p.quat).invert());
    this.br += (p.barrel - this.br) * ease(3);
    const want = air ? (p.vy > 3 ? 0.35 : p.vy < -4 ? 0.3 : 0.62) : 0.4 + Math.abs(p.carve) * 0.34 + this.br * 0.42 + p.stall * 0.1 + Math.sin(t * 1.1) * 0.025;
    const cr = clamp(this.crouch.to(want, dt), 0, 1.08), lean = clamp(this.lean.to(p.carve * 0.85 + clamp(wu.x, -0.7, 0.7) * 0.55, dt), -1.15, 1.15), tw = this.twist.to(-p.carve * 0.6, dt);
    this.reach += ((air ? 1 : 0) - this.reach) * ease(4); this.stall += (p.stall - this.stall) * ease(5);
    this.pitch += ((air ? 0 : 0.045 + this.stall * 0.13) - this.pitch) * ease(6); this.roll += (-p.carve * 0.42 - this.roll) * ease(7);
    this.pivot.rotation.set(0, 0, 0); this.pivot.position.set(0, 0, 0); this.pivot.rotateY(-p.spin); this.pivot.rotateX(this.pitch); this.pivot.rotateZ(this.roll);
    // body, in board space: side-on, facing +x, travelling towards -z
    const c = cr, breath = Math.sin(t * 2.3) * 0.007, [hip, chest, up, fwd, hj, sh, tmp] = this.s, B = this.bones;
    hip.set(-0.1 + lean * 0.17 - c * 0.07, 0.91 - c * 0.39 + breath, 0.06 - c * 0.03);
    up.set(0.17 + c * 0.5 + lean * 0.24, 1, -0.13 - c * 0.13 + this.stall * 0.16 + this.reach * 0.05).normalize();
    // the pelvis lags the bend of the spine; chest twists towards the nose, hips stay square to the board
    fwd.set(1, 0, -0.22 + tw * 0.4); tmp.copy(up); tmp.x *= 0.55; tmp.z *= 0.5; frame(B[0], hip, tmp, fwd);
    chest.copy(hip).addScaledVector(up, 0.32).addScaledVector(tmp.normalize(), 0.15); const turn = 0.62 + tw + this.br * 0.25; fwd.set(Math.cos(turn), 0, -Math.sin(turn)); frame(B[1], chest, up, fwd);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, o = 2 + i * 4, foot = this.s[7], knee = tmp, pole = fwd;
      foot.set(i ? -0.015 : 0.0, i ? 0.114 : 0.13, s * 0.37); hj.set(0, -0.03, s * 0.085).applyQuaternion(B[0].quaternion).add(hip);
      pole.set(1, 0.2, i ? -0.42 - c * 0.2 : -0.5 + c * 0.15); joint(hj, foot, THIGH, SHIN, pole, knee);
      frame(B[o], hj, dir.subVectors(knee, hj).clone(), pole); frame(B[o + 1], knee, dir.subVectors(foot, knee).clone(), pole);
      const f = this.feet[i], a = i ? 0.12 : 0.5; f.position.copy(foot); f.rotation.set(0, a, 0);
      // arms: leading hand reaches over the nose, trailing hand rides high for balance
      sh.set(0, -0.075, s * 0.175).applyQuaternion(B[1].quaternion).add(chest);
      const sway = Math.sin(t * 1.5 + i * 1.7) * 0.025, w = tmp;
      const h = V(sh.x + (i ? 0.03 : 0.2) - lean * 0.2 * s, sh.y - (i ? 0.02 : 0.15) + sway - s * lean * 0.22 + this.reach * (0.16 + clamp(-p.vy * 0.012, -0.1, 0.2)) + (cr - want) * 0.12, sh.z + s * (i ? 0.42 : 0.44));
      if (this.br > 0.01) h.lerp(i ? V(sh.x - 0.4, sh.y + 0.1 + sway, sh.z + 0.16) : V(sh.x + 0.16, sh.y - 0.26 + sway, sh.z - 0.42), this.br * 0.9); // rear hand trails in the wall
      this.armP[i].lerp(h, ease(8)); const hand = this.armP[i].clone(), elbow = w; pole.set(-0.45, -1, s * 0.25); joint(sh, hand, UPPER, FORE, pole, elbow);
      pole.negate(); frame(B[o + 2], sh, dir.subVectors(elbow, sh).clone(), pole); frame(B[o + 3], elbow, dir.subVectors(hand, elbow).clone(), pole);
      const m = this.hands[i], along = elbow.clone().sub(hand); along.y += i ? -0.06 : -0.03; frame(m, hand, along, V(0.6, 0.15, -0.5));
    }
    this.head.position.copy(chest).addScaledVector(up, 0.17).add(V(0.015, 0.045, -0.02));
    this.head.quaternion.slerp(q.setFromEuler(new THREE.Euler(-this.pitch * 0.6 - 0.04, -p.carve * 0.42, lean * 0.3)), ease(5));
    const nape = V(0, -0.055, 0.02).applyQuaternion(this.head.quaternion).add(this.head.position); tmp.copy(chest).addScaledVector(up, 0.005); dir.subVectors(nape, tmp); const nl = dir.length(); frame(this.neck, tmp, dir.clone(), X1); this.neck.scale.y = nl;
    this.hairTail(dt, p);
    const from = V(-0.035, 0.018, 0.03).applyQuaternion(this.feet[1].quaternion).add(this.feet[1].position), cp = this.cord.geometry.getAttribute('position') as THREE.BufferAttribute, sw = Math.sin(t * 2.1) * 0.02 - p.carve * 0.03, at = (k: number, o: THREE.Vector3) => o.set(from.x * (1 - k) - Math.sin(k * 3.1416) * (0.1 + sw), Math.max(0.047, from.y * (1 - k) ** 2.2 + 0.047 * (1 - (1 - k) ** 2.2)) + (air ? 0.05 : 0) * Math.sin(k * 3.1416), from.z * (1 - k) + 0.86 * k + Math.sin(k * 6.283) * 0.05);
    for (let i = 0; i < CORD; i++) { const k = i / (CORD - 1); at(k, up); at(Math.min(1, k + 0.02), fwd); at(Math.max(0, k - 0.02), dir); dir.subVectors(fwd, dir).normalize(); bx.set(0, 1, 0).cross(dir).normalize(); by.crossVectors(dir, bx); for (let j = 0; j < 5; j++) { const a = j * 1.2566, c0 = Math.cos(a) * 0.0042, s0 = Math.sin(a) * 0.0042; cp.setXYZ(i * 5 + j, up.x + bx.x * c0 + by.x * s0, up.y + bx.y * c0 + by.y * s0, up.z + bx.z * c0 + by.z * s0); } }
    cp.needsUpdate = true; this.cord.geometry.computeVertexNormals();
  }
  /** Ponytail: a chain of points dragged by the wind, skinned as a tapering tube */
  private hairTail(dt: number, p: Pose) {
    const P = this.tailP, A = V(0, 0.03, 0.128).applyQuaternion(this.head.quaternion).add(this.head.position), h = Math.min(dt, 0.033), pos = this.tail.geometry.getAttribute('position') as THREE.BufferAttribute, L = 0.034;
    P[0].copy(A); const back = V(0, 0, 1).applyQuaternion(this.head.quaternion), wind = p.speed * 0.62;
    for (let i = 1; i < TAIL; i++) {
      const v = this.tailV[i], old = P[i].clone(); v.z += (wind - 9 * this.wu.z) * h; v.y += (-9 * this.wu.y - p.vy * 0.3 + Math.sin(this.t * 13 - i * 0.9) * 7) * h; v.x += (-9 * this.wu.x - p.carve * 5 + Math.sin(this.t * 9.5 - i * 0.8) * 5) * h; v.multiplyScalar(Math.exp(-h * 5)); P[i].addScaledVector(v, h);
      if (i === 1) P[i].lerp(dir.copy(A).addScaledVector(back, L), 0.4); dir.subVectors(P[i], P[i - 1]); if (dir.lengthSq() < 1e-9) dir.copy(back); P[i].copy(P[i - 1]).add(dir.setLength(L)); if (h > 0) v.subVectors(P[i], old).divideScalar(h).clampLength(0, 6);
    }
    for (let i = 0; i < TAIL; i++) {
      dir.subVectors(P[Math.min(TAIL - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); bx.set(0, 1, 0).cross(dir).normalize(); by.crossVectors(dir, bx); const k = i / (TAIL - 1), spread = 0.006 + 0.012 * Math.sin(Math.min(1, k * 1.5) * 1.57) + 0.012 * k * k;
      for (let l = 0; l < LOCKS; l++) { // each lock wanders and ends at its own length
        const la = l * 2.4 + k * 1.3, lr = l ? spread * (0.55 + 0.45 * Math.sin(l * 5.3) ** 2) : 0, end = 1 - 0.22 * Math.abs(Math.sin(l * 3.7)), r = 0.0092 * Math.sqrt(Math.max(0.004, 1 - (k / end) ** 2.4)) * (0.75 + 0.25 * Math.min(1, k * 5)), ox = Math.cos(la) * lr, oy = Math.sin(la) * lr, cx = P[i].x + bx.x * ox + by.x * oy, cy = P[i].y + bx.y * ox + by.y * oy, cz = P[i].z + bx.z * ox + by.z * oy;
        for (let j = 0; j < RING; j++) { const a = (j / RING) * 6.283, x = Math.cos(a) * r, y = Math.sin(a) * r; pos.setXYZ((l * TAIL + i) * RING + j, cx + bx.x * x + by.x * y, cy + bx.y * x + by.y * y, cz + bx.z * x + by.z * y); }
      }
    }
    pos.needsUpdate = true; this.tail.geometry.computeVertexNormals();
  }
}
