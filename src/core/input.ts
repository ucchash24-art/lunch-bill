/** Keyboard, touch and gamepad input. Touch has no on-screen stick: dragging moves the surfer, flicks trigger actions. */
export type Action = 'jump' | 'dive' | 'spinL' | 'spinR' | 'flip' | 'special' | 'pause' | 'boost';
const STEER_L = ['KeyA', 'ArrowLeft'], STEER_R = ['KeyD', 'ArrowRight'];

export class Input {
  enabled = false; touch = matchMedia('(pointer: coarse)').matches;
  sensitivity = 1;
  onAction: (a: Action) => void = () => {};
  onFirstGesture: () => void = () => {};
  private keys = new Set<string>(); private lastSide = 0; private pad = { x: 0, boost: false, jump: false, was: [] as boolean[] };
  /** Metres moved by dragging since the last read, or null when no finger is down */
  private drag = 0; dragging = false;
  private finger: { id: number; x: number; y: number; lx: number; ly: number; lt: number; t0: number; fx: number; fy: number; ft: number; flicked: boolean } | null = null;
  private lastTap = 0; private twoFinger = false;

  constructor(el: HTMLElement) {
    const first = () => { this.onFirstGesture(); };
    addEventListener('pointerdown', first); addEventListener('keydown', first);
    addEventListener('keydown', e => {
      if (e.repeat) { if (this.enabled && /Arrow|Space/.test(e.code)) e.preventDefault(); return; }
      if (e.code === 'Escape' || e.code === 'KeyP') { this.onAction('pause'); return; }
      if (!this.enabled) return;
      this.keys.add(e.code); this.touch = false; if (STEER_L.includes(e.code)) this.lastSide = -1; if (STEER_R.includes(e.code)) this.lastSide = 1;
      const a = ({ Space: 'jump', KeyW: 'jump', ArrowUp: 'jump', KeyS: 'dive', ArrowDown: 'dive', KeyQ: 'spinL', KeyE: 'flip', KeyF: 'special' } as Record<string, Action>)[e.code];
      if (a) this.onAction(a);
      if (/Arrow|Space|Shift/.test(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.finger = null; this.dragging = false; });
    const opt = { passive: false } as const;
    el.addEventListener('touchstart', e => { e.preventDefault(); this.touch = true; if (this.enabled) this.start(e); }, opt);
    el.addEventListener('touchmove', e => { e.preventDefault(); if (this.enabled) this.move(e); }, opt);
    const end = (e: TouchEvent) => { e.preventDefault(); this.end(e); };
    el.addEventListener('touchend', end, opt); el.addEventListener('touchcancel', end, opt);
    // stop page zoom and scroll gestures everywhere outside scrolling panels
    for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), opt);
    document.addEventListener('touchmove', e => { if (!(e.target as Element).closest?.('.scroll')) e.preventDefault(); }, opt);
    document.addEventListener('contextmenu', e => e.preventDefault());
  }
  private start(e: TouchEvent) {
    if (e.touches.length === 2) { this.twoFinger = true; this.finger = null; this.dragging = false; this.onAction('special'); return; }
    if (e.touches.length > 1) return;
    const t = e.changedTouches[0], n = e.timeStamp;
    this.finger = { id: t.identifier, x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, lt: n, t0: n, fx: t.clientX, fy: t.clientY, ft: n, flicked: false };
  }
  private move(e: TouchEvent) {
    const f = this.finger; if (!f) return;
    const t = [...e.changedTouches].find(c => c.identifier === f.id); if (!t) return;
    const unit = Math.min(innerWidth, innerHeight);
    this.flick(f, t, e.timeStamp);
    if (Math.abs(t.clientX - f.x) > 6) this.dragging = true;
    if (this.dragging) this.drag += ((t.clientX - f.lx) / unit) * 38 * this.sensitivity;
    f.lx = t.clientX; f.ly = t.clientY; f.lt = e.timeStamp;
  }
  /** A flick is measured over a short sliding window so it works mid-drag. Uses event times, so slow frames cannot swallow it. */
  private flick(f: NonNullable<Input['finger']>, t: Touch, now: number) {
    if (now - f.ft > 200) { f.fx = f.lx; f.fy = f.ly; f.ft = f.lt; f.flicked = false; }
    if (f.flicked) return;
    const unit = Math.min(innerWidth, innerHeight), dx = t.clientX - f.fx, dy = t.clientY - f.fy;
    if (Math.abs(dy) > unit * 0.075 && Math.abs(dy) > Math.abs(dx) * 1.2) { f.flicked = true; this.onAction(dy < 0 ? 'jump' : 'dive'); }
    else if (Math.abs(dx) > unit * 0.16 && Math.abs(dx) > Math.abs(dy) * 1.6) { f.flicked = true; this.onAction(dx < 0 ? 'spinL' : 'spinR'); }
  }
  private end(e: TouchEvent) {
    if (this.twoFinger) { if (e.touches.length === 0) this.twoFinger = false; return; }
    const f = this.finger; if (!f) return;
    const t = [...e.changedTouches].find(c => c.identifier === f.id); if (!t) return;
    const n = e.timeStamp; if (this.enabled) this.flick(f, t, n); this.finger = null; this.dragging = false;
    if (this.enabled && n - f.t0 < 230 && Math.hypot(t.clientX - f.x, t.clientY - f.y) < 16) {
      if (n - this.lastTap < 340) { this.onAction('boost'); this.lastTap = 0; } else this.lastTap = n;
    }
  }
  /** -1..1. With both directions held the newest press wins, so quick reversals never stall. */
  get steer() { const k = this.keys, h = (l: string[]) => l.some(c => k.has(c)), L = h(STEER_L), R = h(STEER_R); return L && R ? this.lastSide : R ? 1 : L ? -1 : this.pad.x; }
  get boostHeld() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.pad.boost; }
  /** Holding jump gives full height. Swipes have no hold, so they always jump high. */
  get jumpHeld() { return this.touch || this.pad.jump || ['Space', 'KeyW', 'ArrowUp'].some(c => this.keys.has(c)); }
  /** Call once per frame: standard-layout controllers */
  poll() {
    const g = navigator.getGamepads?.()?.find(p => p?.connected && p.mapping === 'standard'); if (!g) { this.pad.x = 0; this.pad.boost = this.pad.jump = false; return; }
    const v = g.axes[0], m = Math.min(1, Math.max(0, (Math.abs(v) - 0.12) / 0.8)), d = (i: number) => !!g.buttons[i]?.pressed; this.pad.x = d(14) ? -1 : d(15) ? 1 : Math.sign(v) * m ** 1.3;
    const now = [0, 1, 2, 3, 4, 5, 9].map(d), hit = (i: number) => now[i] && !this.pad.was[i]; if (now.some(Boolean) || m > 0.2) this.touch = false;
    this.pad.boost = g.buttons[7]?.value > 0.3 || g.buttons[6]?.value > 0.3; this.pad.jump = now[0]; const acts: [number, Action][] = [[0, 'jump'], [1, 'dive'], [2, 'spinL'], [3, 'special'], [4, 'spinL'], [5, 'flip']];
    if (hit(6)) this.onAction('pause'); if (this.enabled) for (const [i, a] of acts) if (hit(i)) this.onAction(a); this.pad.was = now;
  }
  rumble(strong: number, ms: number) { if (this.touch) navigator.vibrate?.(ms * 0.5); else void navigator.getGamepads?.()?.find(p => p?.connected)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 })?.catch(() => {}); }
  takeDrag() { const d = this.drag; this.drag = 0; return d; }
  clear() { this.keys.clear(); this.drag = 0; this.finger = null; this.dragging = false; }
}
