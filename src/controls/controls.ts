/**
 * One input layer for keyboard, mouse, touch and on-screen buttons. It produces the same `Input` the
 * simulation and the bots use, so every device has identical mechanics.
 *
 *  keyboard : tap a direction = flick, keep holding = carve
 *  touch    : swipe = flick (fires the moment the swipe crosses the threshold, not on release)
 *             then keep the finger down and lean it like a stick to carve; the centre follows the thumb
 *  mouse    : optional "mouse flight": quick movements flick, slow movements carve
 *  gamepad  : see gamepad.ts, which feeds the same presses, flicks and steering
 */
import { B } from '../core/constants';
import type { Input } from '../movement/flight';
import { radial } from './gamepad';

export type Action = 'up' | 'down' | 'left' | 'right' | 'attack' | 'lock' | 'evade' | 'guard' | 'q' | 'e' | 'ult' | 'pause' | 'score';
export const ACTIONS: { id: Action; name: string }[] = [
  { id: 'up', name: 'Climb' }, { id: 'down', name: 'Dive' }, { id: 'left', name: 'Turn left' }, { id: 'right', name: 'Turn right' }, { id: 'attack', name: 'Attack' }, { id: 'lock', name: 'Lock target' }, { id: 'evade', name: 'Evade / boost' },
  { id: 'guard', name: 'Guard / parry' }, { id: 'q', name: 'First special' }, { id: 'e', name: 'Second special' }, { id: 'ult', name: 'Ultimate' }, { id: 'score', name: 'Scoreboard' }, { id: 'pause', name: 'Pause' },
];
export type Bindings = Record<Action, string[]>;
export const DEFAULT_BINDINGS: Bindings = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], attack: ['Mouse0', 'KeyJ'], lock: ['Mouse2', 'KeyK'], evade: ['Space', ''], guard: ['ShiftLeft', 'ShiftRight'], q: ['KeyQ', ''], e: ['KeyE', ''], ult: ['KeyF', ''], pause: ['Escape', 'KeyP'], score: ['Tab', ''],
};
/** Keys are bound by position; show the letter printed on this player's keyboard (AZERTY, Dvorak...) where the browser tells us. */
let layout: ReadonlyMap<string, string> | null = null;
void (globalThis.navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } } | undefined)?.keyboard?.getLayoutMap?.().then(m => { layout = m; }, () => {});
export const keyName = (c: string): string => {
  if (!c) return ''; const own = /^Key/.test(c) ? layout?.get(c) : undefined; if (own) return own.toUpperCase();
  const m: Record<string, string> = { Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab', Enter: 'Enter', AltLeft: 'Alt', Backquote: '`' };
  return m[c] ?? c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
};
const BIT: Partial<Record<Action, number>> = { attack: B.ATTACK, evade: B.EVADE, guard: B.GUARD, q: B.Q, e: B.E, ult: B.ULT };
const HOLD_STEER = 0.17;
/** how far a thumb leans from its centre for full steering, in swipe thresholds */
const REACH = 1.5;
export type Device = 'key' | 'touch' | 'pad';

export interface ControlOpts { bindings: Bindings; sens: number; invert: boolean; mouseFlight: boolean }
/** what the finger is doing, for the on-screen trace */
export interface Stroke { pts: { x: number; y: number; t: number }[]; ax: number; ay: number; live: boolean; carve: boolean }
interface Touch { stroke: Stroke; ax: number; ay: number; id: number; x: number; y: number; x0: number; y0: number; t: number; t0: number; moved: boolean; dx: number; dy: number; evade: boolean }

export class Controls {
  enabled = false; device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'key';
  onLock: () => void = () => {}; onTap: (x: number, y: number) => void = () => {}; /** a finger landed: remember what is under it, since targets move before it lifts */ onTouch: (x: number, y: number) => void = () => {}; onPause: () => void = () => {}; onScore: (on: boolean) => void = () => {}; onDevice: (d: Device) => void = () => {}; onAny: () => void = () => {};
  /** set while the settings screen captures a new key */ capture: ((code: string) => void) | null = null;
  onPad: () => void = () => {}; /** app-level twin of onDevice, which belongs to the match */ onMode: () => void = () => {}; /** a flick was accepted, for a tick of vibration */ onFlick: () => void = () => {}; padLabel: (a: Action) => string = () => ''; padSteer: [number, number] = [0, 0]; strokes: Stroke[] = []; flashes: { x: number; y: number; dx: number; dy: number; t: number }[] = [];
  private keys = new Set<string>(); private held = 0; private latched = 0; private last = 0; private queued = 0; private flicks: [number, number][] = []; private dirT: Record<string, number> = {}; private touches = new Map<number, Touch>(); private lastTap = { t: -9, x: 0, y: 0 }; private vx = 0; private vy = 0; private steer: [number, number] = [0, 0]; private mCd = 0; private seq = 0;
  constructor(private el: HTMLElement, public o: ControlOpts) {
    addEventListener('keydown', e => {
      if (this.capture) { e.preventDefault(); if (!e.repeat) { const c = this.capture; this.capture = null; c(e.code); } return; }
      if (e.repeat) { if (this.enabled && this.find(e.code)) e.preventDefault(); return; }
      this.onAny(); if (!this.enabled) { if (e.isTrusted && this.device === 'pad') this.setDevice('key'); return; } if (this.down(e.code)) e.preventDefault(); this.setDevice('key');
    });
    addEventListener('keyup', e => { this.up(e.code); });
    addEventListener('blur', () => this.clear());
    addEventListener('pointerdown', e => { if (!this.enabled && this.device === 'pad') this.setDevice(e.pointerType === 'touch' ? 'touch' : 'key'); }, true);
    el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousedown', e => { if (this.capture && !(e.target as HTMLElement).closest?.('[data-nocapture]')) { e.preventDefault(); const c = this.capture; this.capture = null; c('Mouse' + e.button); } }, true);
    el.addEventListener('pointerdown', e => {
      this.onAny(); if (!this.enabled) return; e.preventDefault();
      if (e.pointerType === 'mouse') { this.setDevice('key'); if (this.o.mouseFlight && !document.pointerLockElement) { const r = el.requestPointerLock?.() as unknown; if (r instanceof Promise) r.catch(() => {}); } this.down('Mouse' + e.button); return; }
      this.setDevice('touch'); try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const now = e.timeStamp / 1000, dbl = now - this.lastTap.t < 0.3 && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 70;
      const stroke: Stroke = { pts: [{ x: e.clientX, y: e.clientY, t: now }], ax: e.clientX, ay: e.clientY, live: true, carve: false }; this.strokes.push(stroke); if (this.strokes.length > 6) this.strokes.shift();
      this.touches.set(e.pointerId, { stroke, ax: e.clientX, ay: e.clientY, id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now, t0: now, moved: false, dx: 0, dy: 0, evade: dbl }); if (dbl) { this.press('evade'); this.lastTap.t = -9; } else this.onTouch(e.clientX, e.clientY);
    });
    el.addEventListener('pointermove', e => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') { if (this.o.mouseFlight && document.pointerLockElement === el) this.mouse(e.movementX, e.movementY); return; }
      // time by when the finger moved, not when a busy frame got round to it
      const t = this.touches.get(e.pointerId); if (!t) return; const now = e.timeStamp / 1000; for (const m of e.getCoalescedEvents?.() ?? [e]) { t.x = m.clientX; t.y = m.clientY; }
      t.stroke.pts.push({ x: t.x, y: t.y, t: now }); if (t.stroke.pts.length > 24) t.stroke.pts.shift();
      const dx = t.x - t.x0, dy = t.y - t.y0, l = Math.hypot(dx, dy), th = Math.max(16, Math.min(innerWidth, innerHeight) * 0.065) / this.o.sens;
      const R = th * REACH, ox = t.x - t.ax, oy = t.y - t.ay, ol = Math.hypot(ox, oy); if (ol > R) { t.ax += ox * (1 - R / ol); t.ay += oy * (1 - R / ol); } t.stroke.ax = t.ax; t.stroke.ay = t.ay;
      if (l > th) { const dt = Math.max(0.016, now - t.t), sp = l / dt, c = t.moved ? (dx * t.dx + dy * t.dy) / l : -1;
        // the same finger can chain swipes; dragging on in the same direction carves instead
        if (sp > 260 / this.o.sens && (c < 0.75 || now - t.t0 > 0.34)) { this.touchFlick(t, dx / l, dy / l, Math.min(1.35, 0.8 + sp / 4200)); t.t0 = now; } t.moved = true; t.dx = dx / l; t.dy = dy / l; t.x0 = t.x; t.y0 = t.y; t.t = now; }
      else if (now - t.t > 0.12 && l < th * 0.4) { t.t = now; }
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerType === 'mouse') { this.up('Mouse' + e.button); return; } const t = this.touches.get(e.pointerId); if (!t) return; this.touches.delete(e.pointerId); t.stroke.live = t.stroke.carve = false; if (t.evade) { this.release('evade'); return; }
      const now = e.timeStamp / 1000, dx = e.clientX - t.x0, dy = e.clientY - t.y0, l = Math.hypot(dx, dy);
      // a flick so quick that no move event arrived before the finger lifted
      if (!t.moved && e.type === 'pointerup' && l > 14 && now - t.t0 < 0.25) { t.x = e.clientX; t.y = e.clientY; t.stroke.pts.push({ x: t.x, y: t.y, t: now }); this.touchFlick(t, dx / l, dy / l, Math.min(1.35, 0.8 + l / Math.max(0.016, now - t.t0) / 4200)); return; }
      if (!t.moved && now - t.t0 < 0.28 && e.type === 'pointerup') { this.lastTap = { t: now, x: t.x, y: t.y }; this.onTap(t.x, t.y); }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); addEventListener('mouseup', e => this.up('Mouse' + e.button));
  }
  private touchFlick(t: Touch, dx: number, dy: number, s: number): void { this.flick(dx, -dy, s); this.flashes.push({ x: t.x, y: t.y, dx, dy, t: performance.now() / 1000 }); if (this.flashes.length > 4) this.flashes.shift(); this.onFlick(); }
  /** the key, button or gesture that performs an action on the device in hand */
  label(a: Action): string { return this.device === 'pad' ? this.padLabel(a) : keyName(this.o.bindings[a][0] ?? ''); }
  usePad(): void { this.setDevice('pad'); }
  padDown(a: Action): void { this.onAny(); this.onPad(); if (a === 'pause') this.onPause(); else if (a === 'score') this.onScore(true); else if (a === 'lock') this.onLock(); else this.press(a); }
  padUp(a: Action): void { if (a === 'score') this.onScore(false); else if (BIT[a] && !this.on(a)) this.release(a); }
  padRelease(): void { this.padSteer = [0, 0]; this.held = 0; }
  private setDevice(d: Device): void { if (d !== this.device) { this.device = d; this.onMode(); this.onDevice(d); } }
  private find(code: string): Action | null { for (const a in this.o.bindings) if (this.o.bindings[a as Action].includes(code)) return a as Action; return null; }
  private down(code: string): boolean {
    const a = this.find(code); if (!a || this.keys.has(code)) return !!a; this.keys.add(code);
    if (a === 'pause') this.onPause(); else if (a === 'score') this.onScore(true); else if (a === 'lock') this.onLock(); else if (BIT[a]) this.press(a);
    else { this.dirT[a] = performance.now() / 1000; const [x, y] = this.dir(), l = Math.hypot(x, y) || 1; if (l) this.flick(x / l, y / l, 1); }
    return true;
  }
  private up(code: string): void { if (!this.keys.delete(code)) return; const a = this.find(code); if (!a) return; if (a === 'score') this.onScore(false); if (BIT[a] && !this.o.bindings[a].some(c => this.keys.has(c))) this.release(a); }
  private on(a: Action): boolean { return this.o.bindings[a].some(c => c && this.keys.has(c)); }
  private dir(): [number, number] { return [(this.on('right') ? 1 : 0) - (this.on('left') ? 1 : 0), (this.on('up') ? 1 : 0) - (this.on('down') ? 1 : 0)]; }
  /** used by on-screen buttons */
  press(a: Action): void { const b = BIT[a]; if (!b) return; if (this.last & b && !(this.held & b)) this.queued |= b; this.held |= b; this.latched |= b; }
  release(a: Action): void { const b = BIT[a]; if (b) this.held &= ~b; }
  flick(x: number, y: number, s = 1): void { if (!this.enabled) return; if (this.o.invert) y = -y; if (this.flicks.length < 3) this.flicks.push([x * s, y * s]); }
  private mouse(dx: number, dy: number): void {
    this.vx = this.vx * 0.75 + dx * this.o.sens; this.vy = this.vy * 0.75 + dy * this.o.sens; const l = Math.hypot(this.vx, this.vy), now = performance.now() / 1000;
    if (l > 72 && now > this.mCd) { this.mCd = now + 0.17; this.flick(this.vx / l, -this.vy / l, Math.min(1.35, 0.75 + l / 320)); this.vx = this.vy = 0; } else { const c = (v: number): number => Math.max(-1, Math.min(1, v)); this.steer = [c(this.steer[0] + dx * 0.012 * this.o.sens), c(this.steer[1] - dy * 0.012 * this.o.sens)]; }
  }
  /** Consumes latched presses and one queued flick. Called exactly once per simulation tick. */
  sample(tgt: number): Input {
    const f = this.flicks.shift(); let btn = this.held | this.latched; this.latched = 0;
    if (this.queued) { btn &= ~this.queued; this.latched |= this.queued; this.queued = 0; } // release tick so a fast double press is two presses
    this.last = btn; const now = performance.now() / 1000; let [sx, sy] = this.dir(); if (this.o.invert) sy = -sy;
    if (sx && now - (this.dirT[sx > 0 ? 'right' : 'left'] ?? 0) < HOLD_STEER) sx = 0; if (sy && now - (this.dirT[sy > 0 !== this.o.invert ? 'up' : 'down'] ?? 0) < HOLD_STEER) sy = 0;
    const R = Math.max(16, Math.min(innerWidth, innerHeight) * 0.065) / this.o.sens * REACH, iv = this.o.invert ? -1 : 1;
    for (const t of this.touches.values()) if (t.moved && now - t.t0 > 0.2) { const [x, y] = radial((t.x - t.ax) / R, (t.y - t.ay) / R, 0.22, 1.2); sx = x * 0.9; sy = -y * 0.9 * iv; t.stroke.carve = !!(x || y); }
    if (this.padSteer[0] || this.padSteer[1]) { sx = sx || this.padSteer[0]; sy = sy || this.padSteer[1] * iv; }
    if (this.o.mouseFlight) { if (Math.abs(this.steer[0]) > 0.06) sx = sx || this.steer[0]; if (Math.abs(this.steer[1]) > 0.06) sy = sy || this.steer[1] * (this.o.invert ? -1 : 1); this.steer[0] *= 0.86; this.steer[1] *= 0.86; this.vx *= 0.86; this.vy *= 0.86; }
    return { seq: ++this.seq, fx: f?.[0] ?? 0, fy: f?.[1] ?? 0, sx, sy, btn: this.enabled ? btn : 0, tgt };
  }
  clear(): void { this.keys.clear(); this.held = this.latched = this.queued = this.last = 0; this.flicks.length = 0; this.touches.clear(); this.strokes.length = this.flashes.length = 0; this.steer = [0, 0]; this.padSteer = [0, 0]; }
  enable(on: boolean): void { this.enabled = on; this.clear(); if (!on && document.pointerLockElement) document.exitPointerLock(); }
}
