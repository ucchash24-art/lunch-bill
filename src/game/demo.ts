/** Ability preview: the real fighter using the real ability on live targets, on repeat. */
import type { Driver, Match } from './match';
import type { Fighter } from '../characters/roster';
import { Dummies } from './training';
import { B } from '../core/constants';
import { v3 } from '../core/math';
import { h } from '../ui/dom';
import { icon } from '../ui/icons';
export class DemoDriver implements Driver {
  private t = 0; private el: HTMLElement; private d!: Dummies; private n = 0;
  constructor(private k: 'q' | 'e' | 'f', f: Fighter, back: () => void) { const a = f[k]; this.el = h('div', { class: 'demoui' }, h('i', { html: icon(a.id) }), h('div', null, h('b', null, a.name), h('span', null, a.desc)), h('button', { type: 'button', class: 'btn go', on: { click: back } }, h('span', null, 'Back to fighters'))); }
  attach(m: Match): void { m.hud.root.classList.add('demo'); m.hud.root.append(this.el); this.d = new Dummies(m.s.world, m.s.me); this.reset(m); m.scene.play((t, o) => { const p = m.me.pos, a = 1.15 + Math.sin(t * 0.22) * 0.35; o.pos.lerp({ x: p.x + Math.sin(a) * 22, y: p.y + 7, z: p.z + Math.cos(a) * 22 + 4 } as never, o.pos.lengthSq() ? 0.06 : 1); o.look.lerp({ x: p.x * 0.6, y: (p.y + 52) / 2, z: p.z - 9 } as never, o.look.lengthSq() ? 0.08 : 1); o.fov = 56; }); }
  private reset(m: Match): void { const r = m.me, w = m.s.world, b = r.body, use = r.ch[this.k].use, near = use === 'close' || use === 'guard' || use === 'heal' || use === 'buff' ? 27 : 44; b.pos.x = 0; b.pos.y = 56; b.pos.z = near; b.yaw = b.tYaw = 0; b.pitch = b.tPitch = 0; b.vel.x = b.vel.y = 0; b.vel.z = -10; b.kb.x = b.kb.y = b.kb.z = 0; b.energy = 100; r.ult = 100; r.cdq = r.cde = 0; r.st = 'fly'; r.rush = null; r.hp = r.maxHp * 0.6; w.zones.length = 0; w.projs.length = 0; const h2 = v3(0, 56, 18); this.d.all().forEach((o, i) => { o.hp = o.maxHp; o.buffs = {}; if (i === 1) { o.body.pos.x = h2.x; o.body.pos.z = h2.z; } }); }
  tick(m: Match): void { this.d.tick(1 / 60); this.t += 1 / 60; const L = this.k === 'f' ? 5.6 : 4.2, p = this.t % L, r = m.me, near = this.d.all()[1]!; if (p < 1 / 60 && ++this.n > 1) this.reset(m); m.tgt = near.id; if (p > 0.75 && p < 0.85) m.ctx.controls.press(this.k === 'f' ? 'ult' : this.k); else m.ctx.controls.release(this.k === 'f' ? 'ult' : this.k); if (r.st === 'fly' && (p < 0.75 || p > 3)) { r.body.spd = 6; r.body.vel.x *= 0.9; r.body.vel.y *= 0.9; r.body.vel.z *= 0.9; } }
  events(): void {} frame(): void {} dispose(): void { this.el.remove(); }
}
export { B };
