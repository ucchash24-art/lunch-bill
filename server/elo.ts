/** Team Elo. Everyone on a team moves by the same expectation, scaled by how settled their rating is. */
export interface Rated { id: string; team: number; elo: number; games: number; left: boolean }
export const eloAfter = (ps: Rated[], winner: number): Map<string, number> => {
  const avg = (t: number): number => { const g = ps.filter(p => p.team === t); return g.reduce((s, p) => s + p.elo, 0) / Math.max(1, g.length); };
  const a = [avg(0), avg(1)] as const, out = new Map<string, number>();
  for (const p of ps) {
    const exp = 1 / (1 + 10 ** ((a[(1 - p.team) as 0 | 1] - a[p.team as 0 | 1]) / 400)), k = p.games < 10 ? 48 : 28;
    // leaving is always scored as a loss, whatever the team goes on to do
    out.set(p.id, Math.max(100, Math.round(p.elo + k * ((winner === p.team && !p.left ? 1 : 0) - exp))));
  }
  return out;
};
/** Split players into two teams with the closest total rating. */
export const balance = <T extends { elo: number }>(ps: T[]): [T[], T[]] => {
  const n = ps.length, half = n / 2; let best = Infinity, pick = 0; const total = ps.reduce((s, p) => s + p.elo, 0);
  for (let m = 0; m < 1 << n; m++) { let c = 0, s = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) { c++; s += ps[i]!.elo; } if (c === half && Math.abs(total - 2 * s) < best) { best = Math.abs(total - 2 * s); pick = m; } }
  return [ps.filter((_, i) => pick & (1 << i)), ps.filter((_, i) => !(pick & (1 << i)))];
};
