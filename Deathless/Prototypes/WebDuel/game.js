import * as T from './three.module.js';
import { Fighter, line, flash, ink as inked, mesh } from './fighters.js';
import { World } from './world.js';
import { ATTACK, AIR, FOE, ME, P, lerp, copy, cutAt, arc } from './poses.js';
import * as A from './sound.js';
const { sfx, tone } = A, $ = i => document.getElementById(i), clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, out3 = u => 1 - (1 - u) ** 3, io = u => u * u * (3 - 2 * u), pick = a => a[Math.random() * a.length | 0];
// Look and feel. The rules' own numbers live in the C++ headers.
const GLINT = .34, SWING = .14, REVEAL = .5, SLOW = .2, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const UP = 1, DOWN = 2, LEFT = 3, RIGHT = 4, LINE = 1, ZIG = 5, LEAP = 8, DRAWN = 9, SEAL = 10, FIELDS = 58;
const ANSWER = [UP, RIGHT, LEFT, DOWN, UP, RIGHT, LEFT, RIGHT, UP, RIGHT, 0], EVADE = [[], [DOWN], [DOWN], [UP], [], [], [], [], [], [DOWN], []], RED = [4, 8];
const DIR = ['', 'up', 'down', 'left', 'right'];
// One stroke each, in a 0 to 1 box, y down.
const ring = Array.from({ length: 25 }, (_, i) => [.5 + .4 * Math.sin(i / 24 * 6.4), .5 - .4 * Math.cos(i / 24 * 6.4)]);
const SHAPE = [[], [[.1, .5], [.9, .5]], [[.12, .15], [.5, .88], [.88, .15]], [[.12, .85], [.5, .12], [.88, .85]], ring, [[.12, .16], [.85, .16], [.15, .84], [.88, .84]]];
const HEAT = ['#fff1d8', '#d8f0ff', '#fff1d8', '#ffd87a', '#ff9a3a', '#ff5a24'], TAU = Math.PI * 2;
const lineTo = d => ({ [UP]: [[.5, .92], [.5, .08]], [DOWN]: [[.5, .08], [.5, .92]], [LEFT]: [[.92, .5], [.08, .5]], [RIGHT]: [[.08, .5], [.92, .5]] })[d];
const along = (pts, u) => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const d = u * L.at(-1); let i = 1; while (i < L.length - 1 && L[i] < d) i++; const k = clamp((d - L[i - 1]) / (L[i] - L[i - 1] || 1)); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; };
$('moves').innerHTML = [[SHAPE[LINE], 'Flick', 'cut or deflect'], [SHAPE[ZIG], 'Keep flicking', 'fifth cut finishes'], [ring, 'Loop', 'spin'], [[[.5, .5], [.5, .501]], 'Hold', 'guard'], [[[.3, .28], [.06, .5], [.3, .72], [.06, .5], [.94, .5], [.7, .28], [.94, .5], [.7, .72]], 'Other thumb', 'step aside']].map(([p, n, w]) => `<li><svg viewBox="-8 -8 116 116"><polyline points="${p.map(q => q.map(v => v * 100)).join(' ')}"/></svg>${n}<br>${w}</li>`).join('');

const save = { strict: false, hints: true, flash: !still, swap: false, lag: 0, practisedSteps: false };
try { Object.assign(save, JSON.parse(localStorage.getItem('deathless-duel-2') || '{}')); } catch { }
const keep = () => { try { localStorage.setItem('deathless-duel-2', JSON.stringify(save)); } catch { } }, buzz = p => { try { navigator.vibrate?.(p); } catch { } };

/* ---------- stage ---------- */
let renderer; try { renderer = new T.WebGLRenderer({ canvas: $('stage'), antialias: true, powerPreference: 'high-performance' }); } catch { $('lead').textContent = 'This needs a browser with 3D graphics turned on.'; throw Error('no WebGL'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; let ratio = Math.min(devicePixelRatio || 1, 1.6), W = 1, H = 1, low = false;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .08, 400), close = new T.PerspectiveCamera(20, 4, .05, 400), world = new World(scene), scenery = scene.children.filter(o => !o.isLight && o !== world.key.target), foe = new Fighter(scene, false), me = new Fighter(scene, true); world.go(1, true); foe.phase(1);
const GLOW = world.glow, ink = $('ink'), g = ink.getContext('2d');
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
const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, q = 20 + 9 * Math.sin(a * 3 + 1) + 5 * Math.sin(a * 7); x.lineTo(32 + Math.cos(a) * q, 32 + Math.sin(a) * q); } x.fill(); return new T.CanvasTexture(c); })();
// Things thrown by a hit: dust that hangs, ink that falls.
const fling = (tex, col, p, v, size, len, grow, fall, alpha = 1) => { const m = new T.Sprite(new T.SpriteMaterial({ map: tex, color: col, transparent: true, depthWrite: false, opacity: alpha })), o = p.clone(); m.material.rotation = Math.random() * 6; scene.add(m); fx.push({ m, t: 0, len, f: k => { const t = k * len, e = fall ? t : len * .3 * out3(k); m.position.set(o.x + v.x * e, Math.max(.03, o.y + v.y * e - fall * t * t), o.z + v.z * e); m.scale.setScalar(size * (1 + grow * out3(k)) * (fall ? 1 - k * .7 : 1)); m.material.opacity = alpha * (1 - k); } }); };
const dust = (p, n, v, dx = 0, dz = 0) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; fling(GLOW, world.scene.fog.color.clone().lerp(PAPER, .55), p, V(Math.cos(a) * v + dx, .5 + Math.random() * .7, Math.sin(a) * v * .8 + dz), .35 + Math.random() * .3, .7 + Math.random() * .5, 1.8, 0, .24); } };
const splash = (p, n, dx, dy) => { for (let i = 0; i < n; i++) fling(blob, i % 4 ? '#170c14' : '#c81e12', p, V(dx * 2.6 + (Math.random() - .5) * 4, dy * 2 + 1.2 + Math.random() * 2.6, Math.random() * 2), .06 + Math.random() * .16, .45 + Math.random() * .3, .3, 5.5); };
const slashGeo = (() => { const s = new T.Shape(); s.moveTo(-1, 0); s.quadraticCurveTo(0, .1, 1, 0); s.quadraticCurveTo(0, -.1, -1, 0); return new T.ShapeGeometry(s, 16); })();
const slash = (p, ang, len, col, wide = 1) => { const m = new T.Mesh(slashGeo, add(col)); m.position.copy(p); m.lookAt(cam.position); m.rotateZ(ang); m.renderOrder = 5; m.material.depthTest = false; scene.add(m); fx.push({ m, t: 0, len: .24, f: k => { m.scale.set(len * (.4 + .6 * out3(k)), wide * (1 - k), 1); } }); };
class Trail { constructor(life) { this.life = life; this.n = 64; this.q = []; const geo = this.geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(this.n * 6), 3)); geo.setAttribute('a', new T.BufferAttribute(new Float32Array(this.n * 2), 1)); const ix = []; for (let i = 0; i < this.n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); geo.setIndex(ix); this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { c: { value: new T.Color('#fff') } }, vertexShader: 'attribute float a;varying float v,e;void main(){v=a;e=mod(float(gl_VertexID),2.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;varying float v,e;void main(){float k=smoothstep(0.,.35,v)*smoothstep(.0,.55,e-(1.-v)*.6);if(k<.12)discard;gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.75,.95,e)),k*.9);\n#include <colorspace_fragment>\n}' }); this.m = new T.Mesh(geo, this.mat); this.m.frustumCulled = false; scene.add(this.m); }
  push(a, b, t) { this.q.push([a, b, t]); if (this.q.length > this.n) this.q.shift(); }
  draw(t) { while (this.q.length && t - this.q[0][2] > this.life) this.q.shift(); const p = this.geo.attributes.position, a = this.geo.attributes.a, L = this.q.length; this.m.visible = L > 2; for (let i = 0; i < this.n; i++) { const s = this.q[Math.min(i, L - 1)]; if (!s) break; p.setXYZ(i * 2, ...s[0]); p.setXYZ(i * 2 + 1, ...s[1]); const v = L > 1 ? Math.min(i, L - 1) / (L - 1) : 0; a.setX(i * 2, v); a.setX(i * 2 + 1, v); } p.needsUpdate = a.needsUpdate = true; } }
