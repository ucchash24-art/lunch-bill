/** Score, combo and special-charge rules. Pure logic. */
export const MAX_MULT = 10, COMBO_TIME = 5;
export class Score {
  points = 0; mult = 1; timer = 0; best = 1; charge = 0; tricks = 0; nears = 0; pearls = 0; smashes = 0;
  /** Score an action: banks points at the current multiplier, then raises it */
  action(base: number, charge = 0): number {
    const got = Math.round(base * this.mult); this.points += got;
    this.mult = Math.min(MAX_MULT, this.mult + 1); this.best = Math.max(this.best, this.mult); this.timer = COMBO_TIME;
    this.addCharge(charge); return got;
  }
  /** Plain points that neither raise nor refresh the combo */
  add(base: number) { this.points += base * this.mult; }
  addCharge(c: number) { this.charge = Math.min(1, this.charge + c); }
  drop() { this.mult = 1; this.timer = 0; }
  update(dt: number, metres: number) {
    this.points += metres * this.mult;
    if (this.timer > 0) { this.timer -= dt; if (this.timer <= 0) this.drop(); }
  }
  useSpecial() { if (this.charge < 1) return false; this.charge = 0; return true; }
}
