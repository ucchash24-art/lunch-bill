import * as THREE from 'three';
import type { Player } from './player';

export interface Look { board: [string, string, string]; suit: string; trim: string }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Limb of length 1 along +Y with a muscle-like profile */
function limb(r: number[], mat: THREE.Material) {
  const pts = r.map((v, i) => new THREE.Vector2(v, i / (r.length - 1)));
  const m = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, -0.02), ...pts, new THREE.Vector2(0, 1.02)], 12), mat);
  m.castShadow = true; return m;
}
const dir = V(), q = new THREE.Quaternion();
function place(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  dir.subVectors(b, a); const l = dir.length();
  m.position.copy(a); m.quaternion.setFromUnitVectors(UP, dir.divideScalar(l || 1)); m.scale.set(1, l, 1);
}
/** Two-bone IK: middle joint position */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  dir.subVectors(b, a); const d = Math.min(dir.length(), (l1 + l2) * 0.999); dir.normalize();
  const t = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - t * t));
  out.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize().multiplyScalar(h).add(a).addScaledVector(dir, t);
  return out;
}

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

/** Procedural surfer. Feet are glued to the board and limbs are solved with IK, so every pose stays connected. */
export class Surfer {
  readonly root = new THREE.Group();
  private pivot = new THREE.Group(); private rig = new THREE.Group();
  private suit = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 });
  private trim = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  private skin = new THREE.MeshStandardMaterial({ color: '#b9754c', roughness: 0.55 });
  private hair = new THREE.MeshStandardMaterial({ color: '#2a1a12', roughness: 0.8 });
  private canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 1024 });
  private tex = new THREE.CanvasTexture(this.canvas);
  readonly board: THREE.Mesh;
  private torso; private pelvis; private neck; private head; private pony: THREE.Mesh[] = [];
  private legs; private arms;
  private crouch = 0.3; private lean = 0; private tuck = 0; private reach = 0; private t = 0; private pitch = 0; private roll = 0; private yaw = 0; private stumble = 0;
  visibleLook: Look | null = null;

  constructor() {
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.board = new THREE.Mesh(boardGeometry(), new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.38, side: THREE.DoubleSide }));
    for (const x of [-0.1, 0, 0.1]) {
      const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.05, -0.12, 0.16, -0.17); s.quadraticCurveTo(0.12, -0.06, 0.14, 0);
      const f = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), this.trim);
      f.rotation.y = -Math.PI / 2; f.position.set(x, -0.02, x === 0 ? 0.78 : 0.62); this.board.add(f);
    }
    const { suit, skin, trim } = this;
    const mkLeg = () => ({ up: limb([0.085, 0.108, 0.1, 0.083, 0.066], suit), low: limb([0.062, 0.078, 0.07, 0.05, 0.043], suit), foot: new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.13, 4, 8), skin), knee: V() });
    const mkArm = () => ({ up: limb([0.058, 0.066, 0.056, 0.045], suit), low: limb([0.044, 0.05, 0.042, 0.03], skin), hand: new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin), elbow: V(), pos: V() });
    this.legs = [mkLeg(), mkLeg()]; this.arms = [mkArm(), mkArm()];
    this.torso = limb([0.115, 0.118, 0.112, 0.128, 0.152, 0.158, 0.13, 0.06], suit); (this.torso.geometry as THREE.BufferGeometry).scale(0.78, 1, 1.18);
    this.pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), trim); this.pelvis.scale.set(0.9, 0.85, 1.05);
    this.neck = limb([0.05, 0.046, 0.05], skin);
    this.head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 14), skin); skull.scale.set(0.88, 1.12, 1);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), this.hair); cap.scale.set(0.92, 1.12, 1.06); cap.rotation.x = 0.42; cap.position.set(0, 0.012, 0.012);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 6), skin); nose.position.set(0, -0.005, -0.105); nose.rotation.x = -Math.PI / 2;
    this.head.add(skull, cap, nose);
    for (let i = 0; i < 4; i++) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.05 - i * 0.008, 8, 6), this.hair); this.pony.push(h); this.head.add(h); }
    for (const l of this.legs) this.rig.add(l.up, l.low, l.foot);
    for (const a of this.arms) this.rig.add(a.up, a.low, a.hand);
    this.rig.add(this.torso, this.pelvis, this.neck, this.head);
    this.pivot.add(this.board, this.rig); this.root.add(this.pivot); this.root.scale.setScalar(1.22);
    this.board.castShadow = true;
  }
  setLook(l: Look) {
    this.visibleLook = l; paintBoard(this.canvas, l.board); this.tex.needsUpdate = true;
    this.suit.color.set(l.suit); this.trim.color.set(l.trim);
  }
  hit() { this.stumble = 1; }

  update(dt: number, p: Player, slopeX: number, slopeZ: number, threat: number) {
    this.t += dt; const t = this.t, ease = (r: number) => 1 - Math.exp(-dt * r);
    const air = !p.grounded; this.stumble = Math.max(0, this.stumble - dt * 1.5);
    this.crouch += ((p.dive > 0 ? 1 : air ? (p.trick ? 0.75 : p.vy > 4 ? 0.12 : 0.45) : p.boosting ? 0.6 : 0.3 + Math.abs(p.carve) * 0.3) - this.crouch) * ease(11);
    this.lean += (p.carve - this.lean) * ease(9); this.tuck += ((p.trick === 'flip' ? 1 : 0) - this.tuck) * ease(16); this.reach += ((air ? 1 : 0) - this.reach) * ease(7);
    // board orientation
    const wantPitch = air ? THREE.MathUtils.clamp(p.vy * 0.028, -0.45, 0.42) : THREE.MathUtils.clamp(-slopeZ * 0.9, -0.5, 0.5) + 0.07 + (p.boosting ? 0.1 : 0) - (p.dive > 0.5 ? 0.5 : p.dive > 0 ? -0.4 : 0);
    this.pitch += (wantPitch - this.pitch) * ease(12);
    this.roll += ((air ? -p.vx * 0.018 : -this.lean * 0.62 + THREE.MathUtils.clamp(slopeX, -1.2, 1.2) * 0.75) - this.roll) * ease(12);
    this.yaw += (-p.vx * 0.026 - this.yaw) * ease(10);
    const e = (k: number) => k * k * (3 - 2 * k), spin = p.trick === 'spin' ? e(p.trickK) * Math.PI * 2 * p.trickDir : 0, flip = p.trick === 'flip' ? e(p.trickK) * Math.PI * 2 : 0;
    const wob = this.stumble * Math.sin(t * 28) * 0.35;
    this.root.position.set(p.x, p.y + 0.06 - (p.dive > 0 ? Math.sin(Math.min(1, (0.95 - p.dive) / 0.95) * Math.PI) * 1.75 : 0), 0);
    this.pivot.rotation.set(0, 0, 0); this.pivot.position.set(0, 0, 0);
    this.pivot.rotateY(this.yaw + spin); this.pivot.rotateX(this.pitch + flip); this.pivot.rotateZ(this.roll + wob);
    if (flip) { // rotate about the hips, not the board
      const c = V(0, 0.75, 0).applyQuaternion(this.pivot.quaternion); this.pivot.position.set(0, 0.75, 0).sub(c);
    }
    // body, in board space. The surfer stands side-on, facing +x, looking to -z
    const c = Math.max(this.crouch, this.tuck), br = Math.sin(t * 2.3) * 0.012 + (p.grounded ? Math.sin(t * 17) * 0.004 * (p.speed / 30) : 0);
    const feet = [V(0.01, 0.075, -0.36), V(-0.01, 0.065, 0.36)];
    const hip = V(-0.09 + this.lean * 0.16 - c * 0.05, 0.84 - c * 0.34 + br, 0.05 - this.lean * 0.02);
    const chest = V(hip.x + 0.1 + c * 0.17 + this.lean * 0.15, hip.y + 0.47 - c * 0.1, hip.z - 0.08 - c * 0.06);
    place(this.torso, hip, chest); this.torso.rotateY(-0.35); this.pelvis.position.copy(hip);
    this.legs.forEach((l, i) => {
      const s = i ? 1 : -1, h = V(hip.x, hip.y - 0.03, hip.z + s * 0.085), f = feet[i];
      joint(h, f, 0.45, 0.44, V(1, 0.15, s * 0.75 - (i ? 0.9 : 0)), l.knee); place(l.up, h, l.knee); place(l.low, l.knee, f);
      l.foot.position.set(f.x + 0.06, f.y - 0.005, f.z); l.foot.rotation.set(0, i ? 0.1 : 0.45, Math.PI / 2);
    });
    const sway = Math.sin(t * 2.9) * 0.04, grab = this.tuck, wave = this.stumble;
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1, sh = V(chest.x - 0.01, chest.y - 0.075, chest.z + s * 0.175);
      const free = V(chest.x + 0.16 - this.lean * 0.25 * s, chest.y + 0.02 + sway * s + this.reach * 0.24 - s * this.lean * 0.25 + wave * Math.sin(t * 25 + i * 2) * 0.4, chest.z + s * (0.82 - (p.boosting && p.grounded ? 0.16 : 0)));
      if (p.boosting && p.grounded && i) free.y -= 0.25;
      free.lerp(V(0.12, 0.13, s * 0.16), grab); a.pos.lerp(free, ease(14));
      const d = a.pos.clone().sub(sh); if (d.length() > 0.56) a.pos.copy(sh).add(d.setLength(0.56));
      joint(sh, a.pos, 0.3, 0.27, V(-0.15, -1, 0), a.elbow); place(a.up, sh, a.elbow); place(a.low, a.elbow, a.pos); a.hand.position.copy(a.pos);
    });
    const headAt = V(chest.x + 0.03, chest.y + 0.16, chest.z - 0.02); place(this.neck, V(chest.x, chest.y - 0.02, chest.z), headAt);
    this.head.position.copy(headAt); const glance = threat > 0.55 && p.grounded ? Math.max(0, Math.sin(t * 0.9)) ** 8 * 1.5 : 0;
    this.head.quaternion.slerp(q.setFromEuler(new THREE.Euler(-this.pitch * 0.6 - c * 0.05, -this.lean * 0.4 - glance, this.lean * 0.25)), ease(10));
    this.pony.forEach((h, i) => h.position.set(Math.sin(t * 9 + i) * 0.012 * i - this.lean * 0.03 * i, 0.02 - i * 0.02 + Math.sin(t * 12 + i * 1.3) * 0.012 * i, 0.1 + i * 0.05));
  }
}