const foeTrail = new Trail(.13), myTrail = new Trail(.21);
// His seal, painted in the air
const sealG = new T.Group(); scene.add(sealG); const sealM = [add('#ff3a14'), add('#ffd27a'), add('#ff5a1c', .35)]; let sealShape = 0, sealTubes = [], halo = new T.Mesh(new T.RingGeometry(.74, .79, 48), sealM[2]); sealG.add(halo); sealG.visible = false;
function setSeal(s) { if (s === sealShape) return; sealShape = s; sealTubes.forEach(m => { sealG.remove(m); m.geometry.dispose(); }); const pts = Array.from({ length: 48 }, (_, i) => { const [x, y] = along(SHAPE[s], i / 47); return V((x - .5) * 1.05, (.5 - y) * 1.05, 0); }), c = new T.CatmullRomCurve3(pts, false, 'catmullrom', .1); sealTubes = [[.05, 0], [.02, 1], [.1, 2]].map(([r, i]) => { const m = new T.Mesh(new T.TubeGeometry(c, 90, r, 6), sealM[i]); sealG.add(m); return m; }); }

/* ---------- one fight ---------- */
let R = null, S = null, running = false, pausedAt = false, lastStamp = 0, cutin = null;
const blank = practice => ({ now: 0, vt: 0, lag: 0, freeze: 0, rate: 1, phase: 1, practice, step: 0, plans: [], old: [], learned: Array(11).fill(0), foeState: 'up', foeFrom: FOE.guard, foeAt: -9, foePose: FOE.guard, rest: 2, restAt: 0, meRest: 0, act: null, minePose: ME.idle, recoil: 0, recoilX: 1, recoilUp: 0, jolt: 0, shake: 0, punch: 0, hurt: 0, guarding: false, meBroken: 0, face: 'focus', faceTill: 0, mySwing: 0, streak: 0, side: 0, sideTill: 0, sealHit: 0, toPhase: 0, whirlAt: -9, kx: 0, ky: 0, cuts: 0, swingDir: null, place: 0, ang: 0, face3: 0, flank: 0, stepAt: -9, steps: 0, drive: 0, driveTo: 0, push: 0, pushV: 0, mePush: 0, reel: 0, roll: 0, slowTill: 0, foeBar: 1, quiet: 0, variant: 0, stats: { perfect: 0, good: 0, pevade: 0, evade: 0, guard: 0, hit: 0, seals: 0, counter: 0, err: [], flicks: 0, speeds: [], finishers: 0, steps: 0, sides: 0, by: [] }, openTill: 0 });
S = blank(false);
const LINES = {
  start: ['You came alone? Good. Less sweeping.', 'Another grave. I will make it a nice one.', 'Do not blink.'], hit: ['Slow.', 'That was the easy one.', 'Your scarf moved faster than you.', 'Ha! Again.', 'Feet. Mind your feet.'], perfect: ['Oh?', 'Good.', 'You were listening.', 'Do that again.'], seal: ['You can read my hand?', 'Nobody breaks that one!'], paint: ['Read this.', 'Cut it. If you can.'], evade: ['Stand still.', 'Dancing?'], guard: ['Hiding will not save you.'], open: ['Tch.', 'My knees...', 'Not yet!'], back: ['You hesitated.', 'Mercy? How rude.'], two: ['That hat was a gift.'], three: ['Fine. No more games.'], win: ['Heh. Finally.'], lose: ['Come back tomorrow.', 'I will keep your sword warm.'], practice: ['Go on. I will stand here.', 'Take your time. I have all night.'], idle: ['Well?', 'Your turn.', 'Boring.']
};
let talkT = 0; function talk(k, force) { if (!force && S.now < talkT) return; talkT = S.now + 4.2; const e = $('talk'); e.textContent = pick(LINES[k]); e.getAnimations().forEach(a => a.cancel()); e.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none', offset: .07 }, { opacity: 1, offset: .85 }, { opacity: 0 }], { duration: 2300 }); if (!force || k !== 'win') for (let i = 0, n = 4 + e.textContent.length / 6 | 0; i < n; i++) tone(95 + Math.random() * 55, .07, .1, 'sawtooth', 85, i * .075); }
function say(big, small = '', len = 750) { const e = $('say'); e.textContent = big; if (small) { const m = document.createElement('small'); m.textContent = small; e.append(m); } e.getAnimations().forEach(a => a.cancel()); e.animate([{ opacity: 1, transform: still ? 'none' : 'scale(1.25) rotate(-3deg)' }, { opacity: 1, transform: 'rotate(-2deg)', offset: .12 }, { opacity: 1, offset: .78 }, { opacity: 0 }], { duration: len, easing: 'ease-out' }); }
const face = (n, len = .7) => { S.face = n; S.faceTill = S.now + len; }, ms = v => Math.round(Math.abs(v) * 1000) + ' ms', freeze = x => { if (!still) S.freeze = Math.max(S.freeze, x); }, plan = id => S.plans.find(p => p.id === id) || S.old.find(p => p.id === id);
const act = keys => { S.act = { from: S.minePose, t: S.vt, keys }; }, // A point in the fight's own frame: z runs from him to you, wherever you both are.
  at = (x, y, z, a = S.ang) => { const c = Math.cos(a), n = Math.sin(a), d = S.drive * .9; return V(x * c + (z - d) * n, y, -x * n + (z - d) * c); }, clash = () => at(.08, 1.32 + (S.minePose.h[1] - 1.1) * .5, 1.28), showCut = (who, len = .75) => { if (!still) cutin = { who, t: 0, len }; };

/* ---------- impact ---------- */
// 0 a quick cut, 1 a strong one, 2 the opening blow, 3 the one that ends the exchange.
const STOP = [.045, .07, .11, .16], QUAKE = [.5, .7, .95, 1.35], THROW = [1.1, 1.7, 2.6, 5.2], BUZZ = [22, 34, [50, 20, 25], [80, 25, 50]];
let hitFrame = null, lastFlash = -9;
// Drawings of pure ink and paper, held while everything stops: one for a great blow, two for the
// last one. Spaced so that the picture never flashes more than three times in a second.
function frameHit(p, ang, level) {
  const q = p.clone().project(cam), wall = performance.now() / 1000, big = level > 1 && save.flash && wall - lastFlash > (level > 2 ? .8 : 1.1); if (big) lastFlash = wall; const R = Math.hypot(W, H), n = [16, 24, 46, 64][level];
  hitFrame = { t: 0, big, level, a: ang, x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * H, len: [.09, .12, .2, .26][level], rays: Array.from({ length: n }, (_, i) => [(i + Math.random() * .8) / n * TAU, R * (.2 + Math.random() * .22 + (3 - level) * .05), .004 + Math.random() * (.008 + level * .004)]) };
}
function heavy(level, p, ang) {
  const s = S, cx = Math.cos(ang), cy = Math.sin(ang); freeze(STOP[level]); s.shake = Math.max(s.shake, QUAKE[level]); s.punch = Math.max(s.punch, [.3, .5, .85, 1.25][level]); s.pushV = Math.max(s.pushV, THROW[level]); s.driveTo = Math.min(.8, s.driveTo + [.07, .1, .16, .3][level]); s.reel = Math.max(s.reel, [0, .25, .55, 1][level]);
  s.kx += cx * (.04 + level * .035); s.ky += cy * (.04 + level * .035); s.roll += cx * (.006 + level * .009); buzz(BUZZ[level]); splash(p, [2, 4, 8, 14][level], cx, cy); if (level > 1) dust(at(0, .1, 0), level * 5, 2.4 + level); frameHit(p, ang, level);
}
const INKC = new T.Color('#170c14'), PAPER = new T.Color('#fff1d8'), LINEC = inked.line.value.clone();
// Before the scene is drawn: is this moment a drawing? Afterwards everything is put back.
function inkOn() { const h = hitFrame, on = h && h.big && h.t < (h.level > 2 ? .1 : .055); inked.on.value = on ? 1 : 0; if (on !== scenery.off) { scenery.off = on; scenery.forEach(o => { o.visible = !on; }); } if (!on) { scene.background = null; inked.line.value.copy(LINEC); return; } const flip = h.level < 3 || h.t >= .05; scene.background = flip ? INKC : PAPER; inked.lit.value.copy(PAPER); inked.dark.value.copy(INKC); inked.line.value.copy(flip ? PAPER : INKC); }
function drawHit(dt) {
  const h = hitFrame; if (!h) return; const k = h.t / h.len, dark = h.big && h.level > 2 && h.t < .05, D = Math.hypot(W, H); g.fillStyle = dark ? '#170c14' : '#fff1d8'; g.globalAlpha = h.big && h.t < .1 ? 1 : (.55 + h.level * .1) * (1 - k) * (save.flash ? 1 : .6);
  for (const [a, from, w] of h.rays) { const near = from * (1 + k * .5), x = Math.cos(a), y = Math.sin(a), o = w * D; g.beginPath(); g.moveTo(h.x + x * near, h.y + y * near); g.lineTo(h.x + x * D - y * o, h.y + y * D + x * o); g.lineTo(h.x + x * D + y * o, h.y + y * D - x * o); g.fill(); }
  // The cut itself, torn across the whole picture.
  if (h.level > 1) { const x = Math.cos(h.a), y = -Math.sin(h.a), L = D * (h.level > 2 ? 1 : .5), w = Math.min(W, H) * (h.level > 2 ? .042 : .024) * (1 - k) ** 1.6; for (const [c, m] of [['#e2341e', 1.9], ['#ffffff', .8]]) { g.fillStyle = c; g.globalAlpha = 1 - k * k; g.beginPath(); g.moveTo(h.x - x * L, h.y - y * L); g.lineTo(h.x - y * w * m, h.y + x * w * m); g.lineTo(h.x + x * L, h.y + y * L); g.lineTo(h.x + y * w * m, h.y - x * w * m); g.fill(); } }
  g.globalAlpha = 1; h.t += dt; if (h.t >= h.len) hitFrame = null;
}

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
  const base = copy(S.meBroken ? ME.kneel : S.guarding ? ME.block : S.menu ? ME.title : S.meRest ? ME.low : ME.idle), a = S.act; base.p[1] += Math.sin(t * 2.6) * .01; base.h[1] += Math.sin(t * 2.6 + .5) * .014; if (!a) return base; if (a.f) { const q = a.f(t - a.t, base); if (q) return q; S.act = null; return base; }
  let u = t - a.t, from = a.from; for (const [len, q, ease] of a.keys) { const to = q || base; if (u < len) return lerp(from, to, (ease || out3)(clamp(u / len))); u -= len; from = to; } S.act = null; return base;
}
// One flick, performed. It answers on the next frame from wherever the blade already is, passes
// through him exactly when the rules say it lands, and carries on into the next one.
function strike(kind, m, d, link, tier) {
  const from = S.minePose, power = (tier - 1) / 4;
  if (kind === 3) { const [w, c, e] = cutAt(m.a, 0, 5); act([[d * .32, w], [d * .22, c, u => u ** 1.6], [d * .1, e], [d * .36, ME.passed, u => u ** 2.2], [.5, ME.passed], [.45, ME.sheathe, io], [9, ME.sheathe]]); return; }
  // A flick back along the last cut continues it. The same way again, a finisher or a spin comes round in a full circle.
  const a = m.spin ? (m.a > 0 ? 0 : Math.PI) : m.a, prev = S.swingDir, again = prev !== null && S.act && Math.cos(prev - a) > .3, round = m.spin || link > 4 || again, c = Math.cos(a), flat = Math.abs(c) > .55, start = m.spin ? 1.9 - TAU * 1.5 : round ? 1.9 - TAU : -1.9, v = -start * 2.1 / d, blend = Math.min(.05, d * .45), rest = .24 + tier * .05, hop = link > 4 && !flat ? .62 : link > 4 ? .36 : 0; S.swingDir = a;
  S.act = { t: S.vt, f: (u, base) => {
    const th = u < d ? start * (1 - (u / d) ** 2.1) : 1.9 * (1 - Math.exp(-v * (u - d) / 1.9)) + Math.min(.3, (u - d) * .4), turn = round && flat && u < d ? Math.sign(c) * TAU * (u / d) ** 2.1 * (m.spin ? 1.5 : 1) : 0;
    let q = arc(a, th, link, power, turn - (m.spin && u < d ? Math.sign(c) * Math.PI : 0)); if (hop && u < d) { const up = Math.sin(Math.PI * u / d) * hop; q.p[1] += up; q.l[2] += up * .9; q.r[2] += up * 1.2; }
    // After the hit she hangs, light, before coming down.
    if (u > d) { const f = Math.sin(Math.PI * clamp((u - d) / (rest + .3))) * (.05 + tier * .025); q.p[1] += f; q.l[2] += f * .5; q.r[2] += f * 1.5; }
    if (u < blend) q = lerp(from, q, io(u / blend)); const out = (u - d - rest) / .5; if (out >= 1) return null; return out > 0 ? lerp(q, base, io(out)) : q;
  } };
}

