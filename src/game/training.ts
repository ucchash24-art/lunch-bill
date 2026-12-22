/** Everything that runs inside the training arena: practice dummies, the flight course and flight school. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Driver, Match } from './match';
import type { Ev, Runner } from '../combat/types';
import type { World } from './world';
import { B } from '../core/constants';
import { add, clone, dirOf, dist, dot, mul, norm, pitchOf, sub, v3, yawOf, wrap, type V3 } from '../core/math';
import { Brain, type Difficulty } from '../ai/brain';
import { getArena } from '../arenas/arenas';
import { h, text } from '../ui/dom';
import { keyName, type Action } from '../controls/controls';

// ---------------------------------------------------------------- dummies
export type DummyMode = 'still' | 'fly' | 'melee' | 'shoot' | 'guard' | 'spar';
export class Dummies {
  mode: DummyMode = 'still'; private at = new Map<number, V3>(); private t = 0; slow = 1;
  constructor(private w: World, private me: number) { w.runners.filter(r => r.id !== me).forEach((r, i) => { r.bot = true; r.dummy = 'still'; w.brains.delete(r.id); this.at.set(r.id, v3(-16 + i * 16, 52 + (i % 2) * 5, 18)); }); this.set('still'); }
  set(m: DummyMode, diff: Difficulty = 'normal'): void {
    this.mode = m; for (const r of this.all()) { this.w.brains.delete(r.id); r.dummy = m === 'spar' ? '' : m; r.input = { ...r.input, btn: 0, tgt: 0 }; r.wish = null; r.guard = false; r.hp = r.maxHp; if (m === 'spar') this.w.brains.set(r.id, new Brain(r.id, diff, undefined, r.id * 31)); else { const p = this.at.get(r.id)!; r.body.pos.x = p.x; r.body.pos.y = p.y; r.body.pos.z = p.z; } }
  }
  all(): Runner[] { return this.w.runners.filter(r => r.id !== this.me); }
  /** keep `n` dummies in play, tuck the rest out of reach */
  tick(dt: number): void {
    const w = this.w, me = w.runner(this.me)!; if (this.mode === 'spar') return; this.t += dt;
    for (const [i, r] of this.all().entries()) {
      if (!r.alive) continue; const b = r.body, d = dist(b.pos, me.pos), to = sub(me.pos, b.pos), yaw = yawOf(to), hold = this.mode !== 'fly' && !(this.mode === 'melee' && i === 0), home = this.at.get(r.id)!; r.ult = 0; r.input.btn = 0; r.input.tgt = me.id; b.energy = 100;
      if (hold && r.st === 'fly') { const k = 0.08; b.pos.x += (home.x - b.pos.x) * k; b.pos.y += (home.y + Math.sin(this.t * 1.3 + i) * 0.6 - b.pos.y) * k; b.pos.z += (home.z - b.pos.z) * k; b.vel.x = b.vel.y = b.vel.z = 0; b.spd = 6; b.yaw = yaw; b.pitch = 0; r.wish = { yaw, pitch: 0 }; }
      if (this.mode === 'fly') { const a = Math.atan2(b.pos.x, -b.pos.z) + 0.5, g = v3(Math.sin(a) * 40, 52 + Math.sin(this.t * 0.7 + i * 2) * 14, -Math.cos(a) * 40), q = sub(g, b.pos); r.wish = { yaw: yawOf(q), pitch: pitchOf(q) }; r.input.tgt = 0; }
      if (this.mode === 'melee' && i === 0) { r.wish = { yaw, pitch: pitchOf(to) }; const beat = this.t % (2.6 * this.slow); if (d < r.ch.lunge && beat < 0.05 && r.st === 'fly') r.input.btn = B.ATTACK; }
      if (this.mode === 'shoot') { if (d > r.ch.lunge + 1 && (this.t + i * 0.7) % 2 < 0.05) r.input.btn = B.ATTACK; }
      if (this.mode === 'guard') r.input.btn = B.GUARD;
    }
  }
}

