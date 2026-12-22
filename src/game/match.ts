/** Match runtime: fixed-step simulation, presentation, input, HUD and audio for one match. */
import type { Session } from './session';
import { MatchScene } from './match-scene';
import { Hud } from '../ui/hud';
import { CombatAudio } from '../audio/combat-audio';
import { ARENA_IDS } from '../arenas/arenas';
import { BOSS_IDS, BOSSES } from '../bosses/boss';
import { pickAt, pickCentre } from '../player/targeting';
import { softTarget } from '../combat/actions';
import { B, DT } from '../core/constants';
import { dirOf, dist } from '../core/math';
import type { Gfx } from '../engine/gfx';
import type { Audio } from '../audio/audio';
import type { Controls } from '../controls/controls';
import type { Haptics } from '../controls/haptics';
import type { Settings } from '../storage/save';
import type { Portraits } from '../ui/portraits';
import type { Ev, Runner } from '../combat/types';
import type { Cine } from '../camera/chase';

export interface Ctx { haptics: Haptics; gfx: Gfx; audio: Audio; controls: Controls; portraits: Portraits; settings: Settings; layer: HTMLElement }
/** Training, tutorial and the flight course plug in here instead of living in the loop. */
export interface Driver { attach(m: Match): void; tick(m: Match): void; events(m: Match, e: readonly Ev[]): void; frame(m: Match, dt: number): void; dispose(): void }
export interface MatchOpts { onOver: (m: Match) => void; onPause: () => void; onScore: (on: boolean) => void; onLost?: (why: string) => void; driver?: Driver }

export class Match {
  scene: MatchScene; hud!: Hud; paused = false; ended = false; tgt = 0; private acc = 0; private sound!: CombatAudio; private overT = 0; private lastAtk = false; private relockT = 0; private spectating = 0; private introDone = false; private bossDead = 0; private keepT = 0; private flags = { done: false };
  constructor(public ctx: Ctx, public s: Session, private o: MatchOpts) {
    const st = ctx.settings; this.scene = new MatchScene(s.world, ctx.gfx, s.me, { reduced: () => ctx.settings.reduceFlash, slowmo: () => ctx.settings.slowmo, frames: () => ctx.settings.hitstop, buzz: (ms, k) => ctx.haptics.buzz(ms, k) });
    Object.assign(this.scene.cam.opts, { shake: st.shake, motion: st.motion, fov: st.fov });
  }
  get me(): Runner { return this.s.world.runner(this.s.me)!; }
  async load(p: (k: number, what: string) => void): Promise<void> {
    const { ctx, s } = this, w = s.world; await Promise.all([this.scene.load((k, t) => p(k * 0.9, t)), ...w.runners.map(r => ctx.portraits.get(r.ch.id, r.skin))]); p(1, 'Ready');
    this.hud = new Hud(w, s.me, ctx.controls, { portrait: r => ctx.portraits.peek(r.ch.id, r.skin), onPause: this.o.onPause, onLock: () => this.lockNext(), scale: ctx.settings.buttonScale, left: ctx.settings.leftHanded, numbers: ctx.settings.numbers }); ctx.layer.append(this.hud.root);
    this.sound = new CombatAudio(ctx.audio, w, s.me, () => this.scene.cam.yaw);
    const c = ctx.controls; c.onLock = () => this.lockNext(); const at = (x: number, y: number): number => pickAt(w, this.me, this.scene.cam.cam, ctx.gfx.w, ctx.gfx.h, x, y)?.id ?? 0; let under = 0; c.onTouch = (x, y) => { under = at(x, y); }; c.onTap = (x, y) => { const id = under || at(x, y); if (id) this.setTarget(id); }; c.onPause = this.o.onPause; c.onScore = this.o.onScore; c.onDevice = () => this.hud.keys(); c.onPad = () => this.skipIntro(); c.onFlick = () => ctx.haptics.buzz(8, 0.15); c.enable(true);
    const base = w.arena.id.split('#')[0]!; ctx.audio.ambience(base); ctx.audio.mood(w.boss ? 'boss' : 'battle', w.boss ? BOSS_IDS.indexOf(w.boss.kind) : Math.max(0, ARENA_IDS.indexOf(base))); this.intro(); this.o.driver?.attach(this);
  }
  setTarget(id: number): void { if (id !== this.tgt) { this.tgt = id; this.ctx.audio.play('ui', undefined, 1.6); } }
  lockNext(): void { const w = this.s.world, g = this.ctx.gfx; if (!this.me.alive) return; const u = pickCentre(w, this.me, this.scene.cam.cam, g.w, g.h, this.tgt); if (u) this.setTarget(u.id); else if (this.tgt) { this.tgt = 0; this.ctx.audio.play('uiback'); } }

