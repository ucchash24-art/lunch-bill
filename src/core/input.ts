/** Keyboard, touch and controller. Everything ends up as two smooth analogue values, steer and stall, plus a hop. */
const LEFT = ['KeyA', 'ArrowLeft'], RIGHT = ['KeyD', 'ArrowRight'], STALL = ['KeyS', 'ArrowDown', 'ShiftLeft', 'ShiftRight'], HOP = ['Space', 'KeyW', 'ArrowUp'];
export class Input {
  enabled = false; touch = matchMedia('(pointer: coarse)').matches; sensitivity = 1;
  onHop: () => void = () => {}; onPause: () => void = () => {}; onGesture: () => void = () => {};
  private keys = new Set<string>(); private side = 0; private pad = { x: 0, stall: 0, was: [false, false] };
  /** The point a drag is measured from. It follows the finger, so reversing always answers at once. */
  private f: { id: number; ax: number; ay: number; x: number; y: number; ft: number; fy: number; fx: number; done: boolean } | null = null;
  constructor(el: HTMLElement) {
    for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => this.onGesture());
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; if (this.enabled && /Arrow|Space/.test(e.code)) e.preventDefault(); if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { this.onPause(); return; } if (!this.enabled) return;
      this.touch = false; this.keys.add(e.code); if (LEFT.includes(e.code)) this.side = -1; if (RIGHT.includes(e.code)) this.side = 1; if (HOP.includes(e.code)) this.onHop();
    });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.clear());
    const o = { passive: false } as const, mine = (e: TouchEvent) => [...e.changedTouches].find(t => t.identifier === this.f?.id);
    el.addEventListener('touchstart', e => { e.preventDefault(); this.touch = true; if (!this.enabled) return; if (this.f) { this.onHop(); return; } // one thumb steers, a tap with the other hops
      const t = e.changedTouches[0]; this.f = { id: t.identifier, ax: t.clientX, ay: t.clientY, x: t.clientX, y: t.clientY, fx: t.clientX, fy: t.clientY, ft: e.timeStamp, done: false }; }, o);
    el.addEventListener('touchmove', e => {
      e.preventDefault(); const t = mine(e), f = this.f; if (!t || !f) return; const r = this.reach; f.x = t.clientX; f.y = t.clientY; f.ax = Math.max(f.x - r, Math.min(f.x + r, f.ax)); f.ay = Math.min(f.ay, f.y + r * 0.2); f.ay = Math.max(f.ay, f.y - r * 1.7);
      if (e.timeStamp - f.ft > 220) { f.ft = e.timeStamp; f.fx = f.x; f.fy = f.y; f.done = false; } if (!f.done && f.fy - f.y > r * 0.75 && f.fy - f.y > Math.abs(f.x - f.fx) * 1.3) { f.done = true; this.onHop(); }
    }, o);
    const end = (e: TouchEvent) => { e.preventDefault(); if (mine(e)) this.f = null; }; el.addEventListener('touchend', end, o); el.addEventListener('touchcancel', end, o);
    for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), o);
    document.addEventListener('contextmenu', e => e.preventDefault());
  }
  /** Finger travel for full steering */
  private get reach() { return (Math.min(innerWidth, innerHeight) * 0.17) / this.sensitivity; }
  get steer() { const h = (l: string[]) => l.some(k => this.keys.has(k)), L = h(LEFT), R = h(RIGHT); if (L || R) return L && R ? this.side : R ? 1 : -1; if (this.f) { const v = (this.f.x - this.f.ax) / this.reach; return Math.sign(v) * Math.max(0, Math.abs(v) - 0.07) / 0.93; } return this.pad.x; }
  get stall() { if (STALL.some(k => this.keys.has(k))) return 1; if (this.f) return Math.max(0, Math.min(1, ((this.f.y - this.f.ay) / this.reach - 0.55) / 0.8)); return this.pad.stall; }
  poll() {
    const g = navigator.getGamepads?.()?.find(p => p?.connected && p.mapping === 'standard'), d = this.pad; if (!g) { d.x = d.stall = 0; return; }
    const v = g.axes[0], m = Math.max(0, Math.abs(v) - 0.12) / 0.88; d.x = g.buttons[14]?.pressed ? -1 : g.buttons[15]?.pressed ? 1 : Math.sign(v) * m ** 1.4; d.stall = Math.max(g.buttons[6]?.value ?? 0, g.buttons[7]?.value ?? 0, g.buttons[1]?.pressed ? 1 : 0);
    const now = [!!g.buttons[0]?.pressed, !!g.buttons[9]?.pressed]; if (now[0] && !d.was[0] && this.enabled) this.onHop(); if (now[1] && !d.was[1]) this.onPause(); d.was = now; if (m > 0.2 || now[0]) this.touch = false;
  }
  rumble(k: number, ms: number) { if (this.touch) navigator.vibrate?.(ms * 0.3); else void navigator.getGamepads?.()?.find(p => p?.connected)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: k * 0.6 })?.catch(() => {}); }
  clear() { this.keys.clear(); this.f = null; }
}