// ---------------------------------------------------------------- gates
const bracket = (): THREE.BufferGeometry => { const g: THREE.BufferGeometry[] = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, s = new THREE.Shape(); s.moveTo(-1.35, 0); s.lineTo(1.35, 0); s.lineTo(1.1, 0.75); s.lineTo(0.35, 0.95); s.lineTo(0.2, 1.5); s.lineTo(-0.2, 1.5); s.lineTo(-0.35, 0.95); s.lineTo(-1.1, 0.75); const e = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 1 }); e.translate(0, 6.6, -0.35); e.rotateZ(a); g.push(e); } return mergeGeometries(g)!; };
export interface Gate { p: V3; n: V3; m: THREE.Group; r: number }
export class Gates {
  group = new THREE.Group(); list: Gate[] = []; next = 0; private geo = bracket(); private glow = new THREE.TorusGeometry(6.4, 0.1, 6, 64); private on = new THREE.MeshStandardMaterial({ color: 0xf4f7ff, metalness: 0.4, roughness: 0.35, emissive: 0xffb800, emissiveIntensity: 0.25 }); private off = new THREE.MeshStandardMaterial({ color: 0xb9c6de, metalness: 0.4, roughness: 0.5, transparent: true, opacity: 0.55 }); private gOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 0.15) }); private gOff = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.6, 1.1), transparent: true, opacity: 0.6 }); private last: V3 | null = null; private t = 0;
  constructor(ps: V3[]) { ps.forEach((p, i) => { const a = ps[i - 1] ?? p, b = ps[i + 1] ?? p, n = norm(sub(b, a)), m = new THREE.Group(); m.add(new THREE.Mesh(this.geo, this.off), new THREE.Mesh(this.glow, this.gOff)); m.position.set(p.x, p.y, p.z); m.lookAt(p.x + n.x, p.y + n.y, p.z + n.z); this.group.add(m); this.list.push({ p, n, m, r: 7 }); }); this.paint(); }
  private paint(): void { this.list.forEach((g, i) => { const c = i === this.next; (g.m.children[0] as THREE.Mesh).material = c ? this.on : this.off; (g.m.children[1] as THREE.Mesh).material = c ? this.gOn : this.gOff; g.m.visible = i >= this.next && i < this.next + 4; }); }
  private guided = false;
  /**
   * A flick is a fixed 52 degree turn, too coarse to thread a ring by itself. One that lands roughly on the next gate's
   * bearing settles on it and tracks it until the gate is passed or the pilot flicks somewhere else.
   */
  guide(b: { pos: V3; tYaw: number; tPitch: number }, flick: boolean): void {
    const g = this.current(); if (!g) return; const d = sub(g.p, b.pos), y = yawOf(d), p = pitchOf(d), off = Math.hypot(wrap(y - b.tYaw), p - b.tPitch);
    if (flick) this.guided = off < 0.75; if (!this.guided || Math.hypot(d.x, d.y, d.z) < 8) return; if (off > 0.9) { this.guided = false; return; } b.tYaw = y; b.tPitch = p;
  }
  reset(): void { this.next = 0; this.guided = false; this.last = null; this.paint(); }
  current(): Gate | null { return this.list[this.next] ?? null; }
  /** true on the tick the next gate is threaded */
  step(p: V3): boolean { const g = this.current(), l = this.last; this.last = clone(p); if (!g || !l) return false; const a = dot(sub(l, g.p), g.n), b = dot(sub(p, g.p), g.n); if (a * b > 0 || a === b) return false; const k = a / (a - b), x = add(l, mul(sub(p, l), k)); if (dist(x, g.p) > g.r) return false; this.next++; this.guided = false; this.paint(); return true; }
  spin(dt: number): void { this.t += dt; for (const g of this.list) g.m.children[0]!.rotation.z = this.t * 0.35; }
  dispose(): void { this.geo.dispose(); this.glow.dispose(); for (const m of [this.on, this.off, this.gOn, this.gOff]) m.dispose(); }
}
const flicked = (m: Match, e: readonly Ev[]): boolean => e.some(x => x.t === 'flick' && x.a === m.s.me);
/** The flight course: carve, dive, thread, reverse, climb. */
export const coursePath = (): V3[] => { const f = getArena('training').field; return ([[0, 50, 58], [-26, 54, 34], [-52, 48, 8], [-58, 34, -26], [-30, 26, -50], [4, 38, -56], [34, 58, -46], [54, 74, -16], [44, 86, 18], [14, 90, 34], [-10, 74, 14], [-16, 54, -12], [6, 42, -28], [30, 40, -8], [40, 48, 24], [16, 60, 50], [-14, 66, 62], [-44, 58, 46]] as const).map(([x, y, z]) => { const p = v3(x, y, z); f.resolve(p, 8.5); return p; }); };
export const MEDALS = [{ name: 'Gold', t: 22, c: '#ffc21a' }, { name: 'Silver', t: 27, c: '#b9c6de' }, { name: 'Bronze', t: 35, c: '#d08a4e' }] as const;
export const medalFor = (t: number): (typeof MEDALS)[number] | null => (t > 0 ? MEDALS.find(m => t <= m.t) ?? null : null);

