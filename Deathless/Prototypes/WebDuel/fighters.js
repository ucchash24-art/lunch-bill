import * as T from './three.module.js';
import { copy } from './poses.js';
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1, 0);
const ramp = (() => { const t = new T.DataTexture(new Uint8Array([92, 92, 92, 255, 168, 168, 168, 255, 255, 255, 255, 255, 255, 255, 255, 255]), 4, 1); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
export const rim = { value: new T.Color('#ffb36b') }, flash = { me: { value: 0 }, foe: { value: 0 }, none: { value: 0 } };
// Impact frames: everything lit becomes one colour, everything in shadow another.
export const ink = { on: { value: 0 }, lit: { value: new T.Color('#fff') }, dark: { value: new T.Color('#170c14') }, line: { value: new T.Color(.055, .03, .05) } };
// Flat bands of light, plus a hard coloured edge from the sun behind.
export function toon(color, who = 'none', extra = {}) {
  const m = new T.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
  m.onBeforeCompile = s => {
    s.uniforms.uRim = rim; s.uniforms.uFlash = flash[who]; s.uniforms.uInk = ink.on; s.uniforms.uLit = ink.lit; s.uniforms.uDark = ink.dark;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;uniform float uFlash,uInk;uniform vec3 uLit,uDark;')
      .replace('#include <opaque_fragment>', 'float edge=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));outgoingLight+=uRim*smoothstep(.62,.7,edge)*step(0.,vNormal.y+.35)*.55;if(uInk<.5)outgoingLight=mix(outgoingLight,vec3(1.),uFlash);else outgoingLight=dot(outgoingLight,vec3(.3,.5,.2))>.42?uLit:uDark;\n#include <opaque_fragment>');
  };
  return m;
}
export const line = new T.ShaderMaterial({ side: T.BackSide, uniforms: { w: { value: .0052 }, aspect: { value: 1 }, c: ink.line }, vertexShader: 'uniform float w,aspect;void main(){vec4 c=projectionMatrix*modelViewMatrix*vec4(position,1.);vec2 n=normalize((normalMatrix*normal).xy+1e-5);c.xy+=n*w*vec2(1./aspect,1.)*min(c.w,5.);gl_Position=c;}', fragmentShader: 'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.);}' });
export function mesh(geo, mat, parent, outline = true) { const m = new T.Mesh(geo, mat); m.castShadow = true; if (outline) { const o = new T.Mesh(geo, line); o.raycast = () => {}; m.add(o); } parent?.add(m); return m; }
const lathe = (pts, n = 14) => new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), n);
// Pleated cloth: the radius ripples more towards the hem.
function pleats(pts, folds, depth, hem = pts.at(-1)[1]) { const g = lathe(pts, folds * 4), a = g.attributes.position; const end = hem, top = hem === pts[0][1] ? pts.at(-1)[1] : pts[0][1]; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = (y - top) / (end - top || 1), r = 1 + depth * k * Math.cos(Math.atan2(z, x) * folds); a.setXYZ(i, x * r, y, z * r); } g.computeVertexNormals(); return g; }
const bone = (r1, r2, bulge = 0) => lathe([[.001, 0], [r1, 0], [(r1 + r2) / 2 + bulge, .5], [r2, 1], [.001, 1]], 12);
function stretch(m, a, b) { const d = b.clone().sub(a), l = d.length() || .001; m.position.copy(a); m.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); m.scale.y = l; }
function joint(a, b, l1, l2, pole) { const d = b.clone().sub(a), l = Math.min(d.length(), l1 + l2 - .002) || .01; d.normalize(); const k = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return a.clone().addScaledVector(d, k).addScaledVector(side, h); }

