/** Binds a World to everything visible: arena, fighters, boss, effects, camera. */
import * as THREE from 'three';
import type { World } from './world';
import type { Gfx } from '../engine/gfx';
import { buildArena, type ArenaView } from '../engine/arena-view';
import { loadModel } from '../engine/model';
import { RunnerView } from '../characters/runner-view';
import { BossView, loadBoss } from '../bosses/boss-view';
import { WorldFx } from '../effects/world-fx';
import { ChaseCam, type Cine } from '../camera/chase';
import { damp, dirOf } from '../core/math';
import { HitStop } from '../effects/impact';
import type { Ev, Runner } from '../combat/types';

export type Load = (k: number, what: string) => void;
export interface SceneOpts { reduced: () => boolean; slowmo: () => boolean; frames: () => boolean; buzz: (ms: number, k: number) => void }

export class MatchScene {
  scene = new THREE.Scene(); view!: ArenaView; views = new Map<number, RunnerView>(); boss: BossView | null = null; fx!: WorldFx; cam = new ChaseCam(); time = 0;
  /** hit-stop and slow motion scale the presentation clock, never the tick length */ private hold = new HitStop(); private wasAlive = true; private slowS = 1; private slowT = 0; private flashV = 0; private hurt = 0; private env: THREE.Texture | null = null; private focus = new THREE.Vector3();
  constructor(public world: World, public gfx: Gfx, public me: number, private o: SceneOpts) {}
  async load(p: Load): Promise<void> {
    const w = this.world, g = this.gfx, ids = [...new Set(w.runners.map(r => r.ch.id))]; let n = 0; const total = ids.length + (w.boss ? 1 : 0) + 2;
    const tick = (s: string): void => p(++n / total, s); p(0.02, 'Sculpting fighters');
    const [mods, bm] = await Promise.all([Promise.all(ids.map(async i => { const m = await loadModel(i); tick('Sculpting fighters'); return [i, m] as const; })).then(Object.fromEntries), w.boss ? loadBoss(w.boss.kind).then(m => { tick('Waking the boss'); return m; }) : null]);
    await new Promise(r => setTimeout(r, 0)); this.view = buildArena(w.arena, g.q); this.scene.add(this.view.group); tick('Raising the arena'); await new Promise(r => setTimeout(r, 0));
    const k = this.view.look; this.scene.fog = new THREE.FogExp2(new THREE.Color(k.fog), k.fogD); this.env = g.envFrom(this.view.sky); this.scene.environment = this.env; this.scene.environmentIntensity = 0.75; g.exposure = k.exposure; g.bloom = k.bloom;
    this.fx = new WorldFx({ world: w, me: () => this.me, view: i => this.views.get(i), boss: () => this.boss, cam: this.cam, flash: (v, c) => { if (this.o.reduced()) v *= 0.35; if (v > this.flashV) { this.flashV = v; g.grade.flashCol.set(c ?? 0xffffff); } }, stop: s => { if (this.o.frames()) this.hold.add(s); }, buzz: this.o.buzz, slow: (s, d) => { if (this.o.slowmo()) { this.slowS = s; this.slowT = Math.max(this.slowT, d); } }, lightning: v => this.view.flash(this.o.reduced() ? v * 0.3 : v), look: k, reduced: this.o.reduced });
    this.fx.p.amount = g.q.particles; this.scene.add(this.fx.group);
    for (const r of w.runners) this.addRunner(r, mods[r.ch.id]!);
    if (w.boss && bm) { this.boss = new BossView(w.boss, bm, this.fx, g.q.tier === 'low'); this.scene.add(this.boss.group); }
    const s = w.runner(this.me); if (s) this.cam.snap(s.body.yaw);
    this.cam.cam.aspect = g.w / g.h; this.cam.cam.updateProjectionMatrix(); await g.r.compileAsync(this.scene, this.cam.cam); tick('Ready');
  }
  private mods = new Map<string, Awaited<ReturnType<typeof loadModel>>>();
  private addRunner(r: Runner, m: Awaited<ReturnType<typeof loadModel>>): void { this.mods.set(r.ch.id, m); const v = new RunnerView(r, m, this.rel(r), this.fx); this.views.set(r.id, v); this.scene.add(v.rig.root); }
  rel(r: Runner): 'self' | 'ally' | 'foe' { const me = this.world.runner(this.me); return r.id === this.me ? 'self' : me && r.team === me.team ? 'ally' : 'foe'; }
  /** swap a fighter in place (training) */
  async swap(r: Runner): Promise<void> { const m = await loadModel(r.ch.id), old = this.views.get(r.id); if (old) { this.scene.remove(old.rig.root); old.dispose(); } this.addRunner(r, m); }
  get timeScale(): number { return this.hold.on ? 0.02 : this.slowT > 0 ? this.slowS : 1; }
  events(evs: readonly Ev[]): void { this.fx.handle(evs); const me = this.me; for (const e of evs) if ((e.t === 'hit' && e.b === me) || (e.t === 'guardbreak' && e.a === me)) this.hurt = Math.min(1, this.hurt + 0.25 + e.n / 260); }
  play(c: Cine | null): void { this.cam.play(c); }
  /** real = wall-clock dt, dt = scaled dt, alpha = fraction into the next sim tick */
  update(real: number, dt: number, alpha: number): void {
    this.hold.tick(real); if (!this.hold.on) this.slowT -= real; this.time += dt; const w = this.world, me = w.runner(this.me), g = this.gfx, low = g.q.tier === 'low', cp = this.cam.cam.position;
    for (const r of w.runners) this.views.get(r.id)?.update(dt, alpha, cp, low, this.rel(r), real, r.id === this.me && !this.cam.cinematic ? this.cam.near : 9);
    this.boss?.update(dt, this.time);
    if (me && me.alive !== this.wasAlive) { this.wasAlive = me.alive; if (me.alive) this.cam.snap(me.body.yaw); }
    if (me) { const v = this.views.get(me.id)!, lock = me.alive && me.tgt ? w.unit(me.tgt) : null; let lp = lock?.alive ? lock.pos : null; if (lock && lp && lock.kind === 'runner') { const q = this.views.get(lock.id)?.pos; if (q) lp = q; } this.cam.update(real, { pos: v.pos, vel: me.body.vel, yaw: me.body.yaw, pitch: me.body.pitch, spd: Math.hypot(me.vel.x, me.vel.y, me.vel.z), boosting: me.body.boosting }, lp, lock && lock.kind !== 'runner' ? lock.r : 0, w.arena.field, g.w / g.h); this.focus.copy(v.pos); }
    this.fx.update(dt, this.time, alpha, this.cam.cam); this.view.update(this.time, dt, this.cam.cinematic ? this.cam.cam.position : this.focus);
    const gr = g.grade; this.flashV = Math.max(0, this.flashV - real * 3.4); this.hurt = Math.max(0, this.hurt - real * 1.9); gr.flash = this.flashV; gr.hurt = this.hurt; const sp = me && me.alive && !this.cam.cinematic ? Math.max(0, Math.min(1, (Math.hypot(me.vel.x, me.vel.y, me.vel.z) - 31) / 24)) : 0; gr.speed += (sp * this.cam.opts.motion - gr.speed) * damp(8, real); gr.low = me && me.alive && me.hp / me.maxHp < 0.28 ? 1 : 0; gr.focus += ((this.slowT > 0 ? 1 : 0) - gr.focus) * damp(12, real); gr.desat += ((me && !me.alive ? 0.7 : 0) - gr.desat) * damp(4, real);
    g.render(this.scene, this.cam.cam, this.time);
  }
  /** Arc around a point; used for intros, results and defeats. */
  orbit(p: () => THREE.Vector3 | { x: number; y: number; z: number }, r: number, h: number, a0: number, sp: number, fov = 50): Cine { return (t, o) => { const c = p(), a = a0 + t * sp; o.pos.set(c.x + Math.sin(a) * r, c.y + h, c.z - Math.cos(a) * r); o.look.set(c.x, c.y, c.z); o.fov = fov; }; }
  front(r: Runner): { yaw: number; f: { x: number; y: number; z: number } } { return { yaw: r.body.yaw, f: dirOf(r.body.yaw, 0) }; }
  dispose(): void { for (const v of this.views.values()) v.dispose(); this.boss?.dispose(); this.fx.dispose(); this.view.dispose(); this.env?.dispose(); this.scene.clear(); const g = this.gfx.grade; g.speed = g.hurt = g.flash = g.low = g.focus = g.desat = 0; }
}