const park = (w: World, me: number): void => { for (const r of w.runners) if (r.id !== me) { r.alive = false; r.respawnT = 1e9; r.bot = true; w.brains.delete(r.id); } };
const place = (r: Runner, p: V3, look: V3): void => { const b = r.body, d = norm(sub(look, p)); b.pos.x = p.x; b.pos.y = p.y; b.pos.z = p.z; b.yaw = b.tYaw = yawOf(d); b.pitch = b.tPitch = pitchOf(d); const f = dirOf(b.yaw, b.pitch); b.vel.x = f.x * 25; b.vel.y = f.y * 25; b.vel.z = f.z * 25; b.kb.x = b.kb.y = b.kb.z = 0; b.energy = 100; };

export class CourseDriver implements Driver {
  private g = new Gates(coursePath()); private t = 0; private on = false; private best: number; private el = h('div', { class: 'courseui' }); private n = h('b'); private s = h('span');
  constructor(best: number, private save: (t: number) => boolean) { this.best = best; }
  attach(m: Match): void { park(m.s.world, m.s.me); m.scene.scene.add(this.g.group); this.el.append(this.n, this.s, h('button', { type: 'button', class: 'btn small', on: { click: () => this.restart(m) } }, 'Restart run')); m.hud.root.append(this.el); this.restart(m); }
  restart(m: Match): void { this.g.reset(); this.on = false; this.t = 0; const a = this.g.list[0]!, st = add(a.p, mul(a.n, -34)); st.y -= 2; m.s.world.arena.field.resolve(st, 2); place(m.me, st, a.p); m.tgt = 0; m.scene.cam.snap(m.me.body.yaw); m.hud.hint('Fly through the bright gate to start the clock. Chain flicks in rhythm to build speed, and boost on the straights.'); }
  tick(m: Match): void { this.g.guide(m.me.body, false); if (this.on) this.t += 1 / 60; if (this.g.step(m.me.pos)) { const last = this.g.next >= this.g.list.length; m.ctx.audio.play(last ? 'level' : 'pickup'); if (this.g.next === 1) { this.on = true; this.t = 0; m.hud.hint(''); } if (last) { this.on = false; const t = Math.round(this.t * 100) / 100, md = medalFor(t), pb = this.save(t); if (pb) this.best = t; m.hud.say(`${t.toFixed(2)} s`, md ? `${md.name} time${pb ? ', your best yet' : ''}` : pb ? 'Your best yet' : `Best ${this.best.toFixed(2)} s`, 'gold', 3); setTimeout(() => { if (!this.gone) this.restart(m); }, 2600); } } }
  private gone = false; events(m: Match, e: readonly Ev[]): void { if (flicked(m, e)) this.g.guide(m.me.body, true); }
  frame(m: Match, dt: number): void { this.g.spin(dt); text(this.n, `${this.t.toFixed(2)}`); text(this.s, `Gate ${Math.min(this.g.next + 1, this.g.list.length)} of ${this.g.list.length}${this.best ? `, best ${this.best.toFixed(2)}` : ''}`); point(m, this.g.current()?.p); }
  dispose(): void { this.gone = true; this.g.dispose(); this.el.remove(); }
}
const point = (m: Match, p?: V3): void => { m.hud.waypoint(p ?? null, m.scene.cam.cam, m.ctx.gfx.w, m.ctx.gfx.h); };