/* ---------- what happened, told and shown ---------- */
function attempt([, dir, verdict, id, err, busy, shape, isCut, angle, speed, step]) {
  const p = plan(id), st = S.stats;
  if (step) { st.steps++; if (p && verdict === 0) p.done = 1; if (verdict === 2) say('Too early', ms(err) + ' too soon', 800); else if (verdict === 1) say(p && [3, 9].includes(p.f) ? 'Too wide' : 'Into the blade', p && [3, 9].includes(p.f) ? 'Flick ' + DIR[ANSWER[p.f]] : 'Step the other way', 900); return; }
  st.flicks++; if (isCut) st.speeds.push(speed); if (isCut) { S.kx += Math.cos(angle) * .02; S.ky += Math.sin(angle) * .02; }
  if (p && p.sigil && (verdict === 8 || verdict === 0)) { const n = verdict ? err : 4; strike(0, { a: angle }, .07, n, n); S.mySwing = S.vt + .3; myTrail.mat.uniforms.c.value.set(HEAT[n]); sfx.link(n); sfx.hit(n > 3 ? 1 : 0); buzz(24); if (!verdict) p.done = 1; const c = sealG.position.clone(); slash(c, angle, 1 + n * .2, '#fff', 1.3); sparks(c, 10 + n * 4, '#ff8a3a', 4); sealG.scale.multiplyScalar(1.18); S.shake = Math.max(S.shake, .25); return; }
  if (verdict === 6 || !p || shape !== LINE) return;
  const ev = EVADE[p.f].includes(dir); if (verdict === 0) p.done = 1;
  if (verdict !== 5) { S.swingDir = null; S.freeze = 0; if (ev && err <= 0) { act([[.08, ME.evade[dir]], [.2, ME.evade[dir]], [.26, null, io]]); S.jolt = 1; } else { const k = ME.deflect[dir][S.variant++ % 2]; act([[.035, k], [.17, k], [.26, null, io]]); } sfx.swing(900); }
  if (verdict === 2) say('Too early', ms(err) + ' too soon', 800);
}
function happened(r) {
  const [type, time, pt, res, why, aid, err, busy, kind, dir, chain, , sat] = r, s = S, st = s.stats, sigil = r[24], hit = r[26];
  if (type === 1) { const p = { id: r[13], f: r[14], feint: r[15], as: r[16], start: r[17], at: r[18], i: r[19], n: r[20], sigil }; if (!p.i) { s.old = s.plans; s.plans = []; s.foeState = 'up'; if (p.f === SEAL) talk('paint'); } s.plans.push(p); return; }
  if (type === 0) {
    if (pt === 0) {
      const p = plan(aid), f = p ? p.f : 0, c = clash(); if (p) { p.done = 1; if (res !== 5) s.learned[f]++; } s.recoilX = [1, 5, 7, 9].includes(f) ? 1 : [2, 6].includes(f) ? -1 : pick([-1, 1]) * .5; s.recoilUp = f === 3 ? -.3 : 1;
      if (res === 0 || res === 2) s.openTill = s.now + .85;
      if (f === SEAL && res < 2) { st.seals++; st.perfect++; sfx.shatter(); s.recoil = 1.3; heavy(3, sealG.position, .6); sealG.visible = false; const q = sealG.position.clone(); sparks(q, 60, '#ff8a3a', 6); burst(q, 3, '#ffd27a', .26); shock(q, 2.2, '#ff5a1c'); say(res ? 'Seal smashed' : 'Seal broken', '', 900); face('grin', 1); talk('seal'); showCut('me'); }
      else if (res === 0) { st.perfect++; s.streak++; st.err.push(err); sfx.perfect(); s.recoil = 1.15; heavy(2, c, s.recoilX > 0 ? .5 : 2.6); sparks(c, 46, '#fff0b0', 5); burst(c, 1.9, '#fff'); burst(c, 1.1, '#ffb52e', .24); shock(c, .9, '#ffe2a0'); say('Perfect', s.streak > 1 ? s.streak + ' in a row' : '', 520); face('focus', .4); if (s.streak % 4 === 0) { showCut('me'); face('grin', 1); } if (Math.random() < .35) talk('perfect'); }
      else if (res === 1) { st.good++; st.err.push(err); sfx.good(); buzz(26); freeze(.06); s.shake = Math.max(s.shake, .55); s.pushV = Math.max(s.pushV, .8); s.recoil = .6; frameHit(c, 0, 0); sparks(c, 18, '#ffc23d', 3.2); burst(c, .8, '#fff1d8', .12); say(s.now - s.whirlAt < .6 ? 'Whirl' : 'Deflected', err ? ms(err) + (err < 0 ? ' early' : ' late') : '', 550); }
      else if (res === 2) { st.pevade++; st.err.push(err); tone(880, .5, .12, 'sine', 1320); sfx.gust(.5); buzz(18); s.punch = .7; if (s.flank && !still) s.slowTill = s.total + .4; say('Perfect evade', s.flank ? 'He is wide open' : '', 600); face('grin', .6); talk('evade'); }
      else if (res === 3) { st.evade++; say('Evaded', s.flank ? 'Cut his side' : '', 500); }
      else if (res === 4) { st.guard++; s.streak = 0; sfx.guard(); buzz(34); freeze(.05); s.shake = .7; s.mePush = .22; sparks(c, 7, '#c9b9ae', 2.4); act([[.04, P({ ...ME.block, p: [0, .8, -.2] })], [.26, null, io]]); if (st.guard % 3 === 0) talk('guard'); }
      else { st.hit++; st.by.push(['overhead', 'right slash', 'left slash', 'sweep', 'thrust', 'falling right', 'falling left', 'rising', 'leap', 'draw cut', 'seal'][f] + [, '', ' (early)', ' (late)', ' (wrong way)', '', ' (busy)'][why]); s.streak = 0; s.hurt = 1; s.shake = 1.4; s.mePush = .5; s.driveTo *= .4; sfx.hurt(); buzz([90, 30, 60]); freeze(.13); act([[.06, ME.hit], [.16, ME.hit], [.34, null, io]]); face('hurt', .8); const q = at(-.1, 1.15, 2.1); frameHit(q, 0, 1); splash(q, 7, 0, .4); sparks(q, 16, '#ff3a1c', 3.4); slash(q, [0, .1, -.1, .2, 1.4, .8, -.8, -.8, 1.5, 0, .4][f], 1.1, '#ff5a3c', 1.4); if (f === SEAL) sealG.visible = false; if (Math.random() < .55) talk('hit');
        const go = !p ? '' : p.sigil ? 'Cut the seal four times' : 'Flick ' + DIR[ANSWER[f]]; say(...({ 1: ['Hit', go], 2: ['Too early', go + ', a little later'], 3: ['Too late', go + ', a little sooner'], 4: ['Wrong way', go], 5: ['Guard cannot stop that', go], 6: [{ 1: 'Caught mid-swing', 2: 'Still stepping', 3: 'Your guard is broken' }[busy] || 'Not ready', ''] })[why] || ['Hit', go], 1100); }
    } else if (pt === 1) {
      // Hit-stop never holds back a new flick.
      s.freeze = 0; const d = Math.max(.05, sat - s.vt), tier = r[27], link = r[55], m = { spin: r[31] === 1, a: r[32] }, fin = link > 4 || kind === 3;
      if (kind === 3) s.openTill = 0; s.cuts = link; s.mySwing = s.vt + d + .22; myTrail.mat.uniforms.c.value.set(HEAT[kind ? Math.max(3, tier) : tier]); sfx.link(kind === 3 ? 5 : link, tier > link); if (fin) sfx.breath(d); else sfx.swing(700 + link * 60); face(fin || kind ? 'shout' : 'focus', d + .3); strike(kind, m, d, link, tier); if (m.spin) s.whirlAt = s.now;
      if (fin && kind) world.dim = .35 + d; if (kind === 3) { s.side = 1; s.sideTill = s.now + d + 1; showCut('me', .35); } if (s.practice) practiceFlick(link, m.spin);
    }
    else if (pt === 6) {
      const D = r[57]; s.stepAt = s.vt; s.freeze = 0; s.swingDir = null; buzz(12); sfx.step();
      if (D > 2) { const w = D === RIGHT ? 1 : -1, same = Math.sign(s.place) === w ? 1 - Math.min(.95, Math.abs(s.place) / .92) : 1; s.place += w * .66 * same; act([[.06, ME.step[D]], [.17, ME.step[D], io], [.34, null, io]]); const q = at(0, .08, 2.35); dust(q, 5, .5, -w * 1.6 * Math.cos(s.ang), w * 1.6 * Math.sin(s.ang)); }
      else act([[.08, ME.evade[D]], [.2, ME.evade[D]], [.3, null, io]]);
      if (s.practice) practiceFlick(0, false, D);
    }
    else if (pt === 3) act([[.06, ME.hit], [.3, null, io]]);
    else if (pt === 4) { s.meBroken = s.now + 1.2; sfx.broken(); say('Your guard broke', 'Cut his blade, do not hide', 1300); buzz([80, 40, 80]); face('hurt', 1.2); }
    return;
  }
  if (type === 2) {
    const c = at(0, 1.2, .3), soft = r[21] <= 0, side = r[56] !== 0; if (kind === 3) return; const tier = r[27], link = r[55], spin = r[31] === 1, a = spin ? (r[32] > 0 ? 0 : Math.PI) : r[32], fin = link > 4, cx = Math.cos(a), cy = Math.sin(a);
    s.recoilX = cx || 1; s.recoilUp = cy; if (spin) shock(at(0, 1.1, 1), 1.6, '#bfe6ff', true);
    if (side) st.sides++; if (fin) st.finishers++;
    if (soft && !s.practice) { sfx.blocked(fin ? 2 : tier > 2 ? 1 : 0); buzz(16); const q = clash(); sparks(q, 12 + tier * 3, '#fff0c8', 4); burst(q, .6 + tier * .14, '#fff1d8', .1); s.recoil = Math.max(s.recoil, .4 + tier * .1); s.pushV = Math.max(s.pushV, .5 + tier * .15); s.shake = Math.max(s.shake, .4); freeze(fin ? .08 : .03); return; }
    const level = fin ? 3 : (kind || side) && link < 2 ? 2 : kind || side || tier > 2 ? 1 : 0, hot = HEAT[Math.min(5, kind || side ? Math.max(3, tier) : tier)];
    sfx.hit(level); heavy(level, c, a); flash.foe.value = save.flash ? [.5, .6, .8, 1][level] : .25; s.recoil = Math.max(s.recoil, .95 + tier * .1); slash(c.clone().add(at(cx * .1, cy * .1, .2).sub(at(0, 0, 0))), a, 1.4 + tier * .32 + level * .3, hot, 1.4 + tier * .34); sparks(c, 12 + tier * 6, '#ff5a3c', 4.2 + tier * .5);
    if (level > 1) { shock(at(0, .04, .3), 1.4 + level * .7, hot, true); burst(c, 1.2 + level * .6, '#ffe2a0', .2); } if (fin) { if (kind) { world.strike(); say('Finisher', '', 650); } else if (side) say('From the side', '', 600); } else if (side && link < 2) say('Open side', '', 450);
    if (kind && link < 2) st.counter++; return;
  }
  const f = state => { s.foeFrom = s.foePose; s.foeAt = s.vt; s.foeState = state; s.plans = []; sealG.visible = false; };
  if (type === 3) { f('up'); s.recoil = 1.2; say('Interrupted', '', 600); } else if (type === 4) { f('broken'); sfx.broken(); heavy(3, at(0, 1.2, .3), -.4); say('He is open', 'One flick ends it', 2000); talk('open', 1); } else if (type === 5) { f('up'); talk('back', 1); }
  else if (type === 6) { killAt(); s.nextPhase = Math.min(3, s.phase + 1); s.toPhase = s.now + 1.45; } else if (type === 7 || type === 8) end(type === 7);
}
function killAt() { const s = S; s.foeFrom = s.foePose; s.foeAt = s.vt + .3; s.foeState = 'dead'; s.plans = []; sfx.death(); const c = at(0, 1.15, .1); lastFlash = -9; heavy(3, c, -.35); buzz([120, 30, 90]); freeze(.24); flash.foe.value = save.flash ? 1 : .3; slash(c, -.35, 4.6, '#fff', 3); slash(c, -.35, 3.6, '#ff4a24', 6); sparks(c, 60, '#ff5a3c', 6); world.strike(); }
function nextPhase() { const s = S; s.toPhase = 0; s.phase = s.nextPhase; world.go(s.phase); foe.phase(s.phase); A.setMood(s.phase); A.rain(s.phase === 2); s.foeFrom = FOE.down; s.foeAt = s.vt; s.foeState = 'up'; s.rest = s.phase === 2 ? 2 : 3; s.act = null; s.side = 0; $('phase').textContent = s.phase + ' of 3'; say(s.phase === 2 ? 'He gets up' : 'He will not die', '', 1300); talk(s.phase === 2 ? 'two' : 'three', 1); if (s.phase === 2) { flyHat(); sfx.thunder(); world.strike(); } showCut('foe', 1); sfx.drum(); sfx.drum(.35); }
let hatFly = null; function flyHat() { const h = foe.hat.clone(); h.visible = true; h.position.copy(at(.2, 1.7, .1)); scene.add(h); hatFly = { h, v: V(1.6, 3.4, -1.2) }; }

