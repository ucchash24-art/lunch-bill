import * as T from './three.module.js';
import { Fighter, line, flash, mesh } from './fighters.js';
import { World } from './world.js';
import { ATTACK, AIR, FOE, ME, P, lerp, copy, cutAt, spinAt } from './poses.js';
import * as A from './sound.js';
const { sfx, tone } = A, $ = i => document.getElementById(i), clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, out3 = u => 1 - (1 - u) ** 3, io = u => u * u * (3 - 2 * u), pick = a => a[Math.random() * a.length | 0];
// Look and feel. The rules' own numbers live in the C++ headers.
const GLINT = .34, SWING = .14, REVEAL = .5, SLOW = .2, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const UP = 1, DOWN = 2, LEFT = 3, RIGHT = 4, LINE = 1, VEE = 2, PEAK = 3, RING = 4, ZIG = 5, LEAP = 8, DRAWN = 9, SEAL = 10, FIELDS = 56;
const ANSWER = [UP, RIGHT, LEFT, DOWN, UP, RIGHT, LEFT, RIGHT, UP, RIGHT, 0], EVADE = [[LEFT, RIGHT], [DOWN], [DOWN], [UP], [LEFT, RIGHT], [LEFT], [RIGHT], [LEFT], [LEFT, RIGHT], [DOWN], []], RED = [4, 8];
const DIR = ['', 'up', 'down', 'left', 'right'], HOW = ['', 'a line', 'a V', 'a peak', 'a circle', 'a zigzag'];
// One stroke each, in a 0 to 1 box, y down.
const ring = Array.from({ length: 25 }, (_, i) => [.5 + .4 * Math.sin(i / 24 * 6.4), .5 - .4 * Math.cos(i / 24 * 6.4)]);
const SHAPE = [[], [[.1, .5], [.9, .5]], [[.12, .15], [.5, .88], [.88, .15]], [[.12, .85], [.5, .12], [.88, .85]], ring, [[.12, .16], [.85, .16], [.15, .84], [.88, .84]]];
const star = Array.from({ length: 6 }, (_, i) => [.5 + .48 * Math.sin(i * 2.5133), .52 - .48 * Math.cos(i * 2.5133)]), curl = [[0, .8], [.3, .75], ...Array.from({ length: 19 }, (_, i) => [.52 + .27 * Math.sin(i * .35 + .3), .42 + .33 * Math.cos(i * .35 + .3)]), [.8, .78], [1, .8]];
// Every drawing gets a name from what is in it, so the player can feel the difference.
const nameOf = (tier, moves) => { const spins = moves.filter(m => m.spin).length, cuts = moves.length - spins, what = spins && cuts > 1 ? 'storm' : spins > 1 ? 'cyclone' : spins ? 'whirl' : cuts > 5 ? 'thousand cuts' : cuts > 3 ? 'blade dance' : cuts > 2 ? 'flurry' : cuts > 1 ? 'twin cut' : 'cut'; const full = [, '', '', 'great ', 'grand ', 'deathless '][tier] + what; return full[0].toUpperCase() + full.slice(1); };
const HEAT = ['#fff1d8', '#fff1d8', '#ffe08a', '#ffc23d', '#ff8a2a', '#ff4a24'];
const lineTo = d => ({ [UP]: [[.5, .92], [.5, .08]], [DOWN]: [[.5, .08], [.5, .92]], [LEFT]: [[.92, .5], [.08, .5]], [RIGHT]: [[.08, .5], [.92, .5]] })[d];
const along = (pts, u) => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const d = u * L.at(-1); let i = 1; while (i < L.length - 1 && L[i] < d) i++; const k = clamp((d - L[i - 1]) / (L[i] - L[i - 1] || 1)); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; };
$('moves').innerHTML = [[SHAPE[LINE], 'Swipe', 'a cut'], [SHAPE[ZIG], 'Corners', 'more cuts'], [curl, 'Loops', 'spins'], [star, 'Go wild', 'masterpiece']].map(([p, n, w]) => `<li><svg viewBox="-8 -8 116 116"><polyline points="${p.map(q => q.map(v => v * 100)).join(' ')}"/></svg>${n}<br>${w}</li>`).join('');

const save = { strict: false, hints: true, lag: 0, practised: false };
try { Object.assign(save, JSON.parse(localStorage.getItem('deathless-duel-2') || '{}')); } catch { }
const keep = () => { try { localStorage.setItem('deathless-duel-2', JSON.stringify(save)); } catch { } }, buzz = p => { try { navigator.vibrate?.(p); } catch { } };

/* ---------- stage ---------- */
let renderer; try { renderer = new T.WebGLRenderer({ canvas: $('stage'), antialias: true, powerPreference: 'high-performance' }); } catch { $('lead').textContent = 'This needs a browser with 3D graphics turned on.'; throw Error('no WebGL'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; let ratio = Math.min(devicePixelRatio || 1, 1.6), W = 1, H = 1, low = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .08, 400), close = new T.PerspectiveCamera(20, 4, .05, 400), world = new World(scene), foe = new Fighter(scene, false), me = new Fighter(scene, true); world.go(1, true); foe.phase(1);
const ink = $('ink'), g = ink.getContext('2d');
function resize() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); const d = Math.min(devicePixelRatio || 1, 2); ink.width = W * d; ink.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); cam.aspect = W / H; line.uniforms.aspect.value = W / H; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const V = (x, y, z) => new T.Vector3(x, y, z), add = (color, o = 1) => new T.MeshBasicMaterial({ color, transparent: true, opacity: o, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
const starTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64); x.fillStyle = '#fff'; for (const [n, r, w] of [[4, 62, 5], [4, 34, 5]]) for (let i = 0; i < n; i++) { x.save(); x.rotate(i * Math.PI / 2 + (r < 50 ? .78 : 0)); x.beginPath(); x.moveTo(-w, 0); x.lineTo(0, -r); x.lineTo(w, 0); x.fill(); x.restore(); } const q = x.createRadialGradient(0, 0, 0, 0, 0, 26); q.addColorStop(0, '#fff'); q.addColorStop(1, '#fff0'); x.fillStyle = q; x.fillRect(-64, -64, 128, 128); return new T.CanvasTexture(c); })();
const sprite = (tex, color) => { const s = new T.Sprite(new T.SpriteMaterial({ map: tex, color, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true })); s.visible = false; scene.add(s); return s; }, glint = sprite(starTex, '#fff'), mark = sprite(starTex, '#ff3a1c');
// Pools: sparks, bursts, shock rings, slashes left in the air.
const SPARKS = 140, sp = Array.from({ length: SPARKS }, () => ({ t: 1, life: 1 })), spm = new T.InstancedMesh(new T.BoxGeometry(.012, .012, 1), new T.MeshBasicMaterial({ color: '#fff' }), SPARKS); spm.frustumCulled = false; scene.add(spm); let spn = 0;
const sparks = (p, n, col, v = 4, up = 1.2) => { for (let i = 0; i < n; i++) { const s = sp[spn = (spn + 1) % SPARKS]; s.p = p.clone(); const a = Math.random() * 6.28, b = Math.random() * 2 - 1, q = Math.sqrt(1 - b * b), k = v * (.35 + Math.random()); s.v = V(Math.cos(a) * q * k, b * k + up, Math.sin(a) * q * k); s.t = 0; s.life = .22 + Math.random() * .35; spm.setColorAt(spn, new T.Color(col)); } spm.instanceColor.needsUpdate = true; };
const fx = []; const burst = (p, size, col, len = .16) => { const s = sprite(starTex, col); s.visible = true; s.position.copy(p); s.material.rotation = Math.random() * 3; fx.push({ m: s, t: 0, len, f: k => { s.scale.setScalar(size * (1 - k * k) + .01); } }); };
const shock = (p, r, col, flatOn) => { const m = new T.Mesh(new T.RingGeometry(.86, 1, 40), add(col)); m.position.copy(p); if (flatOn) { m.rotation.x = -Math.PI / 2; m.position.y = .04; } else m.lookAt(cam.position); scene.add(m); fx.push({ m, t: 0, len: .38, f: k => { m.scale.setScalar(.1 + r * out3(k)); m.material.opacity = 1 - k; } }); };
const slashGeo = (() => { const s = new T.Shape(); s.moveTo(-1, 0); s.quadraticCurveTo(0, .1, 1, 0); s.quadraticCurveTo(0, -.1, -1, 0); return new T.ShapeGeometry(s, 16); })();
const slash = (p, ang, len, col, wide = 1) => { const m = new T.Mesh(slashGeo, add(col)); m.position.copy(p); m.lookAt(cam.position); m.rotateZ(ang); m.renderOrder = 5; m.material.depthTest = false; scene.add(m); fx.push({ m, t: 0, len: .24, f: k => { m.scale.set(len * (.4 + .6 * out3(k)), wide * (1 - k), 1); } }); };
class Trail { constructor() { this.n = 26; this.q = []; const geo = this.geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(this.n * 6), 3)); geo.setAttribute('a', new T.BufferAttribute(new Float32Array(this.n * 2), 1)); const ix = []; for (let i = 0; i < this.n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); geo.setIndex(ix); this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { c: { value: new T.Color('#fff') } }, vertexShader: 'attribute float a;varying float v,e;void main(){v=a;e=mod(float(gl_VertexID),2.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;varying float v,e;void main(){float k=smoothstep(0.,.35,v)*smoothstep(.0,.55,e-(1.-v)*.6);if(k<.12)discard;gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.75,.95,e)),k*.9);\n#include <colorspace_fragment>\n}' }); this.m = new T.Mesh(geo, this.mat); this.m.frustumCulled = false; scene.add(this.m); }
  push(a, b, t) { this.q.push([a, b, t]); if (this.q.length > this.n) this.q.shift(); }
  draw(t) { while (this.q.length && t - this.q[0][2] > .13) this.q.shift(); const p = this.geo.attributes.position, a = this.geo.attributes.a, L = this.q.length; this.m.visible = L > 2; for (let i = 0; i < this.n; i++) { const s = this.q[Math.min(i, L - 1)]; if (!s) break; p.setXYZ(i * 2, ...s[0]); p.setXYZ(i * 2 + 1, ...s[1]); const v = L > 1 ? Math.min(i, L - 1) / (L - 1) : 0; a.setX(i * 2, v); a.setX(i * 2 + 1, v); } p.needsUpdate = a.needsUpdate = true; } }