// ---------------------------------------------------------------- free training
export class TrainingDriver implements Driver {
  private d!: Dummies; endless = true; private el = h('div', { class: 'trainui' }); private dmg = h('b', null, '0'); private sum = 0; private sumT = 0; private body = h('div', { class: 'tbody' });
  constructor(private pick: () => void) {}
  attach(m: Match): void {
    const w = m.s.world; this.d = new Dummies(w, m.s.me); place(m.me, v3(0, 54, 52), v3(0, 52, 18)); m.scene.cam.snap(m.me.body.yaw);
    const modes: [DummyMode, string][] = [['still', 'Hold still'], ['fly', 'Fly around'], ['melee', 'Attack me'], ['shoot', 'Shoot at me'], ['guard', 'Guard'], ['spar', 'Fight back']]; const row = h('div', { class: 'seg wrap', role: 'group', 'aria-label': 'Opponents' });
    for (const [k, n] of modes) row.append(h('button', { type: 'button', 'aria-pressed': String(k === 'still'), on: { click: (e: Event) => { this.d.set(k); if (k !== 'spar') m.tgt = 0; for (const c of row.children) c.setAttribute('aria-pressed', String(c === e.currentTarget)); } } }, n));
    const inf = h('button', { type: 'button', class: 'chk', 'aria-pressed': 'true', on: { click: () => { this.endless = !this.endless; inf.setAttribute('aria-pressed', String(this.endless)); } } }, 'Instant recharge');
    this.body.append(h('div', { class: 'lab' }, 'Opponents'), row, inf, h('button', { type: 'button', class: 'btn small', on: { click: this.pick } }, 'Change fighter'), h('div', { class: 'read' }, 'Combo damage ', this.dmg)); const t = h('button', { type: 'button', class: 'ttog', 'aria-expanded': 'true', on: { click: () => { const o = this.body.hidden = !this.body.hidden; t.setAttribute('aria-expanded', String(!o)); } } }, 'Training options'); this.el.append(t, this.body); if (innerHeight < 500) t.click(); m.hud.root.append(this.el);
  }
  tick(m: Match): void { this.d.tick(1 / 60); const r = m.me; if (this.endless) { if (r.st === 'fly') { r.cdq = Math.min(r.cdq, 0.6); r.cde = Math.min(r.cde, 0.6); r.ult = 100; } r.body.energy = Math.max(r.body.energy, 40); } if (this.d.mode !== 'spar' && r.hp < r.maxHp * 0.3) r.hp = r.maxHp; if ((this.sumT -= 1 / 60) < 0) this.sum = 0; }
  events(m: Match, e: readonly Ev[]): void { for (const x of e) if (x.t === 'hit' && x.a === m.s.me && x.b !== m.s.me) { this.sum += x.n; this.sumT = 1.6; text(this.dmg, String(Math.round(this.sum))); } }
  frame(): void {} dispose(): void { this.el.remove(); }
}