/* ---------- practice ---------- */
const STEPS = [
  { text: 'Flick any way to cut', pts: SHAPE[LINE], size: .8, ok: n => n > 0 },
  { text: 'Keep flicking, back and forth', pts: SHAPE[ZIG], size: 1, ok: n => n > 2 },
  { text: 'Five quick flicks. The fifth is a finisher', pts: SHAPE[ZIG], size: 1.2, ok: n => n > 4 },
  { text: 'Draw a loop to spin', pts: ring, size: 1.1, ok: (n, spin) => spin },
  { text: '', feet: true, pts: [[.5, .5], [.95, .5], [.05, .5], [.5, .5]], size: .7, ok: (n, spin, step) => step > 2 && ++S.steps > 2 }];
const coarse = matchMedia('(pointer: coarse)').matches, HAND = () => save.swap ? 'Right' : 'Left', stepText = () => coarse ? HAND() + ' thumb: flick sideways to step' : 'Press A or D to step';
function practiceFlick(n, spin, step = 0) { const s = S; if (s.stepDone || !STEPS[s.step]) return; if (STEPS[s.step].ok(n, spin, step)) { s.stepDone = s.now + 1; tone(660, .3, .12, 'triangle'); tone(990, .4, .1, 'triangle', 990, .09); } }

