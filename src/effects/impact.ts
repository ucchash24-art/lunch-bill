/**
 * One table decides how hard a hit lands on the senses, so the whole game stays in proportion:
 * a pellet is a tick, a sword swing is a bump, a finisher stops the world for a tenth of a second.
 * Strength follows damage. Everything here is presentation: the simulation never reads it.
 */
export type Tier = 0 | 1 | 2;
export interface Impact { tier: Tier; /** freeze, seconds */ stop: number; /** camera trauma */ shake: number; /** directional camera kick, metres */ kick: number; /** field-of-view punch, degrees */ zoom: number; /** body recoil 0..1 */ jolt: number; /** vibration, ms */ buzz: number }
export const LIGHT = 40, HEAVY = 85;
export const impactOf = (dmg: number): Impact => {
  if (dmg < LIGHT) { const k = dmg / LIGHT; return { tier: 0, stop: 0, shake: 0.08 + k * 0.08, kick: 0.1 + k * 0.1, zoom: 0, jolt: 0.25 + k * 0.15, buzz: 0 }; }
  if (dmg < HEAVY) { const k = (dmg - LIGHT) / (HEAVY - LIGHT); return { tier: 1, stop: 0.04 + k * 0.02, shake: 0.3 + k * 0.1, kick: 0.3 + k * 0.2, zoom: 0, jolt: 0.55 + k * 0.2, buzz: 14 }; }
  const k = Math.min(1, (dmg - HEAVY) / 75); return { tier: 2, stop: 0.09 + k * 0.045, shake: 0.55 + k * 0.2, kick: 0.6 + k * 0.25, zoom: -3 - k * 2.5, jolt: 1, buzz: 32 };
};

/**
 * Sole owner of the hit freeze. Overlapping hits share one deadline, and a new freeze needs a gap of
 * play first, so a multi-hit attack or rapid fire can never lock the game up.
 */
export class HitStop {
  private left = 0; private gap = 0; private size = 0;
  static readonly GAP = 0.14;
  get on(): boolean { return this.left > 0; }
  add(s: number): void {
    if (s <= 0) return;
    // a bigger hit may lengthen or follow a smaller one; an equal or smaller one waits its turn
    if ((this.left > 0 || this.gap > 0) && s <= this.size + 0.02) return;
    this.left = Math.max(this.left, s); this.size = Math.max(s, this.left);
  }
  /** real seconds: a freeze must not slow its own clock */
  tick(real: number): void {
    if (this.left > 0) { this.left -= real; if (this.left <= 0) { this.left = 0; this.gap = HitStop.GAP; } }
    else if (this.gap > 0 && (this.gap -= real) <= 0) this.size = 0;
  }
}