// ---------------------------------------------------------------- flight school
interface Lesson { title: string; key: string; touch: string; goal: number; hl?: Action; setup?: (s: SchoolDriver, m: Match) => void; ev?: (e: Ev, me: number, m: Match, s: SchoolDriver) => number; tick?: (m: Match, s: SchoolDriver) => number }
const K = (m: Match, a: Action): string => `<kbd>${keyName(m.ctx.controls.o.bindings[a][0] ?? '')}</kbd>`;
const LESSONS: Lesson[] = [
  { title: 'Flick to turn', key: 'You never stop flying, you only redirect. Tap {left} or {right} to flick sideways.', touch: 'You never stop flying, you only redirect. Swipe left or right anywhere on the screen.', goal: 4, ev: (e, me) => (e.t === 'flick' && e.a === me ? 1 : 0) },
  { title: 'Climb and dive', key: 'Tap {up} to climb and {down} to dive. Dives build speed, climbs spend it.', touch: 'Swipe up to climb and down to dive. Dives build speed, climbs spend it.', goal: 2, tick: (m, s) => { const p = m.me.body.pitch; if (p > 0.55 && !s.f.up) { s.f.up = true; return 1; } if (p < -0.55 && !s.f.dn) { s.f.dn = true; return 1; } return 0; } },
  { title: 'Reverse', key: 'Double-tap a direction to whip around the other way.', touch: 'Swipe twice quickly in the same direction to whip around the other way.', goal: 2, ev: (e, me) => (e.t === 'reversal' && e.a === me ? 1 : 0) },
  { title: 'Boost', key: 'Hold {evade} to boost. It burns the yellow energy bar.', touch: 'Hold the double-chevron button to boost. It burns the yellow energy bar.', goal: 60, hl: 'evade', tick: m => (m.me.body.boosting ? 1 : 0) },
  { title: 'Thread the gates', key: 'Fly through five gates. Flick towards a gate and you line up with it.', touch: 'Fly through five gates. Swipe towards a gate and you line up with it.', goal: 5, setup: (s, m) => s.gates(m), tick: (m, s) => (s.g?.step(m.me.pos) ? (m.ctx.audio.play('pickup'), 1) : 0) },
  { title: 'Lock and strike', key: 'Press {lock} to lock on, get close, then tap {attack} four times for a full combo.', touch: 'Tap an opponent to lock on, get close, then tap the sword four times for a full combo.', goal: 4, hl: 'attack', setup: (s, m) => s.dummies(m, 'still'), ev: (e, me) => (e.t === 'hit' && e.a === me && e.s === 'melee' ? 1 : 0) },
  { title: 'Shoot from range', key: 'The same button fires when your target is far away. Land three shots.', touch: 'The same button fires when your target is far away. Land three shots.', goal: 3, hl: 'attack', setup: (s, m) => { s.dummies(m, 'still'); place(m.me, v3(0, 60, 84), v3(0, 52, 18)); }, ev: (e, me, m) => (e.t === 'hit' && e.a === me && e.s !== 'melee' && e.s === m.me.ch.ranged.kind ? 1 : 0) },
  { title: 'Perfect dodge', key: 'A yellow arc warns of an incoming hit. Tap {evade} just as it turns white.', touch: 'A yellow arc warns of an incoming hit. Double-tap, or press the chevrons, just as it turns white.', goal: 2, hl: 'evade', setup: (s, m) => s.dummies(m, 'melee'), ev: (e, me) => (e.t === 'dodge' && e.a === me ? 1 : 0) },
  { title: 'Counter', key: 'A perfect dodge opens a counter window. Dodge, then press {attack} at once.', touch: 'A perfect dodge opens a counter window. Dodge, then tap the sword at once.', goal: 1, hl: 'attack', setup: (s, m) => s.dummies(m, 'melee'), ev: (e, me) => (e.t === 'counter' && e.a === me ? 1 : 0) },
  { title: 'Defend', key: 'Use {guard} as the hit arrives. Each fighter defends differently: yours is {gname}.', touch: 'Press the shield as the hit arrives. Each fighter defends differently: yours is {gname}.', goal: 1, hl: 'guard', setup: (s, m) => s.dummies(m, 'melee'), ev: (e, me) => ((e.t === 'parry' || e.t === 'block' || (e.t === 'dodge' && e.a === me)) && e.a === me ? 1 : 0) },
  { title: 'Specials', key: 'Use {q} and {e}. They cost energy and have cooldowns.', touch: 'Use both of your special buttons. They cost energy and have cooldowns.', goal: 2, hl: 'q', setup: (s, m) => s.dummies(m, 'still'), ev: (e, me, m, s) => { if (e.t !== 'cast' || e.a !== me) return 0; if (s.f[e.s]) return 0; s.f[e.s] = true; m.hud.highlight('e'); return 1; } },
  { title: 'Ultimate', key: 'Fighting well fills your ultimate. It is ready now. Lock on and press {ult}.', touch: 'Fighting well fills your ultimate. It is ready now. Lock on and press the glowing button.', goal: 1, hl: 'ult', setup: (s, m) => { s.dummies(m, 'still'); m.me.ult = 100; }, tick: m => { m.me.ult = m.me.st === 'fly' ? 100 : m.me.ult; return 0; }, ev: (e, me) => (e.t === 'ult' && e.a === me ? 1 : 0) },
  { title: 'First bout', key: 'One easy opponent, no script. Bring them down.', touch: 'One easy opponent, no script. Bring them down.', goal: 1, setup: (s, m) => s.spar(m), ev: (e, me) => (e.t === 'elim' && e.a === me ? 1 : 0) },
];
export const LESSON_COUNT = LESSONS.length;
export class SchoolDriver implements Driver {
  i = 0; f: Record<string, boolean> = {}; g: Gates | null = null; private n = 0; private d: Dummies | null = null; private wait = 0; private el = h('div', { class: 'schoolui' }); private ttl = h('b'); private bar = h('i'); private cnt = h('span'); private hud!: Match['hud'];
  constructor(private done: () => void, start = 0) { this.i = start; }
  attach(m: Match): void { this.hud = m.hud; this.el.append(h('div', { class: 'sh' }, this.cnt, this.ttl), h('div', { class: 'sbar' }, this.bar), h('button', { type: 'button', class: 'btn small ghost', on: { click: () => this.next(m) } }, 'Skip this step')); m.hud.root.append(this.el); park(m.s.world, m.s.me); this.begin(m); }
  gates(m: Match): void { this.clear(m); const me = m.me, y = me.body.yaw, ps: V3[] = []; let p = clone(me.pos), a = y; p.y = 56; for (let i = 0; i < 5; i++) { if (Math.hypot(p.x, p.z) > 55) a = yawOf(sub(v3(0, 0, 0), p)); else a += [0, 0.6, 0.5, -0.7, -0.6][i]!; const d = dirOf(a, i % 2 ? 0.25 : -0.2); p = add(p, mul(d, i ? 27 : 40)); m.s.world.arena.field.resolve(p, 8); ps.push(clone(p)); } this.g = new Gates(ps); m.scene.scene.add(this.g.group); }
  dummies(m: Match, k: DummyMode): void { this.clear(m); const w = m.s.world, r = w.runners[1]!; if (!r.alive) w.respawn(r, 0.1); this.d = new Dummies(w, m.s.me); for (const o of w.runners.slice(2)) { o.alive = false; o.respawnT = 1e9; } this.d.set(k); this.d.slow = 1.25; if (dist(m.me.pos, r.pos) > 60) place(m.me, v3(-16, 54, 58), r.pos); m.tgt = r.id; }
  spar(m: Match): void { this.dummies(m, 'still'); this.d!.set('spar', 'easy'); const r = m.s.world.runners[1]!; place(r, v3(0, 60, -40), m.me.pos); r.hp = r.maxHp * 0.7; }
  private clear(m: Match): void { if (this.g) { m.scene.scene.remove(this.g.group); this.g.dispose(); this.g = null; } this.d = null; }
  private begin(m: Match): void {
    const l = LESSONS[this.i]!; this.n = 0; this.f = {}; this.wait = 0; if (!l.setup) { this.clear(m); park(m.s.world, m.s.me); m.tgt = 0; } else l.setup(this, m); m.hud.highlight(l.hl ?? null); text(this.ttl, l.title); text(this.cnt, `${this.i + 1} of ${LESSONS.length}`); this.say(m); this.prog(l);
  }
  private say(m: Match): void { const l = LESSONS[this.i]!; m.hud.hint((m.ctx.controls.device === 'touch' ? l.touch : l.key).replace(/\{(\w+)\}/g, (_, k: string) => (k === 'gname' ? m.me.ch.guard.name : K(m, k as Action)))); }
  private prog(l: Lesson): void { this.bar.style.transform = `scaleX(${Math.min(1, this.n / l.goal)})`; }
  private gain(m: Match, n: number): void { if (!n || this.wait > 0) return; const l = LESSONS[this.i]!; this.n += n; this.prog(l); if (this.n >= l.goal) { this.wait = 1.15; m.ctx.audio.play('capture'); m.hud.pop('Done', 'gold'); } }
  private next(m: Match): void { this.i++; if (this.i >= LESSONS.length) { m.hud.hint(''); m.hud.highlight(null); this.done(); return; } this.begin(m); }
  tick(m: Match): void { if (this.i >= LESSONS.length) return; const r = m.me; this.g?.guide(r.body, false); this.d?.tick(1 / 60); if (r.hp < r.maxHp * 0.35 && this.i < LESSONS.length - 1) r.hp = r.maxHp; if (this.i < LESSONS.length - 1) r.body.energy = Math.max(r.body.energy, 35); const l = LESSONS[this.i]!; if (l.tick) this.gain(m, l.tick(m, this)); if (this.wait > 0 && (this.wait -= 1 / 60) <= 0) this.next(m); }
  events(m: Match, e: readonly Ev[]): void { if (flicked(m, e)) this.g?.guide(m.me.body, true); const l = LESSONS[this.i]; if (l?.ev) for (const x of e) this.gain(m, l.ev(x, m.s.me, m, this)); }
  private dev = ''; frame(m: Match, dt: number): void { this.g?.spin(dt); if (this.i < LESSONS.length && this.dev !== m.ctx.controls.device) { this.dev = m.ctx.controls.device; this.say(m); } point(m, this.g?.current()?.p); }
  dispose(): void { this.g?.dispose(); this.el.remove(); }
}