/* ---------- brush: your stroke, the guides ---------- */
const brush = {
  live: new Map(), old: [],
  down(id, x, y, feet) { const p = [[x, y, performance.now()]]; p.feet = feet; this.live.set(id, p); }, move(id, x, y) { const p = this.live.get(id); if (!p) return; const q = p.at(-1); if (Math.hypot(x - q[0], y - q[1]) > 2) p.push([x, y, performance.now()]); }, up(id) { const p = this.live.get(id); this.live.delete(id); if (p && p.length > 1) this.old.push(p); },
  // The finger's own blade: a tapering streak that is gone in a moment.
  edge(p, w, now) { const n = p.length; let i = n; while (i > 0 && now - p[i - 1][2] < 170) i--; const q = p.slice(i); if (q.length < 2) return false; const N = q.map((a, k) => { const b = q[Math.max(0, k - 1)], c = q[Math.min(q.length - 1, k + 1)], x = c[0] - b[0], y = c[1] - b[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; }); for (const [col, m] of p.feet ? [['#8fd0ff66', 3], ['#e6f6ff', 1.2]] : [[HEAT[Math.max(1, S.cuts)] + '66', 2.1], ['#ffffff', 1]]) { g.fillStyle = col; g.beginPath(); const at = (k, s) => { const u = k / (q.length - 1), h = w * m * u * (1 - (now - q[k][2]) / 170) * s; return [q[k][0] + N[k][0] * h, q[k][1] + N[k][1] * h]; }; q.forEach((_, k) => k ? g.lineTo(...at(k, 1)) : g.moveTo(...at(k, 1))); for (let k = q.length - 1; k >= 0; k--) g.lineTo(...at(k, -1)); g.fill(); } return true; },
  stroke(pts, w, col, tail) { g.strokeStyle = g.fillStyle = col; g.lineCap = g.lineJoin = 'round'; for (let i = 1; i < pts.length; i++) { const u = i / pts.length, v = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); g.lineWidth = w * (tail ? .25 + u * .75 : Math.sin(.35 + u * 2.6) * .9 + .15) * clamp(1.25 - v / 90, .45, 1.2); g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke(); } },
  guide(pts, x, y, r, t, label, col = '#fff1d8') { const M = q => [x + (q[0] - .5) * r, y + (q[1] - .5) * r]; g.lineCap = g.lineJoin = 'round'; for (const [c, w] of [['#170c14aa', .13], [col + '66', .075]]) { g.strokeStyle = c; g.lineWidth = r * w; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(...M(q)) : g.moveTo(...M(q))); g.stroke(); } const u = io(clamp((t % 1.25) / .85)), tr = Array.from({ length: 16 }, (_, i) => M(along(pts, Math.max(0, u - (15 - i) * .022)))); this.stroke(tr, r * .13, col, true); const h = tr.at(-1); g.fillStyle = '#fff'; g.beginPath(); g.arc(h[0], h[1], r * .085, 0, 7); g.fill(); $('coach').textContent = label; },
  draw(dt, now) {
    g.clearRect(0, 0, W, H); const m = Math.min(W, H), pn = performance.now(); for (const p of this.live.values()) this.edge(p, m * .02, pn); this.old = this.old.filter(p => this.edge(p, m * .02, pn));
    const s = S, land = W > H, fx0 = land ? W * .2 : W * .22, flipX = x => save.swap ? W - x : x, gx = land ? flipX(W * .8) : W * .5, gy = land ? H * .6 : H * .73, r = m * (land ? .34 : .4); let used = false;
    if (running && s.practice) { const q = STEPS[s.step]; const txt = q && (q.feet ? stepText() : q.text); if (q && !s.stepDone && !this.live.size) { this.guide(q.pts, q.feet ? flipX(fx0) : land ? flipX(W * .72) : gx, q.feet ? H * (land ? .55 : .72) : land ? H * .5 : gy, Math.min(r * q.size, H * .62, W * (q.feet ? .34 : .8)), now * .8, txt, q.feet ? '#8fd0ff' : '#ffc23d'); used = true; } else if (q) { $('coach').textContent = txt; used = true; } }
    else if (running && save.hints && s.foeState === 'up') { const p = s.plans.find(p => !p.done && p.at + .05 > s.now); if (p && s.learned[p.f] < 2 && (!p.feint || s.now > p.at - REVEAL + .05) && (!p.sigil || s.now > p.start + .8)) { this.guide(p.sigil ? SHAPE[ZIG] : lineTo(ANSWER[p.f]), gx, gy, r, now, p.sigil ? 'Cut his seal: four flicks' : p.at - s.now < GLINT + .06 ? 'Now!' : RED.includes(p.f) ? 'Red: flick up, or step aside' : 'Wait for the flash', p.sigil ? '#ff8a4a' : '#fff1d8'); if (!p.sigil) { const d = clamp((p.at - s.now) / .9); g.strokeStyle = '#fff1d8'; g.lineWidth = 4; g.beginPath(); g.arc(gx, gy, r * (.6 + d * .7), 0, 7); g.stroke(); } used = true; } }
    if (running && !used && !s.practice && save.hints && (s.openTill > s.now || s.flank || (s.foeState === 'broken' && !s.side))) { $('coach').textContent = s.foeState === 'broken' ? 'Flick to finish him' : s.flank ? 'His side is open! Cut!' : 'Now! Flick, flick, flick'; used = true; }
    if (!used) $('coach').textContent = '';
    // Where the feet live, for a thumb that has not learned it yet.
    if (running && coarse && save.hints && !s.practice && s.stats.steps < 6) { const x = flipX(land ? W * .12 : W * .16), y = H * (land ? .6 : .8), q = m * .035, sway = Math.sin(now * 2.4) * q * .5; g.strokeStyle = '#8fd0ff99'; g.lineWidth = m * .012; g.lineCap = g.lineJoin = 'round'; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * (q * 1.4 + sway * d), y - q); g.lineTo(x + d * (q * 2.4 + sway * d), y); g.lineTo(x + d * (q * 1.4 + sway * d), y + q); g.stroke(); } }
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
  if (!s.menu) { const a = s.ang * (s.foeState === 'broken' || s.side ? 1 : s.ang > 0 ? .85 : .6), c = Math.cos(a), n = Math.sin(a), d = s.drive * .8; for (const v of [shot.p, shot.a]) { const x = v.x, z = v.z - d; v.x = x * c + z * n; v.z = z * c - x * n; } }
  const u = 1 - Math.exp(-dt * (s.flank ? 9 : k)); eye.lerp(shot.p, u); aim.lerp(shot.a, u); cam.fov += (f - (still ? 0 : s.punch * 8) - cam.fov) * Math.min(1, dt * 26); cam.position.copy(eye); if (!still) { const m = s.shake * s.shake * .06, w = performance.now() / 1000; cam.position.x += (Math.sin(w * 71) + Math.sin(w * 113 + 1)) * .5 * m; cam.position.y += (Math.sin(w * 83 + 2) + Math.sin(w * 127)) * .5 * m; cam.position.x -= s.kx; cam.position.y -= s.ky; } { const e = Math.exp(-dt * 13); s.kx *= e; s.ky *= e; s.roll *= Math.exp(-dt * 9); } cam.lookAt(aim); if (!still) cam.rotateZ(s.roll); cam.updateProjectionMatrix();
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
    const p = s.plans.find(p => !p.done && p.at + .04 > t); s.rate = running && save.hints && p && !s.learned[p.f] && s.foeState === 'up' && (p.sigil ? p.at - t < 1.2 : p.at - t < .3 && p.at > t) ? (p.sigil ? .4 : SLOW) : s.total < s.slowTill ? .35 : 1; s.flank = R._flank();
    for (const p of s.plans) { const d = p.at - t; if (d < GLINT && !p.lit && !p.sigil) { p.lit = 1; sfx.glint(RED.includes(p.f)); foeTrail.mat.uniforms.c.value.set(RED.includes(p.f) ? '#ff3a1c' : s.phase > 2 ? '#ff7a4a' : '#ffe9c4'); } if (p.sigil && !p.lit && t > p.start + .9) { p.lit = 1; sfx.sealed(); } if (d < SWING && !p.swung) { p.swung = 1; sfx.swing(420); } if (p.f === LEAP && !p.up && d < .5) { p.up = 1; sfx.swing(300); } if (p.feint && !p.shown && d < REVEAL) { p.shown = 1; sfx.feint(); } if (!p.end && d < -.45 && p.i === p.n - 1) { p.end = 1; s.rest = Math.random() * 4 | 0; s.meRest = Math.random() < .4; if (Math.random() < .15) talk('idle'); } }
    if (s.meBroken && t > s.meBroken) s.meBroken = 0; if (s.toPhase && t > s.toPhase) nextPhase(); if (s.stepDone && t > s.stepDone) { s.stepDone = 0; if (++s.step >= STEPS.length) { save.practisedSteps = true; keep(); start(false); } }
    for (const [e, f] of bars) e.style.transform = 'scaleX(' + clamp(R[f]()) + ')'; { const v = clamp(R._enemyHealth()); if (s.freeze <= 0 && s.vt > (s.barAt || 0)) s.foeBar += (v - s.foeBar) * Math.min(1, dt * 5); if (v !== s.barV) { s.barV = v; s.barAt = s.vt + .35; } if (v > s.foeBar) s.foeBar = v; $('eg').style.transform = 'scaleX(' + s.foeBar + ')'; } if (s.phase === 2 && Math.random() < dt * .09) { world.strike(); sfx.thunder(); }
  } else if (!pausedAt) s.now += dt; A.music(running);
  if (pausedAt) { requestAnimationFrame(frame); return; } const g2 = S; draw(g2, dt, dt * g2.rate, ts / 1000); requestAnimationFrame(frame);
}
const M4 = new T.Matrix4(), Q = new T.Quaternion(), FWD = V(0, 0, 1), one = V(1, 1, 1);
// Where both of them stand. The picture eases after the rules; nothing here decides anything.
function footing(s, dt, sdt) {
  const calm = !s.flank && s.vt - s.stepAt > .7, near = (a, b, k) => a + (b - a) * (1 - Math.exp(-sdt * k)); if (sdt < .0002) return;
  if (s.foeState === 'broken' || s.foeState === 'dead') s.place = near(s.place, 0, 2.2); else if (calm) s.place -= Math.sign(s.place) * Math.min(Math.abs(s.place), sdt * .3);
  s.ang = near(s.ang, s.place, 13); s.face3 = s.flank ? s.face3 : near(s.face3, s.ang, calm ? 9 : 6.5);
  s.driveTo = Math.max(0, s.driveTo - sdt * (calm && s.vt > s.mySwing + .5 ? .22 : 0)); s.drive = near(s.drive, s.driveTo, 9); s.push += s.pushV * sdt; s.pushV *= Math.exp(-sdt * 11); s.push *= Math.exp(-sdt * 4.5); s.mePush *= Math.exp(-sdt * 5);
  const n = Math.sin(s.ang), c = Math.cos(s.ang), d = s.drive * .9 + s.push; foe.stand(s.face3, 0, -n * d, -c * d); me.stand(s.ang, 2.35 + s.mePush, -n * s.drive * .9, -c * s.drive * .9);
}
function draw(s, dt, gdt, wall) {
  // Hit-stop is only seen: the fight's clock never stops, the picture catches up.
  if (s.freeze > 0) { s.freeze -= dt; s.lag += gdt; } else s.lag = Math.max(0, s.lag - dt * 1.1); const before = s.vt; s.vt = Math.max(s.vt, s.now - s.lag); const t = s.vt, sdt = Math.max(.0001, t - before);
  footing(s, dt, sdt);
  const q = foePose(t); s.foePose = copy(q); s.recoil = Math.max(0, s.recoil - dt * 3); const k = s.recoil * s.recoil; if (s.foeState === 'up') { q.lean -= k * .3; q.yaw += k * .5 * s.recoilX; q.h[0] += k * .3 * s.recoilX; q.h[1] += k * .4 * s.recoilUp; q.b[1] += k * 1.4 * s.recoilUp; q.p[2] -= k * .28; q.hp -= k * .3; if (s.reel > .02 && !s.plans.some(p => t > p.start && t < p.at + .1)) Object.assign(q, lerp(q, FOE.stagger, s.reel * .8)); } s.reel = Math.max(0, s.reel - sdt * 2.6);
  const m = minePose(t); s.minePose = m; const wind = world.gu.wind.value * .8; foe.pose(q, t, sdt > .0002 ? dt : 0, wind); me.pose(m, t, sdt > .0002 ? dt : 0, wind); me.look(s.now < s.faceTill ? s.face : s.menu ? (Math.sin(wall * .7) > .93 ? 'wink' : 'calm') : s.foeState === 'broken' ? 'grin' : 'focus');
  const swing = s.plans.find(p => t > p.at - SWING * 1.1 && t < p.at + .13 && !p.sigil); if (swing) for (let i = 2; i >= 0; i--) { const u = t - sdt * i / 3; foeTrail.push(...foe.blade(foePose(u)), u); } foeTrail.draw(t); if (t < s.mySwing && s.act) { const a = s.act; for (let i = 6; i >= 0; i--) { const u = t - sdt * i / 7; if (u > a.t) { myTrail.push(...me.blade(minePose(u)), u); s.act = a; } } } myTrail.draw(t);
  // his tell: always the same time before contact, so it can be learned
  const lit = s.plans.find(p => !p.sigil && p.at - s.now < GLINT && p.at - s.now > GLINT - .22); glint.visible = !!lit; if (lit) { const u = (GLINT - lit.at + s.now) / .22, red = RED.includes(lit.f); glint.position.copy(foe.tip).lerp(foe.hilt, lit.f === DRAWN ? 1 : 0); glint.material.color.set(red ? '#ff2a10' : '#fff'); glint.scale.setScalar((red ? 2.2 : 1.25) * Math.sin(u * 3.1)); glint.material.rotation = u; }
  const sl = s.plans.find(p => p.sigil && s.now > p.start + .15 && s.now < p.at + .08); if (sl && !(sl.done && s.now < sl.at)) { setSeal(sl.sigil); sealG.visible = true; const u = clamp((s.now - sl.start - .15) / .75), fly = clamp((s.now - sl.at + .16) / .2) ** 2; sealTubes.forEach(x => x.geometry.setDrawRange(0, (90 * u | 0) * 36)); sealG.position.copy(at(0, 1.62, .85 + fly * 1.4, s.face3)); sealG.rotation.y = s.face3; sealG.scale.setScalar((1 + (u >= 1 ? Math.sin(wall * 8) * .03 : 0)) * (1 + fly * .4)); halo.visible = u >= 1; halo.rotation.z = wall; } else if (sl) { sealG.scale.multiplyScalar(.93); sealM[0].color.set('#ffc23d'); } else { sealG.visible = false; sealM[0].color.set('#ff3a14'); }
  mark.visible = s.foeState === 'broken' && !s.side; if (mark.visible) { mark.position.copy(at(.05, 1.02, .35)).addScaledVector(at(0, 0, 0).sub(at(0, 0, 1)), s.push); mark.scale.setScalar(.6 + Math.sin(wall * 9) * .14); mark.material.rotation = wall; }
  for (let i = 0; i < SPARKS; i++) { const p = sp[i]; if (p.t < p.life) { p.t += dt; p.v.y -= 9 * dt; p.p.addScaledVector(p.v, dt); const l = p.v.length(); Q.setFromUnitVectors(FWD, p.v.clone().divideScalar(l)); const a = 1 - p.t / p.life; one.set(a * 1.5, a * 1.5, l * .035 * a + .01); M4.compose(p.p, Q, one); } else M4.makeScale(0, 0, 0); spm.setMatrixAt(i, M4); } spm.instanceMatrix.needsUpdate = true;
  for (let i = fx.length; i--;) { const f = fx[i]; f.t += dt; if (f.t >= f.len) { scene.remove(f.m); f.m.material.dispose(); if (f.m.geometry !== slashGeo && !f.m.isSprite) f.m.geometry.dispose(); fx.splice(i, 1); } else f.f(f.t / f.len); }
  if (hatFly) { hatFly.v.y -= 6 * dt; hatFly.h.position.addScaledVector(hatFly.v, dt); hatFly.h.rotation.x += dt * 7; hatFly.h.rotation.z += dt * 4; if (hatFly.h.position.y < -1) { scene.remove(hatFly.h); hatFly = null; } }
  flash.foe.value = Math.max(0, flash.foe.value - dt * 9); s.shake = Math.max(0, s.shake - dt * 2.6); s.punch = Math.max(0, s.punch - dt * 3.4); s.hurt = Math.max(0, s.hurt - dt * 2); $('edge').style.opacity = s.hurt * .75;
  world.key.position.z = s.menu && !s.over ? -6.5 : 6.5; world.update(dt, wall, wind); camera(dt, s.now); brush.draw(dt, wall); inkOn(); drawHit(dt);
  if (cutin) { cutin.t += dt; if (cutin.t > cutin.len) { cutin = null; $('cut').style.display = 'none'; } }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.render(scene, cam);
  if (cutin && !(hitFrame && hitFrame.big)) { const k = Math.min(1, cutin.t / .1, (cutin.len - cutin.t) / .1), h = Math.max(2, H * (W > H ? .3 : .16) * k), y = H * (W > H ? .06 : .14), who = cutin.who === 'me' ? me : foe, c = who.head.getWorldPosition(V(0, 0, 0)), d = who.head.getWorldDirection(V(0, 0, 0)), e = $('cut').style; e.display = 'block'; e.top = y + 'px'; e.height = h + 'px'; close.aspect = W / h; close.fov = 13; close.position.copy(c).addScaledVector(d, 1.25); close.position.x += (cutin.t - .3) * .07; close.position.y += .015; close.lookAt(c.x, c.y + .015, c.z); close.updateProjectionMatrix(); const a = line.uniforms.aspect.value; line.uniforms.aspect.value = W / h; renderer.setScissorTest(true); renderer.setScissor(0, H - y - h, W, h); renderer.setViewport(0, H - y - h, W, h); const hide = who === me ? foe.g : me.g; const kz = world.key.position.z; const off = [...fx.map(f => f.m), myTrail.m, foeTrail.m, sealG, mark, spm].filter(m => m.visible); off.forEach(m => { m.visible = false; }); hide.visible = false; renderer.shadowMap.autoUpdate = false; if (who === me) world.key.position.z = -6.5; renderer.render(scene, close); world.key.position.z = kz; renderer.shadowMap.autoUpdate = true; hide.visible = true; off.forEach(m => { m.visible = true; }); line.uniforms.aspect.value = a; renderer.setScissorTest(false); }
}

