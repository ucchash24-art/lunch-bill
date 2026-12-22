/**
 * Gamepad support. In flight the stick behaves like the arrow keys: snap it over to flick, hold it to
 * carve. In menus it moves the focus to the nearest control in that direction.
 */
import type { Action, Controls } from './controls';

export type PadBindings = Record<PadAction, number>;
export type PadAction = 'attack' | 'evade' | 'guard' | 'q' | 'e' | 'ult' | 'lock' | 'pause' | 'score';
export const PAD_ACTIONS: PadAction[] = ['attack', 'evade', 'guard', 'q', 'e', 'ult', 'lock', 'pause', 'score'];
export const DEFAULT_PAD: PadBindings = { attack: 2, evade: 0, guard: 1, q: 4, e: 5, ult: 3, lock: 6, pause: 9, score: 8 };
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'], SONY = ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'], NINTENDO = ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS'];
export const padNames = (id: string): string[] => (/054c|dualshock|dualsense|playstation|sony|^wireless controller/i.test(id) ? SONY : /057e|nintendo|joy-con|switch|pro controller/i.test(id) ? NINTENDO : XBOX);

/** Radial deadzone: measured on the stick's length so diagonals are not clipped, and rescaled to start from zero. */
export const radial = (x: number, y: number, dead = 0.2, curve = 1): [number, number] => {
  const m = Math.hypot(x, y); if (m <= dead) return [0, 0]; const s = Math.pow(Math.min(1, (m - dead) / (1 - dead)), curve) / m; return [x * s, y * s];
};

const FLICK_IN = 0.62, FLICK_OUT = 0.38, CARVE_AFTER = 0.17;
/** Turns stick positions into flicks and carving. Pure, so it can be tested without a gamepad. */
export class StickFlight {
  private armed = true; private t = 0; private fx = 0; private fy = 0;
  /** returns [flickX, flickY, steerX, steerY]; y is up */
  step(x: number, y: number, dt: number, sens = 1): [number, number, number, number] {
    const m = Math.hypot(x, y); this.t += dt;
    if (m < FLICK_OUT) { this.armed = true; const [a, b] = radial(x, y, 0.2, 1.4); return [0, 0, a, b]; }
    // rolling the stick to a new direction without letting go chains another flick
    const turned = !this.armed && this.t > 0.12 && (x * this.fx + y * this.fy) / m < 0.5;
    if (m > FLICK_IN / Math.min(1.4, Math.max(0.8, sens)) && (this.armed || turned)) { this.armed = false; this.t = 0; this.fx = x / m; this.fy = y / m; return [this.fx, this.fy, 0, 0]; }
    if (!this.armed && this.t < CARVE_AFTER) return [0, 0, 0, 0];
    return [0, 0, ...radial(x, y, 0.2, 1.2)];
  }
  reset(): void { this.armed = false; this.t = 1; this.fx = this.fy = 0; }
}