  // ---------------------------------------------------------------- cinematics
  private intro(): void {
    const w = this.s.world, me = this.me, T = w.match.introT; if (T < 1 || w.match.phase !== 'intro') { this.introDone = true; return; }
    if (w.boss) { const b = w.boss; this.ctx.audio.play('roar', { pan: 0, gain: 0.9, far: 0 }, b.kind === 'colossus' ? 0.7 : 1); this.hud.say(BOSSES[b.kind].name, BOSSES[b.kind].epithet, 'title', T - 1.6); this.scene.play((t, o) => { const k = Math.min(1, t / (T - 1)), a = 2.5 + t * 0.2, r = 62 - k * 20; o.pos.set(b.pos.x + Math.sin(a) * r, b.pos.y - 14 + k * 24, b.pos.z - Math.cos(a) * r); o.look.set(b.pos.x, b.pos.y + 4 + k * 3, b.pos.z); o.fov = 52 - k * 8; o.roll = 0.06 - k * 0.1; }); return; }
    const m = w.match.mode; if (m !== 'training') this.hud.say(w.arena.name, w.arena.place, 'title', T - 0.7); const f = dirOf(me.body.yaw, 0), foe = w.runners.find(r => r.team !== me.team);
    this.scene.play((t, o) => { if (t < T * 0.45 && foe && m !== 'training') { const g = dirOf(foe.body.yaw, 0), k = t / (T * 0.45); o.pos.set(foe.pos.x + g.x * 9 - g.z * (5 - k * 6), foe.pos.y - 1 + k, foe.pos.z + g.z * 9 + g.x * (5 - k * 6)); o.look.set(foe.pos.x, foe.pos.y + 0.6, foe.pos.z); o.fov = 48; o.roll = -0.12; } else { const k = Math.min(1, (t - (m !== 'training' ? T * 0.45 : 0)) / (T * 0.5)), a = 2.4 - k * 2.4, R = 6.5 + k * 1.5, s = Math.sin(a), c = Math.cos(a); o.pos.set(me.pos.x + (-f.x * c - f.z * s) * R, me.pos.y + 0.4 + k * 2, me.pos.z + (-f.z * c + f.x * s) * R); o.look.set(me.pos.x, me.pos.y + 0.7, me.pos.z); o.fov = 50 + k * 16; o.roll = 0.1 * (1 - k); } });
  }
  skipIntro(): void { const m = this.s.world.match; if (m.phase === 'intro' && m.introT > 0.6 && m.round === 1) m.introT = 0.6; }
  private around(r: Runner, R: number, h: number, sp: number): Cine { return (t, o) => { const v = this.scene.views.get(r.id)?.pos ?? r.pos, a = r.body.yaw + Math.PI + 0.7 + t * sp + Math.PI; o.pos.set(v.x + Math.sin(a) * R, v.y + h, v.z - Math.cos(a) * R); o.look.set(v.x, v.y + 0.4, v.z); o.fov = 48; }; }
  private spectate(): void { const w = this.s.world, me = this.me; if (me.alive || this.ended || w.match.phase !== 'live') { if (this.spectating) { this.spectating = 0; this.scene.play(null); if (me.alive) this.scene.cam.snap(me.body.yaw); } return; } if (me.respawnT < 1e8) return; const cur = w.runner(this.spectating); if (cur?.alive) return; const n = w.runners.find(r => r.alive && r.team === me.team); if (n) { this.spectating = n.id; let last = 0; this.scene.play((t, o) => { const k = 1 - Math.exp(-5 * Math.max(0, t - last)); last = t; const f = dirOf(n.body.yaw, n.body.pitch * 0.5), p = this.scene.views.get(n.id)?.pos ?? n.pos; o.pos.lerp({ x: p.x - f.x * 13, y: p.y - f.y * 13 + 4, z: p.z - f.z * 13 } as never, last > 0 && t > 0.02 ? k : 1); o.look.set(p.x, p.y, p.z); o.fov = 64; }); } }