/* ---------- running ---------- */
function start(practice) {
  A.wake(); R._start(Math.random() * 1e9 | 0, save.strict ? 1 : 1.4, save.lag, practice ? 1 : 0); S = blank(practice); running = true; pausedAt = false; frames = slow = 0; lastStamp = performance.now(); fingers.clear(); brush.live.clear(); cutin = null; hitFrame = null; $('cut').style.display = 'none'; world.go(1, true); foe.phase(1); A.setMood(practice ? 0 : 1); A.rain(false); talkT = 0;
  $('menu').hidden = true; $('hud').hidden = false; $('pause').hidden = false; $('skip').hidden = !practice; $('phase').textContent = practice ? '' : '1 of 3'; if (practice) { S.rest = 0; talk('practice', 1); } else { sfx.drum(.2); sfx.drum(.6); talk('start', 1); }
}
const full = () => { try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } catch { } };
const median = a => { a = [...a].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
function report() { const s = S.stats, m = median(s.err); return `Deathless feel test 5: ${S.won ? 'won' : 'lost'} in phase ${S.phase} of 3 after ${Math.round(S.endAt)} s. Perfect ${s.perfect}, deflected ${s.good}, seals broken ${s.seals}, evaded ${s.pevade + s.evade}, guarded ${s.guard}, hit ${s.hit}${s.by.length ? ' by ' + s.by.join(', ') : ''}, counters and punishes ${s.counter}. Flicks ${s.flicks}, steps ${s.steps}, cuts from the side ${s.sides}, finishers ${s.finishers}, usual flick speed ${median(s.speeds).toFixed(1)}. Typical timing ${ms(m)} ${m < 0 ? 'early' : 'late'}. Timing ${save.strict ? 'strict' : 'normal'}, offset ${Math.round(save.lag * 1000)} ms. Slow frames ${slow} of ${frames}, scale ${ratio.toFixed(1)}. Screen ${W}x${H}.`; }
function end(won) {
  running = false; const s = S; s.won = won; s.endAt = s.now; s.rate = 1; $('pause').hidden = true; if (won) { killAt(); say('Deathless', '', 1800); talk('win', 1); } else { s.act = null; act([[.5, ME.down], [99, ME.down]]); tone(70, 1.5, .7, 'sine', 30); say('You fell', '', 1500); talk('lose', 1); s.plans = []; s.foeFrom = s.foePose; s.foeAt = s.vt; s.rest = 0; }
  setTimeout(() => { if (S !== s) return; const c = s.stats, m = median(c.err); $('hud').hidden = true; s.menu = s.over = true; s.side = 0; if (won) s.act = null; A.setMood(0); A.rain(false); $('title').textContent = won ? 'He stays down' : 'You fell'; $('lead').textContent = `${c.finishers} finishers, ${c.perfect} perfect, ${c.good} deflected, seals broken: ${c.seals}, hits taken: ${c.hit}. ` + (c.err.length > 2 ? `You are usually ${ms(m)} ${m < 0 ? 'early' : 'late'}.` : won ? '' : 'Watch for the flash on his blade, then flick.'); $('go').textContent = 'Fight again'; $('copy').hidden = false; $('copy').textContent = 'Copy results'; $('practice').hidden = false;
    const f = $('fix'); f.hidden = !(c.err.length > 5 && Math.abs(m) > .03); f.textContent = 'Shift timing ' + ms(m); f.onclick = () => { save.lag = clamp(save.lag + m, 0, .15); keep(); f.textContent = 'Timing shifted'; f.onclick = null; }; $('menu').hidden = false; }, won ? 2600 : 1900);
}
function pause() { if (!running) return; running = false; R._cancelAll(S.now); fingers.clear(); brush.live.clear(); S.guarding = false; pausedAt = true; $('title').textContent = 'Paused'; $('lead').textContent = 'Flick as his blade lands to turn it aside. Step aside with the other thumb as he swings, and his side is open.'; $('go').textContent = 'Resume'; $('copy').hidden = $('fix').hidden = $('practice').hidden = true; $('menu').hidden = false; $('pause').hidden = true; $('skip').hidden = true; }
$('go').onclick = () => { if (!R) return; if (pausedAt) { pausedAt = false; lastStamp = performance.now(); running = true; $('menu').hidden = true; $('pause').hidden = false; $('skip').hidden = !S.practice; A.wake(); } else { full(); start(!save.practisedSteps); } };
$('practice').onclick = () => { if (R) { full(); start(true); } }; $('skip').onclick = () => { save.practisedSteps = true; keep(); start(false); };
$('pause').onclick = pause; document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); A.sleep(); } });
$('copy').onclick = e => { const b = e.currentTarget, t = report(); (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => b.textContent = 'Copied').catch(() => { $('lead').textContent = t; $('lead').style.userSelect = 'text'; }); };
for (const k of ['strict', 'hints', 'flash', 'swap']) { const b = $(k), show = () => b.setAttribute('aria-pressed', !!save[k]); show(); b.onclick = () => { save[k] = !save[k]; keep(); show(); }; }