const foeTrail = new Trail(), myTrail = new Trail();
// His seal, painted in the air
const sealG = new T.Group(); scene.add(sealG); const sealM = [add('#ff3a14'), add('#ffd27a'), add('#ff5a1c', .35)]; let sealShape = 0, sealTubes = [], halo = new T.Mesh(new T.RingGeometry(.74, .79, 48), sealM[2]); sealG.add(halo); sealG.visible = false;
function setSeal(s) { if (s === sealShape) return; sealShape = s; sealTubes.forEach(m => { sealG.remove(m); m.geometry.dispose(); }); const pts = Array.from({ length: 48 }, (_, i) => { const [x, y] = along(SHAPE[s], i / 47); return V((x - .5) * 1.05, (.5 - y) * 1.05, 0); }), c = new T.CatmullRomCurve3(pts, false, 'catmullrom', .1); sealTubes = [[.05, 0], [.02, 1], [.1, 2]].map(([r, i]) => { const m = new T.Mesh(new T.TubeGeometry(c, 90, r, 6), sealM[i]); sealG.add(m); return m; }); }

/* ---------- one fight ---------- */
let R = null, S = null, running = false, pausedAt = false, lastStamp = 0, cutin = null;
const blank = practice => ({ now: 0, vt: 0, lag: 0, freeze: 0, rate: 1, phase: 1, practice, step: 0, plans: [], old: [], learned: Array(11).fill(0), foeState: 'up', foeFrom: FOE.guard, foeAt: -9, foePose: FOE.guard, rest: 2, restAt: 0, meRest: 0, act: null, minePose: ME.idle, recoil: 0, recoilX: 1, recoilUp: 0, jolt: 0, shake: 0, punch: 0, hurt: 0, guarding: false, meBroken: 0, face: 'focus', faceTill: 0, mySwing: 0, streak: 0, side: 0, sideTill: 0, sealHit: 0, toPhase: 0, whirlAt: -9, quiet: 0, variant: 0, stats: { perfect: 0, good: 0, pevade: 0, evade: 0, guard: 0, hit: 0, seals: 0, counter: 0, err: [], drawn: 0, tiers: [0, 0, 0, 0, 0, 0], best: 0, bestName: '' }, openTill: 0, ink: null, art: null });
S = blank(false);
const LINES = {
  start: ['You came alone? Good. Less sweeping.', 'Another grave. I will make it a nice one.', 'Do not blink.'], hit: ['Slow.', 'That was the easy one.', 'Your scarf moved faster than you.', 'Ha! Again.', 'Feet. Mind your feet.'], perfect: ['Oh?', 'Good.', 'You were listening.', 'Do that again.'], seal: ['You can read my hand?', 'Nobody breaks that one!'], paint: ['Read this.', 'Copy it. If you can.'], evade: ['Stand still.', 'Dancing?'], guard: ['Hiding will not save you.'], open: ['Tch.', 'My knees...', 'Not yet!'], back: ['You hesitated.', 'Mercy? How rude.'], two: ['That hat was a gift.'], three: ['Fine. No more games.'], win: ['Heh. Finally.'], lose: ['Come back tomorrow.', 'I will keep your sword warm.'], practice: ['Go on. I will stand here.', 'Take your time. I have all night.'], idle: ['Well?', 'Your turn.', 'Boring.']
};
let talkT = 0; function talk(k, force) { if (!force && S.now < talkT) return; talkT = S.now + 4.2; const e = $('talk'); e.textContent = pick(LINES[k]); e.getAnimations().forEach(a => a.cancel()); e.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none', offset: .07 }, { opacity: 1, offset: .85 }, { opacity: 0 }], { duration: 2300 }); if (!force || k !== 'win') for (let i = 0, n = 4 + e.textContent.length / 6 | 0; i < n; i++) tone(95 + Math.random() * 55, .07, .1, 'sawtooth', 85, i * .075); }
function say(big, small = '', len = 750) { const e = $('say'); e.textContent = big; if (small) { const m = document.createElement('small'); m.textContent = small; e.append(m); } e.getAnimations().forEach(a => a.cancel()); e.animate([{ opacity: 1, transform: still ? 'none' : 'scale(1.25) rotate(-3deg)' }, { opacity: 1, transform: 'rotate(-2deg)', offset: .12 }, { opacity: 1, offset: .78 }, { opacity: 0 }], { duration: len, easing: 'ease-out' }); }
const face = (n, len = .7) => { S.face = n; S.faceTill = S.now + len; }, ms = v => Math.round(Math.abs(v) * 1000) + ' ms', freeze = x => { if (!still) S.freeze = Math.max(S.freeze, x); }, plan = id => S.plans.find(p => p.id === id) || S.old.find(p => p.id === id);
const act = keys => { S.act = { from: S.minePose, t: S.vt, keys }; }, clash = () => V(.08, 1.32 + (S.minePose.h[1] - 1.1) * .5, 1.28), showCut = (who, len = .75) => { if (!still) cutin = { who, t: 0, len }; };

/* ---------- animation from the plan ---------- */
function foePose(t) {
  const s = S, since = t - s.foeAt;
  if (s.foeState === 'dead') return since < .28 ? lerp(s.foeFrom, FOE.stagger, out3(since / .28)) : lerp(FOE.stagger, FOE.down, io(clamp((since - .5) / .7)));
  if (s.foeState === 'broken') return since < .22 ? lerp(s.foeFrom, FOE.stagger, out3(since / .22)) : lerp(FOE.stagger, FOE.kneel, io(clamp((since - .3) / .4)));
  let i = -1; for (let k = 0; k < s.plans.length; k++) { const q = s.plans[k]; if ((q.i ? q.start + .1 : q.start) <= t) i = k; }
  const idle = copy(s.foeState === 'hat' ? FOE.hat : FOE.rest[s.rest]); idle.p[1] += Math.sin(t * 2.1) * .012; idle.h[1] += Math.sin(t * 2.1 + .6) * .015; idle.hy += Math.sin(t * .9) * .1;
  if (idle.one && s.rest === 0) { const k = Math.max(0, Math.sin(t * 5.5)); idle.o[1] += k * .09; idle.o[2] -= k * .1; }
  if (i < 0) return since < .55 ? lerp(s.foeFrom, idle, io(since / .55)) : idle;
  const p = s.plans[i], st = p.i ? p.start + .1 : p.start, K = ATTACK[p.f], hitAt = p.at, wind = (f) => { const w = copy(ATTACK[f][0]); return w; };
  if (t < hitAt - SWING) {
    const from = p.i ? ATTACK[s.plans[i - 1].f][2] : (p.from ||= copy(s.foePose)); let q;
    if (p.feint) { const r = hitAt - REVEAL; q = lerp(from, wind(p.as), out3(clamp((t - st) / ((r - st) * .75)))); if (t > r) q = lerp(q, wind(p.f), out3(clamp((t - r) / .2))); }
    else if (p.f === LEAP) { const lift = hitAt - .5; q = lerp(from, K[0], out3(clamp((t - st) / (lift - st)))); if (t > lift) q = lerp(K[0], AIR, out3(clamp((t - lift) / .34))); }
    else if (p.f === SEAL) { q = lerp(from, K[0], out3(clamp((t - st) / .3))); const u = clamp((t - st - .15) / .75), [x, y] = along(SHAPE[p.sigil], u); q.o = [(x - .5) * .9, 1.5 + (.5 - y) * .7, u < 1 ? .62 : .5]; q.hy = (x - .5) * .5; if (u >= 1) { const k = clamp((t - hitAt + .4) / .2); q.o = [-.1, 1.5, .62 - k * .5]; q.lean -= k * .15; } }
    else q = lerp(from, K[0], out3(clamp((t - st) / ((hitAt - SWING - st) * (p.f === DRAWN ? .35 : .7)))));
    const near = clamp((t - hitAt + .36) / .2); if (p.f !== SEAL) { q.p[1] -= near * .035; q.h[0] += Math.sin(t * 74) * .007 * near; q.yaw *= 1 + near * .1; } return q;
  }
  const w = p.f === LEAP ? AIR : p.f === SEAL ? lerp(K[0], P({ ...K[0], o: [-.1, 1.5, .12] }), 1) : K[0];
  if (t < hitAt) return lerp(w, K[1], ((t - hitAt + SWING) / SWING) ** 1.7);
  if (t < hitAt + .1) return lerp(K[1], K[2], out3((t - hitAt) / .1));
  if (p.i < p.n - 1) return K[2];
  return lerp(K[2], idle, io(clamp((t - hitAt - .28) / .45)));
}
function minePose(t) {
  const base = copy(S.meBroken ? ME.kneel : S.guarding ? ME.block : S.menu ? ME.title : S.meRest ? ME.low : ME.idle), a = S.act; base.p[1] += Math.sin(t * 2.6) * .01; base.h[1] += Math.sin(t * 2.6 + .5) * .014; if (!a) return base;
  let u = t - a.t, from = a.from; for (const [len, q, ease] of a.keys) { const to = q || base; if (u < len) return lerp(from, to, (ease || out3)(clamp(u / len))); u -= len; from = to; } S.act = null; return base;
}
// Performs the drawing part by part, timed so that each blade arrives when the rules say it lands.
function strike(kind, art, d) {
  const gap = kind === 0 ? .13 : kind === 3 ? Math.max(.05, d * .55 / art.moves.length) : .11, keys = [], first = kind === 3 ? d * .3 : d; let turned = false;
  art.moves.forEach((m, i) => {
    const lead = i ? gap * .5 : first * .5;
    if (m.spin) { const q = spinAt(m.a, i); if (!i) keys.push([lead, q[0]]); keys.push([(i ? gap : first) * .5, q[1], u => u], [gap * .3, q[2], u => u], [gap * .3, q[3], u => u], [gap * .3, q[4], u => u]); const back = copy(q[4]); back.yaw -= Math.sign(back.yaw) * Math.PI * 2; keys.push([.001, back]); turned = true; }
    else { const [w, c, e] = cutAt(m.a, i, art.tier); if (!i) keys.push([lead, w]); keys.push([i ? gap * .5 : lead, c, u => u ** 1.7], [gap * .5, e]); }
  });
  if (kind === 3) { const used = keys.reduce((a, k) => a + k[0], 0); keys.push([Math.max(.08, d - used), ME.passed, u => u ** 2.4], [.5, ME.passed], [.45, ME.sheathe, io], [9, ME.sheathe]); }
  else { const end = keys.at(-1)[1]; keys.push([.1 + art.tier * .03, end], [.26, null, io]); }
  act(keys);
}
// The player's own ink burns across him while Suzu performs it.
function blaze(art, total) {
  const src = art.ink; if (!src || src.length < 2) return; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of src) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  const size = .9 + art.size * 1.5, k = size / Math.max(c - a, d - b, 1), pts = Array.from({ length: 70 }, (_, i) => { const [x, y] = along(src, i / 69); return V((x - (a + c) / 2) * k, ((b + d) / 2 - y) * k, 0); }), curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', .2), G = new T.Group();
  const parts = [[.02 + art.tier * .008, '#ffffff', 1], [.05 + art.tier * .018, HEAT[art.tier], .55]].map(([r, col, o]) => { const m = new T.Mesh(new T.TubeGeometry(curve, 110, r, 6), add(col, o)); m.material.depthTest = false; m.renderOrder = 6; G.add(m); return m; });
  G.position.set(0, 1.25, .75); G.quaternion.copy(cam.quaternion); scene.add(G); const len = total + .32, grow = total / len;
  G.material = { dispose() { parts.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); } }; G.isSprite = true;
  fx.push({ m: G, t: 0, len, f: k => { const u = clamp(k / grow), v = clamp((k - grow) / (1 - grow)); parts.forEach((m, i) => { m.geometry.setDrawRange(0, (110 * u | 0) * 36); m.material.opacity = (i ? .55 : 1) * (1 - v); }); G.scale.setScalar(1 + v * (.1 + art.tier * .06)); } });
}