// Cloth and hair that trail behind the movement.
class Ribbon {
  constructor(scene, mat, n, len, w1, w2, o = {}) {
    this.n = n; this.seg = len / (n - 1); this.w = i => w1 + (w2 - w1) * i / (n - 1); this.o = { grav: 5, drag: .9, wind: 1, out: V(0, 0, 0), ...o };
    this.p = Array.from({ length: n }, () => V()); this.q = Array.from({ length: n }, () => V()); this.fresh = true;
    const g = this.g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 6), 3));
    const ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    this.m = new T.Mesh(g, mat); this.m.frustumCulled = false; this.m.castShadow = true; scene.add(this.m);
  }
  step(root, side, back, dt, t, wind) {
    const { p, q, o } = this; if (this.fresh || p[0].distanceTo(root) > 1.6) { p.forEach((v, i) => { v.copy(root).addScaledVector(back, i * this.seg * .4); v.y -= i * this.seg * .8; q[i].copy(v); }); this.fresh = false; }
    p[0].copy(root); const h = Math.min(dt, .033);
    for (let i = 1; i < this.n; i++) { const v = p[i], old = v.clone(), k = i / this.n; v.addScaledVector(v.clone().sub(q[i]), o.drag); v.y -= o.grav * h * h; v.addScaledVector(back, o.wind * h * h * 4 * k); v.x += wind * o.wind * h * h * (3 + 5 * Math.sin(t * 5 + i * .8 + root.y * 9)) * k; q[i].copy(old); }
    for (let r = 0; r < 3; r++) for (let i = 1; i < this.n; i++) { const d = p[i].clone().sub(p[i - 1]), l = d.length() || .001; p[i].copy(p[i - 1]).addScaledVector(d, this.seg / l); if (p[i].y < .03) p[i].y = .03; }
    const a = this.g.attributes.position; for (let i = 0; i < this.n; i++) { const w = this.w(i); a.setXYZ(i * 2, p[i].x - side.x * w, p[i].y - side.y * w, p[i].z - side.z * w); a.setXYZ(i * 2 + 1, p[i].x + side.x * w, p[i].y + side.y * w, p[i].z + side.z * w); }
    a.needsUpdate = true; this.g.computeVertexNormals();
  }
}