const pressed = (g: Gamepad, i: number): boolean => { const b = g.buttons[i]; return !!b && (b.pressed || b.value > 0.45); };
export class GamepadInput {
  bindings: PadBindings = { ...DEFAULT_PAD }; id = ''; capture: ((button: number) => void) | null = null; onConnect: (on: boolean, name: string) => void = () => {};
  private was: boolean[] = []; private stick = new StickFlight(); private rep = 0; private dir = -1; private live = false; private last = 0;
  constructor(private c: Controls, private menuRoot: () => HTMLElement | null, private back: () => void) {
    addEventListener('gamepadconnected', e => { this.onConnect(true, (e as GamepadEvent).gamepad.id); });
    addEventListener('gamepaddisconnected', e => { const id = (e as GamepadEvent).gamepad.id; if (id === this.id) { this.id = ''; this.was = []; this.c.padRelease(); } this.onConnect(false, id); });
  }
  get(): Gamepad | null { let any: Gamepad | null = null; for (const g of navigator.getGamepads?.() ?? []) if (g?.connected && g.mapping === 'standard') { if (g.id === this.id) return g; any ??= g; } return any; }
  label(a: Action): string { if (a === 'up' || a === 'down' || a === 'left' || a === 'right') return `Stick ${a}`; return padNames(this.id)[this.bindings[a]] ?? ''; }
  poll(now = performance.now()): void {
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; const g = this.get(); if (!g) return;
    const b = Array.from({ length: 16 }, (_, i) => pressed(g, i)), down = (i: number): boolean => b[i]! && !this.was[i]; let x = g.axes[0] ?? 0, y = -(g.axes[1] ?? 0);
    if (b[12] || b[13] || b[14] || b[15]) { x = (b[15] ? 1 : 0) - (b[14] ? 1 : 0); y = (b[12] ? 1 : 0) - (b[13] ? 1 : 0); const l = Math.hypot(x, y) || 1; x /= l; y /= l; }
    const active = Math.hypot(x, y) > 0.4 || b.some((v, i) => v && !this.was[i]); if (active) { this.id = g.id; this.c.usePad(); }
    if (this.capture) { const i = b.findIndex((_, k) => k < 12 && down(k)); if (i >= 0) { const f = this.capture; this.capture = null; f(i); } this.was = b; return; }
    if (this.c.enabled) {
      if (!this.live) { this.live = true; this.stick.reset(); this.was = b; } // a button still held from the menu is not a press
      const [fx, fy, sx, sy] = this.stick.step(x, y, dt, this.c.o.sens); if (fx || fy) this.c.flick(fx, fy, 1); this.c.padSteer = [sx, sy];
      for (const a of PAD_ACTIONS) { const i = this.bindings[a]; if (down(i)) this.c.padDown(a); else if (!b[i] && this.was[i]) this.c.padUp(a); }
    } else {
      if (this.live) { this.live = false; this.c.padSteer = [0, 0]; }
      if (this.c.device === 'pad') this.menu(x, y, dt, down);
    }
    this.was = b;
  }
  private menu(x: number, y: number, dt: number, down: (i: number) => boolean): void {
    const d = Math.hypot(x, y) < 0.5 ? -1 : Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 0 : 2; this.rep -= dt;
    if (d !== this.dir) { this.dir = d; this.rep = 0.38; if (d >= 0) this.move(d); } else if (d >= 0 && this.rep <= 0) { this.rep = 0.12; this.move(d); }
    if (down(0)) { const e = document.activeElement as HTMLElement | null, r = this.menuRoot(); if (e && r?.contains(e) && e !== r) e.click(); else this.move(2); }
    if (down(1) || (down(9) && this.menuRoot()?.closest('.modals'))) this.back(); if (down(4)) this.tab(-1); if (down(5)) this.tab(1);
  }
  /** shoulder buttons step through the section tabs of the open screen */
  private tab(s: number): void { const t = [...(this.menuRoot()?.querySelectorAll<HTMLElement>('.seg:first-of-type button') ?? [])], i = t.findIndex(e => e.getAttribute('aria-pressed') === 'true'), n = t[i + s]; if (n) { const v = n.dataset.v; n.click(); this.focus(this.menuRoot()?.querySelector<HTMLElement>(`.seg button[data-v="${v}"]`) ?? null); } }
  private focus(e: HTMLElement | null): void { if (!e) return; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  private move(d: number): void {
    const root = this.menuRoot(); if (!root) return; const cur = document.activeElement as HTMLInputElement | null, dx = [0, 1, 0, -1][d]!, dy = [-1, 0, 1, 0][d]!;
    if (cur?.type === 'range' && dx && root.contains(cur)) { const n = +cur.value + dx * Math.max(+cur.step, (+cur.max - +cur.min) / 20); cur.value = String(n); cur.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const all = [...root.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href]')].filter(e => !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
    if (!cur || !root.contains(cur) || cur === root) { this.focus(all.find(e => e.dataset.first !== undefined) ?? all[0] ?? null); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best: HTMLElement | null = null, bs = 1e9;
    for (const e of all) { if (e === cur) continue; const r = e.getBoundingClientRect();
      // distance along the push, plus a heavy price for being off to the side of it
      const gap = dx ? (dx > 0 ? r.left - a.right : a.left - r.right) : dy > 0 ? r.top - a.bottom : a.top - r.bottom, along = dx ? (r.left + r.width / 2 - ax) * dx : (r.top + r.height / 2 - ay) * dy; if (along <= 2 || gap < -Math.min(dx ? a.width : a.height, dx ? r.width : r.height) * 0.6) continue;
      const off = dx ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right), cen = dx ? Math.abs(r.top + r.height / 2 - ay) : Math.abs(r.left + r.width / 2 - ax), s = Math.max(0, gap) + off * 3 + cen * 0.2; if (s < bs) { bs = s; best = e; } }
    this.focus(best);
  }
}