/* ---------- what happened, told and shown ---------- */
function attempt([, dir, verdict, id, err, busy, shape, isCut, tier, parts, spins, size]) {
  const p = plan(id), st = S.stats; st.drawn++; if (!isCut) st.tiers[tier]++; S.ink = brush.result(shape, isCut ? 1 : tier, isCut); if (S.practice) practiceStroke({ tier, parts, spins });
  if (verdict === 7 && p) { say('It holds', 'Copy ' + HOW[p.sigil] + ', or draw something huge', 1100); face('hurt', .3); return; }
  if (p && p.sigil && verdict === 0) { p.done = 1; act([[.08, ME.raise], [.12, copy(ME.deflect[1][0])], [.4, null, io]]); return; }
  if (verdict === 6 || !p || shape !== LINE) return;
  const ev = EVADE[p.f].includes(dir); if (verdict === 0) p.done = 1;
  if (verdict !== 5) { if (ev) { act([[.08, ME.evade[dir]], [.2, ME.evade[dir]], [.26, null, io]]); S.jolt = 1; } else { const k = ME.deflect[dir][S.variant++ % 2]; act([[.045, k], [.17, k], [.26, null, io]]); } sfx.swing(900); }
  if (verdict === 2) say('Too early', ms(err) + ' too soon', 800);
}
function happened(r) {
  const [type, time, pt, res, why, aid, err, busy, kind, dir, chain, , sat] = r, s = S, st = s.stats, sigil = r[24], hit = r[26];
  if (type === 1) { const p = { id: r[13], f: r[14], feint: r[15], as: r[16], start: r[17], at: r[18], i: r[19], n: r[20], sigil }; if (!p.i) { s.old = s.plans; s.plans = []; s.foeState = 'up'; if (p.f === SEAL) talk('paint'); } s.plans.push(p); return; }
  if (type === 0) {
    if (pt === 0) {
      const p = plan(aid), f = p ? p.f : 0, c = clash(); if (p) { p.done = 1; if (res !== 5) s.learned[f]++; } s.recoilX = [1, 5, 7, 9].includes(f) ? 1 : [2, 6].includes(f) ? -1 : pick([-1, 1]) * .5; s.recoilUp = f === 3 ? -.3 : 1;
      if (res === 0 || res === 2) s.openTill = s.now + .85;
      if (f === SEAL && res < 2) { st.seals++; st.perfect++; sfx.shatter(); sfx.perfect(); buzz([20, 20, 60]); freeze(.1); s.shake = 1; s.punch = 1; s.recoil = 1.3; sealG.visible = false; const q = sealG.position.clone(); sparks(q, 60, '#ff8a3a', 6); burst(q, 3, '#ffd27a', .26); shock(q, 2.2, '#ff5a1c'); say(res ? 'Seal smashed' : 'Seal broken', '', 900); face('grin', 1); talk('seal'); showCut('me'); }
      else if (res === 0) { st.perfect++; s.streak++; st.err.push(err); sfx.perfect(); buzz(28); freeze(.085); s.shake = .7; s.punch = 1; s.recoil = 1; sparks(c, 34, '#fff0b0', 5); burst(c, 1.9, '#fff'); burst(c, 1.1, '#ffb52e', .24); shock(c, .9, '#ffe2a0'); say('Perfect', s.streak > 1 ? s.streak + ' in a row' : '', 520); face('focus', .4); if (s.streak % 4 === 0) { showCut('me'); face('grin', 1); } if (Math.random() < .35) talk('perfect'); }
      else if (res === 1) { st.good++; st.err.push(err); sfx.good(); buzz(12); s.shake = .25; s.recoil = .5; sparks(c, 12, '#ffc23d', 3.2); burst(c, .8, '#fff1d8', .12); say(s.now - s.whirlAt < .6 ? 'Whirl' : 'Deflected', err ? ms(err) + (err < 0 ? ' early' : ' late') : '', 550); }
      else if (res === 2) { st.pevade++; st.err.push(err); tone(880, .5, .12, 'sine', 1320); buzz(18); s.punch = .7; say('Perfect evade', '', 500); face('grin', .6); talk('evade'); }
      else if (res === 3) { st.evade++; say('Evaded', '', 400); }
      else if (res === 4) { st.guard++; s.streak = 0; sfx.guard(); buzz(20); s.shake = .4; sparks(c, 7, '#c9b9ae', 2.4); act([[.04, P({ ...ME.block, p: [0, .8, -.2] })], [.26, null, io]]); if (st.guard % 3 === 0) talk('guard'); }
      else { st.hit++; s.streak = 0; s.hurt = 1; s.shake = 1.1; sfx.hurt(); buzz([60, 30, 40]); freeze(.08); act([[.06, ME.hit], [.16, ME.hit], [.34, null, io]]); face('hurt', .8); const q = V(-.1, 1.15, 2.1); sparks(q, 16, '#ff3a1c', 3.4); slash(q, [0, .1, -.1, .2, 1.4, .8, -.8, -.8, 1.5, 0, .4][f], 1.1, '#ff5a3c', 1.4); if (f === SEAL) sealG.visible = false; if (Math.random() < .55) talk('hit');
        const go = !p ? '' : p.sigil ? 'Draw ' + HOW[p.sigil] : 'Draw ' + DIR[ANSWER[f]]; say(...({ 1: ['Hit', go], 2: ['Too early', go + ', a little later'], 3: ['Too late', go + ', a little sooner'], 4: ['Wrong way', go], 5: ['Guard cannot stop that', go], 6: [{ 1: 'Caught mid-swing', 2: 'Still stepping', 3: 'Your guard is broken' }[busy] || 'Not ready', ''] })[why] || ['Hit', go], 1100); }
    } else if (pt === 1) {
      const d = sat - time, n = r[30], art = { tier: r[27], power: r[28], size: r[29], moves: Array.from({ length: n }, (_, i) => ({ spin: r[31 + i * 3] === 1, a: r[32 + i * 3], reach: r[33 + i * 3] })), ink: s.ink }; s.ink = null; art.name = nameOf(art.tier, art.moves); s.art = art; s.openTill = 0;
      const total = kind === 3 ? d : d + (n - 1) * (kind ? .11 : .13), spun = art.moves.some(m => m.spin); if (art.power > st.best) { st.best = art.power; st.bestName = art.name; }
      s.mySwing = s.vt + total + .25; myTrail.mat.uniforms.c.value.set(kind === 0 && art.tier < 3 ? '#bfe6ff' : HEAT[art.tier]); sfx.swing(900 - art.tier * 90); face(art.tier > 2 || kind ? 'shout' : 'focus', total + .3); strike(kind, art, d); if (spun) s.whirlAt = s.now;
      if (art.tier > 1 || kind === 3) { blaze(art, total); sfx.art(art.tier); } if (art.tier > 3) { showCut('me', .5); world.dim = .5 + total; } if (kind === 3) { s.side = 1; s.sideTill = s.now + d + 1; if (art.tier < 4) showCut('me', .4); }
      if (kind === 3 || art.tier > 2 || (kind && n > 1)) say(art.name, kind === 1 ? 'Counter' : kind === 2 ? 'Punish' : '', 900);
    }
    else if (pt === 3) act([[.06, ME.hit], [.3, null, io]]);
    else if (pt === 4) { s.meBroken = s.now + 1.2; sfx.broken(); say('Your guard broke', 'Cut his blade, do not hide', 1300); buzz([80, 40, 80]); face('hurt', 1.2); }
    return;
  }
  if (type === 2) {
    const c = V(0, 1.2, .3), soft = r[21] <= 0 && kind !== 3; if (kind === 3) return; const art = s.art, tier = r[27], n = r[30], lastHit = hit >= n, m = { spin: r[31 + (hit - 1) * 3] === 1, a: r[32 + (hit - 1) * 3] }, big = tier > 2;
    if (m.spin) shock(V(0, 1.1, 1), 1.3 + tier * .15, '#bfe6ff', true);
    if (big && lastHit) { shock(V(0, .04, .7), 1.4 + tier * .35, soft ? '#c9b9ae' : HEAT[tier], true); sfx.heavy(); s.shake = Math.max(s.shake, .3 + tier * .15); freeze(.02 * tier); if (tier > 4) { world.strike(); burst(c, 4.5, '#ffe2a0', .3); } }
    if (soft) { sfx.good(); sparks(clash(), 6 + tier * 2, '#e8dccb', 3); s.recoil = Math.max(s.recoil, .2 + tier * .12); if (s.practice) flash.foe.value = .5; return; }
    flash.foe.value = 1; s.recoil = Math.max(s.recoil, .5 + tier * .12); s.recoilX = Math.cos(m.a) >= 0 ? 1 : -1; s.recoilUp = Math.sin(m.a); slash(c.clone().add(V(0, Math.random() * .3 - .15, .2)), m.spin ? 0 : m.a, .95 + tier * .22 + (kind ? .3 : 0), HEAT[Math.max(kind ? 3 : 1, tier)], 1.1 + tier * .2); sparks(c, 6 + tier * 4, '#ff5a3c', 3.2 + tier * .3); (kind || big ? sfx.counter : sfx.cut)(); buzz(8 + tier * 5); freeze(n > 2 ? .03 : .06);
    if (kind) { if (hit === 1) { st.counter++; if (n === 1 && tier < 3) say(kind === 1 ? 'Counter' : 'Punish', '', 450); } s.punch = Math.max(s.punch, .6); s.shake = Math.max(s.shake, .5); } return;
  }
  const f = state => { s.foeFrom = s.foePose; s.foeAt = s.vt; s.foeState = state; s.plans = []; sealG.visible = false; };
  if (type === 3) { f('up'); s.recoil = 1.2; say('Interrupted', '', 600); } else if (type === 4) { f('broken'); sfx.broken(); s.shake = .9; freeze(.14); buzz([40, 30, 60]); say('He is open', 'Draw your finest', 2000); talk('open', 1); } else if (type === 5) { f('up'); talk('back', 1); }
  else if (type === 6) { killAt(); s.nextPhase = Math.min(3, s.phase + 1); s.toPhase = s.now + 1.45; } else if (type === 7 || type === 8) end(type === 7);
}
function killAt() { const s = S; s.foeFrom = s.foePose; s.foeAt = s.vt + .3; s.foeState = 'dead'; s.plans = []; sfx.death(); buzz(120); s.shake = 1.2; freeze(.16); flash.foe.value = 1; const c = V(0, 1.15, .1); slash(c, -.35, 4.6, '#fff', 3); slash(c, -.35, 3.6, '#ff4a24', 6); sparks(c, 60, '#ff5a3c', 6); world.strike(); }
function nextPhase() { const s = S; s.toPhase = 0; s.phase = s.nextPhase; world.go(s.phase); foe.phase(s.phase); A.setMood(s.phase); A.rain(s.phase === 2); s.foeFrom = FOE.down; s.foeAt = s.vt; s.foeState = 'up'; s.rest = s.phase === 2 ? 2 : 3; s.act = null; s.side = 0; $('phase').textContent = s.phase + ' of 3'; say(s.phase === 2 ? 'He gets up' : 'He will not die', '', 1300); talk(s.phase === 2 ? 'two' : 'three', 1); if (s.phase === 2) { flyHat(); sfx.thunder(); world.strike(); } showCut('foe', 1); sfx.drum(); sfx.drum(.35); }
let hatFly = null; function flyHat() { const h = foe.hat.clone(); h.visible = true; h.position.set(.2, 1.7, .1); scene.add(h); hatFly = { h, v: V(1.6, 3.4, -1.2) }; }

