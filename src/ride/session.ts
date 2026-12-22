import { HEIGHT, ss, type Sea } from '../sea/sea';
import type { Rider } from './rider';

export type Phase = 'open' | 'rise' | 'wave' | 'fade';
/** Moves the ride between open ocean and the great wave, with no cuts and no way to fail. */
export class Session {
  phase: Phase = 'open'; t = 0; waves = 0; length = 13; private section = 0; private target = 14; private next = 0;
  onPhase: (p: Phase) => void = () => {};
  /** The world is re-centred under the surfer; whatever lives in world space must move by -dx too */
  onShift: (dx: number) => void = () => {};
  constructor(private sea: Sea, private rider: Rider) {}
  private to(p: Phase, length: number) { this.phase = p; this.t = 0; this.length = length; this.onPhase(p); }
  step(dt: number, rnd = Math.random) {
    const s = this.sea, r = this.rider, k = Math.min(1, (this.t += dt) / this.length); s.time += dt; s.flow += 4.6 * s.amp * dt;
    if (this.phase !== 'wave' && r.u) { const d = r.u; s.origin += d; s.offset -= d; r.shift(-d); this.onShift(d); }
    if (this.phase === 'open') { s.offset = -110; s.peel = 90; if (k >= 1 && !r.air) this.to('rise', 11); }
    else if (this.phase === 'rise') { const e = ss(0, 1, k); s.amp = ss(0, 0.85, k); s.offset += ((r.u - HEIGHT * (0.7 + 10 * (1 - e) ** 1.6)) - s.offset) * (1 - Math.exp(-dt * 3)); s.peel += (18 + 60 * (1 - e) - s.peel) * (1 - Math.exp(-dt)); if (k >= 1) { this.waves++; this.section = 0; this.next = 0; this.to('wave', 95); } }
    else if (this.phase === 'wave') {
      if (this.t > this.next) { const tube = this.section++ % 2 === 1; this.target = tube ? -5 - rnd() * 4 : 13 + rnd() * 5; this.next = this.t + (tube ? 8 + rnd() * 5 : 12 + rnd() * 6); }
      const want = r.air ? Math.max(16, this.target) : this.target - r.stall * 22; let v = (want - s.peel) * 0.42; v = Math.max(-5.5, Math.min(4.6, v)); s.peel = Math.max(-11, s.peel + (v + (r.along - 11.5) * 0.12) * dt);
      if (k >= 1 && !r.air && r.barrel < 0.1 && s.peel > 9) this.to('fade', 10);
    } else { s.peel += (75 - s.peel) * 0.22 * dt * 2; s.amp = 1 - ss(0.15, 1, k); if (k >= 1) { s.amp = 0; this.to('open', 24); } }
  }
}
