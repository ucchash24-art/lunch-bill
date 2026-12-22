/** 2D canvas over the 3D view: target brackets, nameplates, off-screen arrows, danger arcs, damage numbers, clash ring. */
import type * as THREE from 'three';
import { project, type Proj } from '../player/targeting';
import { softTarget, type Threat } from '../combat/actions';
import { EXECUTE_HP } from '../core/constants';
import { dist } from '../core/math';
import { MODES } from '../game/modes';
import { HEAVY, LIGHT } from '../effects/impact';
import type { Stroke } from '../controls/controls';
import type { Ev, Runner, Unit } from '../combat/types';
import type { World } from '../game/world';
const ALLY = '#4db2ff', FOE = '#ff4d88', YEL = '#ffd60a', INK = '#0e1438';
interface Num { x: number; y: number; z: number; n: number; t: number; big: boolean; col: string; dx: number; s?: string }
export class Overlay {
  c = document.createElement('canvas'); private g = this.c.getContext('2d')!; private nums: Num[] = []; private k = 1; private lockT = 0; private lockId = 0; private t = 0; numbers = true; bracketScale = 1; attackLabel = 'Attack';
  /** finger traces, so a swipe shows what it did */ touch: { device: string; strokes: Stroke[]; flashes: { x: number; y: number; dx: number; dy: number; t: number }[] } | null = null;
  private marks: { x: number; y: number; z: number; t: number; w: number; kill: boolean }[] = [];
  constructor() { this.c.className = 'overlay'; }
  events(evs: readonly Ev[], me: number): void {
    for (const e of evs) {
      // a tick on the target confirms each hit without needing sound, sized to the blow
      if ((e.t === 'hit' || e.t === 'elim') && e.a === me && e.b !== me && (e.n >= 1 || e.t === 'elim')) { const kill = e.t === 'elim', w = kill ? 1.7 : e.n >= HEAVY ? 1.35 : e.n >= LIGHT ? 1 : 0.7, l = this.marks[this.marks.length - 1]; if (l && l.t < 0.05) { l.w = Math.max(l.w, w); l.kill ||= kill; } else this.marks.push({ ...e.p, t: 0, w, kill }); }
      if (e.t === 'hit' && e.a === me && e.b !== me && e.n >= 1) { const l = this.nums.find(n => n.t < 0.12 && Math.hypot(n.x - e.p.x, n.y - e.p.y, n.z - e.p.z) < 4); if (l) { l.n += e.n; l.big ||= l.n > 100; } else this.nums.push({ ...e.p, n: e.n, t: 0, big: e.n > 95, col: '#fff', dx: (Math.random() - 0.5) * 60 }); }
      if (e.t === 'heal' && e.a === me && e.n >= 5) this.nums.push({ ...e.p, n: e.n, t: 0, big: false, col: '#7dffb0', dx: 20 });
      if (e.t === 'block' && e.b === me) this.nums.push({ ...e.p, n: 0, s: 'Blocked', t: 0, big: false, col: '#a9d8ff', dx: 0 });
    }
    if (this.marks.length > 6) this.marks.splice(0, this.marks.length - 6);
    if (this.nums.length > 26) this.nums.splice(0, this.nums.length - 26);
  }
  private txt(s: string, x: number, y: number, size: number, col: string, w = 700, al: CanvasTextAlign = 'center'): void { const g = this.g; g.font = `${w} ${size}px "Saira Variable", sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, size * 0.22); g.strokeStyle = 'rgba(14,20,56,.82)'; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); }
  private bar(x: number, y: number, w: number, h: number, k: number, col: string, sh = 0): void { const g = this.g, s = h * 0.7; const q = (a: number, b: number): void => { g.beginPath(); g.moveTo(a + s, y); g.lineTo(b + s, y); g.lineTo(b, y + h); g.lineTo(a, y + h); g.closePath(); g.fill(); }; g.fillStyle = 'rgba(14,20,56,.72)'; q(x - 1.5, x + w + 1.5); g.fillStyle = col; if (k > 0) q(x, x + w * k); if (sh > 0) { g.fillStyle = 'rgba(200,240,255,.9)'; q(x, x + w * Math.min(1, sh)); } }
  draw(w: World, me: Runner, cam: THREE.Camera, W: number, H: number, dt: number, th: Threat[], live: boolean): void {
    const dpr = Math.min(2, devicePixelRatio || 1), g = this.g; if (this.c.width !== Math.round(W * dpr) || this.c.height !== Math.round(H * dpr)) { this.c.width = Math.round(W * dpr); this.c.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); this.t += dt; if (!live) { this.nums.length = this.marks.length = 0; return; } const u = (this.k = Math.max(0.72, Math.min(1.25, H / 820))), P = (p: { x: number; y: number; z: number }): Proj => project(p, cam, W, H);
    // ---- objectives
    if (w.match.mode === 'zone') w.match.zones.forEach((z, i) => { const p = P(z.pos), c = z.owner < 0 ? '#fff' : z.owner === me.team ? ALLY : FOE, d = dist(z.pos, me.pos); if (d > z.r) this.marker(p, W, H, u, c, 'ABC'[i]!, `${Math.round(d)}m`, z.contested); });
    if (w.match.mode === 'core') w.cores.forEach(c => { if (!c) return; const mine = c.team === me.team, d = dist(c.pos, me.pos); if (d > 26 && c.id !== me.tgt) this.marker(P(c.pos), W, H, u, mine ? ALLY : FOE, mine ? 'Defend' : 'Core', `${Math.round(d)}m`, false); });
    // ---- units
    const lock = me.alive ? w.unit(me.tgt) : null; if ((lock?.id ?? 0) !== this.lockId) { this.lockId = lock?.id ?? 0; this.lockT = 0; } this.lockT += dt;
    for (const r of w.runners) {
      if (r === me || !r.alive || r === lock) continue; const foe = r.team !== me.team; if (foe && r.buffs.cloak) continue; const d = dist(r.pos, me.pos), p = P({ x: r.pos.x, y: r.pos.y + 2.6, z: r.pos.z });
      if (p.on) { if (foe ? d < 95 : d < 130) { const bw = (foe ? 46 : 34) * u; this.bar(p.x - bw / 2, p.y - 6 * u, bw, 4.5 * u, r.hp / r.maxHp, foe ? FOE : ALLY, r.shield / r.maxHp); if (d < 60) this.txt(r.name, p.x, p.y - 15 * u, 12 * u, foe ? '#ffd3e0' : '#cfe8ff', 600); } else if (foe) { g.fillStyle = FOE; g.beginPath(); g.moveTo(p.x, p.y + 5); g.lineTo(p.x - 5, p.y - 3); g.lineTo(p.x + 5, p.y - 3); g.fill(); } }
      else if (foe && d < 65 && (r.tgt === me.id || r.act === me.id)) this.arrow(p, W, H, u, FOE, 0.75, '');
    }
    if (lock?.alive) this.lock(lock, w, me, P, W, H, u);
    else if (me.alive) { const s = softTarget(w, me); if (s) { const p = P(s.pos); if (p.on) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; this.corners(p.x, p.y, 24 * u, 7 * u); } } }
    // ---- danger arcs around the player
    if (me.alive) { const mp = P(me.pos), cx = mp.on ? mp.x : W / 2, cy = mp.on ? mp.y : H / 2; const seen = new Set<number>(); for (const a of th) { if (a.tti > 0.95 || seen.has(a.src * 2 + (a.ult ? 1 : 0))) continue; seen.add(a.src * 2 + (a.ult ? 1 : 0)); const e = P(a.pos); let ang = Math.atan2(e.y - cy, e.x - cx); if (e.z > 1) ang += Math.PI; const k = 1 - a.tti / 0.95, now = a.tti < 0.22, R = (62 + (1 - k) * 46) * u; g.lineCap = 'butt'; g.lineWidth = (4 + k * 7) * u; g.strokeStyle = INK; g.globalAlpha = 0.5; g.beginPath(); g.arc(cx, cy, R, ang - 0.44, ang + 0.44); g.stroke(); g.globalAlpha = 1; g.lineWidth -= 3 * u; g.strokeStyle = now ? '#fff' : a.ult ? '#ff2d55' : YEL; g.beginPath(); g.arc(cx, cy, R, ang - 0.42, ang + 0.42); g.stroke(); if (now) { g.fillStyle = '#fff'; const x = cx + Math.cos(ang) * (R + 13 * u), y = cy + Math.sin(ang) * (R + 13 * u); g.beginPath(); g.arc(x, y, 5 * u, 0, 7); g.fill(); } } }
    // ---- clash ring
    if (me.st === 'clash' && me.clash) { const c = me.clash, o = w.runner(c.a === me.id ? c.b : c.a), m = o ? { x: (me.pos.x + o.pos.x) / 2, y: (me.pos.y + o.pos.y) / 2, z: (me.pos.z + o.pos.z) / 2 } : me.pos, p = P(m), x = p.on ? p.x : W / 2, y = p.on ? p.y : H / 2, R = 46 * u, k = (c.beat - c.t) / c.beat, hit = (c.a === me.id ? c.pa : c.pb) < 9; g.lineWidth = 9 * u; g.strokeStyle = 'rgba(14,20,56,.6)'; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); g.lineWidth = 5 * u; g.strokeStyle = hit ? '#7dffb0' : '#fff'; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); if (!hit) { g.lineWidth = 5 * u; g.strokeStyle = YEL; g.beginPath(); g.arc(x, y, Math.max(4, R + k * 130 * u), 0, 7); g.stroke(); this.txt(`${this.attackLabel} as the rings meet`, x, y + R + 30 * u, 17 * u, '#fff', 700); } }
    // ---- hit ticks: four strokes that snap out from the blow and thin away
    for (let i = this.marks.length - 1; i >= 0; i--) { const n = this.marks[i]!, T = n.kill ? 0.42 : 0.2; n.t += dt; if (n.t > T) { this.marks.splice(i, 1); continue; } const p = P(n); if (!p.on) continue; const k = n.t / T, o = 1 - (1 - k) ** 3, a = (11 + 9 * o) * u * n.w, b = a + 11 * u * n.w * (1 - k * 0.6); g.lineCap = 'butt'; for (const [col, lw] of [['rgba(14,20,56,.6)', 7], [n.kill ? YEL : '#fff', 3.6]] as const) { g.globalAlpha = 1 - k * k; g.strokeStyle = col; g.lineWidth = lw * u * n.w * (1 - k * 0.5); g.beginPath(); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { g.moveTo(p.x + x * a * 0.7, p.y + y * a * 0.7); g.lineTo(p.x + x * b * 0.7, p.y + y * b * 0.7); } g.stroke(); } g.globalAlpha = 1; }
    if (this.touch?.device === 'touch') this.fingers(u);
    // ---- numbers
    for (let i = this.nums.length - 1; i >= 0; i--) { const n = this.nums[i]!; n.t += dt; if (n.t > 0.85) { this.nums.splice(i, 1); continue; } if (!this.numbers) continue; const p = P(n); if (!p.on) continue; const e = Math.min(1, n.t * 7), back = 1 + 2.7 * (e - 1) ** 3 + 1.7 * (e - 1) ** 2, o = n.t > 0.55 ? 1 - (n.t - 0.55) / 0.3 : 1; g.globalAlpha = o; this.txt(n.s ?? (n.col === '#7dffb0' ? '+' : '') + Math.round(n.n), p.x + n.dx * u * e, p.y - (18 + 26 * e + n.t * 14) * u, (n.s ? 14 : n.big ? 30 : 19) * u * (1.5 - 0.5 * back), n.big ? YEL : n.col, 800); g.globalAlpha = 1; }
  }
  /** the swipe drawn under the finger, a burst where it became a flick, and the thumb's centre while it carves */
  private fingers(u: number): void {
    const g = this.g, now = performance.now() / 1000, S = this.touch!; g.lineCap = 'round';
    for (let i = S.strokes.length - 1; i >= 0; i--) { const s = S.strokes[i]!, L = s.pts[s.pts.length - 1]!; if (!s.live && now - L.t > 0.3) { S.strokes.splice(i, 1); continue; }
      g.strokeStyle = '#fff'; for (let k = 1; k < s.pts.length; k++) { const a = s.pts[k - 1]!, b = s.pts[k]!, o = 1 - (now - b.t) / 0.28; if (o <= 0) continue; g.globalAlpha = o * 0.55; g.lineWidth = 2 + 9 * u * o * (k / s.pts.length); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      if (s.live && s.carve) { g.globalAlpha = 0.5; g.lineWidth = 2; g.beginPath(); g.arc(s.ax, s.ay, 20 * u, 0, 7); g.stroke(); g.globalAlpha = 0.35; g.lineWidth = 3; g.beginPath(); g.moveTo(s.ax, s.ay); g.lineTo(L.x, L.y); g.stroke(); } }
    for (let i = S.flashes.length - 1; i >= 0; i--) { const f = S.flashes[i]!, k = (now - f.t) / 0.26; if (k > 1) { S.flashes.splice(i, 1); continue; } const a = Math.atan2(f.dy, f.dx), r = (16 + 40 * (1 - (1 - k) ** 2)) * u; g.globalAlpha = 1 - k; g.strokeStyle = YEL; g.lineWidth = 5 * u * (1 - k) + 1; g.beginPath(); g.arc(f.x, f.y, r, a - 0.75, a + 0.75); g.stroke(); }
    g.globalAlpha = 1; g.lineCap = 'butt';
  }
  private corners(x: number, y: number, r: number, l: number): void { const g = this.g; g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { g.moveTo(x + a * r, y + b * (r - l)); g.lineTo(x + a * r, y + b * r); g.lineTo(x + a * (r - l), y + b * r); } g.stroke(); }
  private lock(t: Unit, w: World, me: Runner, P: (p: { x: number; y: number; z: number }) => Proj, W: number, H: number, u: number): void {
    const p = P(t.pos), d = dist(t.pos, me.pos), g = this.g; if (!p.on) { this.arrow(p, W, H, u, FOE, 1.25, `${Math.round(d)}m`); return; }
    const top = P({ x: t.pos.x, y: t.pos.y + t.r * 1.25, z: t.pos.z }), r = Math.max(22 * u, Math.min(H * 0.3, Math.abs(top.y - p.y) + 8 * u)) * (1 + Math.max(0, 1 - this.lockT * 6) * 0.9), reach = d < (me.ch.lunge ?? 18) + t.r;
    g.save(); g.translate(p.x, p.y); g.rotate(Math.max(0, 1 - this.lockT * 6) * 0.8 - 0.14); g.lineWidth = 6 * u; g.strokeStyle = 'rgba(14,20,56,.55)'; this.corners(0, 0, r, r * 0.42); g.lineWidth = 3 * u; g.strokeStyle = reach ? YEL : FOE; this.corners(0, 0, r, r * 0.42); g.restore();
    const n = t.kind === 'runner' ? t.name : t.kind === 'core' ? 'Enemy core' : PART[t.name.replace(/\d+$/, '')] ?? w.boss?.kind ?? t.name, bw = 86 * u, y = p.y - r - 14 * u; const own = t.kind !== 'part' || !!(t as Unit & { own?: number }).own;
    if (own) { this.bar(p.x - bw / 2, y, bw, 7 * u, t.hp / t.maxHp, FOE, t.kind === 'runner' ? (t as Runner).shield / t.maxHp : 0); } this.txt(n, p.x - bw / 2, y - 12 * u, 14 * u, '#fff', 700, 'left'); this.txt(`${Math.round(d)}m`, p.x + bw / 2 + 4 * u, y - 12 * u, 12 * u, reach ? YEL : '#ffd3e0', 600, 'right');
    if (t.kind === 'runner') { const o = t as Runner; const say = me.counterT > 0 && me.counterTgt === o.id ? 'Counter' : !o.dummy && o.hp / o.maxHp < EXECUTE_HP && d < 17 && (me.execT ?? 0) <= w.t ? 'Finish' : o.st === 'cast' && o.cast === 'f' ? 'Ultimate incoming' : o.guard ? 'Guarding' : o.st === 'stagger' ? 'Open' : ''; if (say) this.txt(say, p.x, p.y + r + 18 * u, (say === 'Counter' || say === 'Finish' ? 22 : 15) * u, say === 'Guarding' ? '#bfe4ff' : say.startsWith('Ult') ? '#ff6b8f' : YEL, 800); }
  }
  private edge(p: Proj, W: number, H: number, u: number): [number, number, number] { let dx = p.x - W / 2, dy = p.y - H / 2; if (p.z > 1) { dx = -dx; dy = Math.abs(dy) + H * 0.2; } const a = Math.atan2(dy, dx), rx = W / 2 - 74 * u, ry = H / 2 - 96 * u, k = Math.min(rx / Math.max(1e-3, Math.abs(Math.cos(a))), ry / Math.max(1e-3, Math.abs(Math.sin(a)))); return [W / 2 + Math.cos(a) * k, H / 2 + Math.sin(a) * k, a]; }
  private arrow(p: Proj, W: number, H: number, u: number, col: string, s: number, label: string): void { const [x, y, a] = this.edge(p, W, H, u), g = this.g; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(14,20,56,.7)'; const T = (k: number): void => { g.beginPath(); g.moveTo(15 * k, 0); g.lineTo(-9 * k, -11 * k); g.lineTo(-4 * k, 0); g.lineTo(-9 * k, 11 * k); g.closePath(); g.fill(); }; T(u * s * 1.32); g.fillStyle = col; T(u * s); g.restore(); if (label) this.txt(label, x - Math.cos(a) * 30 * u, y - Math.sin(a) * 26 * u, 13 * u, '#fff', 700); }
  private marker(p: Proj, W: number, H: number, u: number, col: string, s: string, sub: string, pulse: boolean): void { let x = p.x, y = p.y; if (!p.on) { const e = this.edge(p, W, H, u); x = e[0]; y = e[1]; } const g = this.g, wide = s.length > 1, w = wide ? 30 * u : 15 * u, hh = 14 * u; g.fillStyle = col; g.globalAlpha = pulse ? 0.65 + 0.35 * Math.sin(this.t * 12) : 0.92; g.beginPath(); g.moveTo(x - w + 5 * u, y - hh); g.lineTo(x + w + 5 * u, y - hh); g.lineTo(x + w - 5 * u, y + hh); g.lineTo(x - w - 5 * u, y + hh); g.closePath(); g.fill(); g.globalAlpha = 1; g.fillStyle = INK; g.font = `800 ${(wide ? 14 : 18) * u}px "Saira Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y + 1); this.txt(sub, x, y + hh + 11 * u, 12 * u, '#fff', 600); }
}
const PART: Record<string, string> = { head: 'Head', chest: 'Chest', reactorL: 'Left reactor', reactorR: 'Right reactor', fistL: 'Left fist', fistR: 'Right fist', gland: 'Gland', seg: 'Hide', body: 'Body', crown: 'Crown', ward: 'Storm ward', core: 'Core', blade: 'Blade' };
export { MODES };