/* ---------- input: raw strokes go to the game's own drawing code ---------- */
const fingers = new Map(), pad = $('stage'), unit = () => Math.min(W, H), slot = () => { for (let i = 0; i < 10; i++) if (![...fingers.values()].includes(i)) return i; return -1; };
// One thumb moves, the other cuts. A mouse only ever cuts; its other hand has the keys.
const onFeet = e => { if (e.pointerType === 'mouse') return false; const x = (save.swap ? W - e.clientX : e.clientX) / W; return W > H ? x < .4 : x < .42 && e.clientY > H * .55; };
let holdFrom = 0, holdId = 0, holdXY = [0, 0];
pad.addEventListener('pointerdown', e => { if (!running) return; e.preventDefault(); const f = slot(), feet = onFeet(e); if (f < 0) return; fingers.set(e.pointerId, f); try { pad.setPointerCapture(e.pointerId); } catch { } R._press(f, clock(e.timeStamp), e.clientX / unit(), -e.clientY / unit(), feet ? 1 : 0); brush.down(e.pointerId, e.clientX, e.clientY, feet); if (feet) return; holdFrom = performance.now(); holdId = e.pointerId; holdXY = [e.clientX, e.clientY]; });
pad.addEventListener('pointermove', e => { const f = fingers.get(e.pointerId); if (!running || f === undefined) return; const l = e.getCoalescedEvents?.() || []; for (const c of l.length ? l : [e]) { R._move(f, clock(c.timeStamp || e.timeStamp), c.clientX / unit(), -c.clientY / unit()); brush.move(e.pointerId, c.clientX, c.clientY); } if (e.pointerId === holdId && Math.hypot(e.clientX - holdXY[0], e.clientY - holdXY[1]) > unit() * .02) holdFrom = 0; });
const lift = e => { const f = fingers.get(e.pointerId); if (f === undefined) return; fingers.delete(e.pointerId); if (running) R._release(f, clock(e.timeStamp)); brush.up(e.pointerId); if (e.pointerId === holdId) { holdFrom = 0; S.guarding = false; } };
pad.addEventListener('pointerup', lift); pad.addEventListener('pointercancel', lift); pad.addEventListener('contextmenu', e => e.preventDefault());
setInterval(() => { if (running && holdFrom && performance.now() - holdFrom > 185) S.guarding = true; }, 30);
const FLICKS = { ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT }, STEPKEYS = { KeyW: UP, KeyS: DOWN, KeyA: LEFT, KeyD: RIGHT };
addEventListener('keydown', e => { if (e.code === 'Escape') { pause(); return; } if (!running || e.repeat) return; const t = clock(e.timeStamp); if (FLICKS[e.code]) { e.preventDefault(); R._keyFlick(FLICKS[e.code], t); } else if (STEPKEYS[e.code]) R._keyStep(STEPKEYS[e.code], t); else if (e.code === 'KeyE') R._keySpin(t); else if (e.code === 'Space') { e.preventDefault(); R._keyTap(t); } else if (e.key === 'Shift') { R._keyGuard(1, t); S.guarding = true; } });
addEventListener('keyup', e => { if (running && e.key === 'Shift') { R._keyGuard(0, clock(e.timeStamp)); S.guarding = false; } });
S.menu = true; requestAnimationFrame(frame);
if (typeof createRules === 'function') createRules().then(m => { R = m; $('go').textContent = 'Fight'; }).catch(() => { $('go').textContent = 'Could not load'; }); else $('go').textContent = 'Could not load';
// For automated playtests.
window.duelTest = { state: () => ({ now: S.now, wall: running ? clock(performance.now()) : S.now, rate: S.rate, running, over: !!S.over, ended: S.won !== undefined, won: S.won, phase: S.phase, flank: S.flank, ang: S.ang, practice: S.practice, step: S.step, stepDone: !!S.stepDone, foe: S.foeState, plans: S.plans.map(({ from, ...p }) => p), stats: S.stats, frames, slow }), quality(r) { low = true; ratio = r; resize(); world.low(); renderer.shadowMap.enabled = r > .5; }, renderer, scene, hit(a, kind, link, tier, flank) { const r = Array(FIELDS).fill(0); r[1] = r[12] = S.vt + .05; r[2] = 1; r[8] = kind; r[21] = 9; r[27] = tier; r[32] = a; r[55] = link; r[56] = flank; happened(r); r[0] = 2; happened(r); }, step(d) { const r = Array(FIELDS).fill(0); r[2] = 6; r[57] = d; happened(r); }, show(o) { if (o.phase) { S.phase = o.phase; world.go(o.phase, true); foe.phase(o.phase); } if (o.eye) { camera = () => { cam.position.set(...o.eye); cam.lookAt(...o.at); cam.fov = o.fov || 30; cam.updateProjectionMatrix(); }; } } };