/* ---------- practice ---------- */
const STEPS = [
  { text: 'Swipe to cut', pts: SHAPE[LINE], size: .7, ok: () => true },
  { text: 'Swipe bigger to hit harder', pts: [[.05, .95], [.95, .05]], size: 1.5, ok: d => d.tier > 1 },
  { text: 'Turn corners. Each one is another cut', pts: SHAPE[ZIG], size: 1.1, ok: d => d.parts > 2 },
  { text: 'Loop to spin', pts: curl, size: 1.2, ok: d => d.spins > 0 },
  { text: 'Now go wild. Fill the screen', pts: star, size: 1.6, ok: d => d.tier > 3 }];
function practiceStroke(d) { const s = S; if (s.stepDone || !STEPS[s.step]) return; if (STEPS[s.step].ok(d)) { s.stepDone = s.now + 1.3; tone(660, .3, .12, 'triangle'); tone(990, .4, .1, 'triangle', 990, .09); } }

/* ---------- brush: your stroke, the guides ---------- */
const brush = {
  live: new Map(), old: [], glyph: null,
  down(id, x, y) { this.live.set(id, [[x, y, performance.now(), S.now]]); }, move(id, x, y) { const p = this.live.get(id); if (!p) return; const q = p.at(-1); if (Math.hypot(x - q[0], y - q[1]) > 2) p.push([x, y, performance.now()]); }, up(id) { const p = this.live.get(id); this.live.delete(id); if (p && p.length > 2) { this.old.push({ p, t: 0 }); sfx.brush(); } },
  result(shape, tier, cut) { const p = [...this.live.values()].at(-1) || this.old.at(-1)?.p, mine = p && performance.now() - p.at(-1)[2] < 400; if (!mine) return shape > 1 ? SHAPE[shape].map(([x, y]) => [x * 200, y * 200]) : null; const q = p.map(a => a.slice()); if (!cut) { let a = 0, b = 0; for (const [x, y] of q) { a += x / q.length; b += y / q.length; } this.glyph = { p: q, tier, t: 0, x: a, y: b }; } return q; },
  // How strong the drawing looks so far, so the ink heats up while it grows.
  heat(p) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9, l = 0; p.forEach(([x, y], i) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); if (i) l += Math.hypot(x - p[i - 1][0], y - p[i - 1][1]); }); const m = Math.min(W, H), z = Math.hypot(c - a, d - b); return Math.min(5, 1 + (.5 * clamp((z / m - .12) / .75) + .5 * clamp((l / (z || 1) - 1.1) / 3.2)) * 5 | 0); },
  stroke(pts, w, col, tail) { g.strokeStyle = g.fillStyle = col; g.lineCap = g.lineJoin = 'round'; for (let i = 1; i < pts.length; i++) { const u = i / pts.length, v = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); g.lineWidth = w * (tail ? .25 + u * .75 : Math.sin(.35 + u * 2.6) * .9 + .15) * clamp(1.25 - v / 90, .45, 1.2); g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke(); } },
  guide(pts, x, y, r, t, label, col = '#fff1d8') { const M = q => [x + (q[0] - .5) * r, y + (q[1] - .5) * r]; g.lineCap = g.lineJoin = 'round'; for (const [c, w] of [['#170c14aa', .13], [col + '66', .075]]) { g.strokeStyle = c; g.lineWidth = r * w; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(...M(q)) : g.moveTo(...M(q))); g.stroke(); } const u = io(clamp((t % 1.25) / .85)), tr = Array.from({ length: 16 }, (_, i) => M(along(pts, Math.max(0, u - (15 - i) * .022)))); this.stroke(tr, r * .13, col, true); const h = tr.at(-1); g.fillStyle = '#fff'; g.beginPath(); g.arc(h[0], h[1], r * .085, 0, 7); g.fill(); $('coach').textContent = label; },
  draw(dt, now) {
    g.clearRect(0, 0, W, H); const m = Math.min(W, H), w = m * .05; for (const p of this.live.values()) { const h = p.length > 2 ? this.heat(p) : 1, k = .8 + h * .1; this.stroke(p, w * k * 1.6, '#170c14', true); this.stroke(p, w * k, HEAT[h], true); if (h > (p.heat || 1)) { p.heat = h; tone(260 + h * 110, .18, .07, 'triangle', 330 + h * 130); buzz(6); } }
    for (const o of this.old) { o.t += dt; g.globalAlpha = clamp(1 - o.t / .22); this.stroke(o.p, w, '#fff1d8', false); } this.old = this.old.filter(o => o.t < .22); g.globalAlpha = 1;
    const G = this.glyph; if (G) { G.t += dt; const k = G.t / (.3 + G.tier * .07); if (k >= 1) this.glyph = null; else { g.globalAlpha = 1 - k; const z = 1 + k * .08 * G.tier; this.stroke(G.p.map(([x, y]) => [G.x + (x - G.x) * z, G.y + (y - G.y) * z]), w * (.8 + G.tier * .22), HEAT[G.tier], true); g.globalAlpha = 1; } }
    const s = S, land = W > H, gx = land ? W * .8 : W * .5, gy = land ? H * .6 : H * .73, r = m * (land ? .34 : .4); let used = false;
    if (running && s.practice) { const q = STEPS[s.step]; if (q && !s.stepDone && !this.live.size) { this.guide(q.pts, land ? W * .72 : gx, land ? H * .5 : gy, Math.min(r * q.size, H * .62, W * .8), now * .8, q.text, '#ffc23d'); used = true; } else if (q) { $('coach').textContent = q.text; used = true; } }
    else if (running && save.hints && s.foeState === 'up') { const p = s.plans.find(p => !p.done && p.at + .05 > s.now); if (p && s.learned[p.f] < 2 && (!p.feint || s.now > p.at - REVEAL + .05) && (!p.sigil || s.now > p.start + .8)) { this.guide(p.sigil ? SHAPE[p.sigil] : lineTo(ANSWER[p.f]), gx, gy, r, now, p.sigil ? 'Copy his seal' : p.at - s.now < GLINT + .06 ? 'Now!' : 'Wait for the flash', p.sigil ? '#ff8a4a' : '#fff1d8'); if (!p.sigil) { const d = clamp((p.at - s.now) / .9); g.strokeStyle = '#fff1d8'; g.lineWidth = 4; g.beginPath(); g.arc(gx, gy, r * (.6 + d * .7), 0, 7); g.stroke(); } used = true; } }
    if (running && !used && !s.practice && save.hints && (s.openTill > s.now || (s.foeState === 'broken' && !s.side))) { $('coach').textContent = 'Draw! Bigger is better'; used = true; }
    if (!used) $('coach').textContent = '';
  }
};

