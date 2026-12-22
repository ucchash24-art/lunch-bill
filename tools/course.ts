/** Flies the flight course with simulated keyboard pilots of varying skill, to set medal times. `npx tsx tools/course.ts` */
import { World } from '../src/game/world';
import { Gates, coursePath } from '../src/game/training';
import { add, dirOf, mul, pitchOf, sub, wrap, yawOf } from '../src/core/math';
import { noInput } from '../src/movement/flight';
const out: Record<string, number[]> = {};
/** seconds from first gate to last, or 99 if not done in 70. Pilots only tap keys: 52 degree flicks in eight directions. */
const fly = (char: string, every: number, tol: number, boost: boolean, assist: boolean): number => {
  const w = new World({ mode: 'training', arena: 'training', seed: 1, difficulty: 'normal', intro: 0.01, players: [{ name: 'a', char, team: 0, bot: false }] }); w.step(); w.step();
  const g = new Gates(coursePath()), b = w.runners[0]!.body, a = g.list[0]!, st = add(a.p, mul(a.n, -34)), y = yawOf(sub(a.p, st)); Object.assign(b.pos, st); b.yaw = b.tYaw = y; b.pitch = b.tPitch = 0; Object.assign(b.vel, mul(dirOf(y, 0), 25));
  let t = 0, on = false, cd = 0;
  for (let k = 1; k < 60 * 70; k++) {
    const c = g.current(); if (!c) return t; const d = sub(c.p, b.pos), ey = wrap(yawOf(d) - b.tYaw), ep = pitchOf(d) - b.tPitch, i = { ...noInput(), seq: k }; cd -= 1 / 60;
    if (cd <= 0 && Math.max(Math.abs(ey), Math.abs(ep)) > tol) { const x = Math.abs(ey) > tol ? Math.sign(ey) : 0, z = Math.abs(ep) > tol ? Math.sign(ep) : 0, l = Math.hypot(x, z); i.fx = x / l; i.fy = z / l; cd = every; }
    if (boost && Math.hypot(ey, ep) < 0.3 && b.energy > 30) i.btn = 2; w.setInput(1, i); w.step(); if (assist) g.guide(b, w.events.some(e => e.t === 'flick')); w.events = [];
    if (on) t += 1 / 60; if (g.step(b.pos) && g.next === 1) { on = true; t = 0; }
  }
  return 99;
};
for (const assist of [false, true]) for (const every of [0.2, 0.3, 0.45, 0.65]) for (const tol of [0.2, 0.3, 0.42]) for (const boost of [false, true]) for (const ch of ['kairo', 'nyx', 'bastion', 'ayla']) {
  const t = fly(ch, every, tol, boost, assist); for (const k of [`${assist ? 'settling' : 'raw'}, a tap every ${every}s`, `${assist ? 'settling' : 'raw'}, ${boost ? 'boosting' : 'cruising'}`]) (out[k] ??= []).push(t);
}
for (const [k, l] of Object.entries(out)) { l.sort((a, b) => a - b); console.log(k.padEnd(32), 'best', l[0]!.toFixed(1), ' quarter', l[l.length >> 2]!.toFixed(1), ' median', l[l.length >> 1]!.toFixed(1), ' unfinished', `${l.filter(x => x === 99).length}/${l.length}`); }