/* ---------- faces ---------- */
function face(draw) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.lineCap = x.lineJoin = 'round'; draw(x); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
const INK = '#1a0d14';
function eyes(x, o) {
  for (const s of [-1, 1]) {
    x.save(); x.translate(128 + s * 47, 122); x.scale(s, 1);
    if (o.shut) { x.strokeStyle = INK; x.lineWidth = 7; x.beginPath(); x.moveTo(-22, 2); x.quadraticCurveTo(2, o.shut * 16, 25, -2); x.stroke(); }
    else {
      const h = o.open * 21; x.beginPath(); x.moveTo(-24, 4); x.quadraticCurveTo(-8, -h - 4, 26, -h * .7 + o.slant); x.quadraticCurveTo(24, h * .8, 2, h * .85); x.quadraticCurveTo(-16, h * .8, -24, 4); x.closePath(); x.fillStyle = '#fffdf8'; x.fill(); x.save(); x.clip();
      const g = x.createLinearGradient(0, -20, 0, 20); g.addColorStop(0, '#7a2a0c'); g.addColorStop(1, '#ffc04a'); x.fillStyle = g; x.beginPath(); x.ellipse(3, 0, 13, 19, 0, 0, 7); x.fill(); x.fillStyle = INK; x.beginPath(); x.ellipse(3, 0, 5.5, 9 * o.pupil, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(8, -8, 5, 0, 7); x.arc(-2, 8, 2.6, 0, 7); x.fill(); x.restore();
      x.strokeStyle = INK; x.lineWidth = 8; x.beginPath(); x.moveTo(-25, 5); x.quadraticCurveTo(-8, -h - 5, 27, -h * .7 + o.slant); x.lineTo(33, -h * .7 + o.slant - 7); x.stroke(); x.lineWidth = 3; x.beginPath(); x.moveTo(5, h * .85); x.lineTo(20, h * .65); x.stroke();
    }
    x.strokeStyle = '#8d93a8'; x.lineWidth = 6; x.beginPath(); x.moveTo(-20, -30 + o.brow); x.quadraticCurveTo(4, -40 + o.brow * .3, 28, -36 - o.brow * .5); x.stroke(); x.restore();
  }
  x.strokeStyle = '#a5563f'; x.lineWidth = 3; x.beginPath(); x.moveTo(127, 152); x.lineTo(131, 158); x.stroke(); x.fillStyle = '#e88a78aa'; x.beginPath(); x.ellipse(66, 156, 15, 6, 0, 0, 7); x.ellipse(190, 156, 15, 6, 0, 0, 7); x.fill();
  o.mouth(x); x.strokeStyle = '#b5402a'; x.lineWidth = 3.5; x.beginPath(); x.moveTo(186, 142); x.lineTo(204, 168); x.stroke(); // an old scar
}
const flat = (a, b, c) => x => { x.strokeStyle = INK; x.lineWidth = 4.5; x.beginPath(); x.moveTo(112, 184 + a); x.quadraticCurveTo(128, 184 + b, 146, 184 + c); x.stroke(); };
const open = (w, h) => x => { x.fillStyle = '#6d1320'; x.strokeStyle = INK; x.lineWidth = 4; x.beginPath(); x.moveTo(128 - w, 178); x.quadraticCurveTo(128, 172, 128 + w, 176); x.quadraticCurveTo(128 + w * .5, 178 + h, 128, 178 + h); x.quadraticCurveTo(128 - w * .7, 178 + h, 128 - w, 178); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.fillRect(128 - w * .6, 176, w * 1.2, 5); };
const FACES = () => ({
  calm: face(x => eyes(x, { open: .8, slant: 0, pupil: 1, brow: 0, mouth: flat(0, 2, -1) })), focus: face(x => eyes(x, { open: .62, slant: -4, pupil: .8, brow: 12, mouth: flat(0, -1, 0) })),
  grin: face(x => eyes(x, { open: .72, slant: -5, pupil: .9, brow: 7, mouth: flat(0, 9, -8) })), shout: face(x => eyes(x, { open: 1.05, slant: -6, pupil: .6, brow: 14, mouth: open(20, 26) })),
  hurt: face(x => eyes(x, { shut: -.6, brow: 12, mouth: open(15, 9) })), wink: face(x => eyes(x, { open: .9, slant: 0, pupil: 1.1, brow: -4, mouth: flat(0, 10, -3) }))
});
const mask = broken => face(x => {
  x.fillStyle = '#fbf2e2'; x.beginPath(); x.moveTo(34, 60); x.quadraticCurveTo(128, 24, 222, 60); x.quadraticCurveTo(226, 150, 176, 206); x.quadraticCurveTo(128, 256, 80, 206); x.quadraticCurveTo(30, 150, 34, 60); x.fill(); x.strokeStyle = INK; x.lineWidth = 6; x.stroke();
  for (const s of [-1, 1]) { x.save(); x.translate(128 + s * 45, 122); x.scale(s, 1); x.fillStyle = INK; x.beginPath(); x.moveTo(-26, 14); x.quadraticCurveTo(0, -14, 34, -22); x.quadraticCurveTo(24, 16, -26, 14); x.fill(); x.fillStyle = '#ffb52e'; x.beginPath(); x.arc(4, 0, 5.5, 0, 7); x.fill(); x.fillStyle = '#d5231a'; x.beginPath(); x.moveTo(-14, -34); x.quadraticCurveTo(14, -60, 40, -56); x.quadraticCurveTo(18, -44, -4, -26); x.fill(); x.beginPath(); x.moveTo(12, 30); x.lineTo(44, 24); x.lineTo(16, 40); x.fill(); x.beginPath(); x.moveTo(12, 48); x.lineTo(38, 46); x.lineTo(14, 56); x.fill(); x.restore(); }
  x.fillStyle = INK; x.beginPath(); x.moveTo(116, 160); x.lineTo(140, 160); x.lineTo(128, 172); x.fill(); x.strokeStyle = INK; x.lineWidth = 6; x.beginPath(); x.moveTo(84, 184); x.quadraticCurveTo(108, 206, 128, 190); x.quadraticCurveTo(148, 206, 172, 184); x.stroke(); x.fillStyle = '#d5231a'; x.beginPath(); x.arc(128, 74, 9, 0, 7); x.fill();
  if (broken) { x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.moveTo(150, 20); x.lineTo(136, 76); x.lineTo(158, 104); x.lineTo(140, 142); x.lineTo(170, 166); x.lineTo(160, 256); x.lineTo(256, 256); x.lineTo(256, 0); x.fill(); x.globalCompositeOperation = 'source-over'; x.save(); x.translate(176, 122); x.fillStyle = '#2a0508'; x.beginPath(); x.moveTo(-22, 6); x.quadraticCurveTo(-4, -20, 28, -14); x.quadraticCurveTo(20, 14, -22, 6); x.fill(); x.fillStyle = '#ff3a14'; x.beginPath(); x.arc(3, -3, 11, 0, 7); x.fill(); x.fillStyle = '#ffe08a'; x.beginPath(); x.ellipse(3, -3, 3, 9, 0, 0, 7); x.fill(); x.strokeStyle = '#a02a16'; x.lineWidth = 5; x.beginPath(); x.moveTo(6, 18); x.lineTo(16, 60); x.moveTo(-10, 16); x.lineTo(-12, 36); x.stroke(); x.strokeStyle = INK; x.lineWidth = 7; x.beginPath(); x.moveTo(-28, -26); x.lineTo(30, -36); x.stroke(); x.restore(); }
});

const headGeo = (() => { const g = new T.SphereGeometry(.125, 24, 18), a = g.attributes.position; for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const d = Math.max(0, -y / .125); x *= .92 - d * d * .42; z *= .98 - d * d * .22; y *= 1.12; a.setXYZ(i, x, y, z); } g.computeVertexNormals(); return g; })();
const faceGeo = (() => { const n = 14, g = new T.PlaneGeometry(.25, .27, n, n), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), d = Math.max(0, -y / .14), w = .92 - d * d * .42, r = 1 - (x / (.125 * w)) ** 2 - (y / .14) ** 2; a.setZ(i, Math.sqrt(Math.max(.02, r)) * .1225 * (1 - d * d * .2) + .004); } g.computeVertexNormals(); return g; })();
function spikes(parent, mat, list) { const g = new T.ConeGeometry(1, 1, 7); g.translate(0, .5, 0); for (const [x, y, z, dx, dy, dz, l, w] of list) { const m = mesh(g, mat, parent); m.position.set(x, y, z); m.quaternion.setFromUnitVectors(UP, V(dx, dy, dz).normalize()); m.scale.set(w, l, w * .7); } }