/* ---------- camera ---------- */
const eye = V(0, 1.6, 6), aim = V(0, 1.1, 0), shot = { p: V(0, 0, 0), a: V(0, 0, 0), f: 40 };
let camera = (dt, t) => {
  const land = W > H, s = S; let k = 5, f = land ? 40 : 62;
  if (s.menu) { shot.p.set(land ? .5 : .15, 1.42 + Math.sin(t * .4) * .03, land ? .72 : .55); shot.a.set(land ? .62 : .1, 1.36, 2.4); if (land) { shot.p.set(-.1 + Math.sin(t * .25) * .06, 1.42, .6); shot.a.set(.5, 1.3, 2.4); } else shot.a.y = 1.13; f = land ? 42 : 48; k = 4; if (s.over) { shot.p.set(land ? 1.8 : 1.6, .75, 5.4); shot.a.set(land ? -1 : 0, 1.1, 0); } }
  else if (s.side && t < s.sideTill) { shot.p.set(3.5, .85, 1.1); shot.a.set(0, 1, .4); f = land ? 46 : 66; k = 14; }
  else if (s.foeState === 'broken') { shot.p.set(1.25, .75, land ? 4.6 : 5); shot.a.set(.1, 1, .3); }
  else { const seal = s.plans.some(p => p.sigil && !p.done); shot.p.set((land ? 2.15 : 1.5) + Math.sin(t * .5) * .06, seal ? 1.75 : 1.95, land ? 5.2 : 5.5); shot.a.set(land ? .32 : .1, land ? 1.12 : .92, .2); }
  const u = 1 - Math.exp(-dt * k); eye.lerp(shot.p, u); aim.lerp(shot.a, u); cam.fov += (f - (still ? 0 : s.punch * 4) - cam.fov) * Math.min(1, dt * 14); cam.position.copy(eye); if (!still) { const m = s.shake * s.shake * .05; cam.position.x += (Math.random() - .5) * m; cam.position.y += (Math.random() - .5) * m; } cam.lookAt(aim); cam.updateProjectionMatrix();
};

