/** Dev harness: /dev.html?mode=elim&arena=isles&char=kairo&t=8&tier=high renders a bot-driven match and stops at time t. */
import { Gfx, type Tier } from './engine/gfx';
import { MatchScene } from './game/match-scene';
import { LocalSession } from './game/session';
import { FIGHTERS } from './characters/roster';
import type { ModeId } from './game/modes';
import type { BossId } from './bosses/boss';
const q = new URLSearchParams(location.search), canvas = document.querySelector('canvas')!, g = new Gfx(canvas, (q.get('tier') ?? 'high') as Tier); g.adaptive = false; g.scale = Number(q.get('scale') ?? 1); g.resize();
const mode = (q.get('mode') ?? 'elim') as ModeId, n = mode === 'duel' ? 2 : mode === 'boss' ? 3 : 8, me = q.get('char') ?? 'kairo', rest = FIGHTERS.map(f => f.id).filter(i => i !== me), ids = [me, ...rest];
const s = new LocalSession({ mode, arena: (q.get('arena') ?? 'isles') + (mode === 'boss' ? '#boss' : ''), seed: Number(q.get('seed') ?? 7), difficulty: 'expert', intro: 0.5, boss: (q.get('boss') ?? undefined) as BossId | undefined, players: Array.from({ length: n }, (_, i) => ({ name: ids[i]!, char: ids[i]!, team: mode === 'boss' ? 0 : mode === 'duel' ? i : i < 4 ? 0 : 1, bot: true })) });
const sc = new MatchScene(s.world, g, 1, { online: true, reduced: () => false, slowmo: () => false, frames: () => false }); await sc.load(() => {});
const T = Number(q.get('t') ?? 6), until = q.get('until'); let t0 = performance.now(), hit = 0;
const sim = Math.round(T * 60); for (let i = 0; i < sim - 40; i++) { s.step({ seq: i, fx: 0, fy: 0, sx: 0, sy: 0, btn: 0, tgt: 0 }); s.drain(); }
{ const r = s.world.runner(1)!; sc.cam.snap(r.body.yaw, r.body.pitch * 0.6); }
for (let i = 0; i < 40 || (until && !hit && i < 1500); i++) { s.step({ seq: i, fx: 0, fy: 0, sx: 0, sy: 0, btn: 0, tgt: 0 }); const e = s.drain(); if (until && e.some(k => k.t === until && (k.a === 1 || k.b === 1 || until.startsWith('boss')))) hit = i; sc.events(e); if (i % 2 === 0 || hit) sc.update(1 / 30, 1 / 30, 1); }
for (let i = 0; i < Number(q.get('after') ?? 3); i++) { s.step({ seq: i, fx: 0, fy: 0, sx: 0, sy: 0, btn: 0, tgt: 0 }); sc.events(s.drain()); sc.update(1 / 60, 1 / 60, 1); }
const inf = g.r.info; (window as unknown as { info: unknown }).info = { calls: inf.render.calls, tris: inf.render.triangles, ms: (performance.now() - t0) / 40 }; console.log(JSON.stringify((window as unknown as { info: unknown }).info)); t0 = 0; document.title = 'ready';