  // ---------------------------------------------------------------- frame
  pause(on: boolean): void { if (this.ended) return; this.paused = on; this.ctx.controls.enable(!on); this.ctx.audio.hush(on); if (!on) this.acc = 0; }
  frame(real: number): void {
    const { s, ctx, scene } = this, w = s.world, stop = this.paused; real = Math.min(real, 0.1); const dt = stop ? 0 : real * scene.timeScale;
    if (!stop) {
      this.acc += dt; let n = 0;
      while (this.acc >= DT && n < 6) { this.acc -= DT; n++; this.tick(); }
      if (n === 6) this.acc = 0; // too far behind: drop time rather than spiral
      const evs = s.drain(); if (evs.length) { scene.events(evs); this.hud.events(evs); this.sound.events(evs); this.o.driver?.events(this, evs); this.watch(evs); }
    }
    this.spectate(); if (!this.introDone && w.match.phase !== 'intro') { this.introDone = true; scene.play(null); }
    scene.update(stop ? 0 : real, dt, Math.min(1, this.acc / DT)); this.hud.hidden = scene.cam.cinematic && !this.spectating && (w.match.phase === 'intro' || this.ended); this.hud.update(scene.cam.cam, ctx.gfx.w, ctx.gfx.h, stop ? 0 : real); if (!stop) { this.sound.update(real, this.hud.threats); this.o.driver?.frame(this, dt); }
    if (this.ended && !this.flags.done) { this.overT -= real; if (this.overT <= 0) { this.flags.done = true; this.o.onOver(this); } }
  }
  private tick(): void {
    const w = this.s.world, me = this.me; let u = this.tgt ? w.validTarget(Object.assign(me, { tgt: this.tgt })) : null; if (this.tgt && !u) { this.keepT -= DT; const x = w.unit(this.tgt); if (!x?.alive || this.keepT < 0) { this.tgt = 0; this.relockT = 0.25; } } else this.keepT = 1;
    const i = this.ctx.controls.sample(this.tgt), atk = !!(i.btn & (B.ATTACK | B.Q | B.E | B.ULT)); this.relockT -= DT;
    if (this.ctx.settings.autoLock && !this.tgt && me.alive && ((atk && !this.lastAtk) || (this.relockT > 0 && this.relockT < 0.1))) { u = softTarget(w, me, 95); if (u && dist(u.pos, me.pos) < 95) { this.tgt = u.id; i.tgt = u.id; } } this.lastAtk = atk;
    this.s.step(i); this.o.driver?.tick(this);
  }
  private watch(evs: readonly Ev[]): void {
    const w = this.s.world;
    for (const e of evs) {
      if (e.t === 'bossdown' && w.boss) { const b = w.boss; this.scene.play(this.scene.orbit(() => b.pos, 58, 12, 0.6, 0.22, 52)); this.bossDead = 1; }
      if (e.t === 'over' && !this.ended) { this.ended = true; this.ctx.controls.enable(false); const m = w.match, me = this.me, won = m.winner === me.team, r = w.runner(m.mode === 'boss' && !won ? 1 : won && me.alive ? me.id : m.mvp) ?? me; this.ctx.audio.flight(0, false, 0); this.ctx.audio.mood(won ? 'win' : 'lose'); this.overT = this.bossDead ? 5.2 : 3.6; if (!this.bossDead) this.scene.play(r.alive ? this.around(r, 7, 1.4, 0.35) : this.scene.orbit(() => r.pos, 26, 9, 0, 0.2)); this.hud.hidden = false; this.hud.say(won ? 'Victory' : 'Defeat', m.reason, won ? 'title good' : 'title bad', 5); if (won) this.ctx.audio.voice(me.ch.voice.pitch, me.ch.voice.formant, 'win'); }
    }
  }
  apply(st: Settings): void { this.ctx.settings = st; Object.assign(this.scene.cam.opts, { shake: st.shake, motion: st.motion, fov: st.fov }); this.hud.ov.numbers = st.numbers; this.hud.root.style.setProperty('--bs', String(st.buttonScale)); this.hud.root.classList.toggle('lefty', st.leftHanded); this.hud.keys(); }
  dispose(): void { this.o.driver?.dispose(); const c = this.ctx.controls; c.enable(false); c.onLock = c.onPause = () => {}; c.onTap = c.onTouch = () => {}; c.onScore = c.onPad = c.onFlick = () => {}; c.onDevice = () => {}; this.ctx.audio.flight(0, false, 0); this.ctx.audio.ambience(null); this.hud?.dispose(); this.scene.dispose(); }
}