/* ---------- loop ---------- */
let last = 0, frames = 0, slow = 0, tick = 0, acc = 0;
const bars = [['eh', '_enemyHealth'], ['ep', '_enemyPosture'], ['ph', '_playerHealth'], ['pp', '_playerPosture']].map(([i, f]) => [$(i), f]);
const clock = stamp => S.now + (stamp - lastStamp) / 1000 * S.rate;
function frame(ts) {
  const dt = Math.min(.1, (ts - last) / 1000 || 0); last = ts; const s = S; s.total = (s.total || 0) + dt;
  if (running) {
    frames++; if (dt > .025) slow++; if (!low) { acc += dt; if (++tick === 90) { if (acc / 90 > .021 && ratio > .8) { ratio = Math.max(.8, ratio - .3); resize(); if (ratio < 1.1) world.low(); } tick = 0; acc = 0; } }
    const st = performance.now(); s.now = Math.max(s.now, clock(st)); lastStamp = st; const t = s.now, n = R._advance(t), o = R._events() >> 3, F = FIELDS; for (let i = 0; i < n && S === s; i++) { const row = Array.from(R.HEAPF64.subarray(o + i * F, o + i * F + F)); row[0] === -1 ? attempt(row) : happened(row); }
    // The first time he uses an attack, the moment stretches so it can be learned.
    const p = s.plans.find(p => !p.done && p.at + .04 > t); s.rate = running && save.hints && p && !s.learned[p.f] && s.foeState === 'up' && (p.sigil ? p.at - t < 1.2 : p.at - t < .3 && p.at > t) ? (p.sigil ? .4 : SLOW) : 1;
    // Time bends while you paint into an opening, so an ambitious drawing is worth starting.
    const live = [...brush.live.values()].at(-1); if (live && live.length > 3 && performance.now() - live[0][2] < 3200 && (s.foeState === 'broken' || live[0][3] < s.openTill)) s.rate = Math.min(s.rate, .35);
    for (const p of s.plans) { const d = p.at - t; if (d < GLINT && !p.lit && !p.sigil) { p.lit = 1; sfx.glint(RED.includes(p.f)); foeTrail.mat.uniforms.c.value.set(RED.includes(p.f) ? '#ff3a1c' : s.phase > 2 ? '#ff7a4a' : '#ffe9c4'); } if (p.sigil && !p.lit && t > p.start + .9) { p.lit = 1; sfx.sealed(); } if (d < SWING && !p.swung) { p.swung = 1; sfx.swing(420); } if (p.f === LEAP && !p.up && d < .5) { p.up = 1; sfx.swing(300); } if (p.feint && !p.shown && d < REVEAL) { p.shown = 1; sfx.feint(); } if (!p.end && d < -.45 && p.i === p.n - 1) { p.end = 1; s.rest = Math.random() * 4 | 0; s.meRest = Math.random() < .4; if (Math.random() < .15) talk('idle'); } }
    if (s.meBroken && t > s.meBroken) s.meBroken = 0; if (s.toPhase && t > s.toPhase) nextPhase(); if (s.stepDone && t > s.stepDone) { s.stepDone = 0; if (++s.step >= STEPS.length) { save.practised = true; keep(); start(false); } }
    for (const [e, f] of bars) e.style.transform = 'scaleX(' + clamp(R[f]()) + ')'; if (s.phase === 2 && Math.random() < dt * .09) { world.strike(); sfx.thunder(); }
  } else if (!pausedAt) s.now += dt; A.music(running);
  if (pausedAt) { requestAnimationFrame(frame); return; } const g2 = S; draw(g2, dt, dt * g2.rate, ts / 1000); requestAnimationFrame(frame);
}
const M4 = new T.Matrix4(), Q = new T.Quaternion(), FWD = V(0, 0, 1), one = V(1, 1, 1);
function draw(s, dt, gdt, wall) {
  // Hit-stop is only seen: the fight's clock never stops, the picture catches up.
  if (s.freeze > 0) { s.freeze -= dt; s.lag += gdt; } else s.lag = Math.max(0, s.lag - dt * 1.1); const before = s.vt; s.vt = Math.max(s.vt, s.now - s.lag); const t = s.vt, sdt = Math.max(.0001, t - before);
  const q = foePose(t); s.foePose = copy(q); s.recoil = Math.max(0, s.recoil - dt * 3); const k = s.recoil * s.recoil; if (s.foeState === 'up') { q.lean -= k * .3; q.yaw += k * .5 * s.recoilX; q.h[0] += k * .3 * s.recoilX; q.h[1] += k * .4 * s.recoilUp; q.b[1] += k * 1.4 * s.recoilUp; q.p[2] -= k * .28; q.hp -= k * .3; }
  const m = minePose(t); s.minePose = m; const wind = world.gu.wind.value * .8; foe.pose(q, t, sdt > .0002 ? dt : 0, wind); me.pose(m, t, sdt > .0002 ? dt : 0, wind); me.look(s.now < s.faceTill ? s.face : s.menu ? (Math.sin(wall * .7) > .93 ? 'wink' : 'calm') : s.foeState === 'broken' ? 'grin' : 'focus');
  const swing = s.plans.find(p => t > p.at - SWING * 1.1 && t < p.at + .13 && !p.sigil); if (swing) for (let i = 2; i >= 0; i--) { const u = t - sdt * i / 3; foeTrail.push(...foe.blade(foePose(u)), u); } foeTrail.draw(t); if (t < s.mySwing && s.act) { const a = s.act; for (let i = 2; i >= 0; i--) { const u = t - sdt * i / 3; if (u > a.t) { myTrail.push(...me.blade(minePose(u)), u); s.act = a; } } } myTrail.draw(t);
  // his tell: always the same time before contact, so it can be learned
  const lit = s.plans.find(p => !p.sigil && p.at - s.now < GLINT && p.at - s.now > GLINT - .22); glint.visible = !!lit; if (lit) { const u = (GLINT - lit.at + s.now) / .22, red = RED.includes(lit.f); glint.position.copy(foe.tip).lerp(foe.hilt, lit.f === DRAWN ? 1 : 0); glint.material.color.set(red ? '#ff2a10' : '#fff'); glint.scale.setScalar((red ? 2.2 : 1.25) * Math.sin(u * 3.1)); glint.material.rotation = u; }
  const sl = s.plans.find(p => p.sigil && s.now > p.start + .15 && s.now < p.at + .08); if (sl && !(sl.done && s.now < sl.at)) { setSeal(sl.sigil); sealG.visible = true; const u = clamp((s.now - sl.start - .15) / .75), fly = clamp((s.now - sl.at + .16) / .2) ** 2; sealTubes.forEach(x => x.geometry.setDrawRange(0, (90 * u | 0) * 36)); sealG.position.set(0, 1.62, .85 + fly * 1.4); sealG.scale.setScalar((1 + (u >= 1 ? Math.sin(wall * 8) * .03 : 0)) * (1 + fly * .4)); halo.visible = u >= 1; halo.rotation.z = wall; } else if (sl) { sealG.scale.multiplyScalar(.93); sealM[0].color.set('#ffc23d'); } else { sealG.visible = false; sealM[0].color.set('#ff3a14'); }
  mark.visible = s.foeState === 'broken' && !s.side; if (mark.visible) { mark.position.set(.05, 1.02, .35); mark.scale.setScalar(.6 + Math.sin(wall * 9) * .14); mark.material.rotation = wall; }
  for (let i = 0; i < SPARKS; i++) { const p = sp[i]; if (p.t < p.life) { p.t += dt; p.v.y -= 9 * dt; p.p.addScaledVector(p.v, dt); const l = p.v.length(); Q.setFromUnitVectors(FWD, p.v.clone().divideScalar(l)); const a = 1 - p.t / p.life; one.set(a * 1.5, a * 1.5, l * .035 * a + .01); M4.compose(p.p, Q, one); } else M4.makeScale(0, 0, 0); spm.setMatrixAt(i, M4); } spm.instanceMatrix.needsUpdate = true;
  for (let i = fx.length; i--;) { const f = fx[i]; f.t += dt; if (f.t >= f.len) { scene.remove(f.m); f.m.material.dispose(); if (f.m.geometry !== slashGeo && !f.m.isSprite) f.m.geometry.dispose(); fx.splice(i, 1); } else f.f(f.t / f.len); }
  if (hatFly) { hatFly.v.y -= 6 * dt; hatFly.h.position.addScaledVector(hatFly.v, dt); hatFly.h.rotation.x += dt * 7; hatFly.h.rotation.z += dt * 4; if (hatFly.h.position.y < -1) { scene.remove(hatFly.h); hatFly = null; } }
  flash.foe.value = Math.max(0, flash.foe.value - dt * 9); s.shake = Math.max(0, s.shake - dt * 2.6); s.punch = Math.max(0, s.punch - dt * 3.4); s.hurt = Math.max(0, s.hurt - dt * 2); $('edge').style.opacity = s.hurt * .75;
  world.key.position.z = s.menu && !s.over ? -6.5 : 6.5; world.update(dt, wall, wind); camera(dt, s.now); brush.draw(dt, wall);
  if (cutin) { cutin.t += dt; if (cutin.t > cutin.len) { cutin = null; $('cut').style.display = 'none'; } }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.render(scene, cam);
  if (cutin) { const k = Math.min(1, cutin.t / .1, (cutin.len - cutin.t) / .1), h = Math.max(2, H * (W > H ? .3 : .16) * k), y = H * (W > H ? .06 : .14), who = cutin.who === 'me' ? me : foe, c = who.head.getWorldPosition(V(0, 0, 0)), d = who.head.getWorldDirection(V(0, 0, 0)), e = $('cut').style; e.display = 'block'; e.top = y + 'px'; e.height = h + 'px'; close.aspect = W / h; close.fov = 13; close.position.copy(c).addScaledVector(d, 1.25); close.position.x += (cutin.t - .3) * .07; close.position.y += .015; close.lookAt(c.x, c.y + .015, c.z); close.updateProjectionMatrix(); const a = line.uniforms.aspect.value; line.uniforms.aspect.value = W / h; renderer.setScissorTest(true); renderer.setScissor(0, H - y - h, W, h); renderer.setViewport(0, H - y - h, W, h); const hide = who === me ? foe.g : me.g; const kz = world.key.position.z; const off = [...fx.map(f => f.m), myTrail.m, foeTrail.m, sealG, mark, spm].filter(m => m.visible); off.forEach(m => { m.visible = false; }); hide.visible = false; renderer.shadowMap.autoUpdate = false; if (who === me) world.key.position.z = -6.5; renderer.render(scene, close); world.key.position.z = kz; renderer.shadowMap.autoUpdate = true; hide.visible = true; off.forEach(m => { m.visible = true; }); line.uniforms.aspect.value = a; renderer.setScissorTest(false); }
}

