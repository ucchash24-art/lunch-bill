/** Vibration on phones and gamepads. Always optional, and never the only sign that something happened. */
type Actuator = { playEffect?: (t: string, o: object) => Promise<unknown> };
export class Haptics {
  on = true; /** which device the player is holding */ device: () => string = () => 'key'; pad: () => Gamepad | null = () => null; private until = 0; private force = 0;
  /** ms of vibration; strength 0..1 only matters on gamepads. A weaker buzz never cuts off a stronger one. */
  buzz(ms: number, strength = 0.5): void {
    if (!this.on || ms <= 0) return; const now = performance.now(); if (now < this.until && strength <= this.force) return; this.until = now + ms; this.force = strength; const d = this.device();
    if (d === 'touch') { try { navigator.vibrate?.(ms); } catch { /* blocked by the browser */ } }
    else if (d === 'pad') { const a = (this.pad() as unknown as { vibrationActuator?: Actuator } | null)?.vibrationActuator; a?.playEffect?.('dual-rumble', { duration: Math.max(40, ms * 2.2), strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch(() => {}); }
  }
}