export function katana(gold = '#d9a441', grip = '#7a1c22') {
  const g = new T.Group(), s = new T.Shape(); s.moveTo(-.017, .03); s.quadraticCurveTo(-.028, .5, .008, .93); s.lineTo(.03, .985); s.quadraticCurveTo(.01, .5, .017, .03); s.closePath();
  const geo = new T.ExtrudeGeometry(s, { depth: .007, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1, curveSegments: 10 }); geo.translate(0, 0, -.0035);
  mesh(geo, new T.MeshBasicMaterial({ color: '#f4f8fa' }), g); const ham = new T.ExtrudeGeometry(s, { depth: .009, bevelEnabled: false, curveSegments: 10 }); ham.scale(.45, .97, 1.8); ham.translate(-.007, .008, -.008); const h = mesh(ham, new T.MeshBasicMaterial({ color: '#93a5b4' }), g, false); h.castShadow = false;
  const tsuba = mesh(new T.CylinderGeometry(.044, .044, .013, 10), toon(gold), g); tsuba.position.y = .022; const hilt = mesh(new T.CylinderGeometry(.017, .02, .26, 8), toon(grip), g); hilt.position.y = -.115; for (let i = 0; i < 4; i++) { const r = mesh(new T.CylinderGeometry(.0205, .0205, .012, 8), toon('#f2e6d0'), g, false); r.position.y = -.04 - i * .05; r.rotation.z = .35; }
  return g;
}