/* ---------- running ---------- */
function start(practice) {
  A.wake(); R._start(Math.random() * 1e9 | 0, save.strict ? 1 : 1.4, save.lag, practice ? 1 : 0); S = blank(practice); running = true; pausedAt = false; frames = slow = 0; lastStamp = performance.now(); fingers.clear(); brush.live.clear(); cutin = null; $('cut').style.display = 'none'; world.go(1, true); foe.phase(1); A.setMood(practice ? 0 : 1); A.rain(false); talkT = 0;
  $('menu').hidden = true; $('hud').hidden = false; $('pause').hidden = false; $('skip').hidden = !practice; $('phase').textContent = practice ? '' : '1 of 3'; if (practice) { S.rest = 0; talk('practice', 1); } else { sfx.drum(.2); sfx.drum(.6); talk('start', 1); }
}
const full = () => { try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } catch { } };
const median = a => { a = [...a].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
function report() { const s = S.stats, m = median(s.err); return `Deathless feel test 3: ${S.won ? 'won' : 'lost'} in phase ${S.phase} of 3 after ${Math.round(S.endAt)} s. Perfect ${s.perfect}, deflected ${s.good}, seals broken ${s.seals}, evaded ${s.pevade + s.evade}, guarded ${s.guard}, hit ${s.hit}, counters and punishes ${s.counter}. Drawings ${s.drawn}, by strength ${s.tiers.slice(1).join('/')}, best ${s.bestName || 'none'}. Typical timing ${ms(m)} ${m < 0 ? 'early' : 'late'}. Timing ${save.strict ? 'strict' : 'normal'}, offset ${Math.round(save.lag * 1000)} ms. Slow frames ${slow} of ${frames}, scale ${ratio.toFixed(1)}. Screen ${W}x${H}.`; }
function end(won) {
  running = false; const s = S; s.won = won; s.endAt = s.now; s.rate = 1; $('pause').hidden = true; if (won) { killAt(); say('Deathless', '', 1800); talk('win', 1); } else { s.act = null; act([[.5, ME.down], [99, ME.down]]); tone(70, 1.5, .7, 'sine', 30); say('You fell', '', 1500); talk('lose', 1); s.plans = []; s.foeFrom = s.foePose; s.foeAt = s.vt; s.rest = 0; }
  setTimeout(() => { if (S !== s) return; const c = s.stats, m = median(c.err); $('hud').hidden = true; s.menu = s.over = true; s.side = 0; if (won) s.act = null; A.setMood(0); A.rain(false); $('title').textContent = won ? 'He stays down' : 'You fell'; $('lead').textContent = `${c.bestName ? 'Best drawing: ' + c.bestName + '. ' : ''}${c.perfect} perfect, ${c.good} deflected, seals broken: ${c.seals}, hits taken: ${c.hit}. ` + (c.err.length > 2 ? `You are usually ${ms(m)} ${m < 0 ? 'early' : 'late'}.` : won ? '' : 'Watch for the flash on his blade, then draw.'); $('go').textContent = 'Fight again'; $('copy').hidden = false; $('copy').textContent = 'Copy results'; $('practice').hidden = false;
    const f = $('fix'); f.hidden = !(c.err.length > 5 && Math.abs(m) > .03); f.textContent = 'Shift timing ' + ms(m); f.onclick = () => { save.lag = clamp(save.lag + m, 0, .15); keep(); f.textContent = 'Timing shifted'; f.onclick = null; }; $('menu').hidden = false; }, won ? 2600 : 1900);
}
function pause() { if (!running) return; running = false; R._cancelAll(S.now); fingers.clear(); brush.live.clear(); S.guarding = false; pausedAt = true; $('title').textContent = 'Paused'; $('lead').textContent = 'Swipe across his blade as it lands. Then draw anything, as big as you dare.'; $('go').textContent = 'Resume'; $('copy').hidden = $('fix').hidden = $('practice').hidden = true; $('menu').hidden = false; $('pause').hidden = true; $('skip').hidden = true; }
$('go').onclick = () => { if (!R) return; if (pausedAt) { pausedAt = false; lastStamp = performance.now(); running = true; $('menu').hidden = true; $('pause').hidden = false; $('skip').hidden = !S.practice; A.wake(); } else { full(); start(!save.practised); } };
$('practice').onclick = () => { if (R) { full(); start(true); } }; $('skip').onclick = () => { save.practised = true; keep(); start(false); };
$('pause').onclick = pause; document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); A.sleep(); } });
$('copy').onclick = e => { const b = e.currentTarget, t = report(); (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => b.textContent = 'Copied').catch(() => { $('lead').textContent = t; $('lead').style.userSelect = 'text'; }); };
for (const k of ['strict', 'hints']) { const b = $(k), show = () => b.setAttribute('aria-pressed', !!save[k]); show(); b.onclick = () => { save[k] = !save[k]; keep(); show(); }; }

