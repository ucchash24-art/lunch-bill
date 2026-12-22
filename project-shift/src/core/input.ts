export interface Actions { left(): void; right(): void; up(): void; down(): void; shift(): void; pause(): void; confirm(): void; any(): void }
const KEYS: Record<string, keyof Actions> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'shift', ShiftLeft: 'shift', ShiftRight: 'shift', Escape: 'pause', KeyP: 'pause', Enter: 'confirm' };

/** Keyboard, touch, mouse and gamepad, reduced to the same handful of actions. */
export class Input {
  private touches = new Map<number, { x: number; y: number; axis: 0 | 1 | 2 }>(); private pad: boolean[] = [];
  constructor(surface: HTMLElement, private act: Actions, private playing: () => boolean) {
    addEventListener('keydown', e => {
      const a = KEYS[e.code]; act.any(); if (!a || e.repeat) { if (a && playing()) e.preventDefault(); return; }
      if (!playing() && a !== 'pause') return; e.preventDefault(); act[a]();
    });
    // A swipe counts the moment it has travelled far enough, not when the finger lifts, and re-arms so one long drag can cross several lanes.
    const min = () => Math.max(22, Math.min(34, innerWidth * 0.06));
    surface.addEventListener('pointerdown', e => { act.any(); if (!playing()) return; surface.setPointerCapture(e.pointerId); this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, axis: 0 }); });
    surface.addEventListener('pointermove', e => {
      const t = this.touches.get(e.pointerId); if (!t || !playing()) return; const dx = e.clientX - t.x, dy = e.clientY - t.y, m = min(), ax = Math.abs(dx), ay = Math.abs(dy);
      if (ax > m * (t.axis === 1 ? 1.7 : 1) && ax > ay * 1.15 && t.axis !== 2) { act[dx > 0 ? 'right' : 'left'](); t.x = e.clientX; t.y = e.clientY; t.axis = 1; }
      else if (ay > m * 1.15 && ay > ax * 1.15 && t.axis !== 1) { if (t.axis === 0) act[dy < 0 ? 'up' : 'down'](); t.x = e.clientX; t.y = e.clientY; t.axis = 2; }
    });
    const end = (e: PointerEvent) => this.touches.delete(e.pointerId); surface.addEventListener('pointerup', end); surface.addEventListener('pointercancel', end);
    surface.addEventListener('contextmenu', e => e.preventDefault());
  }
  reset() { this.touches.clear(); }
  /** Standard-mapping gamepad: d-pad or stick, A boost, B brake, X or a trigger to shift. */
  poll() {
    const g = navigator.getGamepads?.().find(q => q?.connected); if (!g) return; const b = (i: number) => !!g.buttons[i]?.pressed, now = [b(14) || g.axes[0] < -0.55, b(15) || g.axes[0] > 0.55, b(0) || b(12), b(1) || b(13), b(2) || b(5) || b(7), b(9)];
    const names: (keyof Actions)[] = ['left', 'right', 'up', 'down', 'shift', 'pause']; now.forEach((on, i) => { if (on && !this.pad[i]) { this.act.any(); if (this.playing() || i === 5) this.act[names[i]](); else if (i === 2) this.act.confirm(); } }); this.pad = now;
  }
}