/* ---------- a fighter ---------- */
export class Fighter {
  constructor(scene, me) {
    this.me = me; this.scene = scene; this.s = me ? -1 : 1; const g = this.g = new T.Group(); this.root = V(0, 0, me ? 2.35 : 0); this.turn = 0; g.position.copy(this.root); g.rotation.y = me ? Math.PI : 0; const k = this.k = me ? .97 : 1.1; g.scale.setScalar(k); scene.add(g);
    const who = me ? 'me' : 'foe', C = me ? { coat: '#f4efe6', trim: '#d5231a', in: '#2f3f63', legs: '#28345a', skin: '#ffd9ba', hair: '#dfe6f2', sash: '#d5231a', foot: '#fff6ea' } : { coat: '#2b2740', trim: '#e0a63a', in: '#7a1420', legs: '#571a26', skin: '#d9a884', hair: '#191320', sash: '#e0a63a', foot: '#3a2a30' };
    const M = this.M = {}; for (const c in C) M[c] = toon(C[c], who, { side: c === 'coat' || c === 'trim' || c === 'hair' || c === 'sash' ? T.DoubleSide : T.FrontSide });
    // body
    this.torso = new T.Group(); g.add(this.torso); const body = mesh(lathe([[.001, -.06], [.135, -.05], [.128, .06], [.15, .2], [.178, .33], [.165, .42], [.085, .475], [.05, .5], [.001, .5]], 18), M.coat, this.torso); body.scale.z = .72;
    for (const s of [-1, 1]) { const c = mesh(new T.BoxGeometry(.048, .43, .02), M.trim, this.torso); c.position.set(s * .052, .27, .128); c.rotation.set(-.1, 0, s * .26); }
    const v = mesh(new T.ConeGeometry(.075, .2, 3), M.in, this.torso, false); v.position.set(0, .4, .098); v.rotation.set(-.1, Math.PI, Math.PI); v.scale.z = .3;
    const neck = mesh(new T.CylinderGeometry(.043, .05, .12, 10), M.skin, this.torso); neck.position.y = .52;
    const obi = mesh(lathe([[.14, -.045], [.147, 0], [.14, .055]], 18), M.sash, this.torso); obi.scale.z = .78; obi.position.y = .01;
    if (me) { const wrap = mesh(new T.TorusGeometry(.088, .04, 8, 16), toon('#d5231a', who), this.torso); wrap.rotation.x = Math.PI / 2 - .2; wrap.position.y = .49; wrap.scale.z = 1.25; } else { for (const s of [-1, 1]) { const pad = mesh(new T.SphereGeometry(.105, 12, 8, 0, 7, 0, 1.5), M.in, this.torso); pad.position.set(s * .2, .38, 0); pad.rotation.z = -s * .5; } }
    // crest on the back
    const crest = mesh(new T.TorusGeometry(.052, .011, 6, 20), M.trim, this.torso, false); crest.position.set(0, .3, -.124); if (me) { const dot = mesh(new T.SphereGeometry(.026, 8, 6), M.trim, this.torso, false); dot.position.copy(crest.position); dot.scale.z = .4; }
    this.skirt = mesh(pleats([[.19, -.27], [.2, -.27], [.17, -.1], [.14, .04]], 7, .07, -.27), M.legs, g);
    this.legs = [0, 1].map(() => [mesh(bone(.12, .125), M.legs, g), mesh(pleats([[.125, 0], [.15, .4], [.185, .9], [.17, .9]], 6, .1), M.legs, g), mesh(new T.CapsuleGeometry(.042, .13, 4, 8), M.foot, g), mesh(bone(.04, .036), me ? M.foot : M.skin, g), mesh(new T.SphereGeometry(.127, 12, 10), M.legs, g, false)]);
    this.arms = [0, 1].map(() => [mesh(bone(.078, .098), M.coat, g), mesh(lathe([[.095, 0], [.12, .4], [.155, .86], [.16, .88], [.135, .8]], 12), M.coat, g), mesh(bone(.034, .028), M.skin, g), mesh(new T.SphereGeometry(.043, 10, 8), M.skin, g), mesh(lathe([[.152, .8], [.166, .89], [.15, .9]], 12), M.trim, g, false)]);
    // head
    const h = this.head = new T.Group(); g.add(h); mesh(headGeo, M.skin, h); if (me) h.scale.setScalar(1.14); this.faceMat = new T.MeshBasicMaterial({ transparent: true, alphaTest: .02, polygonOffset: true, polygonOffsetFactor: -2 }); const f = new T.Mesh(faceGeo, this.faceMat); h.add(f);
    for (const s of [-1, 1]) { const ear = mesh(new T.SphereGeometry(.026, 8, 6), M.skin, h); ear.position.set(s * .115, -.005, -.005); ear.scale.set(.5, 1.1, .8); }
    const cap = mesh(new T.SphereGeometry(.139, 20, 12, 0, 7, 0, 1.75), M.hair, h); cap.position.set(0, .018, -.014); cap.rotation.x = -.42; cap.scale.y = 1.08;
    if (me) {
      this.faces = FACES(); this.look('calm');
      spikes(h, M.hair, [[-.075, .1, .085, -.35, -1, .42, .13, .034], [-.03, .115, .1, -.12, -1, .42, .125, .034], [.025, .118, .1, .22, -1, .42, .105, .032], [.075, .1, .085, .5, -1, .32, .14, .034], [-.112, .055, .045, -.18, -1, .12, .23, .033], [.112, .055, .045, .18, -1, .12, .23, .033], [0, .14, 0, .15, 1, -.5, .1, .035], [-.05, .13, -.03, -.5, .8, -.6, .1, .035], [.06, .12, -.05, .7, .5, -.6, .11, .035], [-.09, .02, -.08, -.7, -.5, -.6, .12, .04], [.09, .02, -.08, .7, -.5, -.6, .12, .04]]);
      const tie = mesh(new T.TorusGeometry(.028, .013, 6, 12), M.trim, h); tie.position.set(0, .085, -.14); tie.rotation.x = .5;
      this.hair = [-1, 0, 1].map(s => ({ at: V(s * .018, .09, -.15), r: new Ribbon(scene, M.hair, 9, .62 - Math.abs(s) * .1, .042, .008, { grav: 2.6, drag: .94, wind: 1.6 }) }));
      this.cloth = [-1, 1].map(s => ({ at: V(s * .05, .5, -.1), r: new Ribbon(scene, toon('#d5231a', who, { side: T.DoubleSide }), 11, .95 - (s + 1) * .1, .055, .075, { grav: 1.3, drag: .945, wind: 2.8 }) }));
      const bell = mesh(new T.SphereGeometry(.02, 8, 6), toon('#ffc94a'), this.torso); bell.position.set(.13, -.06, .1);
    } else {
      this.masks = [mask(false), mask(true)]; this.faceMat.map = this.masks[0]; f.scale.set(1.07, 1.08, 1.08); f.position.z = .003;
      for (const s of [-1, 1]) { const horn = mesh(new T.ConeGeometry(.018, .1, 7), toon('#d5231a', who), h); horn.position.set(s * .062, .135, .085); horn.rotation.set(.35, 0, -s * .35); }
      this.wild = new T.Group(); h.add(this.wild); spikes(this.wild, M.hair, [[-.08, .12, .05, -.8, .3, .4, .17, .036], [.08, .12, .05, .8, .3, .4, .17, .036], [0, .15, 0, .1, 1, -.2, .17, .045], [-.06, .14, -.02, -.5, 1, -.3, .19, .045], [.06, .14, -.02, .6, 1, -.3, .18, .045], [-.12, .04, 0, -1, -.3, .1, .2, .04], [.12, .04, 0, 1, -.3, .1, .2, .04], [-.1, .06, .06, -.35, -1, .25, .24, .03], [.1, .06, .06, .35, -1, .25, .24, .03]]);
      const hat = this.hat = new T.Group(); h.add(hat); hat.position.set(0, .1, -.01); hat.rotation.x = .1; mesh(lathe([[.001, .14], [.19, .055], [.36, -.032], [.37, -.02], [.2, .075], [.06, .165], [.001, .19]], 26), toon('#d29a48', who, { side: T.DoubleSide }), hat); for (const [r, y] of [[.13, .118], [.22, .066], [.31, .016]]) { const w = mesh(new T.TorusGeometry(r, .005, 4, 28), toon('#8a5a24'), hat, false); w.rotation.x = Math.PI / 2; w.position.y = y; }
      this.hair = [-2, -1, 0, 1, 2].map(s => ({ at: V(s * .04, .02, -.115), r: new Ribbon(scene, M.hair, 10, .85 - Math.abs(s) * .08, .05, .012, { grav: 4.4, wind: 1.1 }) }));
      this.cloth = [];
      const saya = mesh(new T.CapsuleGeometry(.021, .78, 4, 8), toon('#7a1420', who), g); this.saya = saya;
    }
    if (me) { this.saya = mesh(new T.CapsuleGeometry(.02, .76, 4, 8), toon('#1f2a4a', who), g); }
    this.tails = [-1.5, -.5, .5, 1.5].map(s => ({ s, r: new Ribbon(scene, Math.abs(s) > 1 ? M.trim : M.coat, 6, me ? .42 : .66, .07, me ? .1 : .115, { grav: me ? 4 : 6.4, drag: me ? .92 : .87, wind: me ? 1.1 : .7 }) }));
    this.sword = katana(me ? '#e8c35a' : '#b98a3a', me ? '#b3202a' : '#1f1a2a'); g.add(this.sword); this.tip = V(); this.hilt = V();
  }
  look(n) { if (this.faces && this.lookNow !== n) { this.lookNow = n; this.faceMat.map = this.faces[n]; this.faceMat.needsUpdate = true; } }
  phase(n) { if (this.me) return; this.hat.visible = n < 2; this.wild.visible = n >= 2; this.faceMat.map = this.masks[n > 2 ? 1 : 0]; this.faceMat.needsUpdate = true; }
  // Stands on a circle round the middle of the fight: a is where on it, d how far out, x and z the ground gained.
  stand(a, d, x = 0, z = 0) { this.turn = a; this.root.set(Math.sin(a) * d + x, 0, Math.cos(a) * d + z); this.g.position.copy(this.root); this.g.rotation.y = a + (this.me ? Math.PI : 0); }
  L(a) { return V(a[0] * this.s, a[1], a[2]); }
  // Where the blade is in the world, without moving anything: used to draw smooth trails.
  blade(q) { const y = q.p[1] - .93, h = this.L([q.p[0] + q.h[0], q.h[1] + y, q.p[2] + q.h[2]]), b = this.L(q.b).normalize(), w = v => { return v.multiplyScalar(this.k).applyAxisAngle(UP, this.g.rotation.y).add(this.root); }; return [w(h.clone().addScaledVector(b, .32)), w(h.clone().addScaledVector(b, .98))]; }
  pose(q, t, dt, wind) {
    q = copy(q); const s = this.s, y = q.p[1] - .93, p = this.L(q.p), up = V(q.roll * s, 1, q.lean).normalize(), yaw = -q.yaw * s;
    const br = Math.sin(t * 2.2 + (this.me ? 0 : 1.4)) * .008; up.multiplyScalar(1 + br);
    const X = V(Math.cos(yaw), 0, -Math.sin(yaw)); X.addScaledVector(up, -X.dot(up) / up.lengthSq()).normalize(); const Z = X.clone().cross(up).normalize();
    this.torso.position.copy(p).addScaledVector(up, .02); this.torso.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, up.clone().normalize(), Z));
    this.skirt.position.copy(p).addScaledVector(up, .02); this.skirt.quaternion.setFromUnitVectors(UP, V(up.x * .4, 1, up.z * .35).normalize()); this.skirt.rotateY(yaw * .5);
    const hd = this.head; hd.position.copy(p).addScaledVector(up, .68).addScaledVector(Z, .018); hd.rotation.set(q.hp + q.lean * .25, (q.hy - 0) * s, -q.roll * s * .5, 'YXZ');
    const hx = (-X.x < 0 ? 1 : -1), hips = [p.clone().add(V(-.085 * s, -.03, 0)), p.clone().add(V(.085 * s, -.03, 0))];
    [q.l, q.r].forEach((f, i) => { const F = V(f[0] * s, .1 + f[2], f[1]), [th, sh, ft, an, cap] = this.legs[i], kn = joint(hips[i], F, .44, .44, V((i ? .35 : -.35) * s, .1, 1)); stretch(th, hips[i], kn); cap.position.copy(kn); stretch(sh, kn, F); stretch(an, kn, V(F.x, F.y - .02, F.z)); ft.position.set(F.x + (i ? .015 : -.015) * s, f[2] + .042, F.z + .045); ft.rotation.set(Math.PI / 2 + (f[2] > .1 ? .6 : 0), 0, (i ? -.3 : .3) * s); });
    const b = this.L(q.b).normalize(), H = p.clone().add(this.L([q.h[0], q.h[1] - .93, q.h[2]])), low = H.clone().addScaledVector(b, -.17), free = p.clone().add(this.L([q.o[0], q.o[1] - .93, q.o[2]]));
    const C = p.clone().addScaledVector(up, .4), sh = [C.clone().addScaledVector(X, -.185 * s * 1), C.clone().addScaledVector(X, .185 * s)]; // screen left, screen right
    // the main hand is on the right of the screen for him and for her alike, which keeps the arms uncrossed
    const other = low.clone().lerp(free, q.one), tg = [other, H.clone().addScaledVector(b, -.045)];
    tg.forEach((h, i) => { const [ua, fa, wr, ha, cu] = this.arms[i], e = joint(sh[i], h, .29, .28, V((i ? .7 : -.7) * s, -1, -.35)); stretch(ua, sh[i], e); stretch(fa, e, h); stretch(cu, e, h); stretch(wr, e.clone().lerp(h, .5), h); ha.position.copy(h); });
    this.sword.position.copy(H); const N = V().crossVectors(b, Math.abs(b.y) > .9 ? V(1, 0, 0) : UP).normalize(); this.sword.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(V().crossVectors(b, N), b, N));
    const sa = p.clone().addScaledVector(X, -.17 * s).addScaledVector(Z, .02), sd = V(-.25 * s, -.35, -1).normalize(); this.saya.position.copy(sa).addScaledVector(sd, .26); this.saya.quaternion.setFromUnitVectors(UP, sd);
    this.g.updateMatrixWorld(true); this.hilt.set(0, .3, 0).applyMatrix4(this.sword.matrixWorld); this.tip.set(0, .97, 0).applyMatrix4(this.sword.matrixWorld);
    const round = v => v.applyAxisAngle(UP, this.turn), back = round(V(0, 0, this.me ? 1 : -1)), side = round(V(1, 0, 0)), wX = X.clone(); if (this.me) wX.multiplyScalar(-1).setY(-wX.y);
    for (const r of this.hair) r.r.step(r.at.clone().applyMatrix4(hd.matrixWorld), side, back, dt, t, wind);
    for (const r of this.cloth) r.r.step(r.at.clone().applyMatrix4(this.torso.matrixWorld), round(V(.25, .95, .1)).normalize(), back, dt, t, wind);
    for (const r of this.tails) { const a = r.s * .62; r.r.step(V(Math.sin(a) * .145, -.03, -Math.cos(a) * .115).applyMatrix4(this.torso.matrixWorld), round(V(Math.cos(a) * wX.x || .1, 0, Math.sin(a) * .8)).normalize(), back, dt, t, wind); }
  }
}