/* ---------- input: raw strokes go to the game's own drawing code ---------- */
const fingers = new Map(), pad = $('stage'), unit = () => Math.min(W, H), slot = () => { for (let i = 0; i < 10; i++) if (![...fingers.values()].includes(i)) return i; return -1; };
let holdFrom = 0, holdId = 0, holdXY = [0, 0];
pad.addEventListener('pointerdown', e => { if (!running) return; e.preventDefault(); const f = slot(); if (f < 0) return; fingers.set(e.pointerId, f); try { pad.setPointerCapture(e.pointerId); } catch { } R._press(f, clock(e.timeStamp), e.clientX / unit(), -e.clientY / unit()); brush.down(e.pointerId, e.clientX, e.clientY); holdFrom = performance.now(); holdId = e.pointerId; holdXY = [e.clientX, e.clientY]; });
pad.addEventListener('pointermove', e => { const f = fingers.get(e.pointerId); if (!running || f === undefined) return; const l = e.getCoalescedEvents?.() || []; for (const c of l.length ? l : [e]) { R._move(f, clock(c.timeStamp || e.timeStamp), c.clientX / unit(), -c.clientY / unit()); brush.move(e.pointerId, c.clientX, c.clientY); } if (e.pointerId === holdId && Math.hypot(e.clientX - holdXY[0], e.clientY - holdXY[1]) > unit() * .02) holdFrom = 0; });
const lift = e => { const f = fingers.get(e.pointerId); if (f === undefined) return; fingers.delete(e.pointerId); if (running) R._release(f, clock(e.timeStamp)); brush.up(e.pointerId); holdFrom = 0; if (!fingers.size) S.guarding = false; };
pad.addEventListener('pointerup', lift); pad.addEventListener('pointercancel', lift); pad.addEventListener('contextmenu', e => e.preventDefault());
setInterval(() => { if (running && holdFrom && performance.now() - holdFrom > 185) S.guarding = true; }, 30);
const FLICKS = { ArrowUp: UP, KeyW: UP, ArrowDown: DOWN, KeyS: DOWN, ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT }, KEYS = { Digit1: VEE, Digit2: PEAK, Digit3: ZIG, Digit4: RING };
addEventListener('keydown', e => { if (e.code === 'Escape') { pause(); return; } if (!running || e.repeat) return; const t = clock(e.timeStamp); if (FLICKS[e.code]) { e.preventDefault(); R._keyFlick(FLICKS[e.code], t); } else if (KEYS[e.code]) R._keyShape(KEYS[e.code], t); else if (e.code === 'Space') { e.preventDefault(); R._keyTap(t); } else if (e.key === 'Shift') { R._keyGuard(1, t); S.guarding = true; } });
addEventListener('keyup', e => { if (running && e.key === 'Shift') { R._keyGuard(0, clock(e.timeStamp)); S.guarding = false; } });
S.menu = true; requestAnimationFrame(frame);
if (typeof createRules === 'function') createRules().then(m => { R = m; $('go').textContent = 'Fight'; }).catch(() => { $('go').textContent = 'Could not load'; }); else $('go').textContent = 'Could not load';
// For automated playtests.
window.duelTest = { state: () => ({ now: S.now, wall: running ? clock(performance.now()) : S.now, rate: S.rate, running, over: !!S.over, ended: S.won !== undefined, won: S.won, phase: S.phase, practice: S.practice, step: S.step, stepDone: !!S.stepDone, foe: S.foeState, plans: S.plans.map(({ from, ...p }) => p), stats: S.stats, frames, slow }), quality(r) { low = true; ratio = r; resize(); world.low(); renderer.shadowMap.enabled = r > .5; }, renderer, scene, show(o) { if (o.phase) { S.phase = o.phase; world.go(o.phase, true); foe.phase(o.phase); } if (o.eye) { camera = () => { cam.position.set(...o.eye); cam.lookAt(...o.at); cam.fov = o.fov || 30; cam.updateProjectionMatrix(); }; } } };
